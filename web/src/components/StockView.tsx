"use client";

import { useEffect, useState } from "react";
import { api, type ForecastResponse, type Prices, type Summary } from "@/lib/api";
import { money, pct, tone } from "@/lib/format";
import ForecastPanel from "./ForecastPanel";
import NewsPanel from "./NewsPanel";
import PriceChart from "./PriceChart";
import Skeleton from "./Skeleton";

const PERIODS = ["1M", "6M", "1Y", "3Y", "5Y", "MAX"];
const MAS = ["sma20", "sma50", "sma100", "sma200"];

export default function StockView({ symbol }: { symbol: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fError, setFError] = useState<string | null>(null);
  const [period, setPeriod] = useState("1Y");
  const [mas, setMas] = useState(["sma50", "sma200"]);
  const [bb, setBb] = useState(false);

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

  const stats: [string, string, string?][] = [
    ["1 month", pct(summary.change_1m), tone(summary.change_1m)],
    ["1 year", pct(summary.change_1y), tone(summary.change_1y)],
    ["52-week range", `${money(summary.low_52w, c, 0)} – ${money(summary.high_52w, c, 0)}`],
    ["Volatility (1y)", pct(summary.volatility_1y, 1, false)],
    ["Worst fall since " + summary.first_date.slice(0, 4), pct(summary.max_drawdown, 1)],
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span>{summary.symbol}</span>
            <span className="chip">{summary.market === "IN" ? (summary.symbol.endsWith(".BO") ? "BSE" : "NSE") : "US"}</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{summary.name}</h1>
        </div>
        <div className="text-right">
          <div className="num text-3xl font-semibold">{money(summary.last_close, c)}</div>
          <div className={`num ${tone(summary.change_1d)}`}>{pct(summary.change_1d)} · close {summary.as_of}</div>
        </div>
      </section>
      {summary.note && <div className="card border-amber-400/30 text-sm text-amber-200">{summary.note}</div>}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map(([k, v, cls]) => (
          <div key={k} className="card py-4">
            <div className="text-xs text-slate-400">{k}</div>
            <div className={`num mt-1 font-semibold ${cls ?? ""}`}>{v}</div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {PERIODS.map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`rounded-lg px-3 py-1 text-sm ${p === period ? "bg-emerald-400 text-slate-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}>
              {p}
            </button>
          ))}
          <span className="mx-2 h-5 w-px bg-white/10" />
          {MAS.map((m) => (
            <button key={m} onClick={() => setMas((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]))}
              className={`rounded-lg px-3 py-1 text-sm ${mas.includes(m) ? "bg-white/15 text-white" : "bg-white/5 text-slate-400"}`}>
              {m.replace("sma", "MA ")}
            </button>
          ))}
          <button onClick={() => setBb(!bb)} className={`rounded-lg px-3 py-1 text-sm ${bb ? "bg-white/15 text-white" : "bg-white/5 text-slate-400"}`}>
            Bollinger
          </button>
        </div>
        {prices ? <PriceChart data={prices} mas={mas} bollinger={bb} /> : <Skeleton className="h-[620px]" />}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">AI forecast</h2>
        {forecast ? <ForecastPanel f={forecast} currency={c} /> : fError ? (
          <div className="card text-sm text-slate-400">Forecast unavailable: {fError}</div>
        ) : <Skeleton className="h-72" />}
      </section>

      <section>
        <NewsPanel symbol={summary.symbol} />
      </section>
    </div>
  );
}
