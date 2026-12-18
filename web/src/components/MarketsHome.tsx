"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type IndexQuote, type Summary } from "@/lib/api";
import { money, num, pct, tone } from "@/lib/format";
import SearchBox from "./SearchBox";
import Skeleton from "./Skeleton";
import Sparkline from "./Sparkline";

const FEATURED = ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "AAPL", "NVDA", "MSFT", "GOOGL"];

export default function MarketsHome() {
  const [indices, setIndices] = useState<IndexQuote[] | null>(null);
  const [stocks, setStocks] = useState<Summary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<IndexQuote[]>("/api/indices").then(setIndices).catch((e) => setError(e.message));
    FEATURED.forEach((s) =>
      api<Summary>(`/api/stocks/${s}/summary`)
        .then((x) => setStocks((prev) => [...prev.filter((p) => p.symbol !== x.symbol), x]))
        .catch(() => {}),
    );
  }, []);

  const ordered = FEATURED.map((s) => stocks.find((x) => x.symbol === s)).filter(Boolean) as Summary[];

  return (
    <div className="space-y-10">
      <section className="grid items-center gap-8 lg:grid-cols-2">
        <div className="space-y-5">
          <span className="chip">NSE · BSE · NYSE · NASDAQ</span>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Stock forecasts that tell you{" "}
            <span className="bg-gradient-to-r from-emerald-300 to-sky-400 bg-clip-text text-transparent">how sure they are</span>.
          </h1>
          <p className="max-w-xl text-slate-400">
            Machine learning and deep learning forecasts for tomorrow, next week, next month and the next three months,
            each with a probability and a realistic price range. Every model is tested on years it never saw.
          </p>
          <div className="max-w-md"><SearchBox autoFocus /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(indices ?? Array.from({ length: 4 })).map((ix, i) =>
            ix ? (
              <div key={ix.symbol} className="card">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{ix.name}</span><span>{ix.market === "IN" ? "🇮🇳" : "🇺🇸"}</span>
                </div>
                <div className="num mt-1 text-2xl font-semibold">{num(ix.last, 0, ix.market === "IN" ? "INR" : "USD")}</div>
                <div className={`num text-sm ${tone(ix.change_1d)}`}>{pct(ix.change_1d)} today</div>
                <Sparkline data={ix.spark} />
                <div className="text-[11px] text-slate-500">last 60 trading days · 1y {pct(ix.change_1y, 1)}</div>
              </div>
            ) : (
              <Skeleton key={i} className="h-40" />
            ),
          )}
        </div>
      </section>
      {error && <div className="card border-rose-500/30 text-sm text-rose-300">Could not reach the prediction server: {error}</div>}

      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="text-xl font-semibold">Popular stocks</h2>
          <span className="text-xs text-slate-500">Click a stock for its chart, forecast and news</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ordered.length === 0 && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
          {ordered.map((s) => (
            <Link key={s.symbol} href={`/stocks/${s.symbol}`} className="card transition hover:border-emerald-400/40 hover:bg-white/[0.05]">
              <div className="flex items-center justify-between">
                <span className="truncate font-medium">{s.name}</span>
                <span className="text-xs text-slate-500">{s.market === "IN" ? "🇮🇳" : "🇺🇸"}</span>
              </div>
              <div className="text-xs text-slate-500">{s.symbol}</div>
              <div className="mt-3 flex items-end justify-between">
                <span className="num text-lg font-semibold">{money(s.last_close, s.currency)}</span>
                <span className={`num text-sm ${tone(s.change_1d)}`}>{pct(s.change_1d)}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Two kinds of AI", "LightGBM (machine learning) and a GRU neural network (deep learning) are trained on 15+ years of daily data."],
          ["Honest testing", "Walk-forward tests train on the past and score on the next year, compared with simple baselines."],
          ["Ranges, not promises", "Every forecast shows the chance of rising and an 80% price range, calibrated on recent data."],
        ].map(([t, d]) => (
          <div key={t} className="card">
            <h3 className="mb-1 font-medium">{t}</h3>
            <p className="text-sm text-slate-400">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
