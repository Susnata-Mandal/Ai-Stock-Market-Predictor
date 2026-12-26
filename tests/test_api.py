import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture
def client(monkeypatch, prices):
    import stockpred.data as data
    from api import main

    def fake(symbol, **kw):
        if symbol.startswith("NOPE"):
            raise data.NoDataError(f"No price data for {symbol!r}")
        return prices

    monkeypatch.setattr(data, "load_prices", fake)
    main.prices.cache_clear()
    return TestClient(main.app)


def test_health_and_search(client):
    assert client.get("/api/health").json()["status"] == "ok"
    hits = client.get("/api/search", params={"q": "reliance"}).json()
    assert hits[0]["symbol"] == "RELIANCE.NS"


def test_summary_resolves_exchange(client):
    r = client.get("/api/stocks/tcs/summary")
    assert r.status_code == 200 and r.json()["symbol"] == "TCS.NS" and r.json()["currency"] == "INR"
    assert client.get("/api/stocks/AAPL/summary").json()["symbol"] == "AAPL"
    assert client.get("/api/stocks/infy/summary", params={"exchange": "BSE"}).json()["symbol"] == "INFY.BO"


def test_prices_payload(client, prices):
    j = client.get("/api/stocks/AAPL/prices", params={"period": "MAX"}).json()
    assert len(j["dates"]) == len(prices) == len(j["close"])
    assert {"sma50", "rsi", "macd", "bb_upper"} <= set(j["indicators"])
    assert client.get("/api/stocks/AAPL/prices", params={"period": "2W"}).status_code == 400


def test_unknown_ticker_is_404(client):
    r = client.get("/api/stocks/NOPE/summary", params={"exchange": "US"})
    assert r.status_code == 404


def test_unlisted_symbol_falls_back_to_us(client, monkeypatch, prices):
    import stockpred.data as data

    def only_us(symbol, **kw):
        if symbol.endswith(".NS"):
            raise data.NoDataError("none")
        return prices

    monkeypatch.setattr(data, "load_prices", only_us)
    assert client.get("/api/stocks/BABA/summary").json()["symbol"] == "BABA"
    assert client.get("/api/stocks/NOPE.NS/summary").status_code == 404


def test_index_is_in_points_with_a_name(client):
    j = client.get("/api/stocks/^NSEI/summary").json()
    assert j["name"] == "NIFTY 50" and j["currency"] == "POINTS"
