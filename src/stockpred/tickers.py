"""Ticker lists and helpers for Indian (NSE/BSE) and US stocks.

Yahoo Finance symbols: NSE stocks end in ``.NS`` (RELIANCE.NS), BSE stocks in
``.BO`` (RELIANCE.BO), US stocks have no suffix (AAPL), indices start with ``^``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache

import pandas as pd

from .config import UNIVERSE_DIR

EXCHANGE_SUFFIX = {"NSE": ".NS", "BSE": ".BO", "US": ""}
SUFFIX_CURRENCY = {".NS": "INR", ".BO": "INR"}
INDIAN_INDICES = {"^NSEI", "^BSESN", "^INDIAVIX", "^NSEBANK"}
US_INDICES = {"^GSPC", "^IXIC", "^DJI", "^RUT", "^VIX"}
INDIAN_SYMBOL = re.compile(r"[A-Z0-9][A-Z0-9&-]{0,19}\.(NS|BO)")
US_SYMBOL = re.compile(r"[A-Z]{1,5}(-[A-Z]{1,2})?")


@dataclass(frozen=True)
class Stock:
    symbol: str  # Yahoo symbol, e.g. RELIANCE.NS
    name: str
    market: str  # "IN" or "US"

    @property
    def label(self) -> str:
        return f"{self.name} ({self.symbol})"


def to_yahoo(symbol: str, exchange: str = "NSE") -> str:
    """Turn what a user types into a Yahoo symbol.

    >>> to_yahoo("reliance", "NSE")
    'RELIANCE.NS'
    >>> to_yahoo("AAPL", "US")
    'AAPL'
    >>> to_yahoo("TCS.BO", "NSE")   # an explicit suffix wins
    'TCS.BO'
    """
    s = symbol.strip().upper()
    if not s:
        raise ValueError("Ticker is empty")
    if s.startswith("^"):
        if s in INDIAN_INDICES | US_INDICES:
            return s
        raise ValueError(f"{s} is not an index this app knows. Try one of: "
                         + ", ".join(sorted(INDIAN_INDICES | US_INDICES)))
    if s.endswith((".NS", ".BO")):
        return _checked(s, INDIAN_SYMBOL)
    if exchange not in EXCHANGE_SUFFIX:
        raise ValueError(f"Unknown exchange {exchange!r}; use NSE, BSE or US")
    if exchange == "US":
        # Yahoo writes share classes with a dash: BRK.B is BRK-B.
        return _checked(re.sub(r"\.([A-C])$", r"-\1", s), US_SYMBOL)
    return _checked(s + EXCHANGE_SUFFIX[exchange], INDIAN_SYMBOL)


def _checked(s: str, pattern: re.Pattern) -> str:
    if not pattern.fullmatch(s):
        raise ValueError(f"{s} is not a share symbol this app can use. It covers NSE (.NS), BSE (.BO) "
                         "and US shares, for example RELIANCE.NS, TCS.BO or AAPL.")
    return s


def market_of(symbol: str) -> str:
    """'IN' for NSE/BSE symbols and Indian indices, else 'US'."""
    s = symbol.upper()
    if s.endswith((".NS", ".BO")) or s in INDIAN_INDICES:
        return "IN"
    return "US"


def currency_of(symbol: str) -> str:
    return "INR" if market_of(symbol) == "IN" else "USD"


def currency_symbol(symbol: str) -> str:
    return "\u20b9" if currency_of(symbol) == "INR" else "$"


@lru_cache(maxsize=1)
def nifty50() -> tuple[Stock, ...]:
    df = pd.read_csv(UNIVERSE_DIR / "nifty50.csv")
    return tuple(Stock(f"{r.symbol}.NS", r.name, "IN") for r in df.itertuples())


@lru_cache(maxsize=1)
def sp500() -> tuple[Stock, ...]:
    df = pd.read_csv(UNIVERSE_DIR / "sp500.csv")
    # Yahoo writes class shares with a dash (BRK-B), the list uses a dot (BRK.B).
    return tuple(
        Stock(str(r.Symbol).replace(".", "-"), r.Security, "US") for r in df.itertuples()
    )


def default_universe() -> tuple[Stock, ...]:
    return nifty50() + sp500()
