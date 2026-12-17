import pandas as pd
import pytest

from stockpred.data import NoDataError, clean_prices


def test_clean_flattens_multiindex(prices):
    raw = prices.copy()
    raw.columns = pd.MultiIndex.from_product([raw.columns, ["RELIANCE.NS"]], names=["Price", "Ticker"])
    out = clean_prices(raw, "RELIANCE.NS")
    assert list(out.columns) == ["Open", "High", "Low", "Close", "Adj Close", "Volume"]
    assert isinstance(out["Close"], pd.Series)
    pd.testing.assert_series_equal(out["Close"], prices["Close"], check_names=False, check_freq=False)


def test_clean_adds_adj_close_and_drops_bad_rows(prices):
    raw = prices.drop(columns="Adj Close")
    raw.iloc[5, raw.columns.get_loc("Close")] = float("nan")
    raw = pd.concat([raw, raw.iloc[[10]]])  # duplicate day
    out = clean_prices(raw, "X")
    assert "Adj Close" in out
    assert out.index.is_unique and out.index.is_monotonic_increasing
    assert len(out) == len(prices) - 1


def test_clean_strips_timezone(prices):
    raw = prices.copy()
    raw.index = raw.index.tz_localize("Asia/Kolkata")
    assert clean_prices(raw, "X").index.tz is None


def test_empty_raises_helpful_error():
    with pytest.raises(NoDataError, match=r"\.NS"):
        clean_prices(pd.DataFrame(), "BADTICKER")


def test_bse_falls_back_to_nse_when_history_is_short(monkeypatch, tmp_path, prices):
    import stockpred.data as data

    monkeypatch.setattr(data, "CACHE_DIR", tmp_path)
    calls = []

    def fake_download(symbol, start=None, end=None):
        calls.append(symbol)
        return prices.tail(1) if symbol.endswith(".BO") else prices

    monkeypatch.setattr(data, "download", fake_download)
    out = data.load_prices("RELIANCE.BO", start="2024-01-01")
    assert calls == ["RELIANCE.BO", "RELIANCE.NS"]
    assert len(out) == len(prices)
