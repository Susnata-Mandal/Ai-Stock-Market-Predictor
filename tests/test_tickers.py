import pytest

from stockpred.tickers import currency_of, market_of, nifty50, sp500, to_yahoo


@pytest.mark.parametrize("typed,exch,expected", [
    ("reliance", "NSE", "RELIANCE.NS"),
    (" tcs ", "BSE", "TCS.BO"),
    ("AAPL", "US", "AAPL"),
    ("INFY.BO", "NSE", "INFY.BO"),
    ("^nsei", "US", "^NSEI"),
])
def test_to_yahoo(typed, exch, expected):
    assert to_yahoo(typed, exch) == expected


def test_to_yahoo_rejects_empty_and_bad_exchange():
    with pytest.raises(ValueError):
        to_yahoo("  ")
    with pytest.raises(ValueError):
        to_yahoo("ABC", "LSE")


def test_market_and_currency():
    assert market_of("SBIN.NS") == "IN" and currency_of("SBIN.BO") == "INR"
    assert market_of("^NSEI") == "IN"
    assert market_of("MSFT") == "US" and currency_of("MSFT") == "USD"


def test_universe_lists():
    n = nifty50()
    assert len(n) == 50 and len({s.symbol for s in n}) == 50
    assert all(s.symbol.endswith(".NS") for s in n)
    us = sp500()
    assert len(us) > 490
    assert "BRK-B" in {s.symbol for s in us}


def test_us_share_classes_use_a_dash():
    assert to_yahoo("brk.b", "US") == "BRK-B"
    assert to_yahoo("M&M", "NSE") == "M&M.NS"


@pytest.mark.parametrize("typed", ["VOD.L", "SAP.DE", "A B", "../x", "^FTSE", "EURUSD=X", "TOOLONGNAME"])
def test_symbols_from_other_markets_are_refused(typed):
    """They used to be shown in dollars and predicted by the US model."""
    with pytest.raises(ValueError):
        to_yahoo(typed, "US")
