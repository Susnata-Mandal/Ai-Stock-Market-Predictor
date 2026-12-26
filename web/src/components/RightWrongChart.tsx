"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Past } from "@/lib/api";
import { day, pct } from "@/lib/format";
import { PREDICTION } from "./predictionSeries";

const REAL = "#60a5fa", RIGHT = "#34d399", WRONG = "#fb7185", UNCLEAR = "#94a3b8";
const SHOWN = 15;

const look = (right: boolean | null) =>
  right == null ? { mark: "–", color: UNCLEAR, text: "No clear prediction" }
    : right ? { mark: "✓", color: RIGHT, text: "Right: same way" } : { mark: "✗", color: WRONG, text: "Wrong: opposite ways" };

type Row = { date: string; predicted: number; real: number; right: boolean | null };

function Tick({ x = 0, y = 0, payload, rows }: { x?: number | string; y?: number | string; payload?: { value: string }; rows: Row[] }) {
  const row = rows.find((r) => r.date === payload?.value);
  if (!row) return null;
  return (
    <g transform={`translate(${x},${y})`} textAnchor="middle" fontSize={11}>
      <text y={12} fill={look(row.right).color} fontSize={14} fontWeight={700}>{look(row.right).mark}</text>
      <text y={28} fill="#94a3b8">{day(row.date).replace(/ \d{4}$/, "")}</text>
    </g>
  );
}

function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: Row }[] }) {
  const r = payload?.[0]?.payload;
  if (!active || !r) return null;
  return (
    <div className="num rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-xs text-slate-200">
      <div className="font-medium">{day(r.date)}</div>
      <div>Predicted change {pct(r.predicted)}</div>
      <div>Real change {pct(r.real)}</div>
      <div style={{ color: look(r.right).color }}>{look(r.right).text}</div>
    </div>
  );
}

/** The predicted and the real change side by side, marked right when both went the same way. */
export default function RightWrongChart({ past }: { past: Past }) {
  const rows: Row[] = past.dates.map((date, i) => ({
    date, predicted: past.predicted_change[i], real: past.actual_change[i], right: past.direction_right[i],
  })).slice(-SHOWN);
  const right = rows.filter((r) => r.right).length;
  const clear = rows.filter((r) => r.right != null).length;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-base font-semibold text-white">Did it get up or down right?</h3>
        <div className="num text-sm text-slate-300">Last {rows.length}: right on <b className="text-white">{right}</b> of {clear} clear predictions, {rows.length - clear} not clear</div>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-slate-400">
        How far the price was predicted to move in {past.horizon}, and how far it really moved. Bars above the line are rises, bars below are falls.
        When the predicted change is under {pct(past.clear_move, 1, false)}, the model is not really saying up or down, so that day is not counted as right or wrong.
        A few weeks can look very good or very bad by chance, so judge the model by the full-year numbers above.
      </p>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: PREDICTION }} />Predicted change</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: REAL }} />Real change</span>
        <span><b style={{ color: RIGHT }}>✓</b> Right, both went the same way</span>
        <span><b style={{ color: WRONG }}>✗</b> Wrong, they went opposite ways</span>
        <span><b style={{ color: UNCLEAR }}>–</b> No clear prediction</span>
      </div>
      <div className="mt-3 overflow-x-auto">
        <div className="h-[260px] min-w-[640px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }} barGap={1}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="date" interval={0} height={36} tickLine={false} axisLine={false} tick={(p) => <Tick {...p} rows={rows} />} />
              <YAxis tickFormatter={(v: number) => pct(v, 1)} tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
              <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={(p) => <Tip active={p.active} payload={p.payload as readonly { payload?: Row }[]} />} />
              <ReferenceLine y={0} stroke="rgba(255,255,255,0.35)" />
              <Bar dataKey="predicted" fill={PREDICTION} minPointSize={2} isAnimationActive={false} />
              <Bar dataKey="real" fill={REAL} minPointSize={2} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
