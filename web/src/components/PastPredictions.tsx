"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ColorType, createChart, LineSeries, type UTCTimestamp } from "lightweight-charts";
import { api, type Past } from "@/lib/api";
import { day, money, pct } from "@/lib/format";
import { usePalette } from "@/lib/theme";
import RightWrongChart from "./RightWrongChart";
import SavedForecasts from "./SavedForecasts";
import Skeleton from "./Skeleton";

const AHEAD: [number, string][] = [[1, "1 day"], [5, "1 week"], [21, "1 month"], [63, "3 months"]];
const t = (d: string) => (Date.parse(d + "T00:00:00Z") / 1000) as UTCTimestamp;

function Key({ color, dashed, children }: { color: string; dashed?: boolean; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <i className="inline-block w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid" }} />
      {children}
    </span>
  );
}

function PastChart({ past, currency }: { past: Past; currency: string }) {
  const el = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const palette = usePalette();
  const { ink: REAL, predict: PREDICTION } = palette, RANGE = PREDICTION;
  const index = useMemo(() => new Map(past.dates.map((d, i) => [t(d) as number, i])), [past]);

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: palette.muted, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 13 },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.line, minimumWidth: 88 },
      timeScale: { borderColor: palette.line },
      crosshair: { mode: 0 },
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    });
    const line = (values: number[], color: string, lineWidth: 1 | 2, lineStyle = 0) =>
      chart.addSeries(LineSeries, {
        color, lineWidth, lineStyle, priceLineVisible: false, lastValueVisible: false,
        priceFormat: { type: "custom", formatter: (v: number) => money(v, currency, v < 100 ? 2 : 0), minMove: 0.01 },
      }).setData(past.dates.map((d, i) => ({ time: t(d), value: values[i] })));
    line(past.low, RANGE, 1, 2);
    line(past.high, RANGE, 1, 2);
    line(past.actual, REAL, 2);
    line(past.predicted, PREDICTION, 2);
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((p) => setHover(p.time === undefined ? null : index.get(p.time as number) ?? null));
    return () => chart.remove();
  }, [past, currency, index, palette, REAL, PREDICTION, RANGE]);

  const i = hover ?? past.dates.length - 1;
  const m = (v: number) => money(v, currency);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-base font-semibold text-ink">Predicted and real price</h3>
        <div className="num text-sm text-soft">
          {day(past.dates[i])}: real <b className="text-ink">{m(past.actual[i])}</b>, predicted <b style={{ color: PREDICTION }}>{m(past.predicted[i])}</b>
          {past.inside_range[i] ? ", inside" : ", outside"} the likely range
        </div>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Each orange point was predicted from the closing price {past.horizon} earlier. The model used here was trained only on data until {day(past.trained_until)}, so it had not seen any of these days.
        {past.includes_overnight && " It also used how foreign markets moved overnight, which is known in the morning before this market opens."}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-soft">
        <Key color={REAL}>Real price</Key>
        <Key color={PREDICTION}>Predicted price</Key>
        <Key color={RANGE} dashed>Likely range, lowest and highest</Key>
      </div>
      <div ref={el} className="mt-3 h-[320px] w-full" />
    </div>
  );
}

export default function PastPredictions({ symbol, currency }: { symbol: string; currency: string }) {
  const [days, setDays] = useState(1);
  const [past, setPast] = useState<Past | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true; // ignore a slow answer for a choice that is no longer selected
    api<Past>(`/api/stocks/${encodeURIComponent(symbol)}/past?days=${days}`)
      .then((x) => { if (current) { setPast(x); setError(null); } })
      .catch((e) => { if (current) { setPast(null); setError(e.message); } });
    return () => { current = false; };
  }, [symbol, days]);

  const s = past?.summary;
  return (
    <div className="card space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-full text-sm text-muted sm:w-32">Predicted ahead by</span>
        {AHEAD.map(([d, name]) => (
          <button key={d} onClick={() => setDays(d)} aria-pressed={d === days}
            className={`rounded-lg px-3 py-1 text-sm ${d === days ? "bg-ink text-page" : "bg-raised/60 text-soft hover:bg-raised"}`}>
            {name}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-soft">Past predictions are not available: {error}</p> : !past || !s ? <Skeleton className="h-96" /> : <>
        <ul className="num space-y-1 text-sm text-soft">
          <li>
            {s.n_clear > 0
              ? <>Up or down was right on <b className="text-ink">{pct(s.direction_right, 0, false)}</b> of {s.n_clear} clear predictions. Always guessing &ldquo;{s.simple_guess}&rdquo; on the same days was right {pct(s.simple_right, 0, false)}.</>
              : <>The model never expected a clear move, up or down.</>}
            {s.n > s.n_clear && ` ${s.n - s.n_clear} of ${s.n} days are left out because the predicted change was under ${pct(past.clear_move, 1, false)}.`}
          </li>
          {s.predicted_up >= 0.9 && (
            <li>The model said &ldquo;up&rdquo; on {pct(s.predicted_up, 0, false)} of all days. That is mostly the usual long-run rise of shares, not a signal about this one.</li>
          )}
          <li>The real price stayed inside the likely range <b className="text-ink">{pct(s.inside_range, 0, false)}</b> of the time. The aim is 80%.</li>
          <li>The predicted price missed by <b className="text-ink">{pct(s.average_miss, 1, false)}</b> on average. Assuming no change at all missed by {pct(s.no_change_miss, 1, false)}.</li>
        </ul>
        <RightWrongChart past={past} />
        <PastChart past={past} currency={currency} />
        <p className="text-sm text-muted">
          {past.days === 1
            ? "The two lines look close because one day rarely moves a price far. That does not mean the model knows the direction, so compare the percentages above."
            : `These ${s.n} predictions overlap, because a new one was made every day. Treat the percentages as a rough guide for this one share.`}
        </p>
      </>}
      <SavedForecasts symbol={symbol} days={days} currency={currency} />
    </div>
  );
}
