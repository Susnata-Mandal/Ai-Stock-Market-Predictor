"use client";

import { useSyncExternalStore } from "react";
import { isStarting, onStarting } from "@/lib/api";

/** Shown while the free online server wakes up, so empty boxes are not mistaken for a fault. */
export default function ServerStarting() {
  const show = useSyncExternalStore(onStarting, isStarting, () => false);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {show && (
        <p className="card max-w-md text-sm">
          <b>The prediction server is waking up.</b> It sleeps when nobody visits. This takes about a minute, and the page fills in by itself.
        </p>
      )}
    </div>
  );
}
