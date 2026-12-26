"""FastAPI backend for the website.

Run locally:  uvicorn api.main:app --reload
Docs:         http://localhost:8000/docs
"""

from __future__ import annotations

import os
import sys
import time
from functools import wraps
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred import indicators as ind  # noqa: E402
from stockpred import data as data_mod  # noqa: E402
from stockpred import forecast as fc  # noqa: E402
from stockpred.config import INDICES, ROOT  # noqa: E402
from stockpred.tickers import currency_of, default_universe, market_of, to_yahoo  # noqa: E402

app = FastAPI(title="AI Stock Market Predictor API", version="0.3.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET"],
    allow_headers=["*"],
)

PERIOD_DAYS = {"1M": 31, "6M": 183, "1Y": 366, "3Y": 3 * 366, "5Y": 5 * 366, "MAX": None}


def ttl_cache(seconds: int):
    """Tiny in-memory cache so repeated page loads don't re-download data."""
    def deco(fn):
        store: dict = {}

        @wraps(fn)
        def inner(*args):
            hit = store.get(args)
            if hit and time.time() - hit[0] < seconds:
                return hit[1]
            val = fn(*args)
            store[args] = (time.time(), val)
            return val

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
    except Exception as exc:
        raise HTTPException(502, f"Could not download data for {symbol}: {exc}")


def resolve(symbol: str, exchange: str | None) -> str:
    """Yahoo symbol for what was typed. A plain symbol we don't list is tried on NSE, then in the US."""
    try:
        if exchange or "." in symbol or symbol.startswith("^") or symbol.upper() in US_SYMBOLS:
            return to_yahoo(symbol, exchange or "US")
        nse, us = to_yahoo(symbol, "NSE"), to_yahoo(symbol, "US")
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    for sym in (nse, us):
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


INDEX_NAMES = {sym: name for name, sym in INDICES.items()}
US_SYMBOLS = {s.symbol for s in default_universe() if s.market == "US"}


@app.get("/api/health")
def health():
    return {"status": "ok", "models": {m: fc.models_available(m) for m in fc.MARKETS}}


@app.get("/api/universe")
def universe():
    return [{"symbol": s.symbol, "name": s.name, "market": s.market} for s in default_universe()]


@app.get("/api/search")
def search(q: str = Query(..., min_length=1), limit: int = 10):
    ql = q.strip().lower()
    hits = [s for s in default_universe() if ql in s.symbol.lower() or ql in s.name.lower()]
    hits.sort(key=lambda s: (not s.symbol.lower().startswith(ql), not s.name.lower().startswith(ql), s.name))
    return [{"symbol": s.symbol, "name": s.name, "market": s.market} for s in hits[:limit]]


@app.get("/api/indices")
def indices():
    out = []
    for name, sym in INDICES.items():
        try:
            df = prices(sym)
        except HTTPException:
            continue
        st = ind.summary_stats(df)
        tail = df["Close"].tail(60)
        out.append({"name": name, "symbol": sym, "market": market_of(sym), "last": st["last_close"],
                    "as_of": str(df.index[-1].date()),
                    "change_1d": _clean(st["change_1d"]), "change_1y": _clean(st["change_1y"]),
                    "spark": _series(tail, 2)})
    return out


@app.get("/api/stocks/{symbol}/summary")
def summary(symbol: str, exchange: str | None = None):
    sym = resolve(symbol, exchange)
    df = prices(sym)
    st = {k: _clean(v) for k, v in ind.summary_stats(df).items()}
    name = next((s.name for s in default_universe() if s.symbol == sym), INDEX_NAMES.get(sym, sym))
    return {"symbol": sym, "name": name, "market": market_of(sym), "currency": unit_of(sym),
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
    try:
        return _cached_forecast(sym)
    except ValueError as exc:
        raise HTTPException(422, f"Not enough history to forecast {sym}: {exc}")


@ttl_cache(1800)
def _cached_forecast(sym: str):
    return fc.forecast(sym, prices(sym))


@app.get("/api/stocks/{symbol}/news")
def stock_news(symbol: str, exchange: str | None = None):
    sym = resolve(symbol, exchange)
    name = next((s.name for s in default_universe() if s.symbol == sym), None)
    try:
        heads = _cached_news(sym, name)
    except Exception as exc:
        raise HTTPException(502, f"Could not fetch news: {exc}")
    return heads


@ttl_cache(1800)
def _cached_news(sym: str, name: str | None):
    from stockpred import sentiment

    df = sentiment.fetch_headlines(sym, name).head(25)
    scores = sentiment.score_headlines(df["title"].tolist(), method=os.environ.get("SENTIMENT", "auto"))
    items = [{"title": r.title, "source": r.source, "link": r.link,
              "published": None if pd.isna(r.published) else r.published.isoformat(),
              "score": round(float(sc), 3)} for r, sc in zip(df.itertuples(), scores)]
    return {"symbol": sym, "summary": sentiment.summarize(df, scores), "headlines": items}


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
