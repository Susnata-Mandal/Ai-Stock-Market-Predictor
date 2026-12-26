"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type ConfidenceReport, type Forecast, type ForecastResponse, type Level, type LevelResult, type Opening, type Report } from "@/lib/api";
import { day, money, pct, tone } from "@/lib/format";
import { forecastSummary, HORIZON_NAMES, lean, pastTests } from "@/lib/readings";

function Gauge({ f }: { f: Forecast }) {
  const p = f.p_up;
  const l = lean(f);
  const leaning = { up: "Leaning up", down: "Leaning down", unclear: "No clear direction" }[l];
  const color = { up: "bg-emerald-400", down: "bg-rose-400", unclear: "bg-slate-300" }[l];
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-slate-400">
        <span>Down</span>
        <span className="font-medium text-slate-200">{leaning}</span>
        <span>Up</span>
      </div>
      <div className="relative h-2 rounded-full bg-gradient-to-r from-rose-500/40 via-slate-500/30 to-emerald-500/40">
        <div className={`absolute -top-1 h-4 w-1.5 rounded ${color}`} style={{ left: `calc(${p * 100}% - 3px)` }} />
      </div>
    </div>
  );
}

const SURE: Record<Level, { name: string; style: string }> = {
  high: { name: "High confidence", style: "border-emerald-400/40 text-emerald-300" },
  medium: { name: "Medium confidence", style: "border-amber-400/40 text-amber-200" },
  low: { name: "Low confidence", style: "border-white/20 text-slate-300" },
};

function Sure({ level }: { level: Level }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs ${SURE[level].style}`}>{SURE[level].name}</span>;
}

/** Will the share open above or below its last close? */
function OpeningCard({ o, test }: { o: Opening; test?: LevelResult }) {
  const up = (o.p_up ?? 0) > 0.5;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div>
          <h3 className="font-medium text-white">Next opening</h3>
          <p className="text-xs text-slate-400">First price on {day(o.date)}, compared with the last close</p>
        </div>
        {o.p_up != null && (
          <div className="flex flex-wrap items-center gap-3">
            <span className={`text-lg font-semibold ${up ? "text-emerald-400" : "text-rose-400"}`}>
              {up ? "▲ Likely to open higher" : "▼ Likely to open lower"}
            </span>
            <span className="num text-sm text-slate-300">{pct(up ? o.p_up : 1 - o.p_up, 0, false)} chance</span>
            {o.confidence && <Sure level={o.confidence} />}
          </div>
        )}
      </div>
      <p className="num mt-3 text-sm text-slate-400">
        {o.p_up == null
          ? "This depends on how markets abroad move first. It appears in the morning, Indian time, once the US market has closed."
          : <>
              {test && <>In tests on the last two years, opening predictions this sure were right <b className="text-slate-200">{pct(test.recent_right, 0, false)}</b> of the time. A simple guess was right {pct(test.recent_simple_right, 0, false)} on the same days. </>}
              This is only about the first price of the day. By then the overnight news is already in the price, so it is not a way to make money.
            </>}
      </p>
    </div>
  );
}

export default function ForecastPanel({ f, currency }: { f: ForecastResponse; currency: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [sure, setSure] = useState<ConfidenceReport>({});
  useEffect(() => {
    api<Report>("/api/report").then(setReport).catch(() => {});
    api<ConfidenceReport>("/api/report/confidence").then(setSure).catch(() => {});
  }, []);
  const tests = pastTests(report, f.market);
  const atLevel = (what: "close" | "opening", level: Level | null | undefined) =>
    sure[f.market]?.[what]?.find((r) => r.level === level);

  return (
    <div className="space-y-4">
      <p className="text-lg text-slate-200"><b className="text-white">In short:</b> {forecastSummary(f.forecasts)}</p>
      {f.opening && <OpeningCard o={f.opening} test={atLevel("opening", f.opening.confidence)} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {f.forecasts.map((x) => {
          // "Confident" next to "No clear direction" would contradict itself.
          const level = lean(x) === "unclear" ? null : x.confidence;
          const levelTest = atLevel("close", level);
          return (
          <div key={x.horizon} className="card space-y-3">
            <div>
              <h3 className="font-medium text-white">{HORIZON_NAMES[x.horizon] ?? x.horizon}</h3>
              <p className="text-xs text-slate-400">{x.days > 1 ? "Around " : ""}{day(x.target_date)}</p>
            </div>
            <div>
              <div className="text-xs text-slate-400">Predicted price</div>
              <div className="num text-2xl font-semibold text-yellow-300">{money(x.expected_price, currency)}</div>
              <div className={`num text-sm ${tone(x.expected_return)}`}>{pct(x.expected_return)} from the last close</div>
            </div>
            <div className="num text-xs text-slate-400">
              Likely between <b className="text-slate-200">{money(x.low_price, currency, 0)}</b> and <b className="text-slate-200">{money(x.high_price, currency, 0)}</b>
            </div>
            <Gauge f={x} />
            <div className="num text-xs text-slate-400">Chance of rising: <b className="text-slate-200">{pct(x.p_up, 0, false)}</b></div>
            {level && <Sure level={level} />}
            {tests[x.days] && (
              <div className="num border-t border-white/10 pt-3 text-xs text-slate-400">
                In past tests, up or down was right <b className="text-slate-200">{pct(x.includes_overnight ? tests[x.days].model : tests[x.days].evening ?? tests[x.days].model, 0, false)}</b> of the time.
                A simple guess was right {pct(tests[x.days].simple, 0, false)}.
                {level && levelTest && <> In the last two years, {SURE[level].name.toLowerCase()} predictions were right <b className="text-slate-200">{pct(levelTest.recent_right, 0, false)}</b> of the time, a simple guess {pct(levelTest.recent_simple_right, 0, false)}.</>}
              </div>
            )}
          </div>
          );
        })}
      </div>
      <p className="text-sm text-slate-400">
        <b className="text-slate-200">How far to trust this:</b>{" "}
        {tests[1]
          ? "the tests above were done on earlier years the model had not seen. 50% is a coin flip, so treat the direction as a weak hint and look at the likely range first."
          : "this market has not been tested on past years yet, so treat it as an experiment."}{" "}
        See the <Link href="/report" className="underline hover:text-white">model report</Link>. Model: {f.model}, trained on {f.trained_on}.
        {f.forecasts.some((x) => x.includes_overnight)
          ? " The next-day prediction includes how foreign markets moved since the last close."
          : " The next-day prediction does not yet include how foreign markets move before the next opening. It is updated once that is known."}
      </p>
    </div>
  );
}

/** Which signals pushed the next-day prediction up or down. */
export function Drivers({ f }: { f: ForecastResponse }) {
  const maxEffect = Math.max(...f.drivers.map((d) => Math.abs(d.effect)), 1e-9);
  return (
    <section>
      <h2 className="text-2xl font-semibold tracking-tight">Why the model says this</h2>
      <p className="mb-4 mt-1 text-sm text-slate-400">
        The signals that mattered most for the next trading day. A longer bar means a stronger influence.
      </p>
      <div className="card grid gap-x-10 gap-y-4 md:grid-cols-2">
        {f.drivers.map((d) => (
          <div key={d.feature}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-slate-200">{d.label}</span>
              <span className={tone(d.effect)}>{d.effect > 0 ? "▲ pushes up" : "▼ pushes down"}</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/5">
              <div className={`h-1.5 rounded-full ${d.effect > 0 ? "bg-emerald-400" : "bg-rose-400"}`}
                style={{ width: `${(Math.abs(d.effect) / maxEffect) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
