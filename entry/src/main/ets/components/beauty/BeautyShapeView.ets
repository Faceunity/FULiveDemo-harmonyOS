import { FUNMNumberUtil } from '@faceunity/renderkit_nama';
import { promptAction } from '@kit.ArkUI';
import { FUBeautyShape, isFaceThinning, SELECTCOLOR } from '../../constants/Constants';
import { BeautyShapeModel } from '../../models/beauty/BeautyShapeModel';
import { BeautyDataService } from '../../service/BeautyDataService';
import { CustomDialogCancelOrConfirm } from '../common/CustomDialog';

@Component
export struct BeautyShapeView {
  private dialogController: CustomDialogController = new CustomDialogController({
    alignment: DialogAlignment.Center,
    width: '80%',
    height: '140vp',
    builder: CustomDialogCancelOrConfirm({
      title: '是否将所有参数恢复到\n默认值？',
      confirm: () => this.onAccept(),
    }),
  })
  private viewModel = BeautyDataService.sharedInstance().shapeViewModel;
  private scroller: Scroller = new Scroller();
  onFaceThinningNavigation: (showing: boolean) => void = () => {};
  @State private dataArray: BeautyShapeModel[] = this.viewModel.dataArray;
  @State private gridCurrentIndex: number = this.viewModel.selectedFaceThinningIndex;
  @State private showingFaceThinning: boolean = false;
  @State private defaultValueInMiddle: boolean = false;
  @State private sliderValue: number = this.dataArray[this.gridCurrentIndex].currentValue * 100;
  @State private sliderString: string = FUNMNumberUtil.formatNumber(this.sliderValue, 0, true);

  build() {
    Column() {
      Stack({ alignContent: Alignment.Center }) {
        if (this.defaultValueInMiddle) {
          Divider()
            .backgroundColor(Color.White)
            .width(2)
            .height(10)
        }
        Slider({
          value: this.sliderValue,
          min: this.defaultValueInMiddle ? -50 : 0,
          max: this.defaultValueInMiddle ? 50 : 100,
          step: 1,
          style: SliderStyle.OutSet,
          direction: Axis.Horizontal,
          reverse: false
        })
          .width(260)
          .constraintSize({ maxWidth: '80%' })
          .height(40)
          .trackThickness(1)
          .blockSize({ width: 13, height: 13 })
          .blockStyle({ type: SliderBlockType.SHAPE, shape: new Rect({ width: 13, height: 13 }) })
          .blockColor(SELECTCOLOR)
          .trackColor(Color.White)
          .selectedColor(this.defaultValueInMiddle ? Color.White : SELECTCOLOR)
          .showTips(true, this.sliderString)
          .onChange((value: number) => {
            this.sliderValue = value;
            this.sliderString = FUNMNumberUtil.formatNumber(value, 0, true);
            const model = this.dataArray[this.gridCurrentIndex];
            const shapeValue = this.defaultValueInMiddle ? (value + 50) / 100 : value / 100;
            this.viewModel.setShapeValue(model, shapeValue);
            this.dataArray = this.viewModel.dataArray.slice();
          })
      }

      Row() {
        if (this.showingFaceThinning) {
          Image($rawfile('makeup/others/makeup_return_nor@2x.png'))
            .width(40)
            .height(50)
            .margin({ left: 8, right: 2 })
            .accessibilityText('返回美型')
            .onClick(() => this.setShowingFaceThinning(false))
        } else {
          Image($r('app.media.recover_item'))
            .width(50)
            .height(50)
            .margin({ left: 16 })
            .onClick(() => this.dialogController.open())
          Divider()
            .vertical(true)
            .color(Color.Gray)
            .strokeWidth(1)
            .height(40)
            .margin({ left: 10 })
        }

        if (this.showingFaceThinning) {
          Grid(this.scroller) {
            this.shapeItems()
          }
          .rowsTemplate('1fr')
          .columnsTemplate('1fr 1fr 1fr 1fr')
          .margin({ left: 6 })
          .layoutWeight(1)
          .height(80)
        } else {
          // Only rowsTemplate keeps the main grid horizontally scrollable.
          Grid(this.scroller) {
            this.shapeItems()
          }
          .rowsTemplate('1fr')
          .margin({ left: 6 })
          .layoutWeight(1)
          .height(80)
        }
      }
      .margin({ top: 10 })
      .width('100%')
      .height(80)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#1F1D35')
  }

  @Builder
  private shapeItems() {
    ForEach(this.displayedShapes(), (model: BeautyShapeModel) => {
      GridItemBuilder({
        model: model,
        selected: this.isSelected(model),
        currentValue: this.displayValue(model),
        isFacePanel: this.showingFaceThinning,
        isCategory: !this.showingFaceThinning && model.type === FUBeautyShape.CheekThinning,
        onSelect: () => this.selectShape(model),
        onShowFaceThinning: () => this.setShowingFaceThinning(true)
      })
    }, (model: BeautyShapeModel): string => model.type.toString())
  }

  private displayedShapes(): BeautyShapeModel[] {
    return this.dataArray.filter((model: BeautyShapeModel) => this.showingFaceThinning ?
      isFaceThinning(model.type) : (!isFaceThinning(model.type) || model.type === FUBeautyShape.CheekThinning));
  }

  private isSelected(model: BeautyShapeModel): boolean {
    const selected = this.dataArray[this.gridCurrentIndex];
    if (!this.showingFaceThinning && model.type === FUBeautyShape.CheekThinning) {
      return isFaceThinning(selected.type);
    }
    return model.type === selected.type;
  }

  private displayValue(model: BeautyShapeModel): number {
    if (!this.showingFaceThinning && model.type === FUBeautyShape.CheekThinning) {
      return this.dataArray.filter((shape: BeautyShapeModel) => isFaceThinning(shape.type))
        .reduce((value: number, shape: BeautyShapeModel) => value + shape.currentValue, 0);
    }
    return model.currentValue;
  }

  private selectShape(model: BeautyShapeModel): void {
    if (model.type === FUBeautyShape.LipPout) {
      promptAction.showToast({
        message: `${model.name}功能当前设备性能暂不支持`,
        duration: 1500
      });
      return;
    }
    this.gridCurrentIndex = !this.showingFaceThinning && model.type === FUBeautyShape.CheekThinning ?
      this.viewModel.selectedFaceThinningIndex :
      this.dataArray.findIndex((shape: BeautyShapeModel) => shape.type === model.type);
    const selected = this.dataArray[this.gridCurrentIndex];
    if (isFaceThinning(selected.type)) {
      this.viewModel.selectedFaceThinningIndex = this.gridCurrentIndex;
    }
    this.updateSlider();
  }

  private setShowingFaceThinning(showing: boolean): void {
    this.gridCurrentIndex = this.viewModel.selectedFaceThinningIndex;
    this.showingFaceThinning = showing;
    this.onFaceThinningNavigation(showing);
    this.updateSlider();
    this.scroller.scrollTo({ xOffset: 0, yOffset: 0 });
  }

  private updateSlider(): void {
    const model = this.dataArray[this.gridCurrentIndex];
    this.defaultValueInMiddle = model.defaultValueInMiddle;
    this.sliderValue = model.currentValue * 100 - (this.defaultValueInMiddle ? 50 : 0);
    this.sliderString = FUNMNumberUtil.formatNumber(this.sliderValue, 0, true);
  }

  private onAccept(): void {
    this.viewModel.recoverAllShapeValuesToDefault();
    this.dataArray = this.viewModel.dataArray.slice();
    this.updateSlider();
  }
}

@Component
struct GridItemBuilder {
  model: BeautyShapeModel | undefined = undefined;
  @Prop selected: boolean = false;
  @Prop currentValue: number = 0;
  @Prop isCategory: boolean = false;
  @Prop isFacePanel: boolean = false;
  onSelect: () => void = () => {};
  onShowFaceThinning: () => void = () => {};

  build() {
    GridItem() {
      Column() {
        Image(this.getImageName())
          .width(50)
          .height(50)
          .opacity(this.isDisabled() ? 0.7 : 1)
          .onClick(() => this.onSelect())
        if (this.isCategory) {
          Row() {
            Text('瘦脸')
              .fontSize(14)
              .fontColor(this.selected ? SELECTCOLOR : Color.White)
            Image($rawfile('makeup/others/makeup_return_nor@2x.png'))
              .width(14)
              .height(14)
              .rotate({ angle: 180 })
          }
          .height(27)
          .onClick(() => this.onShowFaceThinning())
        } else {
          Text(this.model?.name)
            .fontColor(this.isDisabled() ? Color.Gray : (this.selected ? SELECTCOLOR : Color.White))
            .opacity(this.isDisabled() ? 0.7 : 1)
            .textAlign(TextAlign.Center)
            .fontSize(12)
            .lineHeight(13)
            .maxLines(2)
            .height(27)
            .width('100%')
            .onClick(() => this.onSelect())
        }
      }
      .width('100%')
    }
    .width(this.isFacePanel ? '100%' : 67)
    .height(80)
    .selected(!this.isDisabled() && this.selected)
  }

  private isDisabled(): boolean {
    return this.model?.type === FUBeautyShape.LipPout;
  }

  private getImageName(): Resource {
    const active = this.model?.defaultValueInMiddle ? this.currentValue !== 0.5 : this.currentValue !== 0;
    const state = this.isDisabled() ? 0 : (this.selected ? (active ? 3 : 2) : (active ? 1 : 0));
    const name = this.isCategory ? 'shoulian' : this.model?.imeName;
    return $r('app.media.' + name + '_' + state);
  }
}
