const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const studio = process.env.DEVECO_STUDIO_HOME || '/Applications/DevEco-Studio.app/Contents';
const ts = require(path.join(studio, 'tools/ohpm/node_modules/typescript'));
const root = path.resolve(__dirname, '..');
const raw = path.join(root, 'entry/src/main/resources/rawfile');
const ets = path.join(root, 'entry/src/main/ets');

function harness(saved = {}) {
  const files = new Map(Object.entries(saved));
  const events = [];
  const cache = new Map();
  let nextId = 1;
  class Item {
    constructor(source) {
      this.itemId = nextId++;
      this.loaded = true;
      this.binded = false;
      this.source = source;
      this.params = {};
    }
    setParamForName(name, value) { this.params[name] = value; }
    updateMakeupPackage() {}
    destroy() {
      events.push(['destroy', this.itemId]);
      this.loaded = false;
      this.itemId = -1;
    }
  }
  const kit = {
    beauty: new Item({}),
    refreshAutoRenderInput() {},
  };
  const sdk = {
    FUNMFileUtil: {
      fileDir: '/sandbox',
      isExist: (name) => files.has(name),
      readTextFormSandBox: (name) => files.get(name) ?? null,
      readTextFromRawfile: (name) => fs.readFileSync(path.join(raw, name), 'utf8'),
      writeFileToSandBox: (name, value) => files.set(name, value),
      clearSandBoxFile: (name) => files.delete(name),
    },
    FUNMRenderKit: { sharedInstance: () => kit },
    FUNMItem: Item,
    FUNMMakeup: Item,
    FUNMColor: class Color {
      constructor(r, g, b, a) { Object.assign(this, { r, g, b, a }); }
    },
    FUNMMakeupLipType: {},
    FULogger: { error() {} },
  };
  const native = {
    fuBindItems: (parent, children) => events.push(['bind', parent, children[0]]),
    fuUnbindItems: (parent, children) => events.push(['unbind', parent, children[0]]),
  };
  // Only non-UI ArkTS modules are loaded; SDK and native calls stay in memory.
  function load(name) {
    const filename = path.join(ets, `${name}.ets`);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
      fileName: filename.replace(/\.ets$/, '.ts'),
    }).outputText;
    const localRequire = (id) => {
      if (id === '@faceunity/renderkit_nama') return sdk;
      if (id === 'libfunama_napi.so') return { default: native };
      const resolved = path.resolve(path.dirname(filename), id);
      return load(path.relative(ets, resolved));
    };
    new Function('module', 'exports', 'require', '$rawfile', code)(
      module, module.exports, localRequire, (name) => name
    );
    return module.exports;
  }
  return { load, kit, Item, events };
}

function selectEditableMakeup(controller) {
  const preset = controller.makeUpViewModel.dataArray.find((m) =>
    m.isAllowedEdit && !m.isCombined && m.icon !== 'makeup_noitem');
  controller.makeUpViewModel.selectMakeup_model = preset;
  controller.subMakeupViewModel.setUnCombinedAllowEditMakeupAllSubMakeUpToDefault();
  controller.set_unCombined_makeUpValue_withTemplateValue();
  controller.onMakeupSelectDidChange();
  return preset;
}

function selectSubMakeup(controller, type, index) {
  const group = controller.subMakeupViewModel.labelArray[type];
  controller.subMakeupViewModel.selectLabel_model = group;
  group.u_sgArr_select_index = index;
  group.u_sgArr_select_model = group.sgArr[index];
  controller.onSubMakeupSelectDidChange();
  return group;
}

test('shape migration preserves values while exposing new shapes and enforcing one face style', () => {
  const h = harness({
    '/sandbox/beauty/v9.1.0/beauty_shape.json': JSON.stringify([
      { type: 0, name: 'old', currentValue: 0.6 },
      { type: 9, currentValue: 0.2 },
      { type: 34, currentValue: 0.8 },
    ]),
  });
  const { BeautyShapeViewModel } = h.load('viewModels/beauty/BeautyShapeViewModel');
  const { FUBeautyShape, isFaceThinning } = h.load('constants/Constants');
  const model = new BeautyShapeViewModel();
  assert.equal(model.dataArray.length, 37);
  assert.equal(model.dataArray.find((s) => s.type === 9).currentValue, 0.2);
  assert.equal(model.dataArray[0].name, '\u81ea\u7136');
  assert.equal(model.dataArray.find((s) => s.type === 34).currentValue, 0);
  for (const type of [FUBeautyShape.CheekLong, FUBeautyShape.CheekCircle, FUBeautyShape.CheekOval]) {
    const shape = model.dataArray.find((s) => s.type === type);
    model.setShapeValue(shape, 0.7);
    assert.deepEqual(model.dataArray.filter((s) => isFaceThinning(s.type) && s.currentValue > 0), [shape]);
    assert.equal(h.kit.beauty.cheekThinning, 0);
  }
  assert.equal(h.kit.beauty.params.cheek_oval, 0.7);
  model.recoverAllShapeValuesToDefault();
  assert.ok(model.dataArray.every((s) => s.currentValue === s.defaultValue));
  assert.equal(h.kit.beauty.params.intensity_lip_pout, 0);
});

test('current filter settings retain selection by name, including origin and reordered filters', () => {
  for (const [index, expected] of [[0, 'origin'], [1, 'rouguanglengzi'], [2, 'ziran1'], [3, 'hanxiqingyang']]) {
    const h = harness({
      '/sandbox/beauty/v9.1.0/beauty_filter.json': JSON.stringify([
        { filterName: 'origin', filterLevel: 0.4 },
        { filterName: 'rouguanglengzi', filterLevel: 0.8 },
        { filterName: 'ziran1', filterLevel: 0.6 },
        { filterName: 'hanxiqingyang', filterLevel: 0.7 },
      ]),
      '/sandbox/beauty/v9.2.0/beauty_filter_selectedIndex.json': String(index),
    });
    const { BeautyFilterViewModel } = h.load('viewModels/beauty/BeautyFilterViewModel');
    const model = new BeautyFilterViewModel();
    assert.equal(model.dataArray.length, 73);
    assert.equal(model.currentModel.filterName, expected);
    assert.equal(model.dataArray.find((f) => f.filterName === 'rouguanglengzi').filterLevel, 0.8);
    assert.equal(model.dataArray.find((f) => f.filterName === 'hanxiqingyang').filterLevel, 0.7);
    model.saveFilterDataPersistently();
    assert.equal(new BeautyFilterViewModel().currentModel.filterName, expected);
  }
  const h = harness();
  const { BeautyFilterViewModel } = h.load('viewModels/beauty/BeautyFilterViewModel');
  const model = new BeautyFilterViewModel();
  assert.deepEqual(model.dataArray.slice(0, 2).map((f) => f.filterName), ['origin', 'hanxiqingyang']);
  assert.equal(model.currentModel.filterName, 'hanxiqingyang');
  assert.equal(model.currentModel.filterLevel, 0.4);
  model.setCurrentFilter();
  assert.equal(h.kit.beauty.filterName, 'hanxiqingyang');
  assert.equal(h.kit.beauty.filterLevel, 0.4);
  const legacyIndex = model.dataArray.findIndex((f) => f.filterName === 'rouguanglengzi');
  model.setFilterValue(model.dataArray[legacyIndex], 0.6, legacyIndex);
  assert.equal(h.kit.beauty.filterName, 'roguanglengzi');
});

test('legacy filter settings migrate once to Hanxi at 40 without losing other strengths', () => {
  for (const [oldIndex, nextName, nextLevel] of [
    [0, 'origin', 0.4],
    [1, 'rouguanglengzi', 0.6],
    [2, 'fushi_cc', 0.7],
    [3, 'hanxiqingyang', 0.8],
  ]) {
    const h = harness({
      '/sandbox/beauty/v9.1.0/beauty_filter.json': JSON.stringify([
        { filterName: 'origin', filterLevel: 0.4 },
        { filterName: 'rouguanglengzi', filterLevel: 0.8 },
        { filterName: 'fushi_cc', filterLevel: 0.9 },
        { filterName: 'hanxiqingyang', filterLevel: 1 },
      ]),
      '/sandbox/beauty/beauty_filter_selectedIndex.json': String(oldIndex),
    });
    const { BeautyFilterViewModel } = h.load('viewModels/beauty/BeautyFilterViewModel');
    const model = new BeautyFilterViewModel();
    assert.equal(model.selectedIndex, 1);
    assert.equal(model.currentModel.filterName, 'hanxiqingyang');
    assert.equal(model.currentModel.filterLevel, 0.4);
    assert.equal(model.dataArray.find((f) => f.filterName === 'rouguanglengzi').filterLevel, 0.8);
    assert.equal(model.dataArray.find((f) => f.filterName === 'fushi_cc').filterLevel, 0.9);
    model.setCurrentFilter();
    assert.equal(h.kit.beauty.filterName, 'hanxiqingyang');
    assert.equal(h.kit.beauty.filterLevel, 0.4);
    model.saveFilterDataPersistently();
    assert.equal(new BeautyFilterViewModel().currentModel.filterLevel, 0.4);

    const nextIndex = model.dataArray.findIndex((f) => f.filterName === nextName);
    model.setFilterValue(model.dataArray[nextIndex], nextLevel, nextIndex);
    model.saveFilterDataPersistently();
    const restored = new BeautyFilterViewModel();
    assert.equal(restored.currentModel.filterName, nextName);
    assert.equal(restored.currentModel.filterLevel, nextLevel);
  }
});

test('Harmony disables lip pout on restore, direct changes, reset and re-entry', () => {
  const h = harness({
    '/sandbox/beauty/v9.1.0/beauty_shape.json': JSON.stringify([
      { type: 33, currentValue: 0.8 },
    ]),
  });
  const { BeautyShapeViewModel } = h.load('viewModels/beauty/BeautyShapeViewModel');
  const { FUBeautyShape } = h.load('constants/Constants');
  const model = new BeautyShapeViewModel();
  const lipPout = model.dataArray.find((s) => s.type === FUBeautyShape.LipPout);
  assert.equal(lipPout.currentValue, 0);
  model.setAllShapeValues();
  assert.equal(h.kit.beauty.params.intensity_lip_pout, 0);
  model.setShapeValue(lipPout, 0.9);
  assert.equal(lipPout.currentValue, 0);
  assert.equal(h.kit.beauty.params.intensity_lip_pout, 0);
  model.recoverAllShapeValuesToDefault();
  assert.equal(lipPout.currentValue, 0);
  assert.equal(h.kit.beauty.params.intensity_lip_pout, 0);
  model.saveShapeDataPersistently();
  const restored = new BeautyShapeViewModel();
  assert.equal(restored.dataArray.find((s) => s.type === FUBeautyShape.LipPout).currentValue, 0);
});

test('segmentation includes background blur with a bundle and thumbnail for every preset', () => {
  const items = JSON.parse(fs.readFileSync(path.join(raw, 'segmentation/segmentation.json'), 'utf8'));
  assert.deepEqual(items.slice(0, 3).map((item) => item.name), ['reset_item', 'add_item', 'background_blur']);
  assert.equal(new Set(items.map((item) => item.name)).size, items.length);
  for (const item of items) {
    assert.ok(fs.statSync(path.join(raw, `segmentation/images/${item.name}.png`)).size > 0);
    if (item.name !== 'reset_item' && item.name !== 'add_item') {
      assert.ok(fs.statSync(path.join(raw, `segmentation/bundles/${item.name}.bundle`)).size > 0);
    }
  }
});

test('Harmony keeps anti-acne and facial plump disabled even with saved nonzero values', () => {
  const savedSkin = JSON.parse(fs.readFileSync(path.join(raw, 'beauty/beauty_skin.json')));
  for (const skin of savedSkin) {
    if (skin.type === 9 || skin.type === 12) skin.currentValue = 1;
  }
  const h = harness({
    '/sandbox/beauty/v9.1.0/beauty_skin.json': JSON.stringify(savedSkin),
  });
  const { BeautySkinViewModel } = h.load('viewModels/beauty/BeautySkinViewModel');
  const { FUBeautySkin } = h.load('constants/Constants');
  const model = new BeautySkinViewModel();
  for (const skin of model.dataArray) {
    if (skin.type === FUBeautySkin.AntiAcneSpot || skin.type === FUBeautySkin.FacialPlump) {
      assert.equal(skin.currentValue, 0);
    }
  }
  model.setAllSkinValues();
  assert.equal(h.kit.beauty.antiAcneSpot, 0);
  assert.equal(h.kit.beauty.params.facial_plump, 0);
});

test('all makeup types resolve to existing bundles and icons after inserting double eyelid', () => {
  const h = harness();
  const { SubMakeupViewModel, SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
  const model = new SubMakeupViewModel();
  assert.equal(SubMakeupType.DoubleEyelid, 5);
  assert.equal(SubMakeupType.Wocan, 8);
  assert.equal(SubMakeupType.Pupil, 11);
  for (const [index, group] of model.labelArray.entries()) {
    for (const item of group.sgArr) {
      assert.equal(item.type, index);
      if (item.bundleName) {
        assert.ok(fs.existsSync(path.join(raw, SubMakeupViewModel.getSubMakeupBundlePathWithModel(item))));
      }
      if (item.icon && (item.type !== SubMakeupType.Foundation || !item.bundleName)) {
        assert.ok(fs.existsSync(path.join(raw, `makeup/subItems/${item.icon}@2x.png`)));
      }
    }
  }
});

test('double eyelid and wocan bind independently and unbind before the main makeup is destroyed', () => {
  const h = harness();
  const { MakeUpViewModelController } = h.load('viewModels/makeup/MakeUpViewModelController');
  const { SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
  const controller = new MakeUpViewModelController();
  const select = (type, index) => {
    const group = controller.subMakeupViewModel.labelArray[type];
    controller.subMakeupViewModel.selectLabel_model = group;
    group.u_sgArr_select_model = group.sgArr[index];
    controller.onSubMakeupSelectDidChange();
  };
  select(SubMakeupType.DoubleEyelid, 1);
  const makeup = h.kit.makeup;
  const first = h.events.find((e) => e[0] === 'bind')[2];
  select(SubMakeupType.Wocan, 1);
  const wocan = h.events.at(-1)[2];
  assert.equal(makeup.params.makeup_intensity_double_eyelid, 1);
  assert.equal(makeup.params.makeup_intensity_wocan, 1);
  assert.equal(controller.subMakeupViewModel.needShowColorPicker(), false);
  const doubleGroup = controller.subMakeupViewModel.labelArray[SubMakeupType.DoubleEyelid];
  controller.subMakeupViewModel.selectLabel_model = doubleGroup;
  doubleGroup.u_sgArr_select_model.value = 0.3;
  controller.onSubMakeupSliderValueDidChange();
  assert.equal(makeup.params.makeup_intensity_double_eyelid, 0.3);
  assert.equal(makeup.params.makeup_intensity_wocan, 1);
  select(SubMakeupType.DoubleEyelid, 2);
  assert.ok(h.events.some((e) => e[0] === 'unbind' && e[2] === first));
  assert.ok(h.events.some((e) => e[0] === 'destroy' && e[1] === first));
  select(SubMakeupType.DoubleEyelid, 0);
  assert.equal(makeup.params.makeup_intensity_double_eyelid, 0);
  assert.ok(!h.events.some((e) => e[0] === 'unbind' && e[2] === wocan));
  select(SubMakeupType.DoubleEyelid, 3);
  const doubleEyelid = h.events.at(-1)[2];
  controller.makeUpViewModel.selectMakeup_model = controller.makeUpViewModel.dataArray[0];
  const mainId = makeup.itemId;
  controller.onMakeupSelectDidChange();
  const mainDestroy = h.events.findIndex((e) => e[0] === 'destroy' && e[1] === mainId);
  for (const id of [wocan, doubleEyelid]) {
    const unbind = h.events.findIndex((e) => e[0] === 'unbind' && e[2] === id);
    assert.ok(unbind >= 0 && unbind < mainDestroy);
  }
  assert.equal(h.kit.makeup, undefined);
  controller.clearCustomMakeupItems();
});

test('custom double eyelid survives parent slider callbacks until a preset is selected again', () => {
  const h = harness();
  const { MakeUpViewModelController } = h.load('viewModels/makeup/MakeUpViewModelController');
  const { SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
  const controller = MakeUpViewModelController.sharedInstance();
  const preset = selectEditableMakeup(controller);
  controller.beginCustomMakeupEditing();
  const group = selectSubMakeup(controller, SubMakeupType.DoubleEyelid, 1);
  group.u_sgArr_select_model.value = 0.6;
  controller.onSubMakeupSliderValueDidChange();
  assert.equal(controller.finishCustomMakeupEditing(), true);
  assert.equal(controller.isCustomMakeup, true);
  preset.value = 0.5;
  controller.onMakeupSliderValueDidChange();
  assert.equal(group.u_sgArr_select_model.value, 0.6);
  assert.equal(h.kit.makeup.params.makeup_intensity_double_eyelid, 0.6);
  controller.beginCustomMakeupEditing();
  assert.equal(controller.finishCustomMakeupEditing(), true);
  selectEditableMakeup(controller);
  assert.equal(controller.isCustomMakeup, false);
  assert.equal(h.kit.makeup.params.makeup_intensity_double_eyelid, 0);
  preset.value = 0.4;
  controller.onMakeupSliderValueDidChange();
  assert.equal(h.kit.makeup.intensityFoundation, Number((preset.foundationModel.value * 0.4).toFixed(2)));
});

test('unchanged or reverted custom edits preserve the selected preset or reset item', () => {
  const h = harness();
  const { MakeUpViewModelController } = h.load('viewModels/makeup/MakeUpViewModelController');
  const { SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
  const controller = MakeUpViewModelController.sharedInstance();
  selectEditableMakeup(controller);
  controller.beginCustomMakeupEditing();
  assert.equal(controller.finishCustomMakeupEditing(), false);
  controller.beginCustomMakeupEditing();
  const lip = controller.subMakeupViewModel.labelArray[SubMakeupType.Lip].u_sgArr_select_model;
  const originalValue = lip.value;
  lip.value = 0.2;
  lip.value = originalValue;
  assert.equal(controller.finishCustomMakeupEditing(), false);
  controller.subMakeupViewModel.setUnCombinedAllowEditMakeupAllSubMakeUpToDefault();
  controller.makeUpViewModel.selectMakeup_model = controller.makeUpViewModel.dataArray[0];
  controller.onMakeupSelectDidChange();
  controller.beginCustomMakeupEditing();
  selectSubMakeup(controller, SubMakeupType.DoubleEyelid, 1);
  selectSubMakeup(controller, SubMakeupType.DoubleEyelid, 0);
  assert.equal(controller.finishCustomMakeupEditing(), false);
});

test('custom strength, color and removal changes are detected on editable presets', () => {
  for (const change of ['strength', 'color', 'removal']) {
    const h = harness();
    const { MakeUpViewModelController } = h.load('viewModels/makeup/MakeUpViewModelController');
    const { SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
    const controller = MakeUpViewModelController.sharedInstance();
    selectEditableMakeup(controller);
    controller.beginCustomMakeupEditing();
    const lipGroup = controller.subMakeupViewModel.labelArray[SubMakeupType.Lip];
    controller.subMakeupViewModel.selectLabel_model = lipGroup;
    if (change === 'strength') {
      lipGroup.u_sgArr_select_model.value = 0.2;
      controller.onSubMakeupSliderValueDidChange();
    } else if (change === 'color') {
      lipGroup.u_sgArr_select_model.u_selectColor_index = 1;
      controller.onSubMakeupColorPickerValueDidChange();
    } else {
      selectSubMakeup(controller, SubMakeupType.Lip, 0);
    }
    assert.equal(controller.finishCustomMakeupEditing(), true, change);
  }
});

test('recreated page and component controllers share ownership and clean up both custom items', () => {
  const h = harness();
  const controllerModule = h.load('viewModels/makeup/MakeUpViewModelController');
  const { MakeUpViewModelController } = controllerModule;
  const { SubMakeupType } = h.load('viewModels/makeup/SubMakeupViewModel');
  assert.equal(Object.hasOwn(controllerModule, 'MakeUpVCInstance'), false);
  let previousController;
  for (let visit = 0; visit < 3; visit++) {
    const pageController = MakeUpViewModelController.sharedInstance();
    const componentController = MakeUpViewModelController.sharedInstance();
    assert.equal(componentController, pageController);
    assert.notEqual(pageController, previousController);
    let itemCallbacks = 0;
    pageController.onSubMakeupItemDelegateAction = () => itemCallbacks++;
    const start = h.events.length;
    selectSubMakeup(componentController, SubMakeupType.DoubleEyelid, 1);
    selectSubMakeup(componentController, SubMakeupType.Wocan, 1);
    componentController.onSubMakeupItemDelegateAction();
    assert.equal(itemCallbacks, 1);
    const children = h.events.slice(start).filter((e) => e[0] === 'bind').map((e) => e[2]);
    assert.equal(children.length, 2);
    const main = h.kit.makeup;
    const mainId = main.itemId;
    pageController.clearCustomMakeupItems();
    main.destroy();
    h.kit.makeup = undefined;
    MakeUpViewModelController.destroy();
    const events = h.events.slice(start);
    const mainDestroy = events.findIndex((e) => e[0] === 'destroy' && e[1] === mainId);
    for (const id of children) {
      const unbind = events.findIndex((e) => e[0] === 'unbind' && e[2] === id);
      const destroy = events.findIndex((e) => e[0] === 'destroy' && e[1] === id);
      assert.ok(unbind >= 0 && destroy > unbind && destroy < mainDestroy);
      assert.equal(events.filter((e) => e[0] === 'destroy' && e[1] === id).length, 1);
    }
    previousController = pageController;
  }
});
