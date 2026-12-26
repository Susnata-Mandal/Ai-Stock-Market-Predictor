"use client";

import { useEffect, useRef } from "react";
import { useCandleCursor } from "@/lib/cursor";
import { PALETTE } from "@/lib/theme";

type Bar = { x: number; from: number; to: number; high: number; low: number; born: number };
const LIFE = 750, SPACING = 15;

/**
 * The pointer is a live candlestick. Move up and it turns green, move down and it turns red, and the faster
 * you go the longer it gets. Moving sideways leaves a fading price graph behind. At rest it is a crosshair,
 * and over something you can press it becomes four orange corners.
 */
export default function CandleCursor() {
  const on = useCandleCursor();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext("2d");
    if (!on || !canvas || !ctx) return;
    const root = document.documentElement;
    const stop = new AbortController(), opt = { signal: stop.signal, passive: true };
    let raf = 0, x = 0, y = 0, from = 0, high = 0, low = 0, lastX = 0, lastY = 0, press = 0, held = false, over = 0, target: Element | null = null, seen = false, typing = false, before = 0;
    let bars: Bar[] = [];

    const fit = () => {
      const d = Math.min(devicePixelRatio, 2);
      canvas.width = innerWidth * d; canvas.height = innerHeight * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    const candle = (bx: number, a: number, b: number, h: number, l: number, w: number, colour: string, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colour;
      ctx.fillRect(bx - 0.75, h, 1.5, l - h);
      const top = Math.min(a, b), tall = Math.max(2, Math.abs(a - b));
      ctx.beginPath();
      ctx.roundRect(bx - w / 2, top, w, tall, Math.min(2, tall / 2));
      ctx.fill();
    };

    const draw = (time: number) => {
      raf = 0;
      const dt = Math.min(time - (before || time - 16), 50) / 1000;
      before = time;
      const p = PALETTE[root.dataset.theme === "light" ? "light" : "dark"];
      const active = target != null || root.hasAttribute("data-over-3d");
      from += (y - from) * (1 - Math.exp(-dt * 11));
      high = Math.min(y, high + (y - high) * (1 - Math.exp(-dt * 7)));
      low = Math.max(y, low + (y - low) * (1 - Math.exp(-dt * 7)));
      over += ((active ? 1 : 0) - over) * (1 - Math.exp(-dt * 18));
      press += ((held ? 1 : 0) - press) * (1 - Math.exp(-dt * 25));
      bars = bars.filter((b) => time - b.born < LIFE);

      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (seen && !typing) {
        for (const b of bars) {
          const left = 1 - (time - b.born) / LIFE;
          candle(b.x, b.from, b.to, b.high, b.low, 7 * left, b.to <= b.from ? p.up : p.down, 0.6 * left * (1 - over * 0.7));
        }
        const move = y - from, still = Math.abs(move) < 3;
        const colour = still ? p.ink : move < 0 ? p.up : p.down;
        const arm = 11 * (1 - over * 0.45);
        candle(x, from, y, Math.min(high, y - arm), Math.max(low, y + arm), still ? 22 * (1 - over * 0.45) : 10, colour, 1);
        if (over > 0.02) {
          const r = 17 + (1 - over) * 12 - press * 6, c = 7;
          ctx.globalAlpha = over;
          ctx.strokeStyle = p.predict;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            ctx.moveTo(x + sx * r, y + sy * (r - c)); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * (r - c), y + sy * r);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      const busy = bars.length > 0 || Math.abs(y - from) > 0.3 || Math.abs(high - y) + Math.abs(low - y) > 0.5
        || Math.abs(over - (active ? 1 : 0)) > 0.01 || Math.abs(press - (held ? 1 : 0)) > 0.01;
      if (busy) wake(); else before = 0;
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const look = (el: Element | null) => {
      target = el?.closest?.("a,button,summary,[role=button],label") ?? null;
      typing = el?.closest?.("input,textarea") != null;
    };

    fit();
    root.classList.add("candle-cursor");
    addEventListener("resize", () => { fit(); wake(); }, opt);
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX; y = e.clientY;
      if (!seen) { seen = true; from = high = low = lastY = y; lastX = x; }
      high = Math.min(high, y); low = Math.max(low, y);
      look(e.target as Element);
      if (Math.abs(x - lastX) >= SPACING) {
        const wick = 4 + Math.min(10, Math.abs(y - lastY) * 0.4);
        bars.push({ x: (x + lastX) / 2, from: lastY, to: y, high: Math.min(y, lastY) - wick, low: Math.max(y, lastY) + wick, born: performance.now() });
        if (bars.length > 60) bars.shift();
        lastX = x; lastY = y;
      }
      wake();
    }, opt);
    addEventListener("pointerdown", () => { held = true; wake(); }, opt);
    addEventListener("pointerup", () => { held = false; wake(); }, opt);
    // The page can move under a pointer that stands still.
    addEventListener("scroll", () => { if (seen) { look(document.elementFromPoint(x, y)); wake(); } }, opt);
    const watch = new MutationObserver(wake);
    watch.observe(root, { attributes: true, attributeFilter: ["data-over-3d", "data-theme"] });
    root.addEventListener("pointerleave", () => { seen = false; wake(); }, opt);
    return () => {
      stop.abort();
      watch.disconnect();
      cancelAnimationFrame(raf);
      root.classList.remove("candle-cursor");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [on]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-50 h-screen w-screen" />;
}
