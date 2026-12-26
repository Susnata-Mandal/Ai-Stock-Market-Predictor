import type { ForecastResponse } from "./api";

export type PredictedDay = { date: string; mid: number; low: number; high: number; mark: boolean };

/**
 * The model predicts four days (1 day, 1 week, 1 month, 3 months ahead). This fills the trading days
 * between them with straight lines, starting from the last real price, so they can be drawn on a graph.
 */
export function predictedDays(f: ForecastResponse, maxDays = Infinity): PredictedDay[] {
  const points = [
    { days: 0, mid: f.last_close, low: f.last_close, high: f.last_close },
    ...f.forecasts
      .map((x) => ({ days: x.days, mid: x.expected_price, low: x.low_price, high: x.high_price }))
      .sort((a, b) => a.days - b.days),
  ];
  const end = Math.min(points[points.length - 1].days, f.future_dates.length, maxDays);
  const out: PredictedDay[] = [{ date: f.as_of, mid: f.last_close, low: f.last_close, high: f.last_close, mark: false }];
  for (let n = 1; n <= end; n++) {
    const k = points.findIndex((p) => p.days >= n);
    const a = points[k - 1], b = points[k];
    const w = (n - a.days) / (b.days - a.days);
    const mix = (x: number, y: number) => x + (y - x) * w;
    out.push({ date: f.future_dates[n - 1], mid: mix(a.mid, b.mid), low: mix(a.low, b.low), high: mix(a.high, b.high), mark: n === b.days });
  }
  return out;
}
