"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "./theme-script";

export type Theme = "light" | "dark";

/**
 * Colours for things CSS cannot reach: the 3D scene and the graphs. Keep them the same as globals.css.
 * Orange always means "predicted". Green and red always mean "rose" and "fell".
 */
export const PALETTE = {
  dark: {
    page: "#07130f", surface: "#0f201a", raised: "#1c352b", ink: "#eafff5", muted: "#93b2a4", grid: "rgba(225,255,242,0.07)", line: "rgba(225,255,242,0.17)",
    up: "#3dd598", down: "#ff6d6a", predict: "#ffb320", predictSoft: "rgba(255,179,32,0.20)", predictFaint: "rgba(255,179,32,0.05)",
    real: "#7db3ff", averages: ["#ff7fb0", "#e58a3c", "#62a5ff", "#b79bff"], simple: "#7c968a", band: "#93ad9f",
  },
  light: {
    page: "#e0ebe5", surface: "#f8fcfa", raised: "#cbdcd3", ink: "#0a1f17", muted: "#4a6457", grid: "rgba(8,35,24,0.07)", line: "rgba(8,35,24,0.18)",
    up: "#0b8a58", down: "#cf2f41", predict: "#c26a00", predictSoft: "rgba(255,160,0,0.26)", predictFaint: "rgba(255,160,0,0.07)",
    real: "#2663c9", averages: ["#c23a78", "#8a4b12", "#2663c9", "#6f4bd0"], simple: "#7c968a", band: "#5d7569",
  },
} as const;
export type Palette = (typeof PALETTE)[Theme];

const read = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

function subscribe(changed: () => void) {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watch.disconnect();
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, read, () => "dark");
export const usePalette = (): Palette => PALETTE[useTheme()];

/** Switches the theme. The new one spreads out from the point that was clicked, where the browser can do that. */
export function switchTheme(next: Theme, x: number, y: number) {
  const apply = () => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch {}
  };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
      { duration: 650, easing: "cubic-bezier(.6,0,.2,1)", pseudoElement: "::view-transition-new(root)" });
  }).catch(() => {});
}
