"""Model features and targets.

Every feature for day t uses only prices known at the close of day t.
Targets look ``h`` trading days ahead and are the only forward-looking columns.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import indicators as ind



def stock_features(df: pd.DataFrame) -> pd.DataFrame:
    """Price/volume features for one stock (index = trading days)."""
    c = df["Adj Close"]
    # Ratio of adjusted to raw close rescales OHLC for splits and dividends.
    adj = c / df["Close"]
    high, low, open_ = df["High"] * adj, df["Low"] * adj, df["Open"] * adj
    r1 = ind.log_returns(c)
    f = pd.DataFrame(index=df.index)
    for n in (1, 2, 5, 10, 21, 63, 126, 252):
        f[f"ret_{n}"] = ind.log_returns(c, n)
    for n in (5, 21, 63):
        f[f"vol_{n}"] = r1.rolling(n, min_periods=n).std()
    f["vol_ratio_5_63"] = f["vol_5"] / f["vol_63"]
    for n in (10, 20, 50, 200):
        f[f"dist_sma_{n}"] = c / ind.sma(c, n) - 1
    f["sma50_over_200"] = ind.sma(c, 50) / ind.sma(c, 200) - 1
    f["rsi_14"] = ind.rsi(c) / 100
    m = ind.macd(c)
    f["macd_hist_norm"] = m["hist"] / c
    bb = ind.bollinger(c)
    f["bb_pos"] = (c - bb["lower"]) / (bb["upper"] - bb["lower"])
    f["atr_norm"] = ind.atr(pd.DataFrame({"High": high, "Low": low, "Close": c})) / c
    f["range_norm"] = (high - low) / c
    f["gap"] = np.log(open_ / c.shift())
    f["close_in_range"] = (c - low) / (high - low).replace(0, np.nan)
    logv = np.log1p(df["Volume"].replace(0, np.nan))
    f["volume_z_21"] = (logv - logv.rolling(21).mean()) / logv.rolling(21).std()
    f["dist_52w_high"] = c / c.rolling(252, min_periods=126).max() - 1
    f["dist_52w_low"] = c / c.rolling(252, min_periods=126).min() - 1
    f["dow"] = df.index.day_of_week.astype(float)
    f["month"] = df.index.month.astype(float)
    return f


def market_features(index_df: pd.DataFrame, vix_df: pd.DataFrame | None) -> pd.DataFrame:
    """Context from the market index (Nifty 50 or S&P 500) and its volatility index."""
    c = index_df["Adj Close"]
    f = pd.DataFrame(index=index_df.index)
    for n in (1, 5, 21, 63):
        f[f"mkt_ret_{n}"] = ind.log_returns(c, n)
    f["mkt_vol_21"] = ind.log_returns(c).rolling(21).std()
    f["mkt_dist_sma_200"] = c / ind.sma(c, 200) - 1
    if vix_df is not None and not vix_df.empty:
        v = vix_df["Close"].reindex(index_df.index).ffill()
        f["vix"] = v / 100
        f["vix_chg_5"] = np.log(v / v.shift(5))
    return f


def targets(df: pd.DataFrame, horizons: dict[str, int]) -> pd.DataFrame:
    c = df["Adj Close"]
    t = pd.DataFrame(index=df.index)
    for name, h in horizons.items():
        t[f"y_{h}"] = np.log(c.shift(-h) / c)
    t["y_open"] = opening_gap(df)
    return t


def opening_gap(df: pd.DataFrame) -> pd.Series:
    """Next day's opening price against this day's close, as a log return.

    Left empty when the share goes ex-dividend the next morning: it then opens lower by the
    dividend, which says nothing about the market.
    """
    factor = df["Adj Close"] / df["Close"]
    same = (factor.shift(-1) / factor - 1).abs() < 1e-4
    return np.log(df["Open"].shift(-1) / df["Close"]).where(same)


def build_dataset(
    prices: dict[str, pd.DataFrame],
    index_df: pd.DataFrame,
    vix_df: pd.DataFrame | None,
    horizons: dict[str, int],
    min_history: int = 252,
    fill_market: bool = False,
    night: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """Stack all stocks into one long table: (date, symbol) rows, features + targets.

    Market features are joined on date and stock-vs-market relative returns added.
    ``fill_market`` reuses the last known market values (up to 3 days old) when Yahoo
    has the stock's newest day but not yet the index's. ``night`` adds the overnight signals.
    """
    mkt = market_features(index_df, vix_df)
    parts = []
    if fill_market:
        days = mkt.index
        for df in prices.values():
            days = days.union(df.index)
        mkt = mkt.reindex(days).ffill(limit=3)
    if night is not None:
        mkt = mkt.join(night, how="left")
    for sym, df in prices.items():
        if len(df) < min_history + 10:
            continue
        f = stock_features(df).join(mkt, how="left")
        for n in (5, 21, 63):
            f[f"rel_ret_{n}"] = f[f"ret_{n}"] - f[f"mkt_ret_{n}"]
        f = f.join(targets(df, horizons))
        f = f.iloc[min_history:]
        f["symbol"] = sym
        parts.append(f)
    if not parts:
        raise ValueError(f"at least {min_history + 10} trading days (about a year) are needed")
    data = pd.concat(parts).reset_index().set_index(["Date", "symbol"]).sort_index()
    return data.replace([np.inf, -np.inf], np.nan)


def feature_columns(data: pd.DataFrame, night: bool = False) -> list[str]:
    """Model inputs; the overnight signals only when asked for."""
    return [c for c in data.columns if not c.startswith("y_") and (night or not c.startswith("night_"))]
