import { FULogger, FUNMFileUtil, FUNMRenderKit } from '@faceunity/renderkit_nama'
import { BeautyFilterModel, sdkFilterName } from '../../models/beauty/BeautyFilterModel'
import { modelValueType } from '../../constants/Constants';

const TAG: string = '[BeautyFilterViewModel]';
const filterJsonName = 'beauty/beauty_filter.json';
const sandboxJsonName = 'beauty/v9.1.0/beauty_filter.json';
// 单独迁移选中记录，使已有安装也应用新默认滤镜，保留其他滤镜强度。
const filterSelectedIndexJsonName = 'beauty/v9.2.0/beauty_filter_selectedIndex.json';

export class BeautyFilterViewModel {
  dataArray: BeautyFilterModel[] = [];
  currentModel: BeautyFilterModel | undefined = undefined;
  selectedIndex: number = 0;

  constructor() {
    const str = FUNMFileUtil.readTextFromRawfile(filterJsonName);
    const sbPath = `${FUNMFileUtil.fileDir}/${sandboxJsonName}`;
    let localFilters: BeautyFilterModel[] = [];
    if (FUNMFileUtil.isExist(sbPath)) {
      const localStr = FUNMFileUtil.readTextFormSandBox(sbPath);
      if (localStr) {
        localFilters = JSON.parse(localStr);
      }
    }
    if (str) {
      let maps: Record<string, modelValueType>[] = JSON.parse(str);
      for (const map of maps) {
        const model = new BeautyFilterModel(map);
        const localModel = localFilters.find((filter: BeautyFilterModel) => filter.filterName === model.filterName);
        if (localModel) {
          model.filterLevel = localModel.filterLevel;
        }
        this.dataArray.push(model);
      }
    }

    // 选中下标
    let selectedIndexStr: string | null = null;
    const filterSelectedIndexPath = `${FUNMFileUtil.fileDir}/${filterSelectedIndexJsonName}`;
    if (FUNMFileUtil.isExist(filterSelectedIndexPath)) {
      selectedIndexStr = FUNMFileUtil.readTextFormSandBox(filterSelectedIndexPath);
    }
    let selectedName = 'hanxiqingyang';
    let hasSavedSelection = false;
    if (selectedIndexStr !== null && selectedIndexStr.trim() !== '') {
      const localIndex = Number(selectedIndexStr);
      if (Number.isInteger(localIndex) && localIndex >= 0 && localIndex < localFilters.length) {
        selectedName = localFilters[localIndex].filterName;
        hasSavedSelection = true;
      }
    }
    this.selectedIndex = this.dataArray.findIndex((filter: BeautyFilterModel) => filter.filterName === selectedName);
    if (this.selectedIndex < 0) {
      this.selectedIndex = 0;
    }
    this.currentModel = this.dataArray[this.selectedIndex];
    if (this.currentModel && !hasSavedSelection) {
      this.currentModel.filterLevel = 0.4;
    }
  }

  saveFilterDataPersistently() {
    const str = JSON.stringify(this.dataArray);
    FUNMFileUtil.writeFileToSandBox(`${FUNMFileUtil.fileDir}/${sandboxJsonName}`, str);

    const selectedIndexStr = this.selectedIndex.toString();
    FUNMFileUtil.writeFileToSandBox(`${FUNMFileUtil.fileDir}/${filterSelectedIndexJsonName}`, selectedIndexStr);
  }

  static deleteFilterDataPersistently() {
    FUNMFileUtil.clearSandBoxFile(`${FUNMFileUtil.fileDir}/${sandboxJsonName}`);
    FUNMFileUtil.clearSandBoxFile(`${FUNMFileUtil.fileDir}/${filterSelectedIndexJsonName}`);
  } 

  /// 设置单项滤镜值
  /// @param value 当前选中单项的值
  setFilterValue(model: BeautyFilterModel, value: number, index: number) {
    this.selectedIndex = index;
    this.currentModel = model;
    model.filterLevel = value;
    this.setFilter(model.filterLevel, model.filterName);
  }

  /// 设置当前滤镜
  setCurrentFilter() {
    if (this.currentModel) {
      this.setFilter(this.currentModel.filterLevel, this.currentModel.filterName);
    } else {
      FULogger.error('currentModel is empty when BeautyFilterViewModel sets setCurrentFilter');
    }
  }

  private setFilter(level: number, filterName: string): void {
    const beauty = FUNMRenderKit.sharedInstance().beauty;
    if (beauty === undefined) {
      FULogger.error('The beauty of FUNMRenderKit is undefined');
      return;
    }

    beauty.filterName = sdkFilterName(filterName);
    beauty.filterLevel = level;
  }
}
