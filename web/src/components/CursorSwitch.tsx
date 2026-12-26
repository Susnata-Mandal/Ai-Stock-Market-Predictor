"use client";

import { setCandleCursor, useCandleCursor, useCursorPossible } from "@/lib/cursor";

export default function CursorSwitch() {
  const on = useCandleCursor();
  if (!useCursorPossible()) return null;
  return (
    <button type="button" onClick={() => setCandleCursor(!on)} className="rounded-md border border-line px-3 py-2 text-soft hover:bg-raised">
      {on ? "Use the normal cursor" : "Use the candle cursor"}
    </button>
  );
}
