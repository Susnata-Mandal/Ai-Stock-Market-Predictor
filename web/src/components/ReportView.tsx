"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, type ConfidenceReport, type LevelResult, type Report, type ReportEntry } from "@/lib/api";
import { pct } from "@/lib/format";
import Skeleton from "./Skeleton";

const MODELS: Record<string, { name: string; about: string; color: string }> = {
  LightGBM: { name: "LightGBM", about: "Machine learning. Makes the predictions on this site.", color: "#38bdf8" },
  "LightGBM evening": { name: "LightGBM, evening", about: "The same model right after the close, before overnight moves abroad are known.", color: "#0e7490" },
  GRU: { name: "GRU", about: "Deep learning (a neural network that reads 30 days at a time).", color: "#34d399" },
  LSTM: { name: "LSTM", about: "Deep learning (a neural network that reads 30 days at a time).", color: "#a78bfa" },
  "No-change baseline": { name: "Simple guess", about: "Always picks whichever was more common before, up or down.", color: "#94a3b8" },
  "Momentum rule": { name: "Follow the trend", about: "If it rose last month, guess it keeps rising.", color: "#f59e0b" },
};
// Same up-or-down guesses as the simple guess, so showing it too would only add clutter.
const HIDDEN = new Set(["Average-drift baseline"]);

const HORIZONS: [string, string][] = [["1", "Next day"], ["5", "1 week"], ["21", "1 month"], ["63", "3 months"]];
const MARKETS: [string, string][] = [["nifty50", "India (Nifty 50)"], ["sp500", "US (120 S&P 500 stocks)"]];

const find = (report: Report, market: string, days: string, gru: boolean) =>
  Object.entries(report).find(([tag]) => tag.startsWith(`${market}_h${days}_`) && tag.includes("gru") === gru)?.[1];

function Choice({ label, options, value, onChange }: {
  label: string; options: [string, string][]; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-full text-sm text-slate-400 sm:w-32">{label}</span>
      {options.map(([v, name]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={v === value}
          className={`rounded-lg px-3 py-1.5 text-sm ${v === value ? "bg-emerald-400 text-slate-950" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}>
          {name}
        </button>
      ))}
    </div>
  );
}

const LEVEL_NAMES = { high: "High", medium: "Medium", low: "Low", all: "All predictions" };

/** Were the predictions the model was surest about right more often? */
function LevelTable({ title, about, rows }: { title: string; about: string; rows: LevelResult[] }) {
  return (
    <div>
      <h3 className="font-medium text-white">{title}</h3>
      <p className="mt-1 text-sm text-slate-400">{about}</p>
      <div className="overflow-x-auto">
        <table className="num mt-3 w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs text-slate-400">
            <tr><th className="py-2">Confidence</th><th>Model right</th><th>Simple guess right</th><th>Last 2 years: model</th><th>Last 2 years: simple guess</th><th>Share of predictions</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.map((r) => (
              <tr key={r.level}>
                <td className="py-2 font-medium">{LEVEL_NAMES[r.level]}</td>
                <td><b className="text-white">{pct(r.right, 1, false)}</b></td>
                <td>{pct(r.simple_right, 1, false)}</td>
                <td><b className="text-white">{pct(r.recent_right, 1, false)}</b></td>
                <td>{pct(r.recent_simple_right, 1, false)}</td>
                <td>{pct(r.share, 0, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Plain-language result: did the AI beat the simple guess? */
function verdict(entry: ReportEntry): string {
  const acc = (m: string) => entry.summary.find((r) => r.model === m)?.direction_accuracy as number | undefined;
  const simple = acc("No-change baseline");
  const [name, best] = (["LightGBM", "GRU", "LSTM"] as const)
    .map((m) => [m, acc(m)] as const).filter((x): x is readonly [typeof x[0], number] => x[1] != null)
    .sort((a, b) => b[1] - a[1])[0] ?? [];
  if (name == null || best == null || simple == null) return "";
  const gap = (best - simple) * 100;
  const result = Math.abs(gap) < 0.5 ? "about the same as" : gap > 0 ? `${gap.toFixed(1)} points better than` : `${(-gap).toFixed(1)} points worse than`;
  return `${name} got the direction right ${pct(best, 1, false)} of the time, ${result} the simple guess (${pct(simple, 1, false)}).`;
}

export default function ReportView() {
  const [report, setReport] = useState<Report | null>(null);
  const [market, setMarket] = useState("nifty50");
  const [days, setDays] = useState("1");
  const [gru, setGru] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState<ConfidenceReport>({});

  useEffect(() => {
    api<Report>("/api/report").then(setReport).catch((e) => setError(e.message));
    api<ConfidenceReport>("/api/report/confidence").then(setSure).catch(() => {});
  }, []);

  if (error) return <div className="card text-rose-300">The report could not be loaded: {error}</div>;
  if (!report) return <Skeleton className="h-96" />;

  const markets = MARKETS.filter(([m]) => Object.keys(report).some((t) => t.startsWith(`${m}_`)));
  const deep = find(report, market, days, true);
  const entry = (gru && deep) || find(report, market, days, false);
  const rows = (entry?.summary ?? []).filter((r) => !HIDDEN.has(String(r.model)))
    .sort((a, b) => Object.keys(MODELS).indexOf(String(a.model)) - Object.keys(MODELS).indexOf(String(b.model)));
  const models = rows.map((r) => String(r.model));
  const years = entry?.by_year?.map((r) => Number(r.fold)) ?? [];
  const levels = sure[market === "nifty50" ? "IN" : "US"];
  const info = (m: string) => MODELS[m] ?? { name: m, about: "", color: "#e2e8f0" };

  return (
    <div className="space-y-8">
      <div className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Model report: how good are the predictions?</h1>
        <p className="text-slate-400">
          We tested the models on past years they had not seen. For each year, a model learns only from the years before it,
          predicts that year, and is then checked against what really happened. 50% right is a coin flip.
        </p>
      </div>

      <div className="card space-y-3">
        <Choice label="Market" options={markets} value={market} onChange={setMarket} />
        <Choice label="Predicting" options={HORIZONS} value={days} onChange={setDays} />
        {deep && (
          <Choice label="Compare" options={[["no", "LightGBM, all test years"], ["yes", "LightGBM and GRU, 2024–26"]]}
            value={gru ? "yes" : "no"} onChange={(v) => setGru(v === "yes")} />
        )}
      </div>

      {!entry && <div className="card text-slate-300">There is no test for this choice yet.</div>}

      {entry && (
        <>
          <p className="text-lg text-slate-200"><b className="text-white">In short:</b> {verdict(entry)}</p>
          {gru && deep && (
            <p className="text-sm text-slate-400">
              This comparison was run earlier, with the first LightGBM settings and without overnight signals for either model.
            </p>
          )}

          <section className="card">
            <h2 className="text-lg font-semibold">How often each model was right</h2>
            <p className="mb-5 mt-1 text-sm text-slate-400">
              Share of predictions where the price moved the way the model said, up or down
              {years.length > 0 && `, ${Math.min(...years)} to ${Math.max(...years)}`}. The white line marks a coin flip (50%).
            </p>
            <div className="space-y-4">
              {rows.map((r) => {
                const m = info(String(r.model)), v = r.direction_accuracy as number;
                return (
                  <div key={String(r.model)}>
                    <div className="mb-1 flex justify-between gap-4 text-sm">
                      <span><b className="text-white">{m.name}</b> <span className="text-slate-400">{m.about}</span></span>
                      <b className="num">{pct(v, 1, false)}</b>
                    </div>
                    <div className="relative h-3 rounded-full bg-white/5">
                      <div className="h-3 rounded-full" style={{ width: `${v * 100}%`, background: m.color }} />
                      <i className="absolute -inset-y-1 left-1/2 w-0.5 bg-white" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {days === "1" && !gru && levels && (
            <section className="card space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Is it right more often when it is surer?</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Test years {levels.close[0].years.replace("-", " to ")}. The limits for high, medium and low come from the year before each test year.{" "}
                  {market === "nifty50"
                    ? "For Indian shares, surer predictions were right more often in the last two years as well, though less often than before. "
                    : "For US shares this worked in earlier years but not reliably in the last two, so US stock pages do not show it. "}
                  These use overnight moves abroad, so they apply in the hours before the market opens.
                </p>
              </div>
              <LevelTable title="Next closing price: up or down" about="Compared with the last closing price." rows={levels.close} />
              <LevelTable title="Next opening price: higher or lower" about="Compared with the last closing price. Nobody can still buy at that price, so this is not a trading profit." rows={levels.opening} />
            </section>
          )}

          {entry.by_year && (
            <section className="card">
              <h2 className="text-lg font-semibold">Was it right every year?</h2>
              <p className="mt-1 text-sm text-slate-400">
                Each group of bars is one test year. A bar above the white line beat a coin flip that year, and a bar below it did worse.
              </p>
              <div className="mb-4 mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
                {models.map((m) => (
                  <span key={m} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: info(m).color }} />{info(m).name}</span>
                ))}
              </div>
              <div className="h-80">
                <ResponsiveContainer>
                  <BarChart margin={{ left: 4, right: 8, top: 8, bottom: 20 }}
                    data={entry.by_year.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k === "fold" || v == null ? v : (v - 0.5) * 100])))}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="fold" stroke="#94a3b8" fontSize={12} label={{ value: "Test year", position: "insideBottom", offset: -12, fill: "#94a3b8", fontSize: 12 }} />
                    <YAxis stroke="#94a3b8" fontSize={12} width={64} tickFormatter={(v) => `${50 + v}%`}
                      label={{ value: "Direction right", angle: -90, position: "insideLeft", offset: 4, fill: "#94a3b8", fontSize: 12, style: { textAnchor: "middle" } }} />
                    <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }}
                      contentStyle={{ background: "#0b1324", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12 }}
                      formatter={(v) => `${(50 + (v as number)).toFixed(1)}% right`} />
                    <ReferenceLine y={0} stroke="#e2e8f0" />
                    {models.map((m) => <Bar key={m} dataKey={m} name={info(m).name} fill={info(m).color} radius={[3, 3, 0, 0]} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {entry.backtest && (
            <section className="card overflow-x-auto">
              <h2 className="text-lg font-semibold">Would trading on it have made money?</h2>
              <p className="mb-4 mt-1 max-w-3xl text-sm text-slate-400">
                Pretend trading: own each stock only on days the model says it is more likely to rise, paying 0.1% per trade.
                Compared with buying every stock and holding on. Today&apos;s index members are used for all years, and they are
                the companies that did well, so every return here looks better than it would have in real life.
              </p>
              <table className="num w-full min-w-[520px] text-sm">
                <thead className="text-left text-xs text-slate-400">
                  <tr><th className="py-2">Strategy</th><th>Gain per year</th><th>Total gain</th><th>Worst fall</th><th>Sharpe ratio</th></tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {[...entry.backtest].sort((a, b) => Number(b.cagr) - Number(a.cagr)).map((r) => (
                    <tr key={String(r.strategy)}>
                      <td className="py-2 font-medium">{r.strategy === "Buy and hold" ? "Buy everything and hold" : info(String(r.strategy)).name}</td>
                      <td>{pct(Number(r.cagr), 1)}</td>
                      <td>{pct(Number(r.total_return), 1)}</td>
                      <td>{pct(Number(r.max_drawdown), 1)}</td>
                      <td>{Number(r.sharpe).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-slate-400">Sharpe ratio: gain compared with how bumpy the ride was. Higher is better, and above 1 is good.</p>
            </section>
          )}

          <details className="card overflow-x-auto">
            <summary className="cursor-pointer text-lg font-semibold">Detailed scores (for the college report)</summary>
            <table className="num mt-4 w-full min-w-[620px] text-sm">
              <thead className="text-left text-xs text-slate-400">
                <tr><th className="py-2">Model</th><th>AUC</th><th>Rank correlation</th><th>Forecast vs actual</th><th>Likely range held</th><th>Predictions tested</th></tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map((r) => (
                  <tr key={String(r.model)}>
                    <td className="py-2 font-medium">{info(String(r.model)).name}</td>
                    <td>{(r.auc as number)?.toFixed(3)}</td>
                    <td>{(r.rank_ic as number | null)?.toFixed(3) ?? "–"}</td>
                    <td>{(r.corr_pred_actual as number)?.toFixed(3)}</td>
                    <td>{pct(r.range_coverage_80 as number, 1, false)}</td>
                    <td>{Number(r.n_predictions).toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-4 space-y-1 text-xs text-slate-400">
              <li><b className="text-slate-300">AUC:</b> how well the chance of rising separates rises from falls. 0.5 means no skill, 1 is perfect.</li>
              <li><b className="text-slate-300">Rank correlation:</b> whether it puts each day&apos;s winners above the losers. 0 means no skill.</li>
              <li><b className="text-slate-300">Forecast vs actual:</b> how closely the predicted size of the move matched the real one. 0 means not at all, 1 is perfect.</li>
              <li><b className="text-slate-300">Likely range held:</b> how often the real price landed inside the likely range. It should be close to 80%.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
