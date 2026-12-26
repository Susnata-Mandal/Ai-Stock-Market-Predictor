import type { Forecast, Report } from "./api";

/** Plain-language readings of the numbers on the stock page. */
export type Reading = { label: string; text: string };

export function averageReading(close: number, sma200: number | null): Reading | null {
  if (sma200 == null) return null;
  return close >= sma200
    ? { label: "above its 200-day average", text: "This is usually read as a healthy long-term trend." }
    : { label: "below its 200-day average", text: "This is usually read as a weak long-term trend." };
}

export function rsiReading(rsi: number | null): Reading | null {
  if (rsi == null) return null;
  const v = rsi.toFixed(0);
  if (rsi >= 70) return { label: `${v}, overbought`, text: "The price has risen quickly in recent weeks." };
  if (rsi <= 30) return { label: `${v}, oversold`, text: "The price has fallen quickly in recent weeks." };
  if (rsi >= 60) return { label: `${v}, normal but on the high side`, text: "Recent gains are larger than recent falls." };
  if (rsi <= 40) return { label: `${v}, normal but on the low side`, text: "Recent falls are larger than recent gains." };
  return { label: `${v}, normal`, text: "Recent gains and falls are roughly balanced." };
}

export function macdReading(macd: number | null, signal: number | null): Reading | null {
  if (macd == null || signal == null) return null;
  return macd >= signal
    ? { label: "blue is above orange", text: "Momentum is improving." }
    : { label: "blue is below orange", text: "Momentum is weakening." };
}

export type Lean = "up" | "down" | "unclear";
/** Same limit as CLEAR_MOVE in src/stockpred/forecast.py. */
const CLEAR_MOVE = 0.001;
/** The chance of rising and the expected price come from separate models; call a direction only when they agree and the move is not close to zero. */
export const lean = (f: Forecast): Lean =>
  f.p_up > 0.55 && f.expected_return >= CLEAR_MOVE ? "up" : f.p_up < 0.45 && f.expected_return <= -CLEAR_MOVE ? "down" : "unclear";

export const HORIZON_NAMES: Record<string, string> = {
  "1 day": "Next trading day", "1 week": "In 1 week", "1 month": "In 1 month", "3 months": "In 3 months",
};

const join = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** One or two sentences that sum up all horizons, e.g. "The model leans down for 3 months." */
export function forecastSummary(forecasts: Forecast[]): string {
  const pick = (l: Lean) => forecasts.filter((f) => lean(f) === l).map((f) => f.horizon);
  const up = pick("up"), down = pick("down"), unclear = pick("unclear");
  if (!up.length && !down.length) return "The model sees no clear direction, up or down, for any period.";
  const leans = [up.length ? `up over ${join(up)}` : "", down.length ? `down over ${join(down)}` : ""].filter(Boolean);
  return `The model leans ${leans.join(", and ")}.` + (unclear.length ? ` It sees no clear direction over ${join(unclear)}.` : "");
}

/** How often the direction was right in past tests, by days ahead: the live model against the simple guess. */
export function pastTests(report: Report | null, market: string): Record<number, { model: number; evening?: number; simple: number }> {
  const out: Record<number, { model: number; evening?: number; simple: number }> = {};
  const universe = market === "IN" ? "nifty50" : "sp500";
  for (const [tag, entry] of Object.entries(report ?? {})) {
    const m = tag.match(/^(\w+?)_h(\d+)_baselines-lightgbm$/);
    const accuracy = (name: string) => entry.summary.find((r) => r.model === name)?.direction_accuracy;
    const model = accuracy("LightGBM"), simple = accuracy("No-change baseline"), evening = accuracy("LightGBM evening");
    if (m?.[1] === universe && typeof model === "number" && typeof simple === "number") out[Number(m[2])] = { model, simple, evening: typeof evening === "number" ? evening : undefined };
  }
  return out;
}
