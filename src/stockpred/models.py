"""Forecasting models with one interface: fit(X, y) then predict(X) -> DataFrame.

Each model returns, per row: ``ret`` (expected log return), ``p_up``
(probability the return is above zero), ``q10`` and ``q90`` (80% range).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

QUANTILES = (0.1, 0.9)


class ZeroBaseline:
    """'Tomorrow looks like today': expected return 0, up-probability = training up-rate."""

    name = "No-change baseline"

    def fit(self, X: pd.DataFrame, y: pd.Series):
        self.p = float((y > 0).mean())
        self.q = np.nanquantile(y, QUANTILES)
        return self

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        n = len(X)
        return pd.DataFrame({"ret": np.zeros(n), "p_up": np.full(n, self.p),
                             "q10": np.full(n, self.q[0]), "q90": np.full(n, self.q[1])}, index=X.index)


class DriftBaseline(ZeroBaseline):
    """Expected return = average training return (the long-run upward drift)."""

    name = "Average-drift baseline"

    def fit(self, X, y):
        super().fit(X, y)
        self.mu = float(np.nanmean(y))
        return self

    def predict(self, X):
        out = super().predict(X)
        out["ret"] = self.mu
        return out


class MomentumBaseline(ZeroBaseline):
    """Classic rule: if the stock rose over the last month, expect it to keep rising."""

    name = "Momentum rule"

    def predict(self, X):
        out = super().predict(X)
        up = (X["ret_21"] > 0).to_numpy()
        out["p_up"] = np.where(up, 0.55, 0.45)
        out["ret"] = np.where(up, 1, -1) * 1e-4
        return out


class LightGBMModel:
    """Gradient-boosted trees: one regressor, one classifier, two quantile models."""

    name = "LightGBM"

    def __init__(self, n_estimators: int = 400, learning_rate: float = 0.03, num_leaves: int = 31,
                 min_child_samples: int = 200, seed: int = 0):
        self.params = dict(n_estimators=n_estimators, learning_rate=learning_rate,
                           num_leaves=num_leaves, min_child_samples=min_child_samples,
                           subsample=0.8, subsample_freq=1, colsample_bytree=0.8,
                           reg_lambda=1.0, random_state=seed, verbose=-1, n_jobs=-1)

    def fit(self, X: pd.DataFrame, y: pd.Series):
        import lightgbm as lgb

        self.reg = lgb.LGBMRegressor(objective="huber", alpha=float(np.nanstd(y)), **self.params).fit(X, y)
        self.clf = lgb.LGBMClassifier(objective="binary", **self.params).fit(X, (y > 0).astype(int))
        self.qs = [lgb.LGBMRegressor(objective="quantile", alpha=q, **self.params).fit(X, y)
                   for q in QUANTILES]
        self.feature_names = list(X.columns)
        return self

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        lo, hi = (m.predict(X) for m in self.qs)
        return pd.DataFrame({"ret": self.reg.predict(X), "p_up": self.clf.predict_proba(X)[:, 1],
                             "q10": np.minimum(lo, hi), "q90": np.maximum(lo, hi)}, index=X.index)

    def importance(self) -> pd.Series:
        imp = self.clf.booster_.feature_importance("gain")
        return pd.Series(imp, index=self.feature_names).sort_values(ascending=False)


def all_models() -> list:
    return [ZeroBaseline(), DriftBaseline(), MomentumBaseline(), LightGBMModel()]
