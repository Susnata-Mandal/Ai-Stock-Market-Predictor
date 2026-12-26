"use client";

import { switchTheme, useTheme } from "@/lib/theme";

export default function ThemeToggle() {
  const dark = useTheme() === "dark";
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark theme" title={dark ? "Switch to light" : "Switch to dark"}
      onClick={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        switchTheme(dark ? "light" : "dark", b.left + b.width / 2, b.top + b.height / 2);
      }}
      className="relative h-9 w-16 shrink-0 rounded-lg border border-line bg-raised">
      <span className={`absolute left-1 top-1 grid h-[1.6rem] w-[1.6rem] place-items-center rounded-md bg-ink text-page transition-transform duration-300 ${dark ? "translate-x-[1.75rem]" : ""}`}>
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
          {dark ? <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" />
            : <><circle cx="10" cy="10" r="3.6" /><path d="M10 1.5v2.6M10 15.9v2.6M1.5 10h2.6M15.9 10h2.6M4 4l1.8 1.8M14.2 14.2 16 16M4 16l1.8-1.8M14.2 5.8 16 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>}
        </svg>
      </span>
    </button>
  );
}
