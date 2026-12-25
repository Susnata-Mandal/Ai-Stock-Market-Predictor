"use client";

import Link from "next/link";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import type { Forecast, ForecastResponse } from "@/lib/api";
import { cur, day, money, pct, tone } from "@/lib/format";
import { forecastSummary, HORIZON_NAMES, lean } from "@/lib/readings";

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
  const fan = [
    { label: "Today", mid: f.last_close, band: [f.last_close, f.last_close] as [number, number] },
    ...f.forecasts.map((x) => ({ label: x.horizon, mid: x.expected_price, band: [x.low_price, x.high_price] as [number, number] })),
  ];
  const maxEffect = Math.max(...f.drivers.map((d) => Math.abs(d.effect)), 1e-9);

  return (
    <div className="space-y-6">
      <p className="text-lg text-slate-200"><b className="text-white">In short:</b> {forecastSummary(f.forecasts)}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {f.forecasts.map((x) => (
          <div key={x.horizon} className="card space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-medium text-slate-200">{HORIZON_NAMES[x.horizon] ?? x.horizon}</h3>
              <span className="text-xs text-slate-400">{x.days > 1 && `around ${day(x.target_date)}`}</span>
            </div>
            <div>
              <div className="text-xs text-slate-400">Expected price</div>
              <div className="num text-2xl font-semibold">{money(x.expected_price, currency)}</div>
              <div className={`num text-sm ${tone(x.expected_return)}`}>{pct(x.expected_return)} from today</div>
            </div>
            <div className="num text-xs text-slate-400">
              Likely between <b className="text-slate-200">{money(x.low_price, currency, 0)}</b> and <b className="text-slate-200">{money(x.high_price, currency, 0)}</b>
            </div>
            <Gauge f={x} />
            <div className="num text-xs text-slate-400">Chance of rising: <b className="text-slate-200">{pct(x.p_up, 0, false)}</b></div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card lg:col-span-3">
          <h3 className="mb-1 font-medium">Expected price over the next 3 months</h3>
          <p className="mb-3 text-xs text-slate-400">The further ahead, the less certain the model is, so the shaded area gets wider.</p>
          <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-2 border-emerald-400" />Expected price</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-4 rounded-[2px] bg-sky-400/30" />Likely range (the price should land here about 8 times out of 10)</span>
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-2 border-dashed border-slate-500" />Today&apos;s price</span>
          </div>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={fan} margin={{ left: 12, right: 24, top: 8, bottom: 16 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} label={{ value: "How far ahead", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 12 }} />
                <YAxis stroke="#94a3b8" fontSize={12} domain={["auto", "auto"]} tickFormatter={(v) => money(v, currency, 0)} width={84}
                  label={{ value: `Share price (${cur(currency)})`, angle: -90, position: "insideLeft", offset: -4, fill: "#94a3b8", fontSize: 12, style: { textAnchor: "middle" } }} />
                <Tooltip
                  contentStyle={{ background: "#0b1324", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12 }}
                  formatter={(v) => (Array.isArray(v) ? `${money(v[0] as number, currency, 0)} – ${money(v[1] as number, currency, 0)}` : money(v as number, currency))}
                />
                <ReferenceLine y={f.last_close} stroke="#475569" strokeDasharray="4 4" />
                <Area dataKey="band" name="Likely range" stroke="none" fill="#38bdf8" fillOpacity={0.18} />
                <Line dataKey="mid" name="Expected price" stroke="#34d399" strokeWidth={2.5} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card lg:col-span-2">
          <h3 className="mb-1 font-medium">What influenced the next-day forecast</h3>
          <p className="mb-4 text-xs text-slate-400">A longer bar means a stronger influence on the chance of rising on the next trading day.</p>
          <div className="space-y-3">
            {f.drivers.map((d) => (
              <div key={d.feature}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">{d.label}</span>
                  <span className={tone(d.effect)}>{d.effect > 0 ? "▲ pushes up" : "▼ pushes down"}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/5">
                  <div
                    className={`h-1.5 rounded-full ${d.effect > 0 ? "bg-emerald-400" : "bg-rose-400"}`}
                    style={{ width: `${(Math.abs(d.effect) / maxEffect) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="text-sm text-slate-400">
        <b className="text-slate-200">How far to trust this:</b> in tests on Nifty 50 stocks (2018–2026), the next-day direction was
        right about 51% of the time, close to a coin flip. See the <Link href="/report" className="underline hover:text-white">model report</Link>.
        Model: {f.model}, trained on {f.trained_on}.
      </p>
    </div>
  );
}
