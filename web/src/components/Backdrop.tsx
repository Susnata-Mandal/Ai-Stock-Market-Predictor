"use client";

import { useEffect, useRef } from "react";
import { api, type Prices } from "@/lib/api";
import { usePalette } from "@/lib/theme";

type Draw = (c: CanvasRenderingContext2D, w: number, h: number, scroll: number) => void;

const level = (list: number[]) => {
  const lo = Math.min(...list), hi = Math.max(...list);
  return list.map((v) => (v - lo) / (hi - lo || 1));
};

/** An exchange display board: every lit column is one Nifty 50 closing price. Scrolling moves through the year. */
async function board(ink: string, up: string, down: string): Promise<Draw> {
  const { close } = await api<Prices>(`/api/stocks/${encodeURIComponent("^NSEI")}/prices?period=1Y`);
  const v = level(close), GAP = 15;
  return (c, w, h, scroll) => {
    const cols = Math.ceil(w / GAP), rows = Math.ceil(h / GAP), first = Math.round(scroll * Math.max(0, v.length - cols));
    for (let x = 0; x < cols; x++) {
      const i = Math.min(v.length - 1, first + x), top = rows - 3 - Math.round(v[i] * rows * 0.62);
      const colour = i && v[i] < v[i - 1] ? down : up;
      for (let y = 0; y < rows; y++) {
        const deep = y - top;
        c.fillStyle = deep > 0 ? colour : ink;
        c.globalAlpha = deep > 0 ? Math.max(0.13, 0.42 - deep * 0.022) : 0.08;
        c.fillRect(x * GAP + 5, y * GAP + 5, 4, 4);
      }
      c.globalAlpha = 0.75;
      c.fillStyle = colour;
      c.fillRect(x * GAP + 4, top * GAP + 4, 6, 6);
    }
  };
}

/** The picture behind every page, made from real prices. It only redraws when the page scrolls, and is brighter around the pointer. */
export default function Backdrop() {
  const base = useRef<HTMLCanvasElement>(null), lit = useRef<HTMLCanvasElement>(null);
  const { ink, up, down } = usePalette();

  useEffect(() => {
    const a = base.current, b = lit.current, ca = a?.getContext("2d"), cb = b?.getContext("2d");
    if (!a || !b || !ca || !cb) return;
    const stop = new AbortController(), opt = { signal: stop.signal, passive: true };
    let draw: Draw | null = null, raf = 0;
    const paint = () => {
      raf = 0;
      if (!draw) return;
      const d = Math.min(devicePixelRatio, 1.5), w = innerWidth, h = a.clientHeight;
      if (a.width !== Math.round(w * d) || a.height !== Math.round(h * d)) for (const k of [a, b]) { k.width = Math.round(w * d); k.height = Math.round(h * d); }
      ca.setTransform(d, 0, 0, d, 0, 0);
      ca.clearRect(0, 0, w, h);
      draw(ca, w, h, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
      cb.clearRect(0, 0, b.width, b.height);
      cb.drawImage(a, 0, 0);
      cb.drawImage(a, 0, 0);
      cb.drawImage(a, 0, 0);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    board(ink, up, down).then((d) => { if (!stop.signal.aborted) { draw = d; ask(); } }).catch(() => {});
    addEventListener("scroll", ask, opt);
    addEventListener("resize", ask, opt);
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      b.style.opacity = "1";
      b.style.maskImage = `radial-gradient(circle 230px at ${e.clientX}px ${e.clientY}px, #000, transparent)`;
    }, opt);
    return () => { stop.abort(); cancelAnimationFrame(raf); };
  }, [ink, up, down]);

  return (
    <div aria-hidden className="backdrop">
      <canvas ref={base} />
      <canvas ref={lit} />
    </div>
  );
}
