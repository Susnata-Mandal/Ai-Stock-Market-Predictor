"""Forecasting models with one interface: fit(X, y) then predict(X) -> DataFrame.

Each model returns, per row: ``ret`` (expected log return), ``p_up``
(probability the return is above zero), ``q10`` and ``q90`` (80% range).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

QUANTILES = (0.1, 0.9)
# Each share's typical daily move over the last 3 months. The price range is learned in units of it.
SCALE = "vol_63"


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
    """Gradient-boosted trees: one regressor, one classifier, two quantile models.

    Few small trees, on purpose. Daily returns are mostly noise, and in tests on 2021-2024
    bigger models and longer training (400 or 1000 trees of 31 leaves) did worse on new
    data, because they learned the noise.
    """

    name = "LightGBM"

    def __init__(self, n_estimators: int = 150, learning_rate: float = 0.02, num_leaves: int = 7,
                 min_child_samples: int = 2000, seed: int = 0):
        self.params = dict(n_estimators=n_estimators, learning_rate=learning_rate,
                           num_leaves=num_leaves, min_child_samples=min_child_samples,
                           subsample=0.8, subsample_freq=1, colsample_bytree=0.5,
                           reg_lambda=10.0, random_state=seed, verbose=-1, n_jobs=-1)

    def fit(self, X: pd.DataFrame, y: pd.Series, calib_frac: float = 0.15):
        """Fit, then widen the quantile band so it covers 80% on held-out recent data.

        This is conformalized quantile regression: tree quantiles are usually too
        narrow on new data, so the band is stretched by the 80th percentile of the
        misses seen on the last ``calib_frac`` of training dates.

        The band is learned on returns divided by each share's own recent movement, and
        multiplied back in ``predict``. Without that, every share is widened by the same
        amount: too much for calm shares and too little for jumpy ones.
        """
        dates = X.index.get_level_values(0) if isinstance(X.index, pd.MultiIndex) else X.index
        cut = np.sort(dates.unique())[int(len(dates.unique()) * (1 - calib_frac))]
        fit_mask = np.asarray(dates < cut)
        self.scale_typical = float(X[SCALE].median())
        self._fit_band(X[fit_mask], y[fit_mask])
        lo, hi = self._raw_band(X[~fit_mask])
        yc = y[~fit_mask].to_numpy() / self._scale(X[~fit_mask])
        miss = np.maximum(lo - yc, yc - hi)
        self.widen = float(np.quantile(miss, QUANTILES[1] - QUANTILES[0])) if len(miss) else 0.0
        # Final models use all training data; the widening amount is kept.
        self._fit(X, y)
        return self

    def _scale(self, X):
        """1 for models saved before ranges were scaled, so they keep working until retrained."""
        if not hasattr(self, "scale_typical"):
            return 1.0
        return X[SCALE].fillna(self.scale_typical).clip(lower=1e-4).to_numpy()

    def _raw_band(self, X):
        lo, hi = (m.predict(X) for m in self.qs)
        return np.minimum(lo, hi), np.maximum(lo, hi)

    def _fit(self, X: pd.DataFrame, y: pd.Series):
        import lightgbm as lgb

        self.reg = lgb.LGBMRegressor(objective="huber", alpha=float(np.nanstd(y)), **self.params).fit(X, y)
        self.clf = lgb.LGBMClassifier(objective="binary", **self.params).fit(X, (y > 0).astype(int))
        self.feature_names = list(X.columns)
        self._fit_band(X, y)

    def _fit_band(self, X: pd.DataFrame, y: pd.Series):
        import lightgbm as lgb

        z = y / self._scale(X)
        self.qs = [lgb.LGBMRegressor(objective="quantile", alpha=q, **self.params).fit(X, z) for q in QUANTILES]

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        lo, hi = self._raw_band(X)
        scale = self._scale(X)
        return pd.DataFrame({"ret": self.reg.predict(X), "p_up": self.clf.predict_proba(X)[:, 1],
                             "q10": (lo - self.widen) * scale, "q90": (hi + self.widen) * scale}, index=X.index)

    def importance(self) -> pd.Series:
        imp = self.clf.booster_.feature_importance("gain")
        return pd.Series(imp, index=self.feature_names).sort_values(ascending=False)


class EveningLightGBM(LightGBMModel):
    """The same model without the overnight signals, as used right after the market closes."""

    name = "LightGBM evening"

    def fit(self, X, y, calib_frac: float = 0.15):
        return super().fit(self._known(X), y, calib_frac)

    def predict(self, X):
        return super().predict(self._known(X))

    @staticmethod
    def _known(X: pd.DataFrame) -> pd.DataFrame:
        return X[[c for c in X.columns if not c.startswith("night_")]]


class OpeningModel:
    """Will the share open above its last close? Same small trees and settings as above.

    Shares that open at exactly the last close are left out of training.
    """

    name = "LightGBM"

    def __init__(self, **settings):
        self.params = LightGBMModel(**settings).params

    def fit(self, X: pd.DataFrame, gap: pd.Series):
        import lightgbm as lgb

        moved = (gap.notna() & (gap != 0)).to_numpy()
        up = (gap[moved] > 0).astype(int)
        self.up_rate = float(up.mean())
        self.clf = lgb.LGBMClassifier(objective="binary", **self.params).fit(X[moved], up)
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return self.clf.predict_proba(X)[:, 1]


def all_models() -> list:
    return [ZeroBaseline(), DriftBaseline(), MomentumBaseline(), LightGBMModel()]
