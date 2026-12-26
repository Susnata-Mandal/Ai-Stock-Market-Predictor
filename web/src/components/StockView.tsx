"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type ForecastResponse, type News, type Prices, type Summary } from "@/lib/api";
import { day, money, pct, tone } from "@/lib/format";
import { predictedDays } from "@/lib/prediction";
import { usePalette } from "@/lib/theme";
import ForecastPanel, { Drivers } from "./ForecastPanel";
import NewsPanel from "./NewsPanel";
import PastPredictions from "./PastPredictions";
import PriceChart, { averagesIn } from "./PriceChart";
import Skeleton from "./Skeleton";

const PERIODS: [string, string][] = [["1M", "1 month"], ["6M", "6 months"], ["1Y", "1 year"], ["3Y", "3 years"], ["5Y", "5 years"], ["MAX", "All"]];
const MAIN_AVERAGES = ["sma50", "sma200"];

function SectionTitle({ title, about }: { title: string; about: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-2xl sm:text-3xl">{title}</h2>
      <p className="mt-1.5 text-muted">{about}</p>
    </div>
  );
}

function Toggle({ on, color, look = "solid", onClick, children }: {
  on: boolean; color: string; look?: "solid" | "dashed" | "dotted"; onClick: () => void; children: ReactNode;
}) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`flex items-center gap-2 rounded-lg border px-3 py-1 text-sm ${on ? "border-line bg-raised text-ink" : "border-line text-muted hover:bg-raised"}`}>
      <i className="inline-block w-4 border-t-2" style={{ borderColor: color, borderStyle: look, opacity: on ? 1 : 0.45 }} />
      {children}
    </button>
  );
}

export default function StockView({ symbol }: { symbol: string }) {
  const palette = usePalette();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pError, setPError] = useState<string | null>(null);
  const [fError, setFError] = useState<string | null>(null);
  const [news, setNews] = useState<News | null>(null);
  const [nError, setNError] = useState<string | null>(null);
  const [period, setPeriod] = useState("6M");
  const [showPrediction, setShowPrediction] = useState(true);
  const [mas, setMas] = useState<string[]>([]);
  const [bb, setBb] = useState(false);
  const [moreLines, setMoreLines] = useState(false);
  const [momentum, setMomentum] = useState(false);

  useEffect(() => {
    let current = true;
    api<Summary>(`/api/stocks/${encodeURIComponent(symbol)}/summary`)
      .then((x) => current && setSummary(x)).catch((e) => current && setError(e.message));
    api<ForecastResponse>(`/api/stocks/${encodeURIComponent(symbol)}/forecast`)
      .then((x) => current && setForecast(x)).catch((e) => current && setFError(e.message));
    api<News>(`/api/stocks/${encodeURIComponent(symbol)}/news`)
      .then((x) => current && setNews(x)).catch((e) => current && setNError(e.message));
    return () => { current = false; };
  }, [symbol]);

  useEffect(() => {
    let current = true; // ignore a slow answer for a period that is no longer selected
    api<Prices>(`/api/stocks/${encodeURIComponent(symbol)}/prices?period=${period}`)
      .then((x) => { if (current) { setPrices(x); setPError(null); } }).catch((e) => current && setPError(e.message));
    return () => { current = false; };
  }, [symbol, period]);

  // With only 1 month of real prices on screen, 1 month of prediction keeps the graph balanced.
  const predicted = useMemo(
    () => (forecast && showPrediction ? predictedDays(forecast, period === "1M" ? 21 : undefined) : []),
    [forecast, showPrediction, period]);

  if (error)
    return (
      <div className="card space-y-3">
        <h1 className="text-xl font-semibold">Could not open {symbol}</h1>
        <p className="text-soft">{error}</p>
        <Link href="/" className="btn">Back to Home</Link>
      </div>
    );
  if (!summary) return <Skeleton className="h-96" />;
  const c = summary.currency;
  const isIndex = summary.symbol.startsWith("^");
  const toggleAverage = (key: string) => setMas((cur) => (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]));
  const averages = averagesIn(palette).filter((a) => moreLines || MAIN_AVERAGES.includes(a.key) || mas.includes(a.key));

  const stats: [string, string, string, string?][] = [
    ["Past month", pct(summary.change_1m), "Price change", tone(summary.change_1m)],
    ["Past year", pct(summary.change_1y), "Price change", tone(summary.change_1y)],
    ["Lowest and highest", `${money(summary.low_52w, c, 0)} – ${money(summary.high_52w, c, 0)}`, "Over the past year"],
    ["Yearly volatility", pct(summary.volatility_1y, 1, false), "How much the price swings; higher is riskier"],
    ["Worst fall", pct(summary.max_drawdown, 1), `Biggest drop from a peak since ${summary.first_date.slice(0, 4)}`],
  ];

  return (
    <div className="sheet mx-auto w-full max-w-7xl space-y-14 px-4 py-10 sm:px-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted">
            <span>{summary.symbol}</span>
            <span className="chip">{isIndex ? "Index" : summary.market === "IN" ? (summary.symbol.endsWith(".BO") ? "BSE" : "NSE") : "US"}</span>
          </div>
          <h1 className="mt-1 text-4xl leading-tight sm:text-5xl">{summary.name}</h1>
        </div>
        <div className="sm:text-right">
          <div className="num text-4xl font-semibold">{money(summary.last_close, c)}</div>
          <div className={`num ${tone(summary.change_1d)}`}>{pct(summary.change_1d)} on the day</div>
          <div className="text-xs text-muted">Closing price, {day(summary.as_of)}</div>
        </div>
      </section>
      {summary.note && <div className="card border-predict text-sm text-ink">{summary.note}</div>}

      <section>
        <SectionTitle title="AI prediction" about="Where the model expects the price to go next. These are estimates, not promises." />
        {news?.alert && (
          <div role="note" className="card mb-4 border-predict text-sm text-ink">
            <b className="text-ink">Check the news first.</b> {news.alert.message}
          </div>
        )}
        {forecast ? <ForecastPanel f={forecast} currency={c} /> : fError ? (
          <div className="card text-sm text-soft">No prediction for this one: {fError}</div>
        ) : <Skeleton className="h-72" />}
      </section>

      <section>
        <SectionTitle title="Graphs" about="Point at any graph, or tap it on a phone, to see the numbers for that day." />
        <div className="card">
          <div className="mb-6 space-y-3 border-b border-line pb-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-full text-sm text-muted sm:w-32">Real prices for</span>
              {PERIODS.map(([p, name]) => (
                <button key={p} onClick={() => setPeriod(p)} aria-pressed={p === period}
                  className={`rounded-lg px-3 py-1 text-sm ${p === period ? "bg-ink text-page" : "bg-raised/60 text-soft hover:bg-raised"}`}>
                  {name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-full text-sm text-muted sm:w-32">Show on graph</span>
              {forecast && (
                <Toggle color={palette.predict} look="dotted" on={showPrediction} onClick={() => setShowPrediction(!showPrediction)}>Prediction</Toggle>
              )}
              {averages.map((a) => (
                <Toggle key={a.key} color={a.color} on={mas.includes(a.key)} onClick={() => toggleAverage(a.key)}>{a.days}-day average</Toggle>
              ))}
              {(moreLines || bb) && <Toggle color={palette.band} look="dashed" on={bb} onClick={() => setBb(!bb)}>Bollinger bands</Toggle>}
              <button onClick={() => setMoreLines(!moreLines)} aria-expanded={moreLines} className="px-2 py-1 text-sm text-muted underline hover:text-ink">
                {moreLines ? "Fewer lines" : "More lines"}
              </button>
            </div>
          </div>
          {pError && <p className="mb-4 text-sm text-down">These prices could not be loaded: {pError}</p>}
          {prices ? <PriceChart data={prices} predicted={predicted} mas={mas} bollinger={bb} momentum={momentum} />
            : !pError && <Skeleton className="h-[620px]" />}
          <button onClick={() => setMomentum(!momentum)} aria-expanded={momentum}
            className="mt-6 w-full rounded-xl border border-line bg-raised/60 px-4 py-3 text-sm font-medium text-ink hover:bg-raised">
            {momentum ? "Hide the momentum graphs" : "Show 2 more graphs: RSI and MACD (momentum)"}
          </button>
        </div>
      </section>

      <section>
        <SectionTitle title="Past predictions" about="What the model would have predicted over the last year, next to what really happened." />
        <PastPredictions symbol={symbol} currency={c} />
      </section>

      {forecast && <Drivers f={forecast} />}

      <section>
        <SectionTitle title="Key numbers" about="How this price has behaved so far." />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {stats.map(([k, v, about, cls]) => (
            <div key={k} className="card py-4">
              <div className="text-sm text-soft">{k}</div>
              <div className={`num mt-1 text-lg font-semibold ${cls ?? ""}`}>{v}</div>
              <div className="mt-1 text-xs text-muted">{about}</div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle title="News" about="Recent headlines, and whether they sound positive or negative." />
        <NewsPanel news={news} error={nError} />
      </section>
    </div>
  );
}
