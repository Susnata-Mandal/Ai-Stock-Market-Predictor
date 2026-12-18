export const cur = (c: string) => (c === "INR" ? "\u20b9" : "$");

export function money(v: number | null | undefined, currency = "USD", digits = 2) {
  if (v == null || Number.isNaN(v)) return "–";
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return cur(currency) + v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function num(v: number | null | undefined, digits = 0, currency = "USD") {
  if (v == null || Number.isNaN(v)) return "–";
  return v.toLocaleString(currency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: digits });
}

export function pct(v: number | null | undefined, digits = 2, sign = true) {
  if (v == null || Number.isNaN(v)) return "–";
  const s = (v * 100).toFixed(digits) + "%";
  return sign && v > 0 ? "+" + s : s;
}

export const tone = (v: number | null | undefined) =>
  v == null ? "text-slate-400" : v > 0 ? "text-emerald-400" : v < 0 ? "text-rose-400" : "text-slate-300";
