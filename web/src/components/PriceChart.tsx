"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries, type IChartApi, type UTCTimestamp,
} from "lightweight-charts";
import type { Prices } from "@/lib/api";

const MA_COLORS: Record<string, string> = { sma20: "#f472b6", sma50: "#facc15", sma100: "#38bdf8", sma200: "#c084fc" };

const t = (d: string) => (Date.parse(d + "T00:00:00Z") / 1000) as UTCTimestamp;

export default function PriceChart({ data, mas, bollinger }: { data: Prices; mas: string[]; bollinger: boolean }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current) return;
    const chart: IChartApi = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" }, textColor: "#94a3b8",
        attributionLogo: true, panes: { separatorColor: "rgba(255,255,255,0.08)" },
      },
      grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.1)" },
      timeScale: { borderColor: "rgba(255,255,255,0.1)" },
      crosshair: { mode: 0 },
    });
    const line = (key: string, color: string, pane = 0, width: 1 | 2 = 1, style = 0) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false }, pane);
      s.setData(data.dates.flatMap((d, i) => (data.indicators[key]?.[i] == null ? [] : [{ time: t(d), value: data.indicators[key][i] as number }])));
      return s;
    };

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399", downColor: "#fb7185", borderVisible: false, wickUpColor: "#34d399", wickDownColor: "#fb7185",
    });
    candles.setData(data.dates.map((d, i) => ({ time: t(d), open: data.open[i], high: data.high[i], low: data.low[i], close: data.close[i] })));
    mas.forEach((m) => line(m, MA_COLORS[m] ?? "#fff"));
    if (bollinger) {
      line("bb_upper", "rgba(148,163,184,0.7)", 0, 1, 2);
      line("bb_lower", "rgba(148,163,184,0.7)", 0, 1, 2);
    }

    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, 1);
    vol.setData(data.dates.map((d, i) => ({
      time: t(d), value: data.volume[i], color: data.close[i] >= data.open[i] ? "rgba(52,211,153,0.5)" : "rgba(251,113,133,0.5)",
    })));

    const rsi = line("rsi", "#38bdf8", 2, 2);
    rsi.createPriceLine({ price: 70, color: "rgba(251,113,133,0.6)", lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
    rsi.createPriceLine({ price: 30, color: "rgba(52,211,153,0.6)", lineStyle: 2, lineWidth: 1, axisLabelVisible: false });

    const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, 3);
    hist.setData(data.dates.flatMap((d, i) => {
      const v = data.indicators.hist?.[i];
      return v == null ? [] : [{ time: t(d), value: v, color: v >= 0 ? "rgba(52,211,153,0.6)" : "rgba(251,113,133,0.6)" }];
    }));
    line("macd", "#facc15", 3);
    line("signal", "#c084fc", 3);

    const panes = chart.panes();
    [3, 1, 1.2, 1.2].forEach((f, i) => panes[i]?.setStretchFactor(f));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, mas, bollinger]);

  return (
    <div>
      <div ref={el} className="h-[620px] w-full" />
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-400">
        <span>Panels: price · volume · RSI (14) · MACD (12, 26, 9)</span>
        {mas.map((m) => (
          <span key={m} className="flex items-center gap-1">
            <i className="inline-block h-0.5 w-4" style={{ background: MA_COLORS[m] }} /> {m.replace("sma", "MA ")}
          </span>
        ))}
      </div>
    </div>
  );
}
