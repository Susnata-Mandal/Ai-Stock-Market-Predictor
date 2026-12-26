import pandas as pd

from stockpred import news_store


def headlines(*titles):
    return pd.DataFrame({"published": [pd.Timestamp("2026-12-25", tz="UTC")] * len(titles), "title": titles,
                         "source": "Mint", "link": "https://a"})


def test_same_headline_is_saved_once(tmp_path):
    db = tmp_path / "news" / "h.db"
    assert news_store.save("TCS.NS", headlines("a", "b"), db) == 2
    assert news_store.save("TCS.NS", headlines("b", "c"), db) == 1
    assert news_store.save("INFY.NS", headlines("a"), db) == 1
    s = news_store.status(db)
    assert s["headlines"] == 4 and s["stocks"] == 2 and s["days_collected"] == 1


def test_collect_does_each_stock_once_a_day_and_retries_failures(tmp_path, monkeypatch):
    db, calls, broken = tmp_path / "h.db", [], {"B"}

    def fetch(symbol, name):
        calls.append(symbol)
        if symbol in broken:
            raise OSError("offline")
        return headlines("x")

    monkeypatch.setattr(news_store, "fetch_headlines", fetch)
    assert news_store.collect(["A", "B", "C"], {}, db, pause=0) == {
        "stocks_saved": 2, "stocks_failed": 1, "new_headlines": 2}
    broken.clear()
    news_store.collect(["A", "B", "C"], {}, db, pause=0)
    assert calls == ["A", "B", "C", "B"]


def test_collect_gives_up_when_offline(tmp_path, monkeypatch):
    calls = []

    def fetch(symbol, name):
        calls.append(symbol)
        raise OSError("offline")

    monkeypatch.setattr(news_store, "fetch_headlines", fetch)
    news_store.collect([f"S{i}" for i in range(50)], {}, tmp_path / "h.db", pause=0)
    assert len(calls) == news_store.GIVE_UP_AFTER
