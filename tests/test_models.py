import numpy as np
import pandas as pd
import pytest

from stockpred import evaluation as ev
from stockpred.features import build_dataset, feature_columns, stock_features, targets
from stockpred.features import opening_gap
from stockpred.models import DriftBaseline, LightGBMModel, ZeroBaseline


@pytest.fixture
def panel(prices):
    """Long synthetic history for 4 stocks plus an index."""
    rng = np.random.default_rng(1)
    idx = pd.bdate_range("2014-01-01", "2020-12-31", name="Date")

    def fake(seed):
        r = np.random.default_rng(seed).normal(0.0003, 0.012, len(idx))
        c = 100 * np.exp(np.cumsum(r))
        return pd.DataFrame({"Open": c, "High": c * 1.01, "Low": c * 0.99, "Close": c,
                             "Adj Close": c, "Volume": rng.integers(1e5, 1e6, len(idx)).astype(float)},
                            index=idx)

    stocks = {f"S{i}.NS": fake(i) for i in range(4)}
    return stocks, fake(99)


def test_targets_look_ahead_exactly_h(prices):
    t = targets(prices, {"x": 5})
    expected = np.log(prices["Adj Close"].iloc[5] / prices["Adj Close"].iloc[0])
    assert np.isclose(t["y_5"].iloc[0], expected)
    assert t["y_5"].iloc[-5:].isna().all()


def test_features_do_not_look_ahead(prices):
    changed = prices.copy()
    changed.iloc[-1, :5] *= 1.3
    a = stock_features(prices).iloc[:-1]
    b = stock_features(changed).iloc[:-1]
    pd.testing.assert_frame_equal(a, b)


def test_dataset_and_features(panel):
    stocks, index = panel
    data = build_dataset(stocks, index, None, {"h": 1})
    feats = feature_columns(data)
    assert data.index.names == ["Date", "symbol"]
    assert "y_1" not in feats and "mkt_ret_1" in feats and "rel_ret_21" in feats
    assert set(data.index.get_level_values("symbol")) == set(stocks)


def test_folds_leave_gap():
    days = pd.bdate_range("2015-01-01", "2020-12-31")
    for f in ev.make_folds(days, 2018, h=21):
        gap = ((days > f.train_end) & (days < f.test_start)).sum()
        assert gap >= 21
        assert f.test_start.year == f.test_year


def test_walk_forward_and_scores(panel):
    stocks, index = panel
    data = build_dataset(stocks, index, None, {"h": 1})
    feats = feature_columns(data)
    small = lambda: LightGBMModel(n_estimators=20, min_child_samples=20)  # noqa: E731
    small.__name__ = "small"
    preds = ev.walk_forward(data, feats, 1, [ZeroBaseline, DriftBaseline, small], first_test_year=2019)
    assert set(preds["fold"]) == {2019, 2020}
    s = ev.score(preds)
    assert {"direction_accuracy", "auc", "rank_ic", "range_coverage_80"} <= set(s.columns)
    assert s.loc["LightGBM", "range_coverage_80"] > 0.6
    lgbm = preds[preds["model"] == "LightGBM"]
    assert (lgbm["q10"] <= lgbm["q90"]).all() and lgbm["p_up"].between(0, 1).all()
    daily = ev.backtest(preds, "LightGBM")
    perf = ev.performance(daily["strategy"])
    assert perf["max_drawdown"] <= 0


def test_opening_gap_skips_ex_dividend_days(prices):
    df = prices.copy()
    df["Adj Close"] = df["Close"]
    df.iloc[:10, df.columns.get_loc("Adj Close")] *= 0.98  # a 2% dividend goes ex on day 10
    gap = opening_gap(df)
    assert np.isnan(gap.iloc[9]) and np.isnan(gap.iloc[-1])
    assert np.isclose(gap.iloc[3], np.log(df["Open"].iloc[4] / df["Close"].iloc[3]))


def test_range_fits_calm_and_jumpy_shares():
    """One share moves four times as much as the other: both ranges should hold about 80%."""
    rng = np.random.default_rng(0)
    days = pd.bdate_range("2015-01-01", periods=1500, name="Date")
    size = {"CALM": 0.005, "JUMPY": 0.02}
    X = pd.concat({s: pd.DataFrame({"vol_63": v, "x": rng.normal(size=len(days))}, index=days)
                   for s, v in size.items()}, names=["symbol"]).swaplevel().sort_index()
    y = pd.Series(rng.normal(size=len(X)), index=X.index) * X["vol_63"]
    train = X.index.get_level_values("Date") < days[1000]
    m = LightGBMModel(n_estimators=20, min_child_samples=50).fit(X[train], y[train])
    p = m.predict(X[~train])
    held = ((y[~train] >= p["q10"]) & (y[~train] <= p["q90"])).groupby(level="symbol").mean()
    assert held.between(0.74, 0.86).all()
    width = (p["q90"] - p["q10"]).groupby(level="symbol").mean()
    assert 3 < width["JUMPY"] / width["CALM"] < 5
    del m.scale_typical  # a model saved before ranges were scaled gives its band as it is
    assert np.allclose(m.predict(X[~train])["q90"], p["q90"] / X[~train]["vol_63"])
