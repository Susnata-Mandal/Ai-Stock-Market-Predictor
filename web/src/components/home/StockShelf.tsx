"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type ForecastResponse, type Prices, type Summary } from "@/lib/api";
import { day, money, pct, tone } from "@/lib/format";
import { predictedDays } from "@/lib/prediction";
import { lean } from "@/lib/readings";
import type { Market } from "./Home";
import type { MarketScene } from "./scene";

const MARKETS: [Market, string][] = [["IN", "India"], ["US", "United States"]];
const LEAN = { up: "Leaning up", down: "Leaning down", unclear: "No clear direction" };
const ticker = (symbol: string) => symbol.replace(/\.(NS|BO)$/, "");

type Details = { forecast: ForecastResponse | null; closes: number[] | null; error: string | null };

/** Choosing a stock: press a block on the 3D shelf, or a name in the list, or use the arrow keys. */
export default function StockShelf({ scene, flat, stocks, total, market, onMarket, picked, onPick }: {
  scene: MarketScene | null; flat: boolean; stocks: Summary[]; total: number; market: Market; onMarket: (m: Market) => void; picked: string; onPick: (s: string) => void;
}) {
  const [details, setDetails] = useState<Record<string, Details>>({});
  const at = stocks.findIndex((s) => s.symbol === picked);
  const stock = stocks[at];
  const info = details[picked];

  useEffect(() => {
    let current = true;
    const path = `/api/stocks/${encodeURIComponent(picked)}`;
    const add = (part: Partial<Details>) => current && setDetails((d) => ({ ...d, [picked]: { ...(d[picked] ?? { forecast: null, closes: null, error: null }), ...part } }));
    api<ForecastResponse>(`${path}/forecast`).then((forecast) => add({ forecast })).catch((e) => add({ error: e.message }));
    api<Prices>(`${path}/prices?period=6M`).then((p) => add({ closes: p.close.slice(-60) })).catch(() => {});
    return () => { current = false; };
  }, [picked]);

  const slabs = useMemo(() => stocks.map((s) => ({
    symbol: s.symbol, ticker: ticker(s.symbol), name: s.name, price: money(s.last_close, s.currency), change: s.change_1d, changeText: pct(s.change_1d, 1),
  })), [stocks]);
  useEffect(() => { scene?.whenPicked(onPick); }, [scene, onPick]);
  useEffect(() => { if (scene && slabs.length) scene.setStocks(slabs); }, [scene, slabs]);
  useEffect(() => { scene?.pick(picked); }, [scene, picked, slabs]);

  const f = info?.forecast, month = f?.forecasts.find((x) => x.days === 21), tomorrow = f?.forecasts.find((x) => x.days === 1);
  useEffect(() => {
    if (!scene || !stock || !info?.closes) return;
    const c = stock.currency;
    scene.setCover(picked, {
      closes: info.closes, predicted: f ? predictedDays(f, 21) : [],
      line1: month ? `In 1 month: ${money(month.expected_price, c, 0)}` : "",
      line2: month ? `Likely ${money(month.low_price, c, 0)} to ${money(month.high_price, c, 0)}` : "Last 60 trading days",
    });
  }, [scene, stock, picked, info, f, month, slabs]);

  const go = (by: number) => stocks.length && onPick(stocks[(at + by + stocks.length) % stocks.length].symbol);

  return (
    <div className="flex flex-1 flex-col" onKeyDown={(e) => {
      if ((e.target as Element).closest("input")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    }}>
      <div className="over3d max-w-[25rem]">
        <h2 className="headline">Pull a stock off the <em>shelf</em></h2>
        <p className="short:text-sm mt-3 text-soft">Green rose on the last trading day and red fell. A stronger colour means a bigger move.</p>
        <div className="mt-4 inline-flex rounded-lg border border-line bg-surface p-1" role="group" aria-label="Market">
          {MARKETS.map(([m, name]) => (
            <button key={m} type="button" onClick={() => onMarket(m)} aria-pressed={m === market}
              className={`min-h-10 rounded-md px-4 text-[0.9375rem] font-medium ${m === market ? "bg-ink text-page" : "text-soft hover:text-ink"}`}>{name}</button>
          ))}
        </div>
      </div>

      <div className="mt-auto max-w-[25rem] rounded-xl border border-line bg-surface p-4 sm:p-5 lg:mb-6" data-solid aria-live="polite">
        {stock ? <>
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-lg font-semibold">{stock.name}</h3>
            <span className={`num text-sm font-semibold ${tone(stock.change_1d)}`}>{pct(stock.change_1d)}</span>
          </div>
          {f && tomorrow ? (
            <dl className="num mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div><dt className="text-muted">Last close</dt><dd className="text-xl font-semibold">{money(stock.last_close, stock.currency)}</dd></div>
              <div><dt className="text-muted">Predicted, {day(tomorrow.target_date).replace(/ \d{4}$/, "")}</dt><dd className="text-xl font-semibold text-predict">{money(tomorrow.expected_price, stock.currency)}</dd></div>
              <div className="short:hidden hidden sm:block"><dt className="text-muted">Direction</dt><dd className="font-semibold">{LEAN[lean(tomorrow)]}</dd></div>
              <div className="short:hidden hidden sm:block"><dt className="text-muted">Chance of a rise</dt><dd className="font-semibold">{pct(tomorrow.p_up, 0, false)}</dd></div>
            </dl>
          ) : <p className="mt-3 min-h-14 text-sm text-soft">{info?.error ? `No prediction for this one: ${info.error}` : "Working out the prediction…"}</p>}
          <Link href={`/stocks/${encodeURIComponent(stock.symbol)}`} className="btn mt-4 w-full">See the full prediction</Link>
        </> : <p className="text-sm text-soft">{total ? "Loading prices…" : "No stocks to show."}</p>}
      </div>

      <div className="mt-3 flex items-center gap-2" data-solid>
        <button type="button" onClick={() => go(-1)} aria-label="Previous stock" className="btn-quiet !min-h-11 !px-4">←</button>
        <button type="button" onClick={() => go(1)} aria-label="Next stock" className="btn-quiet !min-h-11 !px-4">→</button>
        <div className="shelf flex gap-1 overflow-x-auto py-1" role="group" aria-label="Stocks">
          {stocks.map((s) => (
            <button key={s.symbol} type="button" aria-pressed={s.symbol === picked} onClick={() => onPick(s.symbol)}
              ref={(el) => { if (el && s.symbol === picked && el.parentElement) el.parentElement.scrollTo({ left: el.offsetLeft - el.parentElement.offsetLeft - 80, behavior: "smooth" }); }}
              className={`min-h-10 whitespace-nowrap rounded-md px-3 text-sm font-medium ${s.symbol === picked ? "bg-ink text-page" : flat ? "bg-surface text-ink" : "text-soft hover:text-ink"}`}>{ticker(s.symbol)}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
