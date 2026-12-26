from datetime import datetime, timezone

import pandas as pd

from stockpred import data
from stockpred.sessions import closing_now, last_close_time, last_final_day, next_sessions


def days(last, n, market):
    return [str(d.date()) for d in next_sessions(pd.Timestamp(last), n, market)]


def test_next_sessions_skip_weekends_and_holidays():
    assert days("2026-12-24", 1, "IN") == ["2026-12-28"]  # Christmas is a Friday
    assert days("2026-12-31", 1, "IN") == ["2027-01-01"]  # NSE trades on New Year's Day
    assert days("2026-12-31", 1, "US") == ["2027-01-04"]
    assert days("2027-01-25", 1, "IN") == ["2027-01-27"]  # Republic Day


def test_day_is_final_only_after_the_close():
    open_, closed = datetime(2026, 12, 24, 5, tzinfo=timezone.utc), datetime(2026, 12, 24, 11, tzinfo=timezone.utc)
    assert str(last_final_day("IN", open_).date()) == "2026-12-23"
    assert str(last_final_day("IN", closed).date()) == "2026-12-24"
    assert str(last_final_day("US", closed).date()) == "2026-12-23"


def test_last_close_time_on_a_weekend_is_friday():
    sunday = datetime(2026, 12, 27, 12, tzinfo=timezone.utc)
    assert last_close_time("IN", sunday) == datetime(2026, 12, 25, 10, 30, tzinfo=timezone.utc).timestamp()


def test_cache_refreshes_after_a_new_close(monkeypatch, tmp_path, prices):
    calls = []
    monkeypatch.setattr(data, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(data, "download", lambda s, start=None: calls.append(s) or prices)
    monkeypatch.setattr(data, "last_close_time", lambda m: 0.0)
    data.load_prices("TCS.NS", start="2024-01-01")
    data.load_prices("TCS.NS", start="2024-01-01")
    assert len(calls) == 1
    monkeypatch.setattr(data, "last_close_time", lambda m: 9e12)
    data.load_prices("TCS.NS", start="2024-01-01")
    assert len(calls) == 2


def test_closing_window():
    def at(day, hour, minute=0):
        return datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)

    assert closing_now("IN", at(24, 10, 15))  # 15:45 in India
    assert not closing_now("IN", at(24, 9, 0)) and not closing_now("IN", at(24, 11, 0))
    assert not closing_now("IN", at(25, 10, 15))  # Christmas
    assert closing_now("US", at(24, 19, 0))  # 14:00 in New York, a half day
