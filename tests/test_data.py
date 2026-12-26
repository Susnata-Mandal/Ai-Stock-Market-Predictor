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


@pytest.fixture
def saved(monkeypatch, tmp_path, prices):
    """load_prices with an empty cache folder and a fake download that counts its calls."""
    import stockpred.data as data

    calls = []
    monkeypatch.setattr(data, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(data, "last_close_time", lambda m: 0.0)
    monkeypatch.setattr(data, "download", lambda s, start=None, end=None: calls.append(s) or prices.copy())
    return data, calls


def test_newly_listed_share_is_read_from_the_cache(saved):
    """A share listed after 2010 used to be downloaded again on every page view."""
    data, calls = saved
    data.load_prices("SWIGGY.NS")
    data.load_prices("SWIGGY.NS")
    assert len(calls) == 1
    data.load_prices("SWIGGY.NS", start="2000-01-01")  # an earlier start needs a new download
    assert len(calls) == 2


def test_saved_prices_are_used_when_yahoo_is_busy(saved, monkeypatch, prices):
    data, _ = saved
    data.load_prices("TCS.NS")

    def busy(s, start=None):
        raise data.DataUnavailableError("Yahoo is busy.")

    monkeypatch.setattr(data, "download", busy)
    out = data.load_prices("TCS.NS", refresh=True)
    assert len(out) == len(prices) and "Yahoo is busy" in out.attrs["source_note"]
    assert "source_note" not in data.load_prices("TCS.NS").attrs  # the note is not saved
    with pytest.raises(data.DataUnavailableError):
        data.load_prices("INFY.NS")


def test_broken_cache_file_is_downloaded_again(saved, tmp_path):
    data, calls = saved
    (tmp_path / "TCS.NS.parquet").write_bytes(b"half a file")
    assert len(data.load_prices("TCS.NS")) and calls == ["TCS.NS"]


@pytest.mark.parametrize("problem,expected", [
    ("limit", "DataUnavailableError"), ("offline", "DataUnavailableError"), ("unknown", "NoDataError"), ("404", "NoDataError")])
def test_yahoo_problems_are_told_apart(monkeypatch, problem, expected):
    import stockpred.data as data
    import yfinance as yf
    from yfinance.exceptions import YFRateLimitError, YFTzMissingError

    not_found = ConnectionError("404")
    not_found.response = type("R", (), {"status_code": 404})()

    def history(self, **kw):
        raise {"limit": YFRateLimitError(), "offline": ConnectionError("x"), "unknown": YFTzMissingError("X"),
               "404": not_found}[problem]

    monkeypatch.setattr(yf.Ticker, "history", history)
    with pytest.raises((data.DataUnavailableError, NoDataError)) as e:
        data.download("X")
    assert type(e.value).__name__ == expected
