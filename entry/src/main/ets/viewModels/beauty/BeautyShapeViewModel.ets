import { FULogger, FUNMBeauty, FUNMFileUtil, FUNMRenderKit } from '@faceunity/renderkit_nama'
import { FUBeautyShape, isFaceThinning, modelValueType } from '../../constants/Constants';
import { BeautyShapeModel } from '../../models/beauty/BeautyShapeModel'

const TAG: string = '[BeautyShapeViewModel]';
const shapeJsonName = 'beauty/beauty_shape.json';
const sandboxJsonName = 'beauty/v9.1.0/beauty_shape.json';

export class BeautyShapeViewModel {
  dataArray: BeautyShapeModel[] = [];
  selectedFaceThinningIndex: number = 0;

  constructor() {
    const str = FUNMFileUtil.readTextFromRawfile(shapeJsonName);
    const sbPath = `${FUNMFileUtil.fileDir}/${sandboxJsonName}`;
    let localShapes: BeautyShapeModel[] = [];
    if (FUNMFileUtil.isExist(sbPath)) {
      const localStr = FUNMFileUtil.readTextFormSandBox(sbPath);
      if (localStr) {
        localShapes = JSON.parse(localStr);
      }
    }
    if (str) {
      const maps: Record<string, modelValueType>[] = JSON.parse(str);
      let hasActiveFace = false;
      for (const map of maps) {
        const model = new BeautyShapeModel(map);
        const localModel = localShapes.find((shape: BeautyShapeModel) => shape.type === model.type);
        if (localModel) {
          model.currentValue = localModel.currentValue;
        }
        if (model.type === FUBeautyShape.LipPout) {
          model.currentValue = 0;
        }
        if (isFaceThinning(model.type) && model.currentValue !== 0) {
          if (hasActiveFace) {
            model.currentValue = 0;
          } else {
            this.selectedFaceThinningIndex = this.dataArray.length;
            hasActiveFace = true;
          }
        }
        this.dataArray.push(model);
      }
    }
  }

  saveShapeDataPersistently() {
    const str = JSON.stringify(this.dataArray);
    FUNMFileUtil.writeFileToSandBox(`${FUNMFileUtil.fileDir}/${sandboxJsonName}`, str);
  }

  static deleteShapeDataPersistently() {
    FUNMFileUtil.clearSandBoxFile(`${FUNMFileUtil.fileDir}/${sandboxJsonName}`);
  } 

  /// 设置单项美型值
  /// @param value 当前选中单项的值
  setShapeValue(model: BeautyShapeModel, value: number) {
    if (isFaceThinning(model.type)) {
      this.selectedFaceThinningIndex = this.dataArray.findIndex((shape: BeautyShapeModel) => shape.type === model.type);
      for (const shape of this.dataArray) {
        if (shape.type !== model.type && isFaceThinning(shape.type)) {
          shape.currentValue = 0;
          this.setValue(0, shape.type);
        }
      }
    }
    model.currentValue = model.type === FUBeautyShape.LipPout ? 0 : value;
    this.setValue(model.currentValue, model.type);
  }

  /// 设置当前所有美型值
  setAllShapeValues() {
    for (const model of this.dataArray) {
      this.setValue(model.currentValue, model.type);
    }
  }

  /// 恢复所有美型值为默认
  recoverAllShapeValuesToDefault() {
    for (const model of this.dataArray) {
      model.currentValue = model.defaultValue;
      this.setValue(model.currentValue, model.type);
    }
  }

  private setValue(value: number, type: FUBeautyShape): void {
    const beauty = FUNMRenderKit.sharedInstance().beauty;
    if (beauty === undefined) {
      FULogger.error('The beauty of FUNMRenderKit is undefined');
      return;
    }

    switch (type) {
      case FUBeautyShape.CheekThinning:
        beauty.cheekThinning = value;
        break;
      case FUBeautyShape.CheekV:
        beauty.cheekV = value;
        break;
      case FUBeautyShape.CheekNarrow:
        beauty.cheekNarrow = value;
        break;
      case FUBeautyShape.CheekShort:
        beauty.cheekShort = value;
        break;
      case FUBeautyShape.CheekSmall:
        beauty.cheekSmall = value;
        break;
      case FUBeautyShape.Cheekbones:
        beauty.intensityCheekbones = value;
        break;
      case FUBeautyShape.LowerJaw:
        beauty.intensityLowerJaw = value;
        break;
      case FUBeautyShape.EyeEnlarging:
        beauty.eyeEnlarging = value;
        break;
      case FUBeautyShape.EyeCircle:
        beauty.intensityEyeCircle = value;
        break;
      case FUBeautyShape.EyePupil:
        // intensity_eye_pupil: 0.0-1.0，0.5 为默认
        beauty.setParamForName('intensity_eye_pupil', value);
        break;
      case FUBeautyShape.Chin:
        beauty.intensityChin = value;
        break;
      case FUBeautyShape.Forehead:
        beauty.intensityForehead = value;
        break;
      case FUBeautyShape.Nose:
        beauty.intensityNose = value;
        break;
      case FUBeautyShape.Mouth:
        beauty.intensityMouth = value;
        break;
      case FUBeautyShape.LipThick:
        beauty.intensityLipThick = value;
        break;
      case FUBeautyShape.EyeHeight:
        beauty.intensityEyeHeight = value;
        break;
      case FUBeautyShape.Canthus:
        beauty.intensityCanthus = value;
        break;
      case FUBeautyShape.EyeLid:
        beauty.intensityEyeLid = value;
        break;
      case FUBeautyShape.EyeSpace:
        beauty.intensityEyeSpace = value;
        break;
      case FUBeautyShape.EyeRotate:
        beauty.intensityEyeRotate = value;
        break;
      case FUBeautyShape.LongNose:
        beauty.intensityLongNose = value;
        break;
      case FUBeautyShape.Philtrum:
        beauty.intensityPhiltrum = value;
        break;
      case FUBeautyShape.Smile:
        beauty.intensitySmile = value;
        break;
      case FUBeautyShape.BrowHeight:
        beauty.intensityBrowHeight = value;
        break;
      case FUBeautyShape.BrowSpace:
        beauty.intensityBrowSpace = value;
        break;
      case FUBeautyShape.BrowThick:
        beauty.intensityBrowThick = value;
        break;
      case FUBeautyShape.CustomWarpFaceLift:
        beauty.setParamForName('custom_warp_face_lift', value);
        break;
      case FUBeautyShape.CustomWarpSmallHead:
        beauty.setParamForName('custom_warp_small_head', value);
        break;
      case FUBeautyShape.CustomWarpEyeOutter:
        beauty.setParamForName('custom_warp_eye_outter', value);
        break;
      case FUBeautyShape.CustomWarpMouthWidth:
        beauty.setParamForName('custom_warp_mouth_width', value);
        break;
      case FUBeautyShape.CustomWarpNoseAlar:
        beauty.setParamForName('custom_warp_nose_alar', value);
        break;
      case FUBeautyShape.CustomWarpNoseBridge:
        beauty.setParamForName('custom_warp_nose_bridge', value);
        break;
      case FUBeautyShape.CustomWarpNoseTip:
        beauty.setParamForName('custom_warp_nose_tip', value);
        break;
      case FUBeautyShape.LipPout:
        // 当前设备性能不支持，旧配置和批量下发也保持关闭。
        beauty.setParamForName('intensity_lip_pout', 0);
        break;
      case FUBeautyShape.CheekLong:
        beauty.cheekLong = value;
        break;
      case FUBeautyShape.CheekCircle:
        beauty.cheekCircle = value;
        break;
      case FUBeautyShape.CheekOval:
        beauty.setParamForName('cheek_oval', value);
        break;
    }
  }
}
