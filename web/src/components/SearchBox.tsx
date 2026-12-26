"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Stock } from "@/lib/api";

export default function SearchBox({ large = false }: { large?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Stock[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) return;
    const t = setTimeout(() => {
      api<Stock[]>(`/api/search?q=${encodeURIComponent(q)}&limit=8`).then(setHits).catch(() => setHits([]));
    }, 150);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (symbol: string) => {
    setOpen(false);
    setQ("");
    router.push(`/stocks/${encodeURIComponent(symbol)}`);
  };

  const shown = q.trim() ? hits : [];

  return (
    <div ref={box} className="relative">
      <input
        aria-label="Search for a stock"
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, shown.length - 1));
          if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          if (e.key === "Enter") {
            if (shown[active]) go(shown[active].symbol);
            else if (q.trim()) go(q.trim().toUpperCase());
          }
        }}
        placeholder="Search Reliance, TCS, Apple, NVDA…"
        className={`w-full rounded-lg border border-line bg-surface px-4 outline-none placeholder:text-muted focus:border-predict ${large ? "h-14 text-lg" : "h-10 text-base"}`}
      />
      {open && q.trim() && (
        <div className="absolute z-40 mt-2 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          {shown.map((s, i) => (
            <button
              key={s.symbol}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(s.symbol)}
              className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${i === active ? "bg-raised" : ""}`}
            >
              <span className="truncate">{s.name}</span>
              <span className="ml-3 shrink-0 text-xs text-muted">
                {s.symbol}, {s.market === "IN" ? "India" : "US"}
              </span>
            </button>
          ))}
          <div className="border-t border-line px-4 py-2 text-xs text-muted">
            Not listed? Press Enter to open “{q.trim().toUpperCase()}”. Indian stocks default to NSE; add .BO for BSE.
          </div>
        </div>
      )}
    </div>
  );
}
