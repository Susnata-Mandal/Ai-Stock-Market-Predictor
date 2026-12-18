"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import type { ForecastResponse } from "@/lib/api";
import { money, pct, tone } from "@/lib/format";

function Gauge({ p }: { p: number }) {
  const leaning = p > 0.55 ? "Leaning up" : p < 0.45 ? "Leaning down" : "No clear edge";
  const color = p > 0.55 ? "bg-emerald-400" : p < 0.45 ? "bg-rose-400" : "bg-slate-400";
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {f.forecasts.map((x) => (
          <div key={x.horizon} className="card space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-medium text-slate-300">{x.horizon}</h3>
              <span className="text-xs text-slate-500">by {x.target_date}</span>
            </div>
            <div>
              <div className="num text-2xl font-semibold">{money(x.expected_price, currency)}</div>
              <div className={`num text-sm ${tone(x.expected_return)}`}>{pct(x.expected_return)} expected</div>
            </div>
            <div className="num text-xs text-slate-400">
              80% range: {money(x.low_price, currency, 0)} – {money(x.high_price, currency, 0)}
            </div>
            <Gauge p={x.p_up} />
            <div className="num text-xs text-slate-400">Chance of rising: <b className="text-slate-200">{pct(x.p_up, 0, false)}</b></div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card lg:col-span-3">
          <h3 className="mb-1 font-medium">Forecast range</h3>
          <p className="mb-4 text-xs text-slate-400">The line is the expected price; the shaded band is where the price should land 8 times out of 10.</p>
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={fan} margin={{ left: 8, right: 16, top: 8 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} domain={["auto", "auto"]} tickFormatter={(v) => money(v, currency, 0)} width={80} />
                <Tooltip
                  contentStyle={{ background: "#0b1324", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12 }}
                  formatter={(v) => (Array.isArray(v) ? `${money(v[0] as number, currency, 0)} – ${money(v[1] as number, currency, 0)}` : money(v as number, currency))}
                />
                <ReferenceLine y={f.last_close} stroke="#475569" strokeDasharray="4 4" />
                <Area dataKey="band" name="80% range" stroke="none" fill="#38bdf8" fillOpacity={0.18} />
                <Line dataKey="mid" name="Expected" stroke="#34d399" strokeWidth={2.5} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card lg:col-span-2">
          <h3 className="mb-1 font-medium">Why the model thinks this</h3>
          <p className="mb-4 text-xs text-slate-400">Signals that pushed the next-day chance of rising up (green) or down (red).</p>
          <div className="space-y-3">
            {f.drivers.map((d) => (
              <div key={d.feature}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-300">{d.label}</span>
                  <span className={tone(d.effect)}>{d.effect > 0 ? "▲" : "▼"}</span>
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
      <p className="text-xs text-slate-500">
        Model: {f.model}, trained on {f.trained_on}. Forecasts use data up to {f.as_of}. In testing on 2018–2026, next-day
        direction was right about 51% of the time; see the model report before relying on any forecast.
      </p>
    </div>
  );
}
