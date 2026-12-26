"use client";

import type { News } from "@/lib/api";
import Skeleton from "./Skeleton";

export default function NewsPanel({ news, error }: { news: News | null; error: string | null }) {
  if (error)
    return (
      <div className="card text-sm text-muted" title={error}>
        News could not be loaded right now. Try again in a few minutes.
      </div>
    );
  if (!news) return <Skeleton className="h-64" />;

  const s = news.summary;
  const color = s.label === "Positive" ? "text-up" : s.label === "Negative" ? "text-down" : "text-soft";
  return (
    <div className="card">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-medium">Mood of the headlines</h3>
          <p className="text-xs text-muted">Last 7 days, newer headlines count more. Dots: green is positive, red is negative, grey is neutral.</p>
        </div>
        <div className="text-right">
          <div className={`text-xl font-semibold ${color}`}>{s.label}</div>
          <div className="num text-xs text-muted">
            score {s.score.toFixed(2)} (from -1 to +1) · {s.positive ?? 0} positive · {s.negative ?? 0} negative · {s.n} headlines
          </div>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {news.headlines.slice(0, 10).map((h) => (
          <li key={h.link} className="flex items-start gap-3 py-2 text-sm">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${h.score > 0.15 ? "bg-up" : h.score < -0.15 ? "bg-down" : "bg-muted"}`} />
            <a href={h.link} target="_blank" rel="noreferrer" className="hover:text-ink">
              {h.title}
              <span className="ml-2 text-xs text-muted">
                {h.source}{h.published ? ` · ${new Date(h.published).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Sentiment is shown as context only. Free news archives are too short to test it over past years, so it is not part of the tested forecast.
      </p>
    </div>
  );
}
