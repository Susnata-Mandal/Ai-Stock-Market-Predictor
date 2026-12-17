"""Technical indicators used for charts (now) and model features (Phase 2).

Every indicator at day t uses only data up to and including day t, so none
of them leak future information.
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def sma(s: pd.Series, n: int) -> pd.Series:
    return s.rolling(n, min_periods=n).mean()


def ema(s: pd.Series, n: int) -> pd.Series:
    return s.ewm(span=n, adjust=False, min_periods=n).mean()


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    """Wilder's Relative Strength Index, 0-100."""
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    rs = gain / loss
    out = 100 - 100 / (1 + rs)
    return out.where(loss != 0, 100.0).where(gain.notna())


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.DataFrame:
    line = ema(close, fast) - ema(close, slow)
    sig = line.ewm(span=signal, adjust=False, min_periods=signal).mean()
    return pd.DataFrame({"macd": line, "signal": sig, "hist": line - sig})


def bollinger(close: pd.Series, n: int = 20, k: float = 2.0) -> pd.DataFrame:
    mid = sma(close, n)
    sd = close.rolling(n, min_periods=n).std()
    return pd.DataFrame({"mid": mid, "upper": mid + k * sd, "lower": mid - k * sd})


def atr(df: pd.DataFrame, n: int = 14) -> pd.Series:
    prev = df["Close"].shift()
    tr = pd.concat(
        [df["High"] - df["Low"], (df["High"] - prev).abs(), (df["Low"] - prev).abs()], axis=1
    ).max(axis=1)
    return tr.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()


def log_returns(close: pd.Series, n: int = 1) -> pd.Series:
    return np.log(close / close.shift(n))


def summary_stats(df: pd.DataFrame) -> dict[str, float]:
    """Headline numbers for a price frame (uses adjusted close for returns)."""
    c = df["Adj Close"]
    r = c.pct_change().dropna()

    def ret(days: int) -> float:
        return float(c.iloc[-1] / c.iloc[-days - 1] - 1) if len(c) > days else float("nan")

    peak = c.cummax()
    return {
        "last_close": float(df["Close"].iloc[-1]),
        "change_1d": ret(1),
        "change_1m": ret(21),
        "change_1y": ret(252),
        "volatility_1y": float(r.tail(252).std() * np.sqrt(252)),
        "max_drawdown": float((c / peak - 1).min()),
        "high_52w": float(df["High"].tail(252).max()),
        "low_52w": float(df["Low"].tail(252).min()),
    }
