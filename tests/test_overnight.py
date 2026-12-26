from datetime import datetime, timezone

import numpy as np
import pandas as pd

from stockpred import overnight


def closes(days, values):
    return pd.DataFrame({"Close": [float(v) for v in values]}, index=pd.to_datetime(days))


def test_india_reads_the_us_day_that_ends_before_its_next_open():
    us = closes(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"], [100, 110, 99, 120])
    days = pd.to_datetime(["2026-12-22", "2026-12-23", "2026-12-24"])
    f = overnight.features(days, "IN", {"^GSPC": us, "^VIX": us})["night_gspc"]
    assert np.allclose(f, np.log([110 / 100, 99 / 110, 120 / 99]))  # same date, never a later one


def test_long_indian_holiday_adds_up_all_us_days():
    us = closes(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"], [100, 110, 99, 120])
    f = overnight.features(pd.to_datetime(["2026-12-22", "2026-12-24"]), "IN", {"^GSPC": us, "^VIX": us})
    assert np.isclose(f["night_gspc"].iloc[0], np.log(99 / 100))


def test_us_reads_the_asian_day_that_ends_before_it_opens():
    asia = closes(["2026-12-21", "2026-12-22", "2026-12-23"], [100, 110, 99])
    f = overnight.features(pd.to_datetime(["2026-12-21", "2026-12-22", "2026-12-23"]), "US",
                           {s: asia for s in overnight.SOURCES["US"]})["night_n225"]
    assert np.allclose(f, [np.log(1.1), np.log(0.9), 0])


def test_known_only_after_the_foreign_markets_close():
    def at(day, hour):
        return datetime(2026, 12, day, hour, tzinfo=timezone.utc)

    thursday = pd.Timestamp("2026-12-24")
    before, after = closes(["2026-12-23"], [1]), closes(["2026-12-24"], [1])
    assert not overnight.known(thursday, "IN", {"^GSPC": before, "^VIX": before}, at(24, 15))
    assert overnight.known(thursday, "IN", {"^GSPC": after, "^VIX": after}, at(25, 3))
    monday = closes(["2026-12-28"], [1])
    asia = {s: monday for s in overnight.SOURCES["US"]}
    assert not overnight.known(thursday, "US", asia, at(28, 9))
    assert overnight.known(thursday, "US", asia, at(28, 11))
