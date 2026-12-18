"""Deep learning model: a GRU (or LSTM) that reads the last ``window`` days of
features for a stock and predicts the same four outputs as the other models.

Fixes compared with the first version of this project:
- predicts returns, not raw prices, so one model works for every stock and price level;
- scaling statistics come from training rows only (no test-data leakage);
- one global model trained across all stocks, validated with early stopping;
- quantile outputs, calibrated on held-out recent data, give an honest range.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .models import QUANTILES

SEQ_FEATURES = [
    "ret_1", "ret_5", "ret_21", "vol_5", "vol_21", "dist_sma_20", "dist_sma_50", "rsi_14",
    "macd_hist_norm", "bb_pos", "volume_z_21", "range_norm", "gap", "close_in_range",
    "mkt_ret_1", "mkt_ret_5", "rel_ret_5", "vix",
]


class SequenceIndex:
    """Looks up the window of past feature rows for any (Date, symbol) in ``data``."""

    def __init__(self, data: pd.DataFrame, features: list[str], window: int):
        self.window = window
        self.features = [f for f in features if f in data.columns]
        self.arrays: dict[str, np.ndarray] = {}
        self.pos: dict[str, pd.Series] = {}
        for sym, g in data[self.features].groupby(level="symbol"):
            g = g.droplevel("symbol").sort_index()
            self.arrays[sym] = g.to_numpy(dtype="float32")
            self.pos[sym] = pd.Series(np.arange(len(g)), index=g.index)

    def windows(self, index: pd.MultiIndex) -> np.ndarray:
        out = np.full((len(index), self.window, len(self.features)), np.nan, dtype="float32")
        dates = index.get_level_values("Date")
        syms = index.get_level_values("symbol")
        frame = pd.DataFrame({"Date": dates, "symbol": syms, "i": np.arange(len(index))})
        for sym, g in frame.groupby("symbol"):
            arr, pos = self.arrays[sym], self.pos[sym].reindex(g["Date"]).to_numpy()
            for row, p in zip(g["i"].to_numpy(), pos):
                p = int(p)
                lo = max(0, p - self.window + 1)
                chunk = arr[lo:p + 1]
                out[row, self.window - len(chunk):] = chunk
        return out


def _pinball(q):
    import keras

    def loss(y, pred):
        e = y - pred
        return keras.ops.mean(keras.ops.maximum(q * e, (q - 1) * e))

    loss.__name__ = f"pinball_{int(q * 100)}"
    return loss


class RecurrentModel:
    """GRU/LSTM with four heads: return, up-probability, 10% and 90% quantiles."""

    def __init__(self, seq_index: SequenceIndex, cell: str = "gru", units: int = 32,
                 epochs: int = 8, batch_size: int = 512, seed: int = 0, verbose: int = 0):
        self.seq = seq_index
        self.cell, self.units, self.epochs = cell, units, epochs
        self.batch_size, self.seed, self.verbose = batch_size, seed, verbose
        self.name = "GRU" if cell == "gru" else "LSTM"

    def _build(self, n_features: int):
        import keras
        from keras import layers

        keras.utils.set_random_seed(self.seed)
        inp = keras.Input((self.seq.window, n_features))
        Cell = layers.GRU if self.cell == "gru" else layers.LSTM
        x = Cell(self.units, return_sequences=True)(inp)
        x = layers.Dropout(0.2)(x)
        x = Cell(self.units // 2)(x)
        x = layers.Dropout(0.2)(x)
        x = layers.Dense(16, activation="relu")(x)
        outs = {
            "ret": layers.Dense(1, name="ret")(x),
            "p_up": layers.Dense(1, activation="sigmoid", name="p_up")(x),
            "q10": layers.Dense(1, name="q10")(x),
            "q90": layers.Dense(1, name="q90")(x),
        }
        model = keras.Model(inp, outs)
        model.compile(
            optimizer=keras.optimizers.Adam(1e-3, clipnorm=1.0),
            loss={"ret": keras.losses.Huber(delta=1.0), "p_up": "binary_crossentropy",
                  "q10": _pinball(QUANTILES[0]), "q90": _pinball(QUANTILES[1])},
        )
        return model

    def _prepare(self, index, fit=False):
        W = self.seq.windows(index)
        if fit:
            flat = W.reshape(-1, W.shape[-1])
            self.mu = np.nanmean(flat, axis=0)
            self.sd = np.nanstd(flat, axis=0) + 1e-8
        W = (W - self.mu) / self.sd
        return np.nan_to_num(np.clip(W, -6, 6), nan=0.0)

    def _targets(self, y):
        # Returns are tiny numbers; scale them so the losses are well balanced.
        ys = (y.to_numpy("float32") / self.y_scale)[:, None]
        return {"ret": ys, "p_up": (ys > 0).astype("float32"), "q10": ys, "q90": ys}

    def fit(self, X: pd.DataFrame, y: pd.Series, calib_frac: float = 0.15):
        import keras

        self.y_scale = float(np.nanstd(y)) or 1.0
        dates = X.index.get_level_values("Date")
        cut = np.sort(dates.unique())[int(len(dates.unique()) * (1 - calib_frac))]
        tr = np.asarray(dates < cut)
        Xtr = self._prepare(X.index[tr], fit=True)
        Xva = self._prepare(X.index[~tr])
        self.model = self._build(Xtr.shape[-1])
        self.model.fit(Xtr, self._targets(y[tr]), validation_data=(Xva, self._targets(y[~tr])),
                       epochs=self.epochs, batch_size=self.batch_size, verbose=self.verbose,
                       callbacks=[keras.callbacks.EarlyStopping(patience=2, restore_best_weights=True)])
        lo, hi = self._raw_band(Xva)
        yc = y[~tr].to_numpy()
        self.widen = float(np.quantile(np.maximum(lo - yc, yc - hi), QUANTILES[1] - QUANTILES[0]))
        return self

    def _raw(self, W):
        out = self.model.predict(W, batch_size=4096, verbose=0)
        return {k: v[:, 0] for k, v in out.items()}

    def _raw_band(self, W):
        o = self._raw(W)
        lo, hi = o["q10"] * self.y_scale, o["q90"] * self.y_scale
        return np.minimum(lo, hi), np.maximum(lo, hi)

    def predict(self, X: pd.DataFrame) -> pd.DataFrame:
        W = self._prepare(X.index)
        o = self._raw(W)
        lo = np.minimum(o["q10"], o["q90"]) * self.y_scale - self.widen
        hi = np.maximum(o["q10"], o["q90"]) * self.y_scale + self.widen
        return pd.DataFrame({"ret": o["ret"] * self.y_scale, "p_up": o["p_up"], "q10": lo, "q90": hi},
                            index=X.index)
