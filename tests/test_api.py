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


def test_yahoo_trouble_is_not_reported_as_an_unknown_share(client, monkeypatch):
    import stockpred.data as data

    def busy(symbol, **kw):
        raise data.DataUnavailableError("Yahoo Finance is limiting requests.")

    monkeypatch.setattr(data, "load_prices", busy)
    r = client.get("/api/stocks/SOMETHING/summary")
    assert r.status_code == 503 and "limiting" in r.json()["detail"]
    assert client.get("/api/indices").status_code == 503


def test_bad_requests(client):
    assert client.get("/api/stocks/VOD.L/summary").status_code == 400
    assert client.get("/api/stocks/A B/summary").status_code == 400
    assert client.get("/api/search", params={"q": "tata", "limit": -1}).status_code == 422
    assert client.get("/api/stocks/brk.b/summary").json()["symbol"] == "BRK-B"


def test_requests_at_the_same_time_share_one_download(client, monkeypatch, prices):
    import time
    from concurrent.futures import ThreadPoolExecutor

    import stockpred.data as data
    from api import main

    calls = []

    def slow(symbol, **kw):
        calls.append(symbol)
        time.sleep(0.2)
        return prices

    monkeypatch.setattr(data, "load_prices", slow)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(main.prices, ["TCS.NS"] * 5))
    assert calls == ["TCS.NS"]
