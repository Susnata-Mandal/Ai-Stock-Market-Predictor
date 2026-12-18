"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, type Report } from "@/lib/api";
import { pct } from "@/lib/format";
import Skeleton from "./Skeleton";

const COLORS: Record<string, string> = {
  "No-change baseline": "#64748b", "Average-drift baseline": "#94a3b8", "Momentum rule": "#f59e0b",
  LightGBM: "#38bdf8", GRU: "#34d399", LSTM: "#a78bfa",
};

const label = (tag: string) => {
  const m = tag.match(/^(\w+?)_h(\d+)/);
  if (!m) return tag;
  const h = { "1": "next day", "5": "1 week", "21": "1 month", "63": "3 months" }[m[2]] ?? `${m[2]} days`;
  return `${m[1] === "nifty50" ? "Nifty 50" : "S&P 500"} · ${h}${tag.includes("gru") ? " · with GRU (2024–26)" : ""}`;
};

export default function ReportView() {
  const [report, setReport] = useState<Report | null>(null);
  const [tag, setTag] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Report>("/api/report")
      .then((r) => {
        const order = (t: string) => Number(t.match(/_h(\d+)/)?.[1] ?? 999) + (t.includes("gru") ? 0.5 : 0);
        const sorted = Object.fromEntries(Object.entries(r).sort(([a], [b]) => order(a) - order(b)));
        setReport(sorted);
        setTag(Object.keys(sorted)[0] ?? "");
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="card text-rose-300">{error}</div>;
  if (!report) return <Skeleton className="h-96" />;
  const entry = report[tag];
  const models = entry ? entry.summary.map((r) => String(r.model)) : [];

  return (
    <div className="space-y-8">
      <div className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Model report card</h1>
        <p className="text-slate-400">
          Every number here comes from walk-forward testing: each model is trained only on earlier years, then scored on the
          next year it has never seen, and compared with simple baselines. Next-day accuracy of 51–55% is normal even for
          professionals; anything far higher usually means a mistake.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {Object.keys(report).map((t) => (
          <button key={t} onClick={() => setTag(t)}
            className={`rounded-lg px-3 py-1.5 text-sm ${t === tag ? "bg-emerald-400 text-slate-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}>
            {label(t)}
          </button>
        ))}
      </div>

      {entry && (
        <>
          <div className="card overflow-x-auto">
            <table className="num w-full text-sm">
              <thead className="text-left text-xs text-slate-400">
                <tr>
                  <th className="py-2">Model</th><th>Direction right</th><th>AUC</th><th>Rank correlation</th>
                  <th>Forecast vs actual</th><th>80% range hit</th><th>Predictions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {entry.summary.map((r) => (
                  <tr key={String(r.model)}>
                    <td className="py-2 font-medium">
                      <i className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: COLORS[String(r.model)] }} />
                      {String(r.model)}
                    </td>
                    <td>{pct(r.direction_accuracy as number, 1, false)}</td>
                    <td>{(r.auc as number)?.toFixed(3)}</td>
                    <td>{(r.rank_ic as number | null)?.toFixed(3) ?? "–"}</td>
                    <td>{(r.corr_pred_actual as number)?.toFixed(3)}</td>
                    <td>{pct(r.range_coverage_80 as number, 1, false)}</td>
                    <td>{Number(r.n_predictions).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">
              AUC 0.5 = no skill. Rank correlation: does the model rank each day&apos;s winners above the losers. Range hit should be close to 80%.
            </p>
          </div>

          {entry.by_year && (
            <div className="card">
              <h3 className="mb-1 font-medium">Direction accuracy by test year, compared with a coin flip</h3>
              <p className="mb-4 text-xs text-slate-400">Bars show percentage points above (or below) 50%. A bar of +2 means the model was right 52% of the time that year.</p>
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={entry.by_year.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k === "fold" || v == null ? v : ((v as number) - 0.5) * 100])))}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" />
                    <XAxis dataKey="fold" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} tickFormatter={(v) => `${v > 0 ? "+" : ""}${v} pts`} width={60} />
                    <Tooltip contentStyle={{ background: "#0b1324", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12 }}
                      formatter={(v) => `${(50 + (v as number)).toFixed(1)}% right`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine y={0} stroke="#e2e8f0" />
                    {models.map((m) => <Bar key={m} dataKey={m} fill={COLORS[m] ?? "#fff"} radius={[3, 3, 0, 0]} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {entry.backtest && (
            <div className="card">
              <h3 className="mb-1 font-medium">Trading test (after 0.1% costs per trade)</h3>
              <p className="mb-4 text-xs text-slate-400">Hold each stock on days the model says “up” is more likely than not, versus simply holding all of them.</p>
              <table className="num w-full text-sm">
                <thead className="text-left text-xs text-slate-400">
                  <tr><th className="py-2">Strategy</th><th>Total return</th><th>Per year</th><th>Sharpe ratio</th><th>Worst fall</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {[...entry.backtest].sort((a, b) => (a.strategy === "Buy and hold" ? -1 : b.strategy === "Buy and hold" ? 1 : 0)).map((r) => (
                    <tr key={String(r.strategy)}>
                      <td className="py-2 font-medium">{String(r.strategy)}</td>
                      <td>{pct(Number(r.total_return), 1)}</td>
                      <td>{pct(Number(r.cagr), 1)}</td>
                      <td>{Number(r.sharpe).toFixed(2)}</td>
                      <td>{pct(Number(r.max_drawdown), 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
