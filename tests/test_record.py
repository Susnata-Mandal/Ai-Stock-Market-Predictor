import pandas as pd
import pytest

from stockpred import record


@pytest.fixture
def world(monkeypatch, tmp_path, prices):
    """A pretend market whose newest day can be moved with ``now["n"]``."""
    now = {"n": 280, "late": 0, "scale": 1.0}

    def load(symbol):
        df = prices.iloc[:now["n"] - now["late"]].copy()
        df["Close"] *= now["scale"]
        return df

    def forecast(symbol, df):
        last = float(df["Close"].iloc[-1])
        return {"market": "IN", "as_of": str(df.index[-1].date()), "last_close": last, "forecasts": [
            {"days": d, "target_date": "x", "expected_price": last * 1.01, "low_price": last * 0.9,
             "high_price": last * 1.1, "p_up": 0.6} for d in (1, 5)]}

    monkeypatch.setattr(record, "load_prices", load)
    monkeypatch.setattr(record.fc, "forecast", forecast)
    monkeypatch.setattr(record.fc, "load_market", lambda m: ({"trained_at": "t"}, {}))
    monkeypatch.setattr(record, "closing_now", lambda m: now.get("closing", False))
    monkeypatch.setattr(record, "last_session", lambda m: prices.index[now["n"] - 1])
    return now, tmp_path, prices


def test_saved_once_then_checked_without_changing_the_prediction(world):
    now, folder, prices = world
    assert record.update(["TCS.NS"], folder) == {"predictions_saved": 2, "results_added": 0}
    assert record.update(["TCS.NS"], folder) == {"predictions_saved": 0, "results_added": 0}
    first = (folder / "predictions.csv").read_text()
    now["n"] += 1
    assert record.update(["TCS.NS"], folder) == {"predictions_saved": 2, "results_added": 1}
    assert (folder / "predictions.csv").read_text().startswith(first)
    r = record.results(folder).iloc[0]
    before, after = prices["Close"].iloc[279], prices["Close"].iloc[280]
    assert r["days"] == 1 and r["result_date"] == str(prices.index[280].date())
    assert r["actual"] == pytest.approx(after, abs=1e-3)
    assert r["direction_right"] == (after > before)
    s = record.summary(folder)
    assert s["by_days"]["1"]["finished"] == 1 and s["by_days"]["5"]["direction_right"] is None


def test_almost_no_change_is_neither_right_nor_wrong():
    assert record._right(100.05, 100, 103) is None
    assert record._right(100.2, 100, 103) is True
    assert record._right(99.8, 100, 103) is False


def test_nothing_is_saved_from_old_prices(world):
    """Otherwise a "forecast" could be made for a day that is already over."""
    now, folder, _ = world
    now["late"] = 1
    assert record.update(["TCS.NS"], folder)["predictions_saved"] == 0
    now["late"], now["closing"] = 0, True
    assert record.update(["TCS.NS"], folder)["predictions_saved"] == 0


def test_a_share_split_does_not_spoil_the_result(world):
    now, folder, prices = world
    record.update(["TCS.NS"], folder)
    now["n"], now["scale"] = 281, 0.5  # 1 share became 2, so Yahoo halves all old prices
    record.update(["TCS.NS"], folder)
    assert record.results(folder)["actual"].iloc[0] == pytest.approx(prices["Close"].iloc[280], abs=1e-3)


def test_record_through_the_api(world, monkeypatch):
    from fastapi.testclient import TestClient

    from api import main

    now, folder, _ = world
    monkeypatch.setattr(record, "RECORD_DIR", folder)
    c = TestClient(main.app)
    assert c.get("/api/stocks/TCS.NS/record").json()["rows"] == []
    record.update(["TCS.NS"], folder)
    now["n"] += 1
    record.update(["TCS.NS"], folder)
    j = c.get("/api/stocks/TCS.NS/record").json()
    assert len(j["rows"]) == 2 and j["rows"][0]["actual"] is None and j["rows"][1]["actual"] is not None
    assert pd.Timestamp(j["rows"][1]["made_at"]).tz is not None
    assert c.get("/api/record").json()["by_days"]["1"]["saved"] == 2


def test_retraining_does_not_touch_saved_forecasts(world, monkeypatch):
    now, folder, _ = world
    record.update(["TCS.NS"], folder)
    first = (folder / "predictions.csv").read_text()
    monkeypatch.setattr(record.fc, "load_market", lambda m: ({"trained_at": "newer"}, {}))
    assert record.update(["TCS.NS"], folder)["predictions_saved"] == 0
    now["n"] += 1
    record.update(["TCS.NS"], folder)
    assert (folder / "predictions.csv").read_text().startswith(first)
    assert record.predictions(folder)["model_trained_at"].tolist() == ["t", "t", "newer", "newer"]
