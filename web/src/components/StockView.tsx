"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api, type ForecastResponse, type Prices, type Summary } from "@/lib/api";
import { day, money, pct, tone } from "@/lib/format";
import ForecastPanel from "./ForecastPanel";
import NewsPanel from "./NewsPanel";
import PriceChart, { AVERAGES, BAND_COLOR } from "./PriceChart";
import Skeleton from "./Skeleton";

const PERIODS: [string, string][] = [["1M", "1 month"], ["6M", "6 months"], ["1Y", "1 year"], ["3Y", "3 years"], ["5Y", "5 years"], ["MAX", "All"]];

function SectionTitle({ title, about }: { title: string; about: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-slate-400">{about}</p>
    </div>
  );
}

function Toggle({ on, color, dashed, onClick, children }: {
  on: boolean; color: string; dashed?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`flex items-center gap-2 rounded-lg border px-3 py-1 text-sm ${on ? "border-white/25 bg-white/10 text-white" : "border-white/10 text-slate-400 hover:bg-white/5"}`}>
      <i className="inline-block w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid", opacity: on ? 1 : 0.45 }} />
      {children}
    </button>
  );
}

export default function StockView({ symbol }: { symbol: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fError, setFError] = useState<string | null>(null);
  const [period, setPeriod] = useState("1Y");
  const [mas, setMas] = useState(["sma50", "sma200"]);
  const [bb, setBb] = useState(false);
  const [momentum, setMomentum] = useState(false);

  useEffect(() => {
    api<Summary>(`/api/stocks/${encodeURIComponent(symbol)}/summary`).then(setSummary).catch((e) => setError(e.message));
    api<ForecastResponse>(`/api/stocks/${encodeURIComponent(symbol)}/forecast`).then(setForecast).catch((e) => setFError(e.message));
  }, [symbol]);

  useEffect(() => {
    api<Prices>(`/api/stocks/${encodeURIComponent(symbol)}/prices?period=${period}`).then(setPrices).catch(() => {});
  }, [symbol, period]);

  if (error) return <div className="card text-rose-300">{error}</div>;
  if (!summary) return <Skeleton className="h-96" />;
  const c = summary.currency;

  const stats: [string, string, string, string?][] = [
    ["Past month", pct(summary.change_1m), "Price change", tone(summary.change_1m)],
    ["Past year", pct(summary.change_1y), "Price change", tone(summary.change_1y)],
    ["Lowest and highest", `${money(summary.low_52w, c, 0)} – ${money(summary.high_52w, c, 0)}`, "Over the past year"],
    ["Yearly volatility", pct(summary.volatility_1y, 1, false), "How much the price swings; higher is riskier"],
    ["Worst fall", pct(summary.max_drawdown, 1), `Biggest drop from a peak since ${summary.first_date.slice(0, 4)}`],
  ];

  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span>{summary.symbol}</span>
            <span className="chip">{summary.market === "IN" ? (summary.symbol.endsWith(".BO") ? "BSE" : "NSE") : "US"}</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{summary.name}</h1>
        </div>
        <div className="sm:text-right">
          <div className="num text-3xl font-semibold">{money(summary.last_close, c)}</div>
          <div className={`num ${tone(summary.change_1d)}`}>{pct(summary.change_1d)} on the day</div>
          <div className="text-xs text-slate-400">Closing price, {day(summary.as_of)}</div>
        </div>
      </section>
      {summary.note && <div className="card border-amber-400/30 text-sm text-amber-200">{summary.note}</div>}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map(([k, v, about, cls]) => (
          <div key={k} className="card py-4">
            <div className="text-sm text-slate-300">{k}</div>
            <div className={`num mt-1 text-lg font-semibold ${cls ?? ""}`}>{v}</div>
            <div className="mt-1 text-xs text-slate-400">{about}</div>
          </div>
        ))}
      </section>

      <section>
        <SectionTitle title="AI forecast" about="Where the model expects the price to go next. These are estimates, not promises." />
        {forecast ? <ForecastPanel f={forecast} currency={c} /> : fError ? (
          <div className="card text-sm text-slate-400">Forecast unavailable: {fError}</div>
        ) : <Skeleton className="h-72" />}
      </section>

      <section>
        <SectionTitle title="Price history" about="What the share price has done so far. Point at any graph to see the numbers for that day." />
        <div className="card">
          <div className="mb-6 space-y-3 border-b border-white/10 pb-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-full text-sm text-slate-400 sm:w-32">Time period</span>
              {PERIODS.map(([p, name]) => (
                <button key={p} onClick={() => setPeriod(p)} aria-pressed={p === period}
                  className={`rounded-lg px-3 py-1 text-sm ${p === period ? "bg-emerald-400 text-slate-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}>
                  {name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-full text-sm text-slate-400 sm:w-32">Lines on price</span>
              {AVERAGES.map((a) => (
                <Toggle key={a.key} color={a.color} on={mas.includes(a.key)}
                  onClick={() => setMas((cur) => (cur.includes(a.key) ? cur.filter((x) => x !== a.key) : [...cur, a.key]))}>
                  {a.days}-day average
                </Toggle>
              ))}
              <Toggle color={BAND_COLOR} dashed on={bb} onClick={() => setBb(!bb)}>Bollinger bands</Toggle>
            </div>
          </div>
          {prices ? <PriceChart data={prices} mas={mas} bollinger={bb} momentum={momentum} /> : <Skeleton className="h-[620px]" />}
          <button onClick={() => setMomentum(!momentum)} aria-expanded={momentum}
            className="mt-6 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-white/10">
            {momentum ? "Hide the momentum graphs" : "Show 2 more graphs: RSI and MACD (momentum)"}
          </button>
        </div>
      </section>

      <section>
        <SectionTitle title="News" about="Recent headlines about this company, and whether they sound positive or negative." />
        <NewsPanel symbol={summary.symbol} />
      </section>
    </div>
  );
}
