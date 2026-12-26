"""Download daily prices from Yahoo Finance (via yfinance) with a local Parquet cache.

Fixes from the old app:
- no fixed end date: always downloads up to today;
- flattens the multi-level columns that yfinance 1.x returns;
- keeps both the raw Close and the split/dividend adjusted close;
- raises a clear error for unknown tickers instead of crashing later.
"""

from __future__ import annotations

import time
from pathlib import Path

import pandas as pd

from .config import CACHE_DIR, CACHE_MAX_AGE_HOURS, DEFAULT_START
from .sessions import last_close_time, last_final_day
from .tickers import market_of

PRICE_COLUMNS = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]

# Yahoo sometimes keeps only a few days for a BSE listing (e.g. RELIANCE.BO).
# Below this many rows we use the NSE listing of the same company instead.
MIN_BSE_ROWS = 250


class NoDataError(ValueError):
    """Raised when Yahoo returns no rows for a ticker."""


def _cache_path(symbol: str) -> Path:
    safe = symbol.replace("^", "IDX_").replace("&", "and").replace("/", "_")
    return CACHE_DIR / f"{safe}.parquet"


def clean_prices(raw: pd.DataFrame, symbol: str) -> pd.DataFrame:
    """Normalise a yfinance frame into one row per trading day with PRICE_COLUMNS."""
    if raw is None or raw.empty:
        raise NoDataError(
            f"No price data for {symbol!r}. Check the symbol: NSE stocks end in .NS, "
            "BSE stocks in .BO, US stocks have no suffix."
        )
    df = raw.copy()
    if isinstance(df.columns, pd.MultiIndex):
        # yfinance 1.x: columns are (Price, Ticker). Keep the price level.
        level = 0 if "Close" in df.columns.get_level_values(0) else 1
        df.columns = df.columns.get_level_values(level)
    df = df.loc[:, ~df.columns.duplicated()]
    if "Adj Close" not in df.columns:
        df["Adj Close"] = df["Close"]
    missing = [c for c in PRICE_COLUMNS if c not in df.columns]
    if missing:
        raise NoDataError(f"Data for {symbol!r} is missing columns {missing}")
    df = df[PRICE_COLUMNS]
    df.index = pd.to_datetime(df.index)
    if df.index.tz is not None:
        df.index = df.index.tz_localize(None)
    df.index = df.index.normalize()
    df.index.name = "Date"
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df.dropna(subset=["Close"])
    df = df[df["Close"] > 0]
    if df.empty:
        raise NoDataError(f"No valid prices for {symbol!r}")
    return df.astype("float64")


def download(symbol: str, start: str = DEFAULT_START, end: str | None = None) -> pd.DataFrame:
    """Download daily prices straight from Yahoo (no cache)."""
    import yfinance as yf  # imported here so tests run without network access

    raw = yf.download(
        symbol,
        start=start,
        end=end,
        interval="1d",
        auto_adjust=False,  # keep raw Close and Adj Close separately
        actions=False,
        progress=False,
        threads=False,
        multi_level_index=False,
    )
    df = clean_prices(raw, symbol)
    # While the market is open Yahoo adds a half-finished row for today. Leave it out, so
    # every price is a real closing price, as in training.
    df = df[df.index <= last_final_day(market_of(symbol))]
    if df.empty:
        raise NoDataError(f"No finished trading days for {symbol!r} yet")
    return df


def load_prices(
    symbol: str,
    start: str = DEFAULT_START,
    max_age_hours: float = CACHE_MAX_AGE_HOURS,
    refresh: bool = False,
) -> pd.DataFrame:
    """Prices for ``symbol`` from the cache, downloading when missing or stale."""
    path = _cache_path(symbol)
    saved = path.stat().st_mtime if path.exists() else 0.0
    # Refresh when the file is old, or when the market has closed since it was saved.
    fresh = time.time() - saved < max_age_hours * 3600 and saved >= last_close_time(market_of(symbol))
    if fresh and not refresh:
        df = pd.read_parquet(path)
        if df.index.min() <= pd.Timestamp(start) + pd.Timedelta(days=10):
            return df.loc[start:]
    df = download(symbol, start=start)
    if symbol.endswith(".BO") and len(df) < MIN_BSE_ROWS:
        nse = symbol[:-3] + ".NS"
        try:
            alt = download(nse, start=start)
        except NoDataError:
            alt = None
        if alt is not None and len(alt) > len(df):
            df = alt
            df.attrs["source_note"] = f"Yahoo has little BSE history for {symbol}; showing {nse}."
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(path)
    return df


def load_many(symbols: list[str], start: str = DEFAULT_START) -> dict[str, pd.DataFrame]:
    """Load several tickers, skipping (and reporting) the ones that fail."""
    out: dict[str, pd.DataFrame] = {}
    for s in symbols:
        try:
            out[s] = load_prices(s, start=start)
        except Exception as exc:  # network errors, delisted tickers
            print(f"skip {s}: {exc}")
    return out
