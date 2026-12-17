import numpy as np
import pandas as pd

from stockpred import indicators as ind


def test_sma_matches_manual(prices):
    s = ind.sma(prices["Close"], 50)
    assert s.iloc[:49].isna().all()
    assert np.isclose(s.iloc[49], prices["Close"].iloc[:50].mean())


def test_rsi_bounds_and_extremes(prices):
    r = ind.rsi(prices["Close"]).dropna()
    assert ((r >= 0) & (r <= 100)).all()
    rising = pd.Series(np.arange(1, 60, dtype=float))
    assert ind.rsi(rising).dropna().eq(100).all()


def test_indicators_do_not_look_ahead(prices):
    """Changing a future price must not change any past indicator value."""
    changed = prices.copy()
    changed.iloc[-1, changed.columns.get_loc("Close")] *= 1.5
    for f in (lambda d: ind.sma(d["Close"], 20), lambda d: ind.rsi(d["Close"]),
              lambda d: ind.macd(d["Close"])["macd"], lambda d: ind.bollinger(d["Close"])["upper"],
              lambda d: ind.atr(d)):
        a, b = f(prices).iloc[:-1], f(changed).iloc[:-1]
        pd.testing.assert_series_equal(a, b)


def test_summary_stats(prices):
    s = ind.summary_stats(prices)
    assert np.isclose(s["last_close"], prices["Close"].iloc[-1])
    assert s["max_drawdown"] <= 0
    assert s["low_52w"] <= s["last_close"] <= s["high_52w"]
