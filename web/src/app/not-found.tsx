import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      <h1 className="text-xl font-semibold">This page does not exist</h1>
      <p className="text-slate-400">Search for a stock at the top, or go back to the Markets page.</p>
      <Link href="/" className="inline-block rounded-lg bg-emerald-400 px-4 py-2 text-sm font-medium text-slate-950">Back to Markets</Link>
    </div>
  );
}
