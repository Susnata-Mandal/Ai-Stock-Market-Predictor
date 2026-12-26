"""Download daily prices from Yahoo Finance (via yfinance) with a local Parquet cache.

Fixes from the old app:
- no fixed end date: always downloads up to today;
- flattens the multi-level columns that yfinance 1.x returns;
- keeps both the raw Close and the split/dividend adjusted close;
- raises a clear error for unknown tickers instead of crashing later.
"""

from __future__ import annotations

import os
import threading
import time
from pathlib import Path

import pandas as pd

from .config import CACHE_DIR, CACHE_MAX_AGE_HOURS, DEFAULT_START
from .sessions import last_close_time, last_final_day, last_session
from .tickers import market_of

PRICE_COLUMNS = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]

# Yahoo sometimes keeps only a few days for a BSE listing (e.g. RELIANCE.BO).
# Below this many rows we use the NSE listing of the same company instead.
MIN_BSE_ROWS = 250


class NoDataError(ValueError):
    """Raised when Yahoo returns no rows for a ticker."""


class DataUnavailableError(RuntimeError):
    """Raised when Yahoo cannot be reached or is limiting requests. The ticker may be fine."""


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
    from yfinance.exceptions import YFPricesMissingError, YFRateLimitError, YFTzMissingError

    # By default yfinance hides every error and returns an empty table, which makes
    # "Yahoo is busy" look the same as "no such share".
    yf.config.debug.hide_exceptions = False
    ticker = yf.Ticker(symbol)
    try:
        # auto_adjust=False keeps raw Close and Adj Close separately
        raw = ticker.history(start=start, end=end, interval="1d", auto_adjust=False, actions=False)
    except (YFTzMissingError, YFPricesMissingError):
        raw = None
    except YFRateLimitError as exc:
        raise DataUnavailableError("Yahoo Finance is limiting requests. Try again in a few minutes.") from exc
    except Exception as exc:
        # Yahoo answers 404 for a ticker it does not know.
        if getattr(getattr(exc, "response", None), "status_code", None) != 404:
            raise DataUnavailableError(f"Yahoo Finance could not be reached ({type(exc).__name__}).") from exc
        raw = None
    df = clean_prices(raw, symbol)
    # While the market is open Yahoo adds a half-finished row for today. Leave it out, so
    # every price is a real closing price, as in training.
    df = df[df.index <= last_final_day(market_of(symbol))]
    if df.empty:
        raise NoDataError(f"No finished trading days for {symbol!r} yet")
    meta = ticker.history_metadata or {}
    df.attrs["name"] = meta.get("longName") or meta.get("shortName") or symbol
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
    cached = _read_cache(path, start) if saved else None
    if cached is not None and not refresh:
        # Refresh when the file is old, or when the market has closed since it was saved.
        # Yahoo can be late with a new day; then look again after an hour.
        late = cached.index[-1] < last_session(market_of(symbol))
        age = time.time() - saved
        if age < (min(1.0, max_age_hours) if late else max_age_hours) * 3600 \
                and saved >= last_close_time(market_of(symbol)):
            return cached
    try:
        df = _download_with_fallback(symbol, start)
    except DataUnavailableError as exc:
        if cached is None:
            raise
        # Old prices with a clear note are more useful than an error page.
        cached.attrs["source_note"] = f"{exc} Showing saved prices up to {cached.index[-1].date()}."
        cached.attrs["stale"] = True
        return cached
    df.attrs["start"] = start
    path.parent.mkdir(parents=True, exist_ok=True)
    # Write to a temporary file first, so a second request never reads a half-written one.
    tmp = path.with_suffix(f".{os.getpid()}-{threading.get_ident()}.tmp")
    df.to_parquet(tmp)
    tmp.replace(path)
    return df


def _read_cache(path: Path, start: str) -> pd.DataFrame | None:
    """The saved prices, or None when they are unreadable or begin after ``start``."""
    try:
        df = pd.read_parquet(path)
    except Exception:
        return None
    # Shares listed after ``start`` have a later first day, so check what was asked for.
    asked = df.attrs.get("start")
    covers = asked <= start if asked else df.index.min() <= pd.Timestamp(start) + pd.Timedelta(days=10)
    df = df.loc[start:]
    return df if covers and len(df) else None


def _download_with_fallback(symbol: str, start: str) -> pd.DataFrame:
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
    return df


def load_many(symbols: list[str], start: str = DEFAULT_START) -> dict[str, pd.DataFrame]:
    """Load several tickers, skipping (and reporting) the ones that fail."""
    out: dict[str, pd.DataFrame] = {}
    waits = [5, 20, 60]  # shared by all tickers, so a long outage does not take hours
    for s in symbols:
        while s not in out:
            try:
                out[s] = load_prices(s, start=start)
            except DataUnavailableError as exc:
                if not waits:
                    print(f"skip {s}: {exc}")
                    break
                print(f"{s}: {exc} Waiting {waits[0]} seconds.")
                time.sleep(waits.pop(0))
            except Exception as exc:  # delisted tickers
                print(f"skip {s}: {exc}")
                break
    return out
