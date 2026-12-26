import {
  customSeriesDefaultOptions, type CustomData, type CustomSeriesOptions, type CustomSeriesPricePlotValues,
  type CustomSeriesWhitespaceData, type ICustomSeriesPaneRenderer, type ICustomSeriesPaneView,
  type PaneRendererCustomData, type PriceToCoordinateConverter, type Time,
} from "lightweight-charts";
import type { Palette } from "@/lib/theme";

/** One future trading day: the expected price and the likely range. `mark` is set on the days the model predicts. */
export type PredictionPoint = CustomData<Time> & { mid: number; low: number; high: number; mark?: boolean };

type Target = Parameters<ICustomSeriesPaneRenderer["draw"]>[0];

/** Draws the prediction: shaded likely range, dotted expected price, and a "Prediction" label after the last real price. */
export class PredictionSeries implements ICustomSeriesPaneView<Time, PredictionPoint, CustomSeriesOptions> {
  constructor(private palette: Palette) {}

  private data: PaneRendererCustomData<Time, PredictionPoint> | null = null;

  renderer(): ICustomSeriesPaneRenderer {
    return { draw: (target, priceToY) => this.draw(target, priceToY) };
  }

  private draw(target: Target, priceToY: PriceToCoordinateConverter) {
    const colours = this.palette;
    const bars = this.data?.bars ?? [];
    if (!bars.length) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const at = bars.map((b) => ({
        x: b.x, mark: b.originalData.mark,
        mid: priceToY(b.originalData.mid) ?? 0, low: priceToY(b.originalData.low) ?? 0, high: priceToY(b.originalData.high) ?? 0,
      }));
      const start = at[0].x;

      ctx.fillStyle = colours.predictFaint;
      ctx.fillRect(start, 0, mediaSize.width - start, mediaSize.height);

      ctx.beginPath();
      at.forEach((p, i) => (i ? ctx.lineTo(p.x, p.high) : ctx.moveTo(p.x, p.high)));
      [...at].reverse().forEach((p) => ctx.lineTo(p.x, p.low));
      ctx.closePath();
      ctx.fillStyle = colours.predictSoft;
      ctx.fill();

      ctx.strokeStyle = colours.muted;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(start, 0);
      ctx.lineTo(start, mediaSize.height);
      ctx.stroke();

      ctx.strokeStyle = colours.predict;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      at.forEach((p, i) => (i ? ctx.lineTo(p.x, p.mid) : ctx.moveTo(p.x, p.mid)));
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = colours.predict;
      at.filter((p) => p.mark).forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.mid, 3.5, 0, 2 * Math.PI);
        ctx.fill();
      });

      ctx.font = "600 13px " + getComputedStyle(document.body).fontFamily;
      ctx.textBaseline = "top";
      if (mediaSize.width - start > ctx.measureText("Prediction").width + 8) {
        ctx.textAlign = "left";
        ctx.fillText("Prediction", start + 8, 6);
      } else {
        // Too narrow on long periods: name it from the left side, pointing at it.
        ctx.textAlign = "right";
        ctx.fillText("Prediction →", start - 8, 24);
      }
      ctx.textAlign = "right";
      ctx.fillStyle = colours.muted;
      if (start > 90) ctx.fillText("Real prices", start - 8, 6);
    });
  }

  update(data: PaneRendererCustomData<Time, PredictionPoint>) {
    this.data = data;
  }

  priceValueBuilder(p: PredictionPoint): CustomSeriesPricePlotValues {
    return [p.low, p.high, p.mid];
  }

  isWhitespace(p: PredictionPoint | CustomSeriesWhitespaceData<Time>): p is CustomSeriesWhitespaceData<Time> {
    return (p as PredictionPoint).mid === undefined;
  }

  defaultOptions(): CustomSeriesOptions {
    return { ...customSeriesDefaultOptions, priceLineVisible: false, lastValueVisible: false };
  }
}
