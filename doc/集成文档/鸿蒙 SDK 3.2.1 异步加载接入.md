# 鸿蒙 SDK 3.2.1 异步加载接入

适用于已有 `RenderKitService`、`BeautyDataService`，并通过 `initBeauty()` 初始化美颜的工程。3.2.1 提供同步和异步两套接口。按下面两步修改，可以在页面线程初始化 SDK，并异步加载人脸模型和美颜道具。

使用同一发布包的 `@faceunity/renderkit_nama` 和 Native 库。示例中的 `ai_face_processor.bundle` 和 `face_beautification.bundle` 位于应用模块的 `src/main/resources/rawfile/`，传入的 `rawfilePath` 以该目录为起点。

## 1. 修改 RenderKitService.ets

将下面的类型合并到文件中已有的 `@faceunity/renderkit_nama` 导入。其他导入和现有的 `initRenderKit()` 保留，继续使用工程原有的鉴权及渲染配置。

```ts
import {
  FUAIFACEALGORITHMCONFIG,
  FUAITYPE,
  FUNMAIKit,
  FUNMBeauty,
  FUNMBeautyPropertyMode,
  FUNMFaceProcessorDetectMode,
  FUNMFaceProcessorFaceLandmarkQuality,
  FUNMModeKey,
  FUNMRenderKit
} from '@faceunity/renderkit_nama';
```

在 `RenderKitService` 类里替换现有的 `initAIKit()` 和 `loadBeauty()`。以下参数与 Demo 一致。

```ts
async initAIKit(): Promise<boolean> {
  // 人脸算法配置在加载模型前设置。
  const aiKit = FUNMAIKit.shareKit();
  aiKit.setFaceAlgorithmConfig(FUAIFACEALGORITHMCONFIG.FUAIFACE_DISABLE_ARMESHV2);

  const loaded = await FUNMAIKit.loadAIModeWithAITypeAsync(
    FUAITYPE.FUAITYPE_FACEPROCESSOR,
    { rawfilePath: 'ai_face_processor.bundle' }
  );
  if (!loaded) {
    return false;
  }

  aiKit.maxTrackFaces = 2;
  aiKit.faceProcessorDetectMode = FUNMFaceProcessorDetectMode.Video;
  aiKit.faceProcessorFaceLandmarkQuality = FUNMFaceProcessorFaceLandmarkQuality.High;
  aiKit.faceRaceDetect = true;
  return true;
}

async loadBeauty(): Promise<boolean> {
  const renderKit = FUNMRenderKit.sharedInstance();
  if (renderKit.beauty) {
    return true;
  }

  const beauty = await FUNMBeauty.createAsync({
    rawfilePath: 'face_beautification.bundle'
  });
  if (!beauty) {
    return false;
  }

  beauty.heavyBlur = 0;
  beauty.blurType = 3;  // 默认均匀磨皮
  beauty.faceShape = 4; // 默认精细变形
  beauty.addBeautyPropertyMode(FUNMBeautyPropertyMode.Mode2, FUNMModeKey.RemovePouchStrength);
  beauty.addBeautyPropertyMode(FUNMBeautyPropertyMode.Mode2, FUNMModeKey.RemoveNasolabialFoldsStrength);
  beauty.addBeautyPropertyMode(FUNMBeautyPropertyMode.Mode3, FUNMModeKey.EyeEnlarging);
  beauty.addBeautyPropertyMode(FUNMBeautyPropertyMode.Mode3, FUNMModeKey.IntensityMouth);
  renderKit.beauty = beauty;
  return true;
}
```

## 2. 修改页面的 initBeauty()

删除 `taskpool.execute(initBeautyAsync)` 和对应的 `@Concurrent function initBeautyAsync()`。如果该文件没有其他 `taskpool` 用法，一并删除它的导入。`RenderKitService` 和 `BeautyDataService` 沿用页面里已有的导入。

把下面的方法放到页面组件中，替换现有的 `initBeauty()`。SDK 的异步接口会将 Native 加载任务提交到内部 GL 线程。

```ts
private async initBeauty(): Promise<boolean> {
  const renderService = RenderKitService.sharedInstance();

  try {
    renderService.initRenderKit();

    if (!(await renderService.initAIKit())) {
      console.error('[initBeauty] 人脸 AI 模型加载失败');
      return false;
    }
    if (!(await renderService.loadBeauty())) {
      console.error('[initBeauty] 美颜道具加载失败');
      return false;
    }

    const beautyData = BeautyDataService.sharedInstance();
    beautyData.skinViewModel.setAllSkinValues();
    beautyData.shapeViewModel.setAllShapeValues();
    beautyData.filterViewModel.setCurrentFilter();
    return true;
  } catch (error) {
    console.error(`[initBeauty] 初始化异常 ${String(error)}`);
    return false;
  }
}
```

在页面原有的初始化入口调用 `await this.initBeauty()`。如果同一个入口还负责启动依赖美颜的渲染，先检查返回值，再执行原来的启动逻辑。

```ts
const beautyReady = await this.initBeauty();
if (!beautyReady) {
  return;
}
// 在这里执行工程原有的渲染启动逻辑。
```

调用入口也需要是 `async`。如果用户可以在加载期间退出页面，请在每次 `await` 返回后检查页面是否仍有效，再设置参数或启动渲染。销毁 SDK 后重新进入时，先等待 `FUNMRenderKit.destroy()` 完成，再初始化。

## 3. 重新构建并验证

1. 重新构建并安装应用，确认美颜预览能启动，美肤、美型和滤镜设置都生效。
2. 如果提示模型或道具加载失败，检查对应的 bundle 是否已打包、`rawfilePath` 是否与资源路径一致，并查看同一时间的 SDK 日志。
3. 如果新方法在编译时提示不存在，检查工程实际解析的 SDK 版本及来源。如果运行时仍报 `undefined is not callable`，请提供**改完后新包的完整堆栈**和实际使用的 SDK 包版本及来源，便于核对 ArkTS 与 Native 库是否匹配。

原报错里的 `initBeautyAsync → initAIKit → loadAIModeWithAIType → loadedAIType` 是旧同步调用链，出错位置在查询 Native 模型状态时。改造后，人脸模型加载应走 `loadAIModeWithAITypeAsync()`，美颜道具应走 `FUNMBeauty.createAsync()`。
