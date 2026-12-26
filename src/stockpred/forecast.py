"""Train final models on all history and make live forecasts for any stock.

One LightGBM model set is trained per market (India: Nifty 50 stocks with Nifty
and India VIX as context; US: S&P 500 stocks with S&P 500 and VIX) and per
horizon. Because the models read returns and indicators rather than raw prices,
a market's model can forecast any stock from that market, listed or not.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd

from .config import HORIZONS, MODELS_DIR
from .data import load_many, load_prices
from .features import build_dataset, feature_columns
from .models import LightGBMModel
from .sessions import next_sessions
from .tickers import market_of, nifty50, sp500

MARKETS = {
    "IN": {"universe": nifty50, "index": "^NSEI", "vix": "^INDIAVIX"},
    "US": {"universe": sp500, "index": "^GSPC", "vix": "^VIX"},
}


def _path(market: str, h: int):
    return MODELS_DIR / f"lightgbm_{market}_h{h}.joblib"


def train_market(market: str, limit: int | None = None, horizons: dict[str, int] = HORIZONS) -> dict:
    cfg = MARKETS[market]
    symbols = [s.symbol for s in cfg["universe"]()][:limit]
    prices = load_many(symbols)
    data = build_dataset(prices, load_prices(cfg["index"]), load_prices(cfg["vix"]),
                         {f"h{h}": h for h in horizons.values()})
    feats = feature_columns(data)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    meta = {"market": market, "n_stocks": len(prices), "features": feats,
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "data_until": str(data.index.get_level_values("Date").max().date()), "horizons": {}}
    for label, h in horizons.items():
        train = data.dropna(subset=[f"y_{h}"])
        model = LightGBMModel().fit(train[feats], train[f"y_{h}"])
        joblib.dump(model, _path(market, h))
        meta["horizons"][label] = h
        print(f"{market} {label}: trained on {len(train):,} rows")
    (MODELS_DIR / f"meta_{market}.json").write_text(json.dumps(meta, indent=2))
    return meta


@dataclass
class Forecast:
    horizon: str
    days: int
    target_date: str
    p_up: float
    expected_return: float
    low_return: float
    high_return: float
    expected_price: float
    low_price: float
    high_price: float


_cache: dict = {}


def load_market(market: str):
    if market not in _cache:
        meta = json.loads((MODELS_DIR / f"meta_{market}.json").read_text())
        models = {label: joblib.load(_path(market, h)) for label, h in meta["horizons"].items()}
        _cache[market] = (meta, models)
    return _cache[market]


def models_available(market: str) -> bool:
    return (MODELS_DIR / f"meta_{market}.json").exists()


def latest_features(symbol: str, prices: pd.DataFrame | None = None) -> tuple[pd.DataFrame, pd.DataFrame]:
    market = market_of(symbol)
    cfg = MARKETS[market]
    df = prices if prices is not None else load_prices(symbol)
    data = build_dataset({symbol: df}, load_prices(cfg["index"]), load_prices(cfg["vix"]), {}, min_history=252)
    return data.iloc[[-1]], df


def forecast(symbol: str, prices: pd.DataFrame | None = None) -> dict:
    market = market_of(symbol)
    meta, models = load_market(market)
    row, df = latest_features(symbol, prices)
    X = row.reindex(columns=meta["features"])
    last_date = row.index.get_level_values("Date")[0]
    last_close = float(df["Close"].iloc[-1])
    out = []
    sessions = next_sessions(last_date, max(meta["horizons"].values()), market)
    for label, model in models.items():
        h = meta["horizons"][label]
        p = model.predict(X).iloc[0]
        target = sessions[h - 1].date()
        out.append(Forecast(
            horizon=label, days=h, target_date=str(target), p_up=float(p["p_up"]),
            expected_return=float(np.expm1(p["ret"])), low_return=float(np.expm1(p["q10"])),
            high_return=float(np.expm1(p["q90"])), expected_price=last_close * float(np.exp(p["ret"])),
            low_price=last_close * float(np.exp(p["q10"])), high_price=last_close * float(np.exp(p["q90"])),
        ).__dict__)
    drivers = explain(models[next(iter(models))], X)
    return {"symbol": symbol, "market": market, "as_of": str(last_date.date()), "last_close": last_close,
            "model": "LightGBM", "trained_on": f"{meta['n_stocks']} stocks, data until {meta['data_until']}",
            "future_dates": [str(d.date()) for d in sessions], "forecasts": out, "drivers": drivers}


FEATURE_LABELS = {
    "ret_1": "The last day's move", "ret_5": "Last week's move", "ret_21": "Last month's move",
    "ret_63": "Last 3 months' move", "ret_252": "Last year's move", "rsi_14": "RSI",
    "vol_21": "Recent volatility", "dist_sma_50": "Distance from 50-day average",
    "dist_sma_200": "Distance from 200-day average", "mkt_ret_1": "Market's last day",
    "mkt_ret_5": "Market's last week", "vix": "Fear index (VIX)", "volume_z_21": "Unusual volume",
    "bb_pos": "Bollinger band position", "macd_hist_norm": "MACD momentum",
    "dist_52w_high": "Distance from 52-week high", "rel_ret_21": "Month vs market",
    "mkt_ret_21": "Market's last month", "mkt_ret_63": "Market's last 3 months",
    "mkt_dist_sma_200": "Market vs its 200-day average", "mkt_vol_21": "Market volatility",
    "dist_sma_10": "Distance from 10-day average", "dist_sma_20": "Distance from 20-day average",
    "close_in_range": "Where it closed in the day's range", "gap": "Opening gap",
    "range_norm": "Day's high-low range", "atr_norm": "Average true range", "vix_chg_5": "Change in fear index (VIX)",
    "vol_5": "Last week's volatility", "vol_63": "3-month volatility", "ret_10": "Last 2 weeks' move",
    "ret_126": "Last 6 months' move", "ret_2": "Last 2 days' move", "dow": "Day of week",
    "month": "Month of year", "sma50_over_200": "50-day vs 200-day average",
    "dist_52w_low": "Distance from 52-week low", "rel_ret_5": "Week vs market",
    "rel_ret_63": "3 months vs market", "vol_ratio_5_63": "Volatility rising or falling",
}


def explain(model: LightGBMModel, X: pd.DataFrame, top: int = 6) -> list[dict]:
    """Per-feature contributions (SHAP values from LightGBM) to the up-probability."""
    contrib = model.clf.booster_.predict(X, pred_contrib=True)[0][:-1]
    s = pd.Series(contrib, index=X.columns)
    s = s.reindex(s.abs().sort_values(ascending=False).index)[:top]
    return [{"feature": f, "label": FEATURE_LABELS.get(f, f.replace("_", " ")),
             "value": None if pd.isna(X.iloc[0][f]) else float(X.iloc[0][f]),
             "effect": float(v)} for f, v in s.items()]
