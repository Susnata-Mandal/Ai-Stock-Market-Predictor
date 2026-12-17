"""Walk-forward evaluation: train on the past, test on the next year, repeat.

A gap of ``h`` trading days is left between training and test data, because a
training target that looks h days ahead would otherwise overlap the test year.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

COST_PER_TRADE = 0.001  # 0.1% each time a position changes (brokerage + taxes, approx.)


@dataclass
class Fold:
    test_year: int
    train_end: pd.Timestamp
    test_start: pd.Timestamp
    test_end: pd.Timestamp


def make_folds(dates: pd.DatetimeIndex, first_test_year: int, h: int) -> list[Fold]:
    days = pd.DatetimeIndex(sorted(dates.unique()))
    folds = []
    for year in range(first_test_year, days[-1].year + 1):
        test_days = days[days.year == year]
        if len(test_days) < 20:
            continue
        start_pos = days.get_loc(test_days[0])
        train_end = days[max(start_pos - h - 1, 0)]
        folds.append(Fold(year, train_end, test_days[0], test_days[-1]))
    return folds


def walk_forward(data: pd.DataFrame, features: list[str], h: int, model_factories,
                 first_test_year: int = 2018) -> pd.DataFrame:
    """Out-of-sample predictions for every model and fold.

    Returns a long frame indexed by (Date, symbol) with columns
    model, fold, y (actual), ret, p_up, q10, q90.
    """
    target = f"y_{h}"
    dates = data.index.get_level_values("Date")
    out = []
    for fold in make_folds(pd.DatetimeIndex(dates), first_test_year, h):
        train = data[(dates <= fold.train_end)].dropna(subset=[target])
        test = data[(dates >= fold.test_start) & (dates <= fold.test_end)].dropna(subset=[target])
        if train.empty or test.empty:
            continue
        for make in model_factories:
            model = make().fit(train[features], train[target])
            pred = model.predict(test[features])
            pred["y"] = test[target]
            pred["model"] = model.name
            pred["fold"] = fold.test_year
            out.append(pred)
    return pd.concat(out)


def _auc(y_true: np.ndarray, score: np.ndarray) -> float:
    from sklearn.metrics import roc_auc_score

    if len(np.unique(y_true)) < 2 or np.allclose(score, score[0]):
        return 0.5
    return float(roc_auc_score(y_true, score))


def score(preds: pd.DataFrame) -> pd.DataFrame:
    """Headline metrics per model."""
    rows = []
    for name, g in preds.groupby("model", sort=False):
        up = (g["y"] > 0).to_numpy()
        rows.append({
            "model": name,
            "direction_accuracy": float(((g["p_up"] > 0.5).to_numpy() == up).mean()),
            "auc": _auc(up, g["p_up"].to_numpy()),
            "mae_return": float((g["y"] - g["ret"]).abs().mean()),
            "corr_pred_actual": float(np.corrcoef(g["ret"], g["y"])[0, 1]) if g["ret"].std() > 0 else 0.0,
            "rank_ic": rank_ic(g),
            "range_coverage_80": float(((g["y"] >= g["q10"]) & (g["y"] <= g["q90"])).mean()),
            "n_predictions": len(g),
        })
    return pd.DataFrame(rows).set_index("model")


def rank_ic(g: pd.DataFrame) -> float:
    """Average daily Spearman correlation between predicted and actual returns
    across stocks: does the model rank tomorrow's winners above the losers?"""
    if g["ret"].nunique() < 2:
        return 0.0
    ranks = g[["ret", "y"]].groupby(level="Date").rank()
    ic = ranks.groupby(level="Date").corr().xs("ret", level=1)["y"]
    return float(ic.fillna(0).mean())


def score_by_year(preds: pd.DataFrame) -> pd.DataFrame:
    acc = preds.assign(hit=(preds["p_up"] > 0.5) == (preds["y"] > 0))
    return acc.pivot_table(index="fold", columns="model", values="hit", aggfunc="mean")


def backtest(preds: pd.DataFrame, model: str, threshold: float = 0.5) -> pd.DataFrame:
    """Daily long-or-cash strategy for 1-day predictions, equal weight across stocks.

    Each day, hold every stock whose up-probability is above ``threshold``.
    Returns daily strategy and buy-and-hold returns after costs.
    """
    g = preds[preds["model"] == model]
    simple = np.expm1(g["y"])
    pos = (g["p_up"] > threshold).astype(float)
    prev = pos.groupby(level="symbol").shift().fillna(0)
    stock_ret = pos * simple - (pos - prev).abs() * COST_PER_TRADE
    daily = pd.DataFrame({
        "strategy": stock_ret.groupby(level="Date").mean(),
        "buy_and_hold": simple.groupby(level="Date").mean(),
        "exposure": pos.groupby(level="Date").mean(),
    })
    return daily


def performance(daily: pd.Series) -> dict[str, float]:
    eq = (1 + daily).cumprod()
    years = len(daily) / 252
    return {
        "total_return": float(eq.iloc[-1] - 1),
        "cagr": float(eq.iloc[-1] ** (1 / years) - 1) if years > 0 else float("nan"),
        "sharpe": float(daily.mean() / daily.std() * np.sqrt(252)) if daily.std() > 0 else 0.0,
        "max_drawdown": float((eq / eq.cummax() - 1).min()),
    }
