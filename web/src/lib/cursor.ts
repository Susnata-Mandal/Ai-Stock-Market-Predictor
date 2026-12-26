"use client";

import { useSyncExternalStore } from "react";

const KEY = "cursor", CHANGED = "cursor-changed";
const FINE = "(hover: hover) and (pointer: fine)", CALM = "(prefers-reduced-motion: reduce)";

const possible = () => matchMedia(FINE).matches && !matchMedia(CALM).matches;
const chosen = () => { try { return localStorage.getItem(KEY) !== "normal"; } catch { return true; } };

export function setCandleCursor(on: boolean) {
  try { localStorage.setItem(KEY, on ? "candle" : "normal"); } catch {}
  dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void) {
  const media = [matchMedia(FINE), matchMedia(CALM)];
  addEventListener(CHANGED, changed);
  media.forEach((m) => m.addEventListener("change", changed));
  return () => { removeEventListener(CHANGED, changed); media.forEach((m) => m.removeEventListener("change", changed)); };
}

/** Whether this device can show the candle cursor at all, and whether it is switched on. */
export const useCursorPossible = () => useSyncExternalStore(subscribe, possible, () => false);
export const useCandleCursor = () => useSyncExternalStore(subscribe, () => possible() && chosen(), () => false);
