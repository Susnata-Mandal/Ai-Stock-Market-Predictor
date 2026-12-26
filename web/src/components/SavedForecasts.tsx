"use client";

import { useEffect, useState } from "react";
import { api, type SavedForecasts as Saved } from "@/lib/api";
import { day, money, pct } from "@/lib/format";

const madeAt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Forecasts written down before the real price was known. */
export default function SavedForecasts({ symbol, days, currency }: { symbol: string; days: number; currency: string }) {
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    let current = true;
    api<Saved>(`/api/stocks/${encodeURIComponent(symbol)}/record?days=${days}&limit=10`)
      .then((x) => current && setSaved(x)).catch(() => current && setSaved(null));
    return () => { current = false; };
  }, [symbol, days]);

  if (!saved || (!saved.recorded && !saved.rows.length)) return null;
  const s = saved.summary;
  const m = (v: number) => money(v, currency);
  const older = saved.rows.some((r) => r.model_trained_at !== saved.current_model);
  return (
    <div className="border-t border-white/10 pt-5">
      <h3 className="text-base font-semibold text-white">Predictions saved in advance</h3>
      <p className="mt-1 max-w-3xl text-sm text-slate-400">
        Each one was saved with its date and time before the closing price was known, and is never changed. The real price is filled in afterwards.
        {older && " Some were made by an earlier version of the model, so they can differ from the prediction at the top of this page. The Model column shows which."}
      </p>
      {s && s.finished > 0 && s.inside_range != null && (
        <p className="num mt-2 text-sm text-slate-300">
          {s.finished} finished so far: {s.direction_right != null && `up or down was right on ${pct(s.direction_right, 0, false)} of ${s.clear} clear predictions, and `}the price was inside the likely range {pct(s.inside_range, 0, false)} of the time.
        </p>
      )}
      {!saved.rows.length ? <p className="mt-3 text-sm text-slate-300">None saved yet. The first ones appear a few minutes after the prediction server starts.</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="num w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-slate-400">
              <tr>{["Saved on", "For", "Price then", "Predicted", "Likely range", "Real price", "Up or down", "Model"].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {saved.rows.map((r) => (
                <tr key={r.as_of}>
                  <td className="py-2 pr-4">{madeAt(r.made_at)}</td>
                  <td className="py-2 pr-4">{day(r.result_date ?? r.target_date)}</td>
                  <td className="py-2 pr-4">{m(r.last_close)}</td>
                  <td className="py-2 pr-4 text-yellow-300">{m(r.predicted)}</td>
                  <td className="py-2 pr-4">{m(r.low)} to {m(r.high)}</td>
                  <td className="py-2 pr-4">{r.actual == null ? "Not known yet" : m(r.actual)}</td>
                  <td className={`py-2 pr-4 ${r.direction_right == null ? "text-slate-400" : r.direction_right ? "text-emerald-400" : "text-rose-400"}`}>
                    {r.actual == null ? "Waiting" : r.direction_right == null ? "No clear prediction" : r.direction_right ? "Right" : "Wrong"}
                  </td>
                  <td className="py-2 pr-4 text-xs text-slate-400">{r.model_trained_at === saved.current_model ? "Current" : "Earlier"}, trained {madeAt(r.model_trained_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
