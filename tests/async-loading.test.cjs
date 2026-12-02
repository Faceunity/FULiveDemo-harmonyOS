const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require(path.join(process.env.DEVECO_STUDIO_HOME || '/Applications/DevEco-Studio.app/Contents',
  'tools/ohpm/node_modules/typescript'));

const sdkRoot = path.resolve(__dirname, '../../NAMA/renderKit/src/main/ets');
const bundlePath = { rawfilePath: 'test.bundle' };
const tick = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function harness() {
  const events = [];
  const loadedModels = new Set();
  let nextHandle = 1;
  const controls = {
    read: undefined,
    create: undefined,
    loadAI: undefined,
    releaseAI: undefined,
    releaseResult: 1,
    destroySdk: undefined,
  };
  const queuedReleases = new Map();
  const gl = {
    fuCreateItemFromPackageSync() {
      events.push(['item-sync']);
      return nextHandle++;
    },
    async fuCreateItemFromPackage() {
      events.push(['item-async']);
      if (controls.create) return controls.create.promise;
      return nextHandle++;
    },
    async fuDestroyItem(handle) { events.push(['destroy-item', handle]); },
    fuLoadAIModelFromPackageSync(_data, _size, type) {
      events.push(['ai-sync', type]);
      loadedModels.add(type);
      return 1;
    },
    async fuLoadAIModelFromPackage(_data, _size, type) {
      events.push(['ai-async', type]);
      const result = controls.loadAI ? await controls.loadAI.promise : 1;
      if (result === 1) loadedModels.add(type);
      return result;
    },
    fuReleaseAIModel(type) {
      events.push(['release-ai', type]);
      if (controls.releaseAI) {
        const completion = deferred();
        const finish = () => {
          if (queuedReleases.get(type) !== finish) return;
          queuedReleases.delete(type);
          if (controls.releaseResult === 1) loadedModels.delete(type);
          completion.resolve(controls.releaseResult);
        };
        queuedReleases.set(type, finish);
        controls.releaseAI.promise.then(finish);
        return completion.promise;
      }
      if (controls.releaseResult === 1) loadedModels.delete(type);
      return Promise.resolve(controls.releaseResult);
    },
    fuReleaseAIModelSync(type) {
      events.push(['release-ai-sync', type]);
      queuedReleases.get(type)?.();
      loadedModels.delete(type);
      return 1;
    },
    InitGLContextSync() {},
    fuReleaseGLResource() {},
    async DestroyGLContext() {},
    fuDestroyAllItemsSync() {},
    async fuNamaLibDestroy() {
      events.push(['destroy-sdk']);
      await controls.destroySdk?.promise;
      loadedModels.clear();
    },
  };
  const native = {
    FUAITYPE: { FUAITYPE_HUMAN_PROCESSOR: 2 },
    FUAIHUMANSEGMODE: { FUAIHUMAN_SEG_CPU_COMMON: 0 },
    fuGetGLThread: () => gl,
    fuSetFileDirectory() {},
    fuSetup() {},
    fuIsAIModelLoaded: type => Number(loadedModels.has(type)),
    fuSetMaxFaces() {},
    fuSetHumanSegMode: mode => events.push(['mode', mode]),
    fuItemSetParamd(handle, name, value) {
      events.push(['param', handle, name, value]);
      return 1;
    },
  };
  const fileUtil = {
    readBufferFromRawfile: () => new Uint8Array(8),
    readBufferFromRawfileAsync: async () => controls.read ? controls.read.promise : new Uint8Array(8),
  };
  const cache = new Map();
  const getContext = () => ({ getApplicationContext: () => ({ filesDir: '/tmp' }) });
  function load(name) {
    const filename = path.join(sdkRoot, name + '.ets');
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
      fileName: filename.replace(/\.ets$/, '.ts'),
    }).outputText;
    new Function('module', 'exports', 'require', 'getContext', code)(module, module.exports, id => {
      if (id === 'libfunama_napi.so') return { default: native, ...native };
      if (id.endsWith('/FUNMLoggerUtil')) return { default: { info() {}, error() {} } };
      if (id.endsWith('/FUNMFileUtil')) return { default: fileUtil };
      if (id === '@kit.SensorServiceKit') return {};
      if (id === './autoRender/FUNMAutoRenderManager') {
        return { FUNMAutoRenderManager: class { async destroy() {} } };
      }
      return load(path.relative(sdkRoot, path.resolve(path.dirname(filename), id)));
    }, getContext);
    return module.exports;
  }
  const { FUNMAsyncLoad } = load('ioModel/FUNMAsyncLoad');
  FUNMAsyncLoad.start();
  return { load, events, controls, loadedModels, lifecycle: FUNMAsyncLoad };
}

test('legacy beauty and makeup constructors return usable handles synchronously', () => {
  const h = harness();
  const { FUNMBeauty } = h.load('item/beauty/FUNMBeauty');
  const { FUNMMakeup } = h.load('item/makeup/FUNMMakeup');
  const beauty = new FUNMBeauty(bundlePath);
  assert.equal(beauty.loaded, true);
  beauty.blurLevel = 3;
  assert.ok(h.events.some(e => e[0] === 'param' && e[1] === beauty.itemId && e[2] === 'blur_level'));
  const makeup = new FUNMMakeup(bundlePath);
  assert.ok(h.events.some(e => e[0] === 'param' && e[1] === makeup.itemId && e[2] === 'is_makeup_on'));
  assert.equal(h.events.filter(e => e[0] === 'item-sync').length, 2);
  assert.equal(h.events.some(e => e[0] === 'item-async'), false);
});

test('async item factory waits for Native handle and initializes makeup defaults', async () => {
  const h = harness();
  const { FUNMMakeup } = h.load('item/makeup/FUNMMakeup');
  h.controls.create = deferred();
  let finished = false;
  const task = FUNMMakeup.createAsync(bundlePath).then(item => { finished = true; return item; });
  await tick();
  assert.equal(finished, false);
  assert.equal(h.events.some(e => e[0] === 'param'), false);
  h.controls.create.resolve(42);
  const item = await task;
  assert.ok(item instanceof FUNMMakeup);
  assert.equal(item.itemId, 42);
  assert.ok(h.events.some(e => e[0] === 'param' && e[1] === 42 && e[2] === 'is_makeup_on'));
  assert.equal(h.events.some(e => e[0] === 'item-sync'), false);
});

test('sync AI API retains void result and async AI loads share the same pending request', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  assert.equal(FUNMAIKit.loadAIModeWithAIType(1, bundlePath), undefined);
  assert.equal(h.loadedModels.has(1), true);
  h.controls.loadAI = deferred();
  const a = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2);
  const b = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2);
  assert.equal(a, b);
  await tick();
  assert.equal(h.loadedModels.has(2), false);
  assert.deepEqual(h.events.slice(-2), [['mode', 2], ['ai-async', 2]]);
  h.controls.loadAI.resolve(1);
  assert.equal(await a, true);
  assert.equal(await b, true);
  FUNMAIKit.unloadAllAIMode();
  assert.deepEqual(h.events.filter(e => e[0] === 'release-ai'), [['release-ai', 1], ['release-ai', 2]]);
});

test('cancelled asynchronous read never submits a Native AI load', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  h.controls.read = deferred();
  const task = FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath);
  FUNMAIKit.unloadAIModeForAIType(1);
  h.controls.read.resolve(new Uint8Array(8));
  assert.equal(await task, false);
  assert.equal(h.events.some(e => e[0] === 'ai-async'), false);
});

test('sync reload after cancelling an in-flight asynchronous model waits for queued release', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  h.controls.loadAI = deferred();
  h.controls.releaseAI = deferred();
  const task = FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath);
  await tick();
  FUNMAIKit.unloadAIModeForAIType(1);
  h.controls.loadAI.resolve(1);
  assert.equal(await task, false);
  assert.equal(h.loadedModels.has(1), true);
  FUNMAIKit.loadAIModeWithAIType(1, bundlePath);
  h.controls.releaseAI.resolve();
  await tick();
  assert.equal(h.loadedModels.has(1), true);
  assert.ok(h.events.some(e => e[0] === 'ai-sync'));
});

test('async reload waits for queued release without blocking the caller', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  assert.equal(await FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath), true);
  h.controls.releaseAI = deferred();
  FUNMAIKit.unloadAIModeForAIType(1);
  const reload = FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath);
  await tick();
  assert.equal(h.events.filter(e => e[0] === 'ai-async').length, 1);
  h.controls.releaseAI.resolve();
  assert.equal(await reload, true);
  assert.equal(h.loadedModels.has(1), true);
});

test('different human segmentation modes require unloading before switching', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  h.controls.loadAI = deferred();
  const common = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1);
  const meeting = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2);
  h.controls.loadAI.resolve(1);
  assert.equal(await common, true);
  assert.equal(await meeting, false);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), false);
  FUNMAIKit.unloadAIHumanModelIfNeeded();
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'mode'), [['mode', 1], ['mode', 2]]);
});

test('the default human segmentation mode is shared by generic and explicit loads', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  FUNMAIKit.loadAIModeWithAIType(2, bundlePath);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 0), true);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), false);

  FUNMAIKit.unloadAIHumanModelIfNeeded();
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  FUNMAIKit.unloadAIHumanModelIfNeeded();
  const generic = FUNMAIKit.loadAIModeWithAITypeAsync(2, bundlePath);
  assert.equal(FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 0), generic);
  assert.equal(await generic, true);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 0), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'mode'), [['mode', 0], ['mode', 1], ['mode', 0]]);
});

test('failed model release preserves the loaded mode and can be retried by unloadAll', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  h.controls.releaseResult = 0;
  FUNMAIKit.unloadAIHumanModelIfNeeded();
  const reload = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2);
  assert.equal(await reload, false);
  assert.equal(h.loadedModels.has(2), true);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), false);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'mode'), [['mode', 1]]);
  h.controls.releaseResult = 1;
  FUNMAIKit.unloadAllAIMode();
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'release-ai'), [['release-ai', 2], ['release-ai', 2]]);
});

test('failed release after AI kit destroy preserves model state across singleton recreation', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  const kit = FUNMAIKit.shareKit();
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  h.controls.releaseResult = 0;
  assert.equal(FUNMAIKit.destroy(), undefined);
  assert.notEqual(FUNMAIKit.shareKit(), kit);
  await tick();

  assert.equal(h.loadedModels.has(2), true);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), false);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'mode'), [['mode', 1]]);
  h.controls.releaseResult = 1;
  FUNMAIKit.unloadAllAIMode();
  await tick();
  assert.equal(h.loadedModels.has(2), false);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), true);
});

test('failed release of a cancelled native load leaves the model available for cleanup', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  h.controls.loadAI = deferred();
  h.controls.releaseAI = deferred();
  h.controls.releaseResult = 0;
  const load = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1);
  await tick();
  FUNMAIKit.unloadAIHumanModelIfNeeded();
  h.controls.loadAI.resolve(1);
  assert.equal(await load, false);
  h.controls.releaseAI.resolve();
  await tick();
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), false);
  h.controls.releaseAI = undefined;
  h.controls.releaseResult = 1;
  FUNMAIKit.unloadAllAIMode();
  assert.equal(h.loadedModels.has(2), false);
});

test('human segmentation mode is set after an earlier asynchronous AI load completes', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  const faceLoad = deferred();
  h.controls.loadAI = faceLoad;
  const face = FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath);
  await tick();
  h.controls.loadAI = undefined;
  const human = FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2);
  await tick();
  assert.equal(h.events.some(e => e[0] === 'mode'), false);
  faceLoad.resolve(1);
  assert.equal(await face, true);
  assert.equal(await human, true);
});

test('SDK teardown waits for an in-flight async item and releases its handle', async () => {
  const h = harness();
  const { FUNMItem } = h.load('item/FUNMItem');
  h.controls.create = deferred();
  const task = FUNMItem.createAsync(bundlePath);
  await tick();
  const stopping = h.lifecycle.stop();
  assert.equal(await FUNMItem.createAsync(bundlePath), undefined);
  h.controls.create.resolve(9);
  assert.equal(await task, undefined);
  await stopping;
  assert.ok(h.events.some(e => e[0] === 'destroy-item' && e[1] === 9));
});

test('SDK teardown waits for AI loading and prevents new asynchronous requests', async () => {
  const h = harness();
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  h.controls.loadAI = deferred();
  const task = FUNMAIKit.loadAIModeWithAITypeAsync(1, bundlePath);
  await tick();
  const stopping = h.lifecycle.stop();
  assert.equal(await FUNMAIKit.loadAIModeWithAITypeAsync(2, bundlePath), false);
  h.controls.loadAI.resolve(1);
  assert.equal(await task, false);
  await stopping;
  FUNMAIKit.unloadAllAIMode();
  assert.equal(h.loadedModels.size, 0);
});

test('RenderKit destroy waits for Native teardown and clears model state before reinitialization', async () => {
  const h = harness();
  const { FUNMRenderKit } = h.load('FUNMRenderKit');
  const { FUNMAIKit } = h.load('ai/FUNMAIKit');
  const config = { authData: new ArrayBuffer(1), authDataSize: 1 };
  FUNMRenderKit.setup(config);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 1), true);
  h.controls.releaseResult = 0;
  h.controls.destroySdk = deferred();
  let finished = false;
  const destroying = FUNMRenderKit.destroy().then(() => { finished = true; });
  await tick();
  assert.ok(h.events.some(e => e[0] === 'destroy-sdk'));
  assert.equal(finished, false);
  assert.equal(h.loadedModels.has(2), true);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), false);

  h.controls.destroySdk.resolve();
  await destroying;
  assert.equal(h.loadedModels.size, 0);
  FUNMRenderKit.setup(config);
  assert.equal(await FUNMAIKit.loadAIHumanModelWithDataPathAsync(bundlePath, 2), true);
  assert.deepEqual(h.events.filter(e => e[0] === 'mode'), [['mode', 1], ['mode', 2]]);
});
