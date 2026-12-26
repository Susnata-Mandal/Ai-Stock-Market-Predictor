"""Overnight signals: what foreign markets did between one trading day and the next.

India closes at 15:30, then the US trades until about 02:00 Indian time. Japan, Hong Kong
and India trade before the US opens. These moves are known in the morning, before the
market we predict opens, and they say a lot about how it will open.

They are not known right after the close, so there are two models for short periods: one
without these signals (used in the evening) and one with them (used from the next morning).
"""

from __future__ import annotations

from datetime import datetime, time, timezone

import numpy as np
import pandas as pd

from .sessions import CLOSES, next_sessions

SOURCES = {"IN": ("^GSPC", "^VIX"), "US": ("^N225", "^HSI", "^NSEI")}
# Days ahead where the signals helped on the tuning years (2021-2024). Further ahead they did not.
HORIZONS = {"IN": (1, 5), "US": (1,)}


def features(days: pd.DatetimeIndex, market: str, foreign: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Foreign log returns between each day and the next trading day (0 when they were closed)."""
    nxt = days[1:].append(next_sessions(days[-1], 1, market))
    # For India: US sessions dated from today up to the day before the next Indian session.
    # For the US: Asian sessions dated after today, up to and including the next US day.
    side = "left" if market == "IN" else "right"
    out = pd.DataFrame(index=days)
    for sym in SOURCES[market]:
        close = foreign[sym]["Close"]
        start = close.index.searchsorted(days, side=side) - 1
        end = close.index.searchsorted(nxt, side=side) - 1
        v = np.log(close.to_numpy())
        out["night_" + sym.lstrip("^").lower()] = np.where(start >= 0, v[end] - v[np.maximum(start, 0)], np.nan)
    return out


def known(last_day: pd.Timestamp, market: str, foreign: dict[str, pd.DataFrame],
          now: datetime | None = None) -> bool:
    """True once the foreign sessions before the next trading day are over and in our data."""
    now = now or datetime.now(timezone.utc)
    nxt = next_sessions(last_day, 1, market)[0]
    if market == "IN":
        us_days = [d for d in next_sessions(last_day - pd.Timedelta(days=1), 10, "US") if d < nxt]
        return not us_days or all(foreign[s].index[-1] >= us_days[-1] for s in SOURCES["IN"])
    tz, final = CLOSES["IN"]  # India is the last of the three to close
    return now >= datetime.combine(nxt.date(), time(final.hour, final.minute), tzinfo=tz) \
        and any(foreign[s].index[-1] >= nxt for s in SOURCES["US"])
