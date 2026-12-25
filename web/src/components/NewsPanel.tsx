"use client";

import { useEffect, useState } from "react";
import { api, type News } from "@/lib/api";
import Skeleton from "./Skeleton";

export default function NewsPanel({ symbol }: { symbol: string }) {
  const [news, setNews] = useState<News | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<News>(`/api/stocks/${encodeURIComponent(symbol)}/news`).then(setNews).catch((e) => setError(e.message));
  }, [symbol]);

  if (error)
    return (
      <div className="card text-sm text-slate-400" title={error}>
        <h3 className="mb-1 font-medium text-slate-200">News sentiment</h3>
        News could not be loaded right now. Try again in a few minutes.
      </div>
    );
  if (!news) return <Skeleton className="h-64" />;

  const s = news.summary;
  const color = s.label === "Positive" ? "text-emerald-400" : s.label === "Negative" ? "text-rose-400" : "text-slate-300";
  return (
    <div className="card">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-medium">Mood of the headlines</h3>
          <p className="text-xs text-slate-400">Last 7 days, newer headlines count more. Dots: green is positive, red is negative, grey is neutral.</p>
        </div>
        <div className="text-right">
          <div className={`text-xl font-semibold ${color}`}>{s.label}</div>
          <div className="num text-xs text-slate-400">
            score {s.score.toFixed(2)} (from -1 to +1) · {s.positive ?? 0} positive · {s.negative ?? 0} negative · {s.n} headlines
          </div>
        </div>
      </div>
      <ul className="divide-y divide-white/5">
        {news.headlines.slice(0, 10).map((h) => (
          <li key={h.link} className="flex items-start gap-3 py-2 text-sm">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${h.score > 0.15 ? "bg-emerald-400" : h.score < -0.15 ? "bg-rose-400" : "bg-slate-500"}`} />
            <a href={h.link} target="_blank" rel="noreferrer" className="hover:text-white">
              {h.title}
              <span className="ml-2 text-xs text-slate-500">
                {h.source}{h.published ? ` · ${new Date(h.published).toLocaleDateString()}` : ""}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-500">
        Sentiment is shown as context only. Free news archives are too short to test it over past years, so it is not part of the tested forecast.
      </p>
    </div>
  );
}
