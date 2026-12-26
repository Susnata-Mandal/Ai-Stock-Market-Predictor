"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type IndexQuote, type Summary } from "@/lib/api";
import { day, money, num, pct, tone } from "@/lib/format";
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
          <span className="chip inline-block">NSE · BSE · NYSE · NASDAQ</span>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Stock forecasts that tell you{" "}
            <span className="bg-gradient-to-r from-emerald-300 to-sky-400 bg-clip-text text-transparent">how sure they are</span>.
          </h1>
          <p className="max-w-xl text-slate-400">
            Pick a stock to see where the model expects its price to go tomorrow, next week, next month and in three
            months, with the chance of rising and a likely price range.
          </p>
          <div className="max-w-md"><SearchBox autoFocus /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(indices ?? Array.from({ length: 4 })).map((ix, i) =>
            ix ? (
              <div key={ix.symbol} className="card">
                <div className="flex items-center justify-between text-sm text-slate-300">
                  <h2 className="font-medium">{ix.name}</h2><span>{ix.market === "IN" ? "🇮🇳" : "🇺🇸"}</span>
                </div>
                <div className="num mt-1 text-2xl font-semibold">{num(ix.last, 0, ix.market === "IN" ? "INR" : "USD")}</div>
                <div className={`num text-sm ${tone(ix.change_1d)}`}>{pct(ix.change_1d)} <span className="text-xs text-slate-400">on {day(ix.as_of)}</span></div>
                <div className="mt-3 text-xs text-slate-400">Closing level, last 60 trading days</div>
                <Sparkline data={ix.spark} label={`${ix.name} closing level over the last 60 trading days`} />
                <div className="num text-xs text-slate-400">Past year: <span className={tone(ix.change_1y)}>{pct(ix.change_1y, 1)}</span></div>
              </div>
            ) : (
              <Skeleton key={i} className="h-44" />
            ),
          )}
        </div>
      </section>
      {error && <div className="card border-rose-500/30 text-sm text-rose-300">Could not reach the prediction server: {error}</div>}

      <section>
        <div className="mb-4">
          <h2 className="text-2xl font-semibold tracking-tight">Popular stocks</h2>
          <p className="mt-1 text-sm text-slate-400">Last closing price, and how much it changed on that day. Open one to see its prediction.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ordered.length === 0 && !error && Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
          {ordered.map((s) => (
            <Link key={s.symbol} href={`/stocks/${s.symbol}`} className="card transition hover:border-emerald-400/40 hover:bg-white/[0.05]">
              <div className="flex items-center justify-between">
                <span className="truncate font-medium">{s.name}</span>
                <span className="text-xs text-slate-500">{s.market === "IN" ? "🇮🇳" : "🇺🇸"}</span>
              </div>
              <div className="text-xs text-slate-400">{s.symbol}</div>
              <div className="mt-3 flex items-end justify-between">
                <span className="num text-lg font-semibold">{money(s.last_close, s.currency)}</span>
                <span className={`num text-sm ${tone(s.change_1d)}`}>{pct(s.change_1d)}</span>
              </div>
              <div className="mt-2 text-sm text-emerald-300">See prediction →</div>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Two kinds of AI", "LightGBM (machine learning) makes the live predictions. A GRU neural network (deep learning) is compared with it in the model report."],
          ["Honest testing", "The models are scored on years they had not seen, and compared with simple guesses. The model report shows where they lose, too."],
          ["Ranges, not promises", "Every prediction shows the chance of rising and a likely range, meant to hold the real price 8 times out of 10."],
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
