import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AI Stock Market Predictor",
  description: "Next-day and long-term forecasts for Indian and US stocks, with honest accuracy.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060b16]/80 backdrop-blur">
          <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 text-slate-950">
                ↗
              </span>
              <span className="hidden sm:inline">AI Stock Predictor</span>
            </Link>
            <div className="flex gap-4 whitespace-nowrap text-sm text-slate-300">
              <Link href="/" className="hover:text-white">Markets</Link>
              <Link href="/report" className="hover:text-white">Model report</Link>
              <Link href="/about" className="hover:text-white">About</Link>
            </div>
            <div className="w-full sm:ml-auto sm:w-auto sm:min-w-64 sm:max-w-sm sm:flex-1">
              <SearchBox />
            </div>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
          For learning only, not financial advice. Prices from Yahoo Finance. Charts by{" "}
          <a href="https://www.tradingview.com/" className="underline" target="_blank" rel="noreferrer">TradingView</a>{" "}
          Lightweight Charts.
        </footer>
      </body>
    </html>
  );
}
