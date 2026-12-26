import CursorSwitch from "./CursorSwitch";

export default function SiteFooter() {
  return (
    <footer className="relative border-t border-line bg-page">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-10 gap-y-5 px-4 py-8 text-sm text-muted sm:px-6">
        <div className="space-y-1">
          <p className="text-ink">Made by Susnata, Neel and Shriyank</p>
          <p>For learning only, not financial advice. Prices from Yahoo Finance.</p>
          <p>Graphs on the stock pages by <a href="https://www.tradingview.com/" className="underline" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts.</p>
        </div>
        <CursorSwitch />
      </div>
    </footer>
  );
}
