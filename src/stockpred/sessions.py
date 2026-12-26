"""Trading days: which days the markets are open, and when a day's price is final.

Holidays come from data/market_holidays.csv (NSE/BSE and NYSE calendars, late 2026 and
2027). Add the new year's dates there when the exchanges publish them each December.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

import pandas as pd

from .config import DATA_DIR
from .tickers import market_of

# Closing time, plus half an hour for the official closing price to reach Yahoo.
CLOSES = {
    "IN": (ZoneInfo("Asia/Kolkata"), time(16, 0)),
    "US": (ZoneInfo("America/New_York"), time(16, 30)),
    # Only for the foreign indices used as overnight signals. We keep no holiday list for these two.
    "JP": (ZoneInfo("Asia/Tokyo"), time(16, 0)),
    "HK": (ZoneInfo("Asia/Hong_Kong"), time(16, 40)),
}
FOREIGN_INDICES = {"^N225": "JP", "^HSI": "HK"}


def clock_of(symbol: str) -> str:
    """Which market's opening days and closing time a symbol follows."""
    return FOREIGN_INDICES.get(symbol) or market_of(symbol)


@lru_cache(maxsize=None)
def holidays(market: str) -> tuple[pd.Timestamp, ...]:
    df = pd.read_csv(DATA_DIR / "market_holidays.csv", parse_dates=["date"])
    return tuple(df.loc[df["market"] == market, "date"])


def next_sessions(last: pd.Timestamp, n: int, market: str) -> pd.DatetimeIndex:
    """The ``n`` trading days after ``last``, skipping weekends and market holidays."""
    offset = pd.offsets.CustomBusinessDay(holidays=list(holidays(market)))
    return pd.date_range(last + offset, periods=n, freq=offset)


def last_final_day(market: str, now: datetime | None = None) -> pd.Timestamp:
    """Latest calendar day whose closing price is final (it may be a day off)."""
    tz, close = CLOSES[market]
    local = (now or datetime.now(tz)).astimezone(tz)
    day = local.date() if local.time() >= close else local.date() - timedelta(days=1)
    return pd.Timestamp(day)


def last_session(market: str, now: datetime | None = None) -> pd.Timestamp:
    """Latest trading day whose closing price is final."""
    day, off = last_final_day(market, now), set(holidays(market))
    while day.weekday() >= 5 or day in off:
        day -= pd.Timedelta(days=1)
    return day


def closing_now(market: str, now: datetime | None = None) -> bool:
    """True while today's closing price may be public but is not in our data yet.

    US trading stops at 13:00 on a few half days, so the US window starts then.
    """
    tz, final = CLOSES[market]
    local = (now or datetime.now(tz)).astimezone(tz)
    start = time(15, 30) if market == "IN" else time(13, 0)
    day = pd.Timestamp(local.date())
    return day.weekday() < 5 and day not in holidays(market) and start <= local.time() < final


def last_close_time(market: str, now: datetime | None = None) -> float:
    """When the latest weekday's closing price became final, as a Unix timestamp."""
    tz, close = CLOSES[market]
    day = last_final_day(market, now)
    while day.weekday() >= 5:
        day -= pd.Timedelta(days=1)
    return datetime.combine(day.date(), close, tzinfo=tz).timestamp()
