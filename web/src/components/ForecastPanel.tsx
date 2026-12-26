"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type Forecast, type ForecastResponse, type Report } from "@/lib/api";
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

export default function ForecastPanel({ f, currency }: { f: ForecastResponse; currency: string }) {
  const [report, setReport] = useState<Report | null>(null);
  useEffect(() => {
    api<Report>("/api/report").then(setReport).catch(() => {});
  }, []);
  const tests = pastTests(report, f.market);

  return (
    <div className="space-y-4">
      <p className="text-lg text-slate-200"><b className="text-white">In short:</b> {forecastSummary(f.forecasts)}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {f.forecasts.map((x) => (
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
            {tests[x.days] && (
              <div className="num border-t border-white/10 pt-3 text-xs text-slate-400">
                In past tests, up or down was right <b className="text-slate-200">{pct(x.includes_overnight ? tests[x.days].model : tests[x.days].evening ?? tests[x.days].model, 0, false)}</b> of the time.
                A simple guess was right {pct(tests[x.days].simple, 0, false)}.
              </div>
            )}
          </div>
        ))}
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
