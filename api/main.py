"""FastAPI backend for the website.

Run locally:  uvicorn api.main:app --reload
Docs:         http://localhost:8000/docs
"""

from __future__ import annotations

import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from functools import wraps
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred import indicators as ind  # noqa: E402
from stockpred import data as data_mod  # noqa: E402
from stockpred import forecast as fc  # noqa: E402
from stockpred import news_store, record  # noqa: E402
from stockpred.config import HORIZONS, INDICES, ROOT  # noqa: E402
from stockpred.tickers import currency_of, default_universe, market_of, to_yahoo  # noqa: E402


def _background(stop: threading.Event) -> None:
    """Load the models before the first visitor needs them, then save forecasts and news once a day."""
    for market in fc.MARKETS:
        try:
            if fc.models_available(market):
                fc.load_market(market)
        except Exception as exc:
            print(f"Could not load the {market} models: {exc}")
    save_forecasts = os.environ.get("SAVE_FORECASTS", "1") != "0"
    save_news = os.environ.get("SAVE_NEWS", "1") != "0"
    names = {s.symbol: s.name for s in default_universe()}
    while not stop.is_set():
        try:
            if save_forecasts:
                done = record.update(record.recorded_symbols(), stop=stop.is_set)
                if any(done.values()):
                    print(f"Forecast record: {done}")
        except Exception as exc:
            print(f"Could not save forecasts: {exc}")
        try:
            if save_news:
                done = news_store.collect(fc.tracked_symbols(), names, stop=stop.is_set)
                if done["stocks_saved"]:
                    print(f"Saved news: {done}")
        except Exception as exc:
            print(f"Could not save news: {exc}")
        stop.wait(3600)  # only what is still missing is done again


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = threading.Event()
    threading.Thread(target=_background, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(title="AI Stock Market Predictor API", version="0.4.0", lifespan=lifespan)
ORIGINS = os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip().rstrip("/") for o in ORIGINS.split(",") if o.strip()],
    allow_methods=["GET"],
    allow_headers=["*"],
)

app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)

PERIOD_DAYS = {"1M": 31, "6M": 183, "1Y": 366, "3Y": 3 * 366, "5Y": 5 * 366, "MAX": None}
HORIZON_BY_DAYS = {h: label for label, h in HORIZONS.items()}


def ttl_cache(seconds: int, maxsize: int = 200):
    """Small in-memory cache so repeated page loads don't re-download data.

    A stock page asks for several things at once. They wait for one download instead of
    each starting their own. "Not found" is remembered too; prices from a failed refresh
    are kept for only 2 minutes.
    """
    def deco(fn):
        store: dict = {}
        locks: dict = {}
        guard = threading.Lock()

        def fresh(args):
            hit = store.get(args)
            return hit if hit and time.time() < hit[0] else None

        @wraps(fn)
        def inner(*args):
            hit = fresh(args)
            if hit is None:
                with guard:
                    lock = locks.setdefault(args, threading.Lock())
                with lock:
                    hit = fresh(args)
                    if hit is None:
                        keep, err, val = seconds, None, None
                        try:
                            val = fn(*args)
                        except HTTPException as exc:
                            if exc.status_code != 404:
                                raise
                            err = exc
                        if getattr(val, "attrs", {}).get("stale"):
                            keep = 120
                        hit = (time.time() + keep, val, err)
                        with guard:
                            store[args] = hit
                            while len(store) > maxsize:
                                old = next(iter(store))
                                store.pop(old)
                                locks.pop(old, None)
            if hit[2] is not None:
                raise HTTPException(hit[2].status_code, hit[2].detail)
            return hit[1]

        inner.cache_clear = store.clear
        return inner
    return deco


def _clean(x):
    """Make numbers JSON-safe (NaN and inf become null)."""
    if isinstance(x, float) and not np.isfinite(x):
        return None
    return x


def _series(s: pd.Series, digits: int = 4) -> list:
    return [None if pd.isna(v) else round(float(v), digits) for v in s]


@ttl_cache(1800)
def prices(symbol: str) -> pd.DataFrame:
    try:
        return data_mod.load_prices(symbol)
    except data_mod.NoDataError as exc:
        raise HTTPException(404, str(exc))
    except data_mod.DataUnavailableError as exc:
        raise HTTPException(503, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"Could not download data for {symbol}: {exc}")


def resolve(symbol: str, exchange: str | None) -> str:
    """Yahoo symbol for what was typed. A plain symbol we don't list is tried on NSE, then in the US."""
    try:
        typed = symbol.strip()
        if exchange or "." in typed or typed.startswith("^") or typed.upper() in US_SYMBOLS:
            return to_yahoo(typed, (exchange or "US").upper())
        candidates = [to_yahoo(typed, "NSE")]
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    try:
        candidates.append(to_yahoo(typed, "US"))
    except ValueError:
        pass  # possible on NSE only, such as M&M
    for sym in candidates:
        try:
            prices(sym)
            return sym
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
    raise HTTPException(404, f"No share called {symbol.upper()} was found on NSE or in the US. Check the spelling, "
                             "or add .BO for a share listed on BSE.")


def unit_of(sym: str) -> str:
    """Index levels are points, not money."""
    return "POINTS" if sym.startswith("^") else currency_of(sym)


def name_of(sym: str) -> str:
    """Company name from our lists, else the one Yahoo gives."""
    listed = sym[:-3] + ".NS" if sym.endswith(".BO") else sym  # same company on both exchanges
    return STOCK_NAMES.get(listed) or INDEX_NAMES.get(sym) or prices(sym).attrs.get("name") or sym


INDEX_NAMES = {sym: name for name, sym in INDICES.items()}
STOCK_NAMES = {s.symbol: s.name for s in default_universe()}
US_SYMBOLS = {s.symbol for s in default_universe() if s.market == "US"}


@app.get("/api/health")
def health():
    return {"status": "ok", "models": {m: fc.models_available(m) for m in fc.MARKETS},
            "past_predictions": {m: fc.past_available(m) for m in fc.MARKETS}, "news": news_store.status()}


@app.get("/api/universe")
def universe():
    return [{"symbol": s.symbol, "name": s.name, "market": s.market} for s in default_universe()]


@app.get("/api/search")
def search(q: str = Query(..., min_length=1), limit: int = Query(10, ge=1, le=50)):
    ql = q.strip().lower()
    hits = [s for s in default_universe() if ql in s.symbol.lower() or ql in s.name.lower()]
    hits.sort(key=lambda s: (not s.symbol.lower().startswith(ql), not s.name.lower().startswith(ql), s.name))
    return [{"symbol": s.symbol, "name": s.name, "market": s.market} for s in hits[:limit]]


@app.get("/api/indices")
def indices():
    with ThreadPoolExecutor(len(INDICES)) as pool:
        out = [x for x in pool.map(_index_card, INDICES.items()) if x]
    if not out:
        raise HTTPException(503, "Index prices could not be downloaded right now. Try again in a few minutes.")
    return out


def _index_card(item: tuple[str, str]) -> dict | None:
    name, sym = item
    try:
        df = prices(sym)
    except HTTPException:
        return None
    st = ind.summary_stats(df)
    return {"name": name, "symbol": sym, "market": market_of(sym), "last": st["last_close"],
            "as_of": str(df.index[-1].date()),
            "change_1d": _clean(st["change_1d"]), "change_1y": _clean(st["change_1y"]),
            "spark": _series(df["Close"].tail(60), 2)}


@app.get("/api/stocks/{symbol}/summary")
def summary(symbol: str, exchange: str | None = None):
    sym = resolve(symbol, exchange)
    df = prices(sym)
    st = {k: _clean(v) for k, v in ind.summary_stats(df).items()}
    return {"symbol": sym, "name": name_of(sym), "market": market_of(sym), "currency": unit_of(sym),
            "as_of": str(df.index[-1].date()), "first_date": str(df.index[0].date()),
            "note": df.attrs.get("source_note"), **st}


@app.get("/api/stocks/{symbol}/prices")
def stock_prices(symbol: str, period: str = "1Y", exchange: str | None = None):
    if period.upper() not in PERIOD_DAYS:
        raise HTTPException(400, f"period must be one of {list(PERIOD_DAYS)}")
    sym = resolve(symbol, exchange)
    df = prices(sym)
    c = df["Close"]
    full = pd.DataFrame({
        "sma20": ind.sma(c, 20), "sma50": ind.sma(c, 50), "sma100": ind.sma(c, 100),
        "sma200": ind.sma(c, 200), "rsi": ind.rsi(c),
    }).join(ind.macd(c)).join(ind.bollinger(c).add_prefix("bb_"))
    days = PERIOD_DAYS[period.upper()]
    mask = slice(None) if days is None else df.index >= df.index[-1] - pd.Timedelta(days=days)
    v, f = df[mask], full[mask]
    return {
        "symbol": sym, "currency": unit_of(sym),
        "dates": [d.strftime("%Y-%m-%d") for d in v.index],
        "open": _series(v["Open"], 2), "high": _series(v["High"], 2), "low": _series(v["Low"], 2),
        "close": _series(v["Close"], 2), "volume": _series(v["Volume"], 0),
        "indicators": {col: _series(f[col], 4) for col in f.columns},
    }


@app.get("/api/stocks/{symbol}/forecast")
def stock_forecast(symbol: str, exchange: str | None = None):
    sym = resolve(symbol, exchange)
    market = market_of(sym)
    if not fc.models_available(market):
        raise HTTPException(503, f"No trained models for market {market}. Run scripts/train.py --market {market}.")
    return _run_model(sym, "forecast", lambda: _cached_forecast(sym, _as_of(sym), _trained_at(market)))


@app.get("/api/stocks/{symbol}/past")
def stock_past(symbol: str, days: int = 1, exchange: str | None = None):
    """Last year's predictions next to the real prices, from models that never saw that year."""
    if days not in HORIZON_BY_DAYS:
        raise HTTPException(400, f"days must be one of {list(HORIZON_BY_DAYS)}")
    sym = resolve(symbol, exchange)
    market = market_of(sym)
    if not fc.past_available(market):
        raise HTTPException(503, f"Past predictions need newly trained models. Run scripts/train.py --market {market}.")
    return _run_model(sym, "show past predictions for",
                      lambda: _cached_past(sym, HORIZON_BY_DAYS[days], _as_of(sym), _trained_at(market)))


@app.get("/api/record")
def forecast_record():
    """How the forecasts saved in advance have done so far, all shares together."""
    return record.summary()


@app.get("/api/stocks/{symbol}/record")
def stock_record(symbol: str, days: int = 1, limit: int = Query(20, ge=1, le=300), exchange: str | None = None):
    """Forecasts saved before the result was known, newest first. ``actual`` is null until then."""
    if days not in HORIZON_BY_DAYS:
        raise HTTPException(400, f"days must be one of {list(HORIZON_BY_DAYS)}")
    sym = resolve(symbol, exchange)
    df = record.joined()
    df = df[(df["symbol"] == sym) & (df["days"] == days)].sort_values("as_of", ascending=False)
    rows = df.head(limit).astype(object)
    return {"symbol": sym, "days": days, "recorded": sym in record.recorded_symbols(),
            "current_model": _trained_at(market_of(sym)) if fc.models_available(market_of(sym)) else None,
            "summary": record.summary(rows=df)["by_days"].get(str(days)),
            "rows": rows.where(rows.notna(), None).to_dict("records")}


def _run_model(sym: str, task: str, fn):
    try:
        return fn()
    except ValueError as exc:  # includes a missing index, which is not the visitor's mistake
        raise HTTPException(422, f"Cannot {task} {sym}: {exc}")
    except data_mod.DataUnavailableError as exc:
        raise HTTPException(503, str(exc))


# The last price day and the training time are part of the cache key, so new prices or
# new models are used straight away.
def _as_of(sym: str) -> str:
    return str(prices(sym).index[-1].date())


def _trained_at(market: str) -> str:
    return fc.load_market(market)[0]["trained_at"]


@ttl_cache(1800)
def _cached_forecast(sym: str, as_of: str, trained_at: str):
    return fc.forecast(sym, prices(sym))


@ttl_cache(1800)
def _cached_past(sym: str, horizon: str, as_of: str, trained_at: str):
    return fc.past_predictions(sym, horizon, prices(sym))


@app.get("/api/stocks/{symbol}/news")
def stock_news(symbol: str, exchange: str | None = None):
    sym = resolve(symbol, exchange)
    try:
        return _cached_news(sym)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"Could not fetch news: {exc}")


@ttl_cache(1800)
def _cached_news(sym: str):
    from stockpred import sentiment

    name = name_of(sym)
    found = sentiment.fetch_headlines(sym, None if name == sym else name)
    try:
        news_store.save(sym, found)
    except Exception as exc:  # a full or locked disk must not hide the news
        print(f"Could not save news for {sym}: {exc}")
    df = found.head(50)
    scores = sentiment.score_headlines(df["title"].tolist(), method=os.environ.get("SENTIMENT", "auto"))
    items = [{"title": r.title, "source": r.source, "link": r.link,
              "published": None if pd.isna(r.published) else r.published.isoformat(),
              "score": round(float(sc), 3)} for r, sc in zip(df.head(25).itertuples(), scores)]
    return {"symbol": sym, "summary": sentiment.summarize(df, scores),
            "alert": sentiment.news_alert(df, scores), "headlines": items}


@app.get("/api/report/confidence")
def report_confidence():
    """How often high, medium and low confidence predictions were right in the past-year tests."""
    out = {}
    for market, universe in (("IN", "nifty50"), ("US", "sp500")):
        f = ROOT / "reports" / f"{universe}_confidence.csv"
        if f.exists():
            df = pd.read_csv(f)
            out[market] = {k: g.drop(columns="predicts").to_dict("records") for k, g in df.groupby("predicts")}
    return out


@app.get("/api/report")
def report():
    """Walk-forward results written by scripts/evaluate.py (reports/*.csv)."""
    rep = ROOT / "reports"
    out = {}
    for f in sorted(rep.glob("*_summary.csv")):
        tag = f.name.removesuffix("_summary.csv")
        entry = {"summary": pd.read_csv(f).replace({np.nan: None}).to_dict("records")}
        by_year = rep / f"{tag}_by_year.csv"
        if by_year.exists():
            entry["by_year"] = pd.read_csv(by_year).replace({np.nan: None}).to_dict("records")
        bt = rep / f"{tag}_backtest.csv"
        if bt.exists():
            entry["backtest"] = pd.read_csv(bt).rename(columns={"Unnamed: 0": "strategy"}).to_dict("records")
        out[tag] = entry
    return out
