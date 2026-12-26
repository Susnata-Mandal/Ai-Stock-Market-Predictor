"use client";

import { useSyncExternalStore } from "react";
import { pct } from "@/lib/format";

const START = 15.5; // the strip runs from one Indian close (3:30 pm) to the next
const INDIA = 5.5;

/** Hours that a time zone is ahead of UTC today, so US summer time is right. */
function ahead(zone: string, now: Date) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = part.match(/([+-])(\d+):(\d+)/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60) : 0;
}

const place = (hour: number) => ((((hour - START) % 24) + 24) % 24) / 24;
const clock = (hour: number) => {
  const h = ((hour % 24) + 24) % 24, whole = Math.floor(h), min = Math.round((h - whole) * 60);
  return `${whole % 12 || 12}:${String(min).padStart(2, "0")} ${whole < 12 ? "am" : "pm"}`;
};

const everyMinute = (changed: () => void) => { const t = setInterval(changed, 30_000); return () => clearInterval(t); };
const minuteNow = () => Math.floor(Date.now() / 60_000);

/** One day of trading around the world on a single strip, in Indian time. */
export default function DayInIndia({ tests }: { tests?: { model: number; evening?: number; simple: number } }) {
  const minute = useSyncExternalStore(everyMinute, minuteNow, () => 0);
  if (!minute) return <div className="mt-10 h-80" />;
  const now = new Date(minute * 60_000);
  const usShift = INDIA - ahead("America/New_York", now);
  const open: [string, number, number, boolean][] = [
    ["US market", 9.5 + usShift, 16 + usShift, false],
    ["India", 9.25, 15.5, true],
  ];
  const hourNow = now.getUTCHours() + now.getUTCMinutes() / 60 + INDIA;
  const at = (h: number) => `${place(h) * 100}%`;
  const wide = (a: number, b: number) => `${((b - a) / 24) * 100}%`;

  return (
    <div className="mt-12">
      <div className="overflow-x-auto pb-2">
        <div className="relative h-44 min-w-[44rem]">
          <div className="absolute inset-x-0 top-16 h-14 rounded-lg bg-raised" />
          {open.map(([name, a, b, home]) => (
            <div key={name} className={`absolute top-16 flex h-14 items-center overflow-hidden rounded-lg px-3 text-sm font-semibold ${home ? "bg-ink text-page" : "bg-[#ffab1a] text-[#0a1f17]"}`}
              style={{ left: at(a), width: wide(a, b) }} title={`${name}: ${clock(a)} to ${clock(b)}`}>
              <span className="num whitespace-nowrap">{name} trades, {clock(a)} to {clock(b)}</span>
            </div>
          ))}
          <div className="absolute top-0 flex h-16 items-start border-l-2 border-ink pl-2 text-sm" style={{ left: at(15.5) }}>
            <span className="whitespace-nowrap"><b>Evening forecast</b><br />from India&apos;s closing prices</span>
          </div>
          <div className="absolute top-0 -ml-px flex h-16 items-start border-l-2 border-predict pl-2 text-sm" style={{ left: at(16 + usShift) }}>
            <span className="whitespace-nowrap"><b className="text-predict">Morning forecast</b><br />adds how the US market moved</span>
          </div>
          <div className="absolute top-[7.6rem] -ml-px h-4 border-l-2 border-down" style={{ left: at(hourNow) }}>
            <span className={`num absolute top-4 whitespace-nowrap text-sm text-down ${place(hourNow) > 0.85 ? "right-0" : "left-0"}`}>Now, {clock(hourNow)}</span>
          </div>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">Times are Indian time, on a normal trading day.</p>
      {tests?.evening != null && (
        <p className="num mt-6 max-w-2xl text-soft">
          In past tests on Nifty 50 shares, next-day direction was right <b className="text-ink">{pct(tests.evening, 1, false)}</b> of the time in the evening
          and <b className="text-ink">{pct(tests.model, 1, false)}</b> in the morning.
        </p>
      )}
    </div>
  );
}
