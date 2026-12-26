"""Saves news headlines every day, so they can later be tested as a model input.

Free news sources only keep recent headlines, so a history has to be collected from now on.
Each headline keeps its publishing time and the time it was first seen: a later test must
only use headlines that were already out on the day of the prediction. Scores are not saved,
because any scorer can be run on the saved titles.

The API runs ``collect`` in the background once a day; scripts/save_news.py runs it by hand.
"""

from __future__ import annotations

import sqlite3
import time
from collections.abc import Callable
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from .config import NEWS_DB
from .sentiment import fetch_headlines

SCHEMA = """
CREATE TABLE IF NOT EXISTS headlines (
    symbol TEXT NOT NULL, title TEXT NOT NULL, source TEXT, link TEXT,
    published TEXT, first_seen TEXT NOT NULL, PRIMARY KEY (symbol, title));
CREATE TABLE IF NOT EXISTS fetched (symbol TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (symbol, day));
"""
GIVE_UP_AFTER = 5  # failures in a row: offline, or Google is limiting requests


def _connect(path: Path | None) -> sqlite3.Connection:
    path = path or NEWS_DB
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=30)
    con.executescript(SCHEMA)
    return con


def _now() -> datetime:
    return datetime.now(timezone.utc)


def save(symbol: str, headlines: pd.DataFrame, path: Path | None = None) -> int:
    """Add headlines not saved before; returns how many were new."""
    now = _now()
    rows = [(symbol, r.title, r.source, r.link, None if pd.isna(r.published) else r.published.isoformat(),
             now.isoformat(timespec="seconds")) for r in headlines.itertuples()]
    with closing(_connect(path)) as con, con:
        before = con.total_changes
        con.executemany("INSERT OR IGNORE INTO headlines VALUES (?, ?, ?, ?, ?, ?)", rows)
        new = con.total_changes - before
        con.execute("INSERT OR IGNORE INTO fetched VALUES (?, ?)", (symbol, str(now.date())))
    return new


def missing_today(symbols: list[str], path: Path | None = None) -> list[str]:
    with closing(_connect(path)) as con:
        done = {s for (s,) in con.execute("SELECT symbol FROM fetched WHERE day = ?", (str(_now().date()),))}
    return [s for s in symbols if s not in done]


def collect(symbols: list[str], names: dict[str, str], path: Path | None = None, pause: float = 1.5,
            stop: Callable[[], bool] = lambda: False) -> dict:
    """Save today's headlines for every symbol not done yet today."""
    saved = failed = in_a_row = new = 0
    for s in missing_today(symbols, path):
        if stop():
            break
        try:
            new += save(s, fetch_headlines(s, names.get(s)), path)
            saved, in_a_row = saved + 1, 0
        except Exception as exc:
            failed, in_a_row = failed + 1, in_a_row + 1
            if in_a_row >= GIVE_UP_AFTER:
                print(f"News saving stopped for now after {in_a_row} failures in a row: {exc}")
                break
        time.sleep(pause)  # be polite to the news server
    return {"stocks_saved": saved, "stocks_failed": failed, "new_headlines": new}


def status(path: Path | None = None) -> dict:
    with closing(_connect(path)) as con:
        n, stocks = con.execute("SELECT COUNT(*), COUNT(DISTINCT symbol) FROM headlines").fetchone()
        days, last = con.execute("SELECT COUNT(DISTINCT day), MAX(day) FROM fetched").fetchone()
    return {"headlines": n, "stocks": stocks, "days_collected": days, "last_day": last}
