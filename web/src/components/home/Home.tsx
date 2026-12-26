"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type ForecastResponse, type IndexQuote, type Prices, type Report, type Summary } from "@/lib/api";
import { day, num, pct, tone } from "@/lib/format";
import { predictedDays } from "@/lib/prediction";
import { HORIZON_NAMES, pastTests } from "@/lib/readings";
import { useTheme } from "@/lib/theme";
import SearchBox from "../SearchBox";
import Skeleton from "../Skeleton";
import Sparkline from "../Sparkline";
import DayInIndia from "./DayInIndia";
import type { MarketScene } from "./scene";
import StockShelf from "./StockShelf";

const SHELF = {
  IN: ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "ICICIBANK.NS", "SBIN.NS", "BHARTIARTL.NS", "ITC.NS", "LT.NS", "MARUTI.NS"],
  US: ["AAPL", "NVDA", "MSFT", "GOOGL", "AMZN", "META", "TSLA", "JPM", "WMT", "KO"],
};
export type Market = keyof typeof SHELF;
const DAYS = 70;

/** How far the visitor has scrolled through a tall section, from 0 to 1. */
function useProgress() {
  const ref = useRef<HTMLElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const read = () => {
      const el = ref.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      setAt(Math.round(Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - innerHeight))) * 50) / 50);
    };
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, []);
  return [ref, at] as const;
}

function Stage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`sticky top-0 flex h-svh flex-col overflow-hidden pb-8 pt-24 lg:pb-14 ${className}`}>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6">{children}</div>
    </div>
  );
}

export default function Home() {
  const theme = useTheme();
  const page = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<MarketScene | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<MarketScene | null>(null);
  const [flat, setFlat] = useState(false); // no 3D on this device
  const [indices, setIndices] = useState<IndexQuote[] | null>(null);
  const [road, setRoad] = useState<Prices | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [market, setMarket] = useState<Market>("IN");
  const [stocks, setStocks] = useState<Record<string, Summary>>({});
  const [picked, setPicked] = useState<Record<Market, string>>({ IN: "RELIANCE.NS", US: "AAPL" });
  const [day3d, setDay3d] = useState<number | null>(null);
  const [scoreRef, scoreAt] = useProgress();

  useEffect(() => {
    api<IndexQuote[]>("/api/indices").then(setIndices).catch((e) => setError(e.message));
    api<Prices>(`/api/stocks/${encodeURIComponent("^NSEI")}/prices?period=6M`).then(setRoad).catch(() => {});
    api<ForecastResponse>(`/api/stocks/${encodeURIComponent("^NSEI")}/forecast`).then(setForecast).catch(() => {});
    api<Report>("/api/report").then(setReport).catch(() => {});
  }, []);

  useEffect(() => {
    SHELF[market].forEach((s) => api<Summary>(`/api/stocks/${s}/summary`).then((x) => setStocks((all) => ({ ...all, [s]: x }))).catch(() => {}));
  }, [market]);

  // The 3D code is loaded after the text, so the page can be read right away.
  useEffect(() => {
    let made: MarketScene | null = null, gone = false;
    import("./scene").then(async ({ MarketScene }) => {
      await document.fonts.ready;
      if (gone || !canvas.current || !page.current) return;
      try {
        made = new MarketScene(canvas.current, page.current, document.documentElement.dataset.theme === "light" ? "light" : "dark");
      } catch { setFlat(true); return; }
      made.onLost = () => setFlat(true);
      made.onDay = (i, x, y) => {
        setDay3d(i);
        if (tip.current) tip.current.style.transform = `translate(${Math.min(x + 22, innerWidth - 250)}px, ${Math.max(y - 96, 80)}px)`;
      };
      scene.current = made;
      if (labels.current) made.setLabels(labels.current);
      setReady(made);
    }).catch(() => setFlat(true));
    return () => { gone = true; made?.dispose(); scene.current = null; };
  }, []);

  const bars = useMemo(() => road && {
    dates: road.dates.slice(-DAYS), open: road.open.slice(-DAYS), high: road.high.slice(-DAYS), low: road.low.slice(-DAYS), close: road.close.slice(-DAYS),
  }, [road]);
  useEffect(() => { ready?.setTheme(theme); }, [ready, theme]);
  useEffect(() => { if (ready && bars) ready.setRoad(bars); }, [ready, bars]);
  useEffect(() => { if (ready && forecast) ready.setForecast(predictedDays(forecast)); }, [ready, forecast]);

  const test = pastTests(report, "IN")[1];
  const right = test ? Math.round(test.model * 1000) / 10 : null, simple = test ? Math.round(test.simple * 1000) / 10 : null;
  useEffect(() => { if (ready && right && simple) ready.setScore(Math.round(simple), Math.round(right + 0.01)); }, [ready, right, simple]);

  const shelf = SHELF[market].map((s) => stocks[s]).filter(Boolean);
  const hi = bars ? bars.high.indexOf(Math.max(...bars.high)) : 0, lo = bars ? bars.low.indexOf(Math.min(...bars.low)) : 0;
  const index = (v: number) => num(v, 0, "INR");
  const step = scoreAt < 0.4 ? 0 : scoreAt < 0.7 ? 1 : 2;

  return (
    <div ref={page} className="relative">
      <canvas ref={canvas} aria-hidden className={`pointer-events-none fixed inset-0 h-lvh w-full ${flat ? "hidden" : ""}`} />
      <div ref={labels} className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden>
        {bars && <>
          <div data-tag="high" className="tag3d num"><div>Highest: <b>{index(bars.high[hi])}</b>, {day(bars.dates[hi])}</div></div>
          <div data-tag="low" className="tag3d num"><div>Lowest: <b>{index(bars.low[lo])}</b>, {day(bars.dates[lo])}</div></div>
        </>}
        {forecast?.forecasts.map((f) => (
          <div key={f.days} data-tag={`f${f.days}`} className="tag3d num"><div>{HORIZON_NAMES[f.horizon] ?? f.horizon}</div></div>
        ))}
      </div>
      <div ref={tip} aria-hidden className={`num pointer-events-none fixed left-0 top-0 z-40 rounded-lg border border-line bg-surface px-3 py-2 text-sm ${day3d == null || !bars ? "hidden" : ""}`}>
        {day3d != null && bars && <>
          <b>{day(bars.dates[day3d])}</b>
          <div className="text-soft">Opened {index(bars.open[day3d])}</div>
          <div className={bars.close[day3d] >= bars.open[day3d] ? "text-up" : "text-down"}>
            {bars.close[day3d] >= bars.open[day3d] ? "▲" : "▼"} Closed {index(bars.close[day3d])}
          </div>
        </>}
      </div>

      <section data-scene="hero" className="relative h-svh min-h-[36rem]">
        <Stage>
          <div className="over3d w-full max-w-[40rem] lg:my-auto">
            <h1 className="display">See where a stock may go <em className="text-predict">next</em></h1>
            <p className="lead mt-5 max-w-[30rem]">Forecasts for Indian and US shares, with the chance of a rise and a likely price range.</p>
            <div className="mt-7 max-w-[26rem]" data-solid><SearchBox large /></div>
          </div>
          <p className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-soft lg:mt-0">
            <span>The Nifty 50 index, day by day</span>
            <span className="flex items-center gap-2"><i className="h-3 w-3 rounded-[3px] bg-[#ffab1a]" />What the model predicts</span>
          </p>
        </Stage>
      </section>

      {error && (
        <div role="alert" className="card relative mx-4 max-w-xl sm:mx-6">
          <b>The prices could not be loaded.</b> Check that the prediction server is running, then refresh this page. ({error})
        </div>
      )}

      <section data-scene="history" className={`relative ${flat ? "" : "h-[270vh]"}`}>
        <Stage>
          <div className="over3d max-w-[34rem]">
            <h2 className="headline">Every bar is one <em>real</em> trading day</h2>
            <p className="lead mt-4">Green days closed higher than they opened. Red days closed lower. <span className="hidden sm:inline">Point at any bar to see its date and prices.</span></p>
          </div>
        </Stage>
      </section>

      <section data-scene="forecast" className={`relative ${flat ? "" : "h-[260vh]"}`}>
        <Stage>
          <div className="over3d w-full max-w-[33rem] lg:my-auto">
            <h2 className="headline">Then the model looks <em>ahead</em></h2>
            <p className="lead mt-4 max-w-[29rem]">The orange shape is the likely range. In past tests on Nifty 50 shares, the real price stayed inside it about 8 times out of 10.</p>
            {forecast ? (
              <div className="mt-5 max-w-[29rem]" data-solid>
                <table className="num w-full text-[0.9375rem]">
                  <thead className="text-left text-xs text-muted"><tr><th className="pb-1 font-normal">Nifty 50</th><th className="pb-1 text-right font-normal">Predicted</th><th className="pb-1 text-right font-normal">Likely range</th></tr></thead>
                  <tbody className="divide-y divide-line border-y border-line">
                    {forecast.forecasts.map((f) => (
                      <tr key={f.days}>
                        <td className="py-2">{HORIZON_NAMES[f.horizon] ?? f.horizon}</td>
                        <td className="py-2 text-right font-semibold text-predict">{index(f.expected_price)}</td>
                        <td className="py-2 text-right text-soft">{index(f.low_price)} to {index(f.high_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted">Last close {index(forecast.last_close)} on {day(forecast.as_of)}. The further ahead, the wider the range.</p>
              </div>
            ) : <Skeleton className="mt-5 h-44" />}
          </div>
        </Stage>
      </section>

      <section id="choose" data-scene="choose" className={`relative ${flat ? "" : "h-[165vh]"}`}>
        <Stage>
          <StockShelf scene={ready} flat={flat} stocks={shelf} total={SHELF[market].length} market={market} onMarket={setMarket}
            picked={picked[market]} onPick={(s) => setPicked((p) => ({ ...p, [market]: s }))} />
        </Stage>
      </section>

      <section ref={scoreRef} data-scene="score" className={`relative ${flat ? "" : "h-[330vh]"}`}>
        <Stage>
          <div className="over3d w-full max-w-[31rem] lg:my-auto">
            <h2 className="headline">How often is it <em>right</em>?</h2>
            <p className="lead mt-4">Picture 100 next-day predictions. Orange coins are the ones that got up or down right.</p>
            {test && right != null && simple != null ? (
              <ol className="mt-6 space-y-1">
                {([
                  [50, "A coin flip", "Pure luck."],
                  [simple, "A simple guess", "Always says whichever was more common before, up or down."],
                  [right, "This model", "Uses overnight moves abroad, on Nifty 50 shares, 2018 to 2026."],
                ] as const).map(([value, name, about], i) => (
                  <li key={name} aria-current={i === step ? "step" : undefined}
                    className={`grid grid-cols-[6.2rem_1fr] items-baseline gap-4 rounded-lg px-3 py-2.5 transition-[opacity,background-color] duration-300 ${i === step ? "bg-surface" : "opacity-75"}`}>
                    <span className={`num text-3xl font-semibold ${i === 2 ? "text-predict" : ""}`}>{value}%</span>
                    <span><b className="font-semibold">{name}</b><span className={`text-sm text-soft ${i === step ? "block" : "hidden sm:block"}`}>{about}</span></span>
                  </li>
                ))}
              </ol>
            ) : <Skeleton className="mt-6 h-52" />}
            <p className={`mt-4 max-w-[28rem] text-sm text-soft transition-opacity duration-300 ${step === 2 || flat ? "" : "lg:opacity-0"}`}>
              A small edge, and nearly all of it is in the first price of the day, so it is not a way to make money.{" "}
              <Link href="/report" className="font-semibold text-ink underline underline-offset-4">Read the model report</Link>
            </p>
          </div>
        </Stage>
      </section>

      <div data-scene="flat" className="relative">
        <section className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6 lg:pb-32">
          <h2 className="headline max-w-3xl">Four markets at the last <em>close</em></h2>
          <div className="card mt-10 py-0 sm:py-0 [&>*:last-child]:border-b-0">
            {(indices ?? Array.from({ length: 4 }, () => null)).map((ix, i) => ix ? (
              <Link key={ix.symbol} href={`/stocks/${encodeURIComponent(ix.symbol)}`}
                className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-b border-line py-5 transition-colors hover:bg-raised/40 sm:grid-cols-[1.1fr_1.6fr_1fr_1fr] sm:px-3">
                <span><b className="text-xl font-semibold">{ix.name}</b><span className="block text-sm text-muted">{ix.market === "IN" ? "India" : "United States"}, {day(ix.as_of)}</span></span>
                <span className="order-last col-span-2 sm:order-none sm:col-span-1">
                  <Sparkline data={ix.spark} label={`${ix.name} closing level over the last 60 trading days`} height={56} />
                  <span className="text-xs text-muted">Last 60 trading days</span>
                </span>
                <span className="num text-right text-2xl font-semibold sm:text-3xl">{num(ix.last, 0, ix.market === "IN" ? "INR" : "USD")}</span>
                <span className="num col-span-2 flex justify-between gap-4 sm:col-span-1 sm:block sm:text-right">
                  <span className={`block font-semibold ${tone(ix.change_1d)}`}>{pct(ix.change_1d)} on the day</span>
                  <span className="block text-sm text-muted">{pct(ix.change_1y, 1)} in a year</span>
                </span>
              </Link>
            ) : <Skeleton key={i} className="my-4 h-20" />)}
          </div>
        </section>

        <section className="border-y border-line bg-surface/90">
          <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
            <h2 className="headline max-w-4xl">The next-day forecast changes <em>overnight</em></h2>
            <p className="lead mt-4 max-w-2xl">
              Foreign markets trade while India sleeps, and that says a lot about how Indian shares will open. So there are two forecasts: one in the evening, and a better one in the morning.
            </p>
            <DayInIndia tests={test} />
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
          <div className="over3d grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.15fr]">
          <h2 className="headline">Saved before anyone <em>knows</em> the answer</h2>
          <div className="lg:pt-2">
            <p className="lead">Each forecast is written down with its date and time before the closing price is known, and is never changed. The real price is filled in beside it later.</p>
            <p className="mt-5 text-soft">Every stock page shows its saved forecasts, and a year of tests on days the model had never seen, including the ones it got wrong.</p>
            <Link href={`/stocks/${picked.IN}`} className="btn-quiet mt-7">See a stock&apos;s past predictions</Link>
          </div>
          </div>
        </section>
      </div>

      <section data-scene="end" className={`relative ${flat ? "" : "h-[150vh]"}`}>
        <Stage className="text-center">
          <div className="over3d mx-auto w-full max-w-3xl">
            <h2 className="headline">Which stock do you want to <em>check</em>?</h2>
            <p className="lead mx-auto mt-4 max-w-xl text-balance">Every Nifty 50 and S&amp;P 500 share is here. You can also type any NSE, BSE or US symbol.</p>
            <div className="mx-auto mt-7 max-w-[28rem] text-left" data-solid><SearchBox large /></div>
          </div>
        </Stage>
      </section>
    </div>
  );
}
