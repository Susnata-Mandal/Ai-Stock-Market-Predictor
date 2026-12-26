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
    page: "#170f1e", surface: "#21172a", raised: "#33263f", ink: "#f5effa", muted: "#b0a1bc", grid: "rgba(240,225,255,0.07)", line: "rgba(240,225,255,0.16)",
    up: "#3dd598", down: "#ff6d6a", predict: "#ffb320", predictSoft: "rgba(255,179,32,0.20)", predictFaint: "rgba(255,179,32,0.05)",
    real: "#7db3ff", averages: ["#ff7fb0", "#e58a3c", "#62a5ff", "#b79bff"], simple: "#8d7f99", band: "#a596b2",
  },
  light: {
    page: "#ede9f2", surface: "#fbfafd", raised: "#ddd5e7", ink: "#1e1329", muted: "#5e5069", grid: "rgba(35,15,50,0.07)", line: "rgba(35,15,50,0.18)",
    up: "#0b8a58", down: "#cf2f41", predict: "#c26a00", predictSoft: "rgba(255,160,0,0.26)", predictFaint: "rgba(255,160,0,0.07)",
    real: "#2663c9", averages: ["#c23a78", "#8a4b12", "#2663c9", "#6f4bd0"], simple: "#8d7f99", band: "#75677f",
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
