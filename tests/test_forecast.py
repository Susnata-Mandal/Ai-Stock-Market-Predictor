"""Train small models on synthetic prices, then predict through the API."""

import json

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from stockpred import data as data_mod
from stockpred import forecast as fc
from stockpred import news_store
from stockpred.models import LightGBMModel, OpeningModel
from tests_helpers import synthetic_panel


class SmallOpening(OpeningModel):
    def __init__(self):
        super().__init__(n_estimators=10, min_child_samples=20)


@pytest.fixture(scope="module")
def panel():
    stocks, index = synthetic_panel(n=4, start="2016-01-01")
    return {**stocks, "^NSEI": index, "^INDIAVIX": index, "^GSPC": index, "^VIX": index}


@pytest.fixture(scope="module")
def models_dir(tmp_path_factory):
    return tmp_path_factory.mktemp("models")


@pytest.fixture
def trained(monkeypatch, models_dir, panel):
    def load(symbol, **kw):
        if symbol not in panel:
            raise data_mod.NoDataError(f"No price data for {symbol!r}")
        return panel[symbol]

    stocks = [s for s in panel if not s.startswith("^")]
    monkeypatch.setattr(fc, "MODELS_DIR", models_dir)
    monkeypatch.setattr(fc, "load_prices", load)
    monkeypatch.setattr(data_mod, "load_prices", load)
    monkeypatch.setattr(fc, "load_many", lambda syms: {s: panel[s] for s in stocks})
    monkeypatch.setitem(fc.MARKETS, "IN", {**fc.MARKETS["IN"], "universe": lambda: [
        type("S", (), {"symbol": s}) for s in stocks]})
    monkeypatch.setattr(fc, "LightGBMModel", lambda: LightGBMModel(n_estimators=10, min_child_samples=20))
    monkeypatch.setattr(fc, "OpeningModel", SmallOpening)
    fc._cache.clear()
    if not fc.models_available("IN"):  # train once, use in every test here
        fc.train_market("IN", horizons={"1 day": 1, "1 month": 21})
    yield models_dir
    fc._cache.clear()


@pytest.fixture
def client(trained, monkeypatch, tmp_path):
    from api import main

    monkeypatch.setattr(news_store, "NEWS_DB", tmp_path / "h.db")
    for f in (main.prices, main._cached_forecast, main._cached_past, main._cached_news):
        f.cache_clear()
    return TestClient(main.app)


def test_past_split_leaves_a_gap():
    days = pd.bdate_range("2015-01-01", "2020-12-31")
    for h in (1, 21, 63):
        end, start = fc.past_split(days, h)
        assert ((days > end) & (days < start)).sum() >= h
        assert (days >= start).sum() == fc.PAST_DAYS + h  # leaves a full year of finished predictions


def test_forecast_and_past_predictions(client, panel):
    f = client.get("/api/stocks/S0.NS/forecast").json()
    assert [x["horizon"] for x in f["forecasts"]] == ["1 day", "1 month"]
    close = panel["S0.NS"]["Close"]
    for days in (1, 21):
        r = client.get("/api/stocks/S0.NS/past", params={"days": days})
        j = r.json()
        assert r.status_code == 200, j
        assert j["summary"]["n"] == len(j["dates"]) == fc.PAST_DAYS
        # Only dates after the training data, and each prediction is compared with the right day.
        assert min(j["made_on"]) > j["trained_until"]
        i = close.index.get_loc(pd.Timestamp(j["made_on"][5]))
        assert j["dates"][5] == str(close.index[i + days].date())
        assert np.isclose(j["actual"][5], close.iloc[i + days])
        inside = [lo <= a <= hi for lo, a, hi in zip(j["low"], j["actual"], j["high"])]
        same_way = [(p > 0) == (a > 0) if abs(p) >= fc.CLEAR_MOVE else None
                    for p, a in zip(j["predicted_change"], j["actual_change"])]
        judged = [x for x in same_way if x is not None]
        assert j["summary"]["n_clear"] == len(judged)
        assert j["summary"]["direction_right"] == (pytest.approx(np.mean(judged)) if judged else None)
        assert same_way == j["direction_right"]
        assert inside == j["inside_range"] and np.isclose(np.mean(inside), j["summary"]["inside_range"])
    assert client.get("/api/stocks/S0.NS/past", params={"days": 2}).status_code == 400


def test_overnight_model_is_used_only_when_the_night_is_over(trained, monkeypatch, panel):
    assert fc.load_market("IN")[0]["morning"] == ["1 day"]
    for known in (False, True):
        monkeypatch.setattr(fc.overnight, "known", lambda *a, known=known: known)
        f = fc.forecast("S0.NS", panel["S0.NS"])["forecasts"]
        assert [x["includes_overnight"] for x in f] == [known, False]


def test_opening_and_confidence_wait_for_the_night(trained, monkeypatch, panel):
    meta = json.loads((trained / "meta_IN.json").read_text())
    assert set(meta["confidence"]) == {"1 day"}  # only the next-day morning model
    monkeypatch.setattr(fc.overnight, "known", lambda *a: False)
    f = fc.forecast("S0.NS", panel["S0.NS"])
    assert f["opening"]["p_up"] is None and [x["confidence"] for x in f["forecasts"]] == [None, None]
    monkeypatch.setattr(fc.overnight, "known", lambda *a: True)
    f = fc.forecast("S0.NS", panel["S0.NS"])
    assert 0 < f["opening"]["p_up"] < 1 and f["opening"]["date"] == f["forecasts"][0]["target_date"]
    assert f["opening"]["confidence"] in ("low", "medium", "high")
    assert f["forecasts"][0]["confidence"] in ("low", "medium", "high") and f["forecasts"][1]["confidence"] is None
    index = fc.forecast("^NSEI", panel["^NSEI"])
    assert index["opening"] is None and index["forecasts"][0]["confidence"] is None


def test_models_trained_before_this_version_still_work(trained, monkeypatch, panel):
    monkeypatch.setattr(fc.overnight, "known", lambda *a: True)
    path = trained / "meta_IN.json"
    text = path.read_text()
    old = {k: v for k, v in json.loads(text).items() if k not in ("opening", "confidence")}
    path.write_text(json.dumps(old))
    fc._cache.clear()
    try:
        f = fc.forecast("S0.NS", panel["S0.NS"])
        assert f["opening"] is None and f["forecasts"][0]["confidence"] is None
    finally:
        path.write_text(text)


def test_forecast_works_without_foreign_prices(trained, monkeypatch):
    load = fc.load_prices

    def no_foreign(symbol, **kw):
        if symbol in ("^GSPC", "^VIX"):
            raise data_mod.DataUnavailableError("busy")
        return load(symbol)

    monkeypatch.setattr(fc, "load_prices", no_foreign)
    assert not fc.forecast("S0.NS")["forecasts"][0]["includes_overnight"]
    with pytest.raises(data_mod.DataUnavailableError):
        fc.past_predictions("S0.NS", "1 day")


def test_past_predictions_do_not_use_later_prices(trained, panel):
    full = fc.past_predictions("S0.NS", "1 day", panel["S0.NS"])
    cut = fc.past_predictions("S0.NS", "1 day", panel["S0.NS"].iloc[:-30])
    n = len(cut["predicted"])
    assert n == len(full["predicted"]) - 30
    assert np.allclose(cut["predicted"], full["predicted"][:n])


def test_new_models_are_loaded_without_a_restart(trained):
    first = fc.load_market("IN")[0]
    assert fc.load_market("IN")[0] is first
    path = trained / "meta_IN.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), "trained_at": "later"}))
    assert fc.load_market("IN")[0]["trained_at"] == "later"


def test_training_stops_when_most_downloads_fail(trained, monkeypatch, panel):
    before = (trained / "meta_IN.json").read_text()
    monkeypatch.setattr(fc, "load_many", lambda syms: {"S0.NS": panel["S0.NS"]})
    with pytest.raises(RuntimeError, match="old models"):
        fc.train_market("IN")
    assert (trained / "meta_IN.json").read_text() == before


def test_short_history_gives_a_clear_message(client, panel, monkeypatch):
    monkeypatch.setitem(panel, "NEW.NS", panel["S0.NS"].tail(50))
    r = client.get("/api/stocks/NEW.NS/forecast")
    assert r.status_code == 422 and "262 trading days" in r.json()["detail"]


def test_news_has_an_alert_and_is_saved(client, monkeypatch):
    from stockpred import sentiment

    now = pd.Timestamp.now(tz="UTC")
    df = pd.DataFrame({"published": [now] * 4, "title": [f"Shares plunge on fraud probe {i}" for i in range(4)],
                       "source": "Mint", "link": "https://a"})
    monkeypatch.setattr(sentiment, "fetch_headlines", lambda *a, **k: df)
    monkeypatch.setenv("SENTIMENT", "vader")
    j = client.get("/api/stocks/S0.NS/news").json()
    assert j["alert"]["direction"] == "negative" and len(j["headlines"]) == 4
    assert client.get("/api/health").json()["news"]["headlines"] == 4
