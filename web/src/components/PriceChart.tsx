"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import {
  CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries,
  type DeepPartial, type IChartApi, type ISeriesApi, type SeriesType, type TimeChartOptions, type UTCTimestamp,
} from "lightweight-charts";
import type { Prices } from "@/lib/api";
import { compact, day, money } from "@/lib/format";
import type { PredictedDay } from "@/lib/prediction";
import { averageReading, macdReading, rsiReading, type Reading } from "@/lib/readings";
import { type Palette, usePalette } from "@/lib/theme";
import { PredictionSeries } from "./predictionSeries";

const AVERAGES = [{ key: "sma20", days: 20 }, { key: "sma50", days: 50 }, { key: "sma100", days: 100 }, { key: "sma200", days: 200 }];
export const averagesIn = (p: Palette) => AVERAGES.map((a, i) => ({ ...a, color: p.averages[i] }));

const t = (d: string) => (Date.parse(d + "T00:00:00Z") / 1000) as UTCTimestamp;

function Key({ color, shape = "line", children }: { color: string; shape?: "line" | "dash" | "dot" | "box"; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      {shape === "box" ? (
        <i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />
      ) : (
        <i className="inline-block w-4 border-t-2" style={{ borderColor: color, borderStyle: shape === "dash" ? "dashed" : shape === "dot" ? "dotted" : "solid" }} />
      )}
      {children}
    </span>
  );
}

function Graph({ title, about, values, legend, reading, height, chartRef }: {
  title: string; about: string; values: ReactNode; legend: ReactNode; reading?: Reading | null;
  height: string; chartRef: Ref<HTMLDivElement>;
}) {
  return (
    <section aria-label={title} className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        <div className="num text-sm text-soft">{values}</div>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-muted">{about}</p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-soft">{legend}</div>
      {reading && (
        <p className="mt-2 text-sm text-soft">
          <b className="text-ink">Now: {reading.label}.</b> {reading.text}
        </p>
      )}
      <div ref={chartRef} className={`mt-3 w-full ${height}`} />
    </section>
  );
}

export default function PriceChart({ data, predicted, mas, bollinger, momentum }: {
  data: Prices; predicted: PredictedDay[]; mas: string[]; bollinger: boolean; momentum: boolean;
}) {
  const palette = usePalette();
  const averages = useMemo(() => averagesIn(palette), [palette]);
  const { up: UP, down: DOWN, real: RSI, real: MACD, averages: [, SIGNAL], predict: PREDICTION, band: BAND_COLOR } = palette;
  const priceEl = useRef<HTMLDivElement>(null);
  const volumeEl = useRef<HTMLDivElement>(null);
  const rsiEl = useRef<HTMLDivElement>(null);
  const macdEl = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // The prediction starts on the last real day, so the days after it are the new ones.
  const future = useMemo(() => predicted.slice(1), [predicted]);
  // Position of each day on the graphs: real days first, then the predicted ones.
  const index = useMemo(
    () => new Map([...data.dates, ...future.map((p) => p.date)].map((d, i) => [t(d) as number, i])), [data, future]);

  useEffect(() => {
    if (!priceEl.current || !volumeEl.current) return;
    const cur = data.currency;
    const drawn: { chart: IChartApi; main: ISeriesApi<SeriesType>; values: (number | null)[] }[] = [];

    const make = (el: HTMLDivElement, logo = false) => {
      const options: DeepPartial<TimeChartOptions> = {
        autoSize: true,
        layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: palette.muted, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 13, attributionLogo: logo },
        grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
        // The same axis width everywhere keeps dates lined up from one graph to the next.
        rightPriceScale: { borderColor: palette.line, minimumWidth: 88 },
        timeScale: { borderColor: palette.line, rightOffset: 4, minBarSpacing: 0.05 },
        crosshair: { mode: 0, vertLine: { color: palette.muted, labelBackgroundColor: palette.raised }, horzLine: { color: palette.muted, labelBackgroundColor: palette.raised } },
        // Let the page scroll normally; pinch or ctrl+wheel still zooms.
        handleScroll: { mouseWheel: false, vertTouchDrag: false },
        handleScale: { mouseWheel: false },
      };
      return createChart(el, options);
    };
    // Days without a value stay in as blanks, so every graph has the same dates.
    const ahead = future.map((p) => ({ time: t(p.date) }));
    const points = (values: (number | null)[] | undefined) => [
      ...data.dates.map((d, i) => (values?.[i] == null ? { time: t(d) } : { time: t(d), value: values[i] as number })), ...ahead,
    ];
    const line = (chart: IChartApi, key: string, color: string, width: 1 | 2 = 2, style = 0) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false });
      s.setData(points(data.indicators[key]));
      return s;
    };

    const price = make(priceEl.current, true);
    const candles = price.addSeries(CandlestickSeries, {
      upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN,
      priceFormat: { type: "custom", formatter: (v: number) => money(v, cur, v < 100 ? 2 : 0), minMove: 0.01 },
    });
    candles.setData(data.dates.map((d, i) => ({ time: t(d), open: data.open[i], high: data.high[i], low: data.low[i], close: data.close[i] })));
    averages.filter((a) => mas.includes(a.key)).forEach((a) => line(price, a.key, a.color));
    if (bollinger) ["bb_upper", "bb_lower"].forEach((k) => line(price, k, BAND_COLOR, 1, 2));
    if (predicted.length) {
      const prediction = price.addCustomSeries(new PredictionSeries(palette));
      prediction.setData(predicted.map(({ date, ...p }) => ({ ...p, time: t(date) })));
    }
    drawn.push({ chart: price, main: candles, values: [...data.close, ...future.map((p) => p.mid)] });

    const volume = make(volumeEl.current);
    const bars = volume.addSeries(HistogramSeries, {
      priceFormat: { type: "custom", formatter: compact, minMove: 1 }, priceLineVisible: false, lastValueVisible: false,
    });
    bars.setData([
      ...data.dates.map((d, i) => ({ time: t(d), value: data.volume[i], color: data.close[i] >= data.open[i] ? UP + "99" : DOWN + "99" })), ...ahead,
    ]);
    drawn.push({ chart: volume, main: bars, values: data.volume });

    if (momentum && rsiEl.current && macdEl.current) {
      const rsiChart = make(rsiEl.current);
      rsiChart.priceScale("right").applyOptions({ scaleMargins: { top: 0.04, bottom: 0.04 } });
      const rsi = line(rsiChart, "rsi", RSI);
      rsi.applyOptions({
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
        priceFormat: { type: "custom", formatter: (v: number) => v.toFixed(0), minMove: 1 },
      });
      rsi.createPriceLine({ price: 70, color: DOWN, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, axisLabelColor: palette.raised, axisLabelTextColor: palette.ink });
      rsi.createPriceLine({ price: 30, color: UP, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, axisLabelColor: palette.raised, axisLabelTextColor: palette.ink });
      drawn.push({ chart: rsiChart, main: rsi, values: data.indicators.rsi });

      const macdChart = make(macdEl.current);
      const gap = macdChart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false });
      gap.setData(points(data.indicators.hist).map((p) => ("value" in p ? { ...p, color: (p.value as number) >= 0 ? UP + "99" : DOWN + "99" } : p)));
      const macd = line(macdChart, "macd", MACD);
      line(macdChart, "signal", SIGNAL);
      drawn.push({ chart: macdChart, main: macd, values: data.indicators.macd });
    }

    // Moving, zooming or pointing at one graph does the same on the others.
    drawn.forEach(({ chart }) => chart.timeScale().fitContent());
    let syncing = false;
    drawn.forEach(({ chart }) => {
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (!range || syncing) return;
        syncing = true;
        drawn.forEach((o) => o.chart !== chart && o.chart.timeScale().setVisibleLogicalRange(range));
        syncing = false;
      });
      chart.subscribeCrosshairMove((p) => {
        if (syncing) return; // moved by another graph, not by the pointer
        const i = p.time === undefined ? undefined : index.get(p.time as number);
        setHover(i ?? null);
        syncing = true;
        drawn.forEach((o) => {
          if (o.chart === chart) return;
          const v = i === undefined ? null : o.values[i];
          if (v == null) o.chart.clearCrosshairPosition();
          else o.chart.setCrosshairPosition(v, p.time!, o.main);
        });
        syncing = false;
      });
    });
    return () => drawn.forEach(({ chart }) => chart.remove());
  }, [data, predicted, future, mas, bollinger, momentum, index, palette, averages, UP, DOWN, RSI, MACD, SIGNAL, BAND_COLOR]);

  const last = data.dates.length - 1;
  const i = hover != null && hover <= last ? hover : last;
  const guess = hover != null && hover > last ? future[hover - last - 1] : undefined;
  if (last < 0) return <p className="text-sm text-muted">No prices for this period.</p>;
  const when = day(data.dates[i]);
  const m = (v: number) => money(v, data.currency);
  const at = (key: string, n = i) => data.indicators[key]?.[n] ?? null;
  const fixed = (v: number | null, d: number) => (v == null ? "–" : v.toFixed(d));

  return (
    <div className="space-y-6">
      <Graph
        title={predicted.length ? "Share price: real and predicted" : "Share price"} height="h-[380px]" chartRef={priceEl}
        about={(predicted.length ? "Left of the upright line is what really happened. Right of it, in orange, is the prediction. " : "")
          + "Each green or red bar is one trading day, and its thin line shows the day's highest and lowest price."}
        values={guess ? <>{day(guess.date)}: <b style={{ color: PREDICTION }}>predicted {m(guess.mid)}</b>, likely {m(guess.low)} to {m(guess.high)}</> : <>{when}: opened {m(data.open[i])}, closed <b className="text-ink">{m(data.close[i])}</b></>}
        legend={<>
          {predicted.length > 0 && <>
            <Key color={PREDICTION} shape="dot">Predicted price</Key>
            <Key color={PREDICTION + "55"} shape="box">Likely range (meant to hold the price 8 times out of 10)</Key>
          </>}
          <Key color={UP} shape="box">Closed higher than it opened</Key>
          <Key color={DOWN} shape="box">Closed lower than it opened</Key>
          {averages.filter((a) => mas.includes(a.key)).map((a) => (
            <Key key={a.key} color={a.color}>{a.days}-day average: {at(a.key) == null ? "–" : m(at(a.key)!)}</Key>
          ))}
          {bollinger && <Key color={BAND_COLOR} shape="dash">Bollinger bands (usual price range)</Key>}
        </>}
        reading={mas.includes("sma200") ? averageReading(data.close[last], at("sma200", last)) : null}
      />
      <Graph
        title="Trading volume" height="h-[150px]" chartRef={volumeEl}
        about="How many shares changed hands each day. A tall bar means unusually heavy trading, often because of news or results."
        values={<>{when}: <b className="text-ink">{compact(data.volume[i])}</b> shares</>}
        legend={<><Key color={UP} shape="box">Closed higher than it opened</Key><Key color={DOWN} shape="box">Closed lower than it opened</Key></>}
      />
      {momentum && <>
        <Graph
          title="RSI: has it moved too far, too fast?" height="h-[180px]" chartRef={rsiEl}
          about="The Relative Strength Index scores the last 14 trading days from 0 to 100. Above 70 is called overbought (a fast rise that may cool off). Below 30 is called oversold (a fast fall that may ease)."
          values={<>{when}: <b className="text-ink">{fixed(at("rsi"), 0)}</b> out of 100</>}
          legend={<>
            <Key color={RSI}>RSI (14 days)</Key>
            <Key color={DOWN} shape="dash">70: overbought above this</Key>
            <Key color={UP} shape="dash">30: oversold below this</Key>
          </>}
          reading={rsiReading(at("rsi", last))}
        />
        <Graph
          title="MACD: is momentum building or fading?" height="h-[180px]" chartRef={macdEl}
          about="Compares the recent price trend with the slightly longer one. When the blue line is above the orange line, upward momentum is improving. When it is below, momentum is weakening."
          values={<>{when}: MACD <b className="text-ink">{fixed(at("macd"), 1)}</b>, signal <b className="text-ink">{fixed(at("signal"), 1)}</b></>}
          legend={<>
            <Key color={MACD}>MACD line (12 and 26 days)</Key>
            <Key color={SIGNAL}>Signal line (9-day average of MACD)</Key>
            <Key color={UP} shape="box">Blue above orange</Key>
            <Key color={DOWN} shape="box">Blue below orange</Key>
          </>}
          reading={macdReading(at("macd", last), at("signal", last))}
        />
      </>}
    </div>
  );
}
