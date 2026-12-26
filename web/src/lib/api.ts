export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export type Stock = { symbol: string; name: string; market: "IN" | "US" };

export type IndexQuote = {
  name: string; symbol: string; market: string; last: number; as_of: string;
  change_1d: number | null; change_1y: number | null; spark: (number | null)[];
};

export type Summary = {
  symbol: string; name: string; market: string; currency: "INR" | "USD" | "POINTS"; as_of: string;
  first_date: string; note: string | null; last_close: number; change_1d: number | null;
  change_1m: number | null; change_1y: number | null; volatility_1y: number | null;
  max_drawdown: number | null; high_52w: number; low_52w: number;
};

export type Prices = {
  symbol: string; currency: string; dates: string[];
  open: number[]; high: number[]; low: number[]; close: number[]; volume: number[];
  indicators: Record<string, (number | null)[]>;
};

export type Level = "high" | "medium" | "low";

/** p_up is null until markets abroad have closed. */
export type Opening = { date: string; p_up: number | null; confidence: Level | null };

export type Forecast = {
  horizon: string; days: number; target_date: string; p_up: number;
  expected_return: number; low_return: number; high_return: number;
  expected_price: number; low_price: number; high_price: number; includes_overnight: boolean;
  /** Only for the next day, and only once overnight moves abroad are known. */
  confidence: Level | null;
};

export type ForecastResponse = {
  symbol: string; market: string; as_of: string; last_close: number; model: string;
  trained_on: string; future_dates: string[]; forecasts: Forecast[]; opening: Opening | null;
  drivers: { feature: string; label: string; value: number | null; effect: number }[];
};

/** Last year's predictions next to what really happened. The lists all have one entry per prediction. */
export type Past = {
  symbol: string; horizon: string; days: number; from: string; trained_until: string;
  made_on: string[]; dates: string[]; actual: number[]; predicted: number[]; low: number[]; high: number[];
  predicted_change: number[]; actual_change: number[];
  inside_range: boolean[]; includes_overnight: boolean; clear_move: number;
  /** null when the predicted change was too small to call up or down. */
  direction_right: (boolean | null)[];
  summary: {
    n: number; n_clear: number; direction_right: number | null; simple_guess: "up" | "down"; simple_right: number | null; predicted_up: number;
    inside_range: number; average_miss: number; no_change_miss: number;
  };
};

/** Forecasts saved before the result was known. The result fields are null until that day has passed. */
export type SavedForecasts = {
  symbol: string; days: number; recorded: boolean; current_model: string | null;
  summary: { saved: number; finished: number; clear: number; direction_right: number | null; inside_range: number | null } | null;
  rows: {
    as_of: string; made_at: string; model_trained_at: string; target_date: string; last_close: number; predicted: number; low: number; high: number;
    result_date: string | null; actual: number | null; direction_right: boolean | null; inside_range: boolean | null;
  }[];
};

export type News = {
  symbol: string;
  summary: { score: number; label: string; n: number; positive?: number; negative?: number };
  alert: { direction: "positive" | "negative"; message: string } | null;
  headlines: { title: string; source: string; link: string; published: string | null; score: number }[];
};

export type ReportEntry = {
  summary: Record<string, string | number | null>[];
  by_year?: Record<string, number | null>[];
  backtest?: Record<string, string | number>[];
};
export type Report = Record<string, ReportEntry>;

/** Past-year test results by how sure the model was. "close" is the next closing price, "opening" the next opening price. */
export type LevelResult = {
  level: Level | "all"; n: number; right: number; simple_right: number; share: number; worst_year: number;
  recent_right: number; recent_simple_right: number; years: string;
};
export type ConfidenceReport = Partial<Record<string, Record<"close" | "opening", LevelResult[]>>>;
