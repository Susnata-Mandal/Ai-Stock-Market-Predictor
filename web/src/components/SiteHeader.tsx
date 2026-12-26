"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import SearchBox from "./SearchBox";
import ThemeToggle from "./ThemeToggle";

const PAGES = [["/", "Home"], ["/report", "Model report"], ["/about", "About"]];

export default function SiteHeader() {
  const path = usePathname();
  const home = path === "/";
  return (
    <header className={`z-30 w-full ${home ? "fixed top-0 bg-gradient-to-b from-page from-40% to-transparent pb-4" : "sticky top-0 border-b border-line bg-page"}`}>
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6" aria-label="Main">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg font-semibold" aria-label="AI Stock Predictor, home">
          <svg viewBox="0 0 22 28" className="h-7 w-[1.4rem]" aria-hidden>
            <path d="M6 3v22" stroke="var(--ink)" strokeWidth="1.8" /><rect x="2" y="9" width="8" height="11" rx="1.6" fill="var(--ink)" />
            <path d="M16 1v20" stroke="var(--predict)" strokeWidth="1.8" /><rect x="12" y="5" width="8" height="10" rx="1.6" fill="var(--predict)" />
          </svg>
          <span className="hidden md:inline">AI Stock Predictor</span>
        </Link>
        <div className={`flex items-center whitespace-nowrap rounded-lg text-[0.9375rem] ${home ? "border border-line bg-surface p-1" : ""}`}>
          {PAGES.map(([href, name]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`${href === "/" ? "hidden sm:block" : ""} rounded-md px-2.5 py-1.5 sm:px-3 ${path === href ? "bg-raised text-ink" : "text-soft hover:text-ink"}`}>{name}</Link>
          ))}
        </div>
        <div className="ml-auto md:order-last"><ThemeToggle /></div>
        {!home && <div className="w-full md:ml-auto md:w-72"><SearchBox /></div>}
      </nav>
    </header>
  );
}
