"""Train final models on all history and make live forecasts for any stock.

One LightGBM model set is trained per market (India: Nifty 50 stocks with Nifty
and India VIX as context; US: S&P 500 stocks with S&P 500 and VIX) and per
horizon. Because the models read returns and indicators rather than raw prices,
a market's model can forecast any stock from that market, listed or not.
"""

from __future__ import annotations

import json
import os
import threading
from dataclasses import dataclass
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd

from . import confidence, overnight
from .config import HORIZONS, MODELS_DIR
from .data import DataUnavailableError, NoDataError, load_many, load_prices
from .features import build_dataset, feature_columns
from .models import LightGBMModel, OpeningModel
from .sessions import next_sessions
from .tickers import market_of, nifty50, sp500

# Trading days kept out of the "past predictions" models, about one year.
PAST_DAYS = 252
# A predicted change smaller than this is called "no clear prediction", not up or down.
# 0.1% is what one trade costs in our tests (evaluation.COST_PER_TRADE).
CLEAR_MOVE = 0.001
# Below this share of the stock list, training stops instead of replacing good models.
MIN_LOADED = 0.8

MARKETS = {
    "IN": {"universe": nifty50, "index": "^NSEI", "vix": "^INDIAVIX"},
    "US": {"universe": sp500, "index": "^GSPC", "vix": "^VIX"},
}


def _meta_path(market: str):
    return MODELS_DIR / f"meta_{market}.json"


def _path(market: str, h: int):
    return MODELS_DIR / f"lightgbm_{market}_h{h}.joblib"


def _morning_path(market: str, h: int):
    """The model that also reads the overnight signals."""
    return MODELS_DIR / f"morning_{market}_h{h}.joblib"


def _foreign(market: str) -> dict[str, pd.DataFrame]:
    return {s: load_prices(s) for s in overnight.SOURCES[market]}


def _past_path(market: str, h: int):
    return MODELS_DIR / f"past_{market}_h{h}.joblib"


def _opening_path(market: str):
    return MODELS_DIR / f"opening_{market}.joblib"


def _save(obj, path) -> None:
    """Replace the file in one step, so the running API never loads half a model."""
    tmp = path.with_suffix(".tmp")
    joblib.dump(obj, tmp)
    os.replace(tmp, path)


def past_split(dates: pd.DatetimeIndex, h: int, test_days: int = PAST_DAYS) -> tuple[pd.Timestamp, pd.Timestamp]:
    """(last training day, first tested day) for the past-predictions model.

    A training target looks ``h`` days ahead, so ``h`` days are left out in between.
    """
    days = pd.DatetimeIndex(sorted(dates.unique()))
    start = len(days) - test_days - h
    if start - h - 1 < 252:
        raise ValueError("not enough history to keep a year aside for past predictions")
    return days[start - h - 1], days[start]


def train_market(market: str, limit: int | None = None, horizons: dict[str, int] = HORIZONS) -> dict:
    cfg = MARKETS[market]
    symbols = [s.symbol for s in cfg["universe"]()][:limit]
    prices = load_many(symbols)
    if len(prices) < MIN_LOADED * len(symbols):
        raise RuntimeError(f"Only {len(prices)} of {len(symbols)} stocks could be downloaded, so the old models "
                           "were kept. Try again later.")
    index = load_prices(cfg["index"])
    data = build_dataset(prices, index, load_prices(cfg["vix"]), {f"h{h}": h for h in horizons.values()},
                         night=overnight.features(index.index, market, _foreign(market)))
    feats, morning_feats = feature_columns(data), feature_columns(data, night=True)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    meta = {"market": market, "n_stocks": len(prices), "symbols": list(prices),
            "features": feats, "morning_features": morning_feats, "morning": [],
            "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "data_until": str(data.index.get_level_values("Date").max().date()), "horizons": {}, "past": {},
            "confidence": {}}
    dates = data.index.get_level_values("Date")
    for label, h in horizons.items():
        train = data.dropna(subset=[f"y_{h}"])
        model = LightGBMModel().fit(train[feats], train[f"y_{h}"])
        _save(model, _path(market, h))
        meta["horizons"][label] = h
        print(f"{market} {label}: trained on {len(train):,} rows")
        inputs = feats
        if h in overnight.HORIZONS[market]:
            _save(LightGBMModel().fit(train[morning_feats], train[f"y_{h}"]), _morning_path(market, h))
            meta["morning"].append(label)
            inputs = morning_feats
        # A second model that never sees the last year, to compare its predictions with real prices.
        train_end, first_day = past_split(dates, h)
        old = data[dates <= train_end].dropna(subset=[f"y_{h}"])
        past = LightGBMModel().fit(old[inputs], old[f"y_{h}"])
        _save(past, _past_path(market, h))
        if market in confidence.MARKETS and h in confidence.DAYS and label in meta["morning"]:
            # Limits for "how sure" come from a year that model had not seen, as in our tests.
            unseen = data[dates >= first_day]
            meta["confidence"][label] = confidence.cutoffs(past.clf.predict_proba(unseen[inputs])[:, 1])
        meta["past"][label] = {"trained_until": str(train_end.date()), "from": str(first_day.date()),
                               "morning": inputs is morning_feats,
                               "up_rate": float((old[f"y_{h}"] > 0).mean())}
        print(f"{market} {label}: past-predictions model trained on data until {train_end.date()}")
    if market in confidence.MARKETS:
        train_end, first_day = past_split(dates, 1)
        old, unseen = data[dates <= train_end], data[dates >= first_day]
        past = OpeningModel().fit(old[morning_feats], old["y_open"])
        meta["opening"] = confidence.cutoffs(past.predict(unseen[morning_feats]))
        _save(OpeningModel().fit(data[morning_feats], data["y_open"]), _opening_path(market))
        print(f"{market} opening direction: trained")
    tmp = MODELS_DIR / f"meta_{market}.tmp"
    tmp.write_text(json.dumps(meta, indent=2))
    os.replace(tmp, _meta_path(market))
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
    includes_overnight: bool
    confidence: str | None  # high, medium or low; None where it says nothing useful


_cache: dict = {}
_lock = threading.Lock()


def _load(kind: str, market: str):
    """Models from disk, kept in memory until train.py writes new ones."""
    with _lock:
        stamp = _meta_path(market).stat().st_mtime_ns
        hit = _cache.get((kind, market))
        if hit is None or hit[0] != stamp:
            meta = json.loads(_meta_path(market).read_text())
            path = {"live": _path, "morning": _morning_path, "past": _past_path}[kind]
            labels = meta.get("morning", []) if kind == "morning" else meta["horizons"]
            models = {label: joblib.load(path(market, meta["horizons"][label])) for label in labels}
            if kind == "morning" and meta.get("opening"):
                models["opening"] = joblib.load(_opening_path(market))
            for m in models.values():
                # Requests are small. One thread each keeps them quick when the computer is busy.
                for part in ([m.clf] if isinstance(m, OpeningModel) else [m.reg, m.clf, *m.qs]):
                    part.set_params(n_jobs=1)
            hit = (stamp, meta, models)
            _cache[(kind, market)] = hit
        return hit[1], hit[2]


def load_market(market: str):
    return _load("live", market)


def load_past(market: str):
    return _load("past", market)


def models_available(market: str) -> bool:
    return _meta_path(market).exists()


def past_available(market: str) -> bool:
    return models_available(market) and bool(json.loads(_meta_path(market).read_text()).get("past"))


def tracked_symbols() -> list[str]:
    """Stocks the models were trained on: the ones worth collecting news for."""
    out: list[str] = []
    for market, cfg in MARKETS.items():
        if models_available(market):
            meta = json.loads(_meta_path(market).read_text())
            out += meta.get("symbols") or [s.symbol for s in cfg["universe"]()][:meta["n_stocks"]]
    return out


def latest_features(symbol: str, prices: pd.DataFrame | None = None) -> tuple[pd.DataFrame, pd.DataFrame]:
    data, df = _features(symbol, prices)
    return data.iloc[[-1]], df


def _features(symbol: str, prices: pd.DataFrame | None) -> tuple[pd.DataFrame, pd.DataFrame]:
    cfg = MARKETS[market_of(symbol)]
    df = prices if prices is not None else load_prices(symbol)
    index, market = load_prices(cfg["index"]), market_of(symbol)
    try:
        night = overnight.features(index.index.union(df.index), market, _foreign(market))
    except (DataUnavailableError, NoDataError):
        night = None  # the evening models work without these
    data = build_dataset({symbol: df}, index, load_prices(cfg["vix"]), {},
                         min_history=252, fill_market=True, night=night)
    return data, df


def _overnight_known(market: str, last_date: pd.Timestamp) -> bool:
    try:
        return overnight.known(last_date, market, _foreign(market))
    except (DataUnavailableError, NoDataError):
        return False


def is_clear(predicted: float, last: float) -> bool:
    """Whether a predicted price is far enough from the last one to call it up or down."""
    return abs(predicted / last - 1) >= CLEAR_MOVE


def past_predictions(symbol: str, horizon: str = "1 day", prices: pd.DataFrame | None = None) -> dict:
    """What the model would have predicted over the last year, next to what happened.

    Uses the models that were trained without that year, so every date is new to them.
    Prices are the ones shown on the graph (adjusted for splits, not for dividends).
    """
    meta, models = load_past(market_of(symbol))
    h, info = meta["horizons"][horizon], meta["past"][horizon]
    data, df = _features(symbol, prices)
    if info.get("morning") and not set(meta["morning_features"]) <= set(data.columns):
        raise DataUnavailableError("Foreign index prices could not be downloaded right now. Try again in a few minutes.")
    data = data.droplevel("symbol")
    close = df["Close"]
    t = pd.DataFrame({"made_on": close.index, "start": close, "date": close.index.to_series().shift(-h),
                      "actual": close.shift(-h)}, index=close.index)
    t = t.loc[t.index.isin(data.index) & (t.index >= pd.Timestamp(info["from"]))].dropna()
    if t.empty:
        raise ValueError("no finished predictions yet for this period")
    columns = meta["morning_features"] if info.get("morning") else meta["features"]
    p = models[horizon].predict(data.loc[t.index].reindex(columns=columns))
    predicted, low, high = (t["start"] * np.exp(p[k]) for k in ("ret", "q10", "q90"))
    went_up = t["actual"] > t["start"]
    # Right means the predicted price and the real price moved the same way, as on the graph.
    right = (predicted > t["start"]) == went_up
    inside = (t["actual"] >= low) & (t["actual"] <= high)
    clear = (predicted / t["start"] - 1).abs() >= CLEAR_MOVE
    simple_up = info["up_rate"] > 0.5
    return {
        "symbol": symbol, "horizon": horizon, "days": h, "model": "LightGBM",
        "trained_until": info["trained_until"], "from": str(t["made_on"].iloc[0].date()),
        "made_on": [str(d.date()) for d in t["made_on"]], "dates": [str(d.date()) for d in t["date"]],
        "actual": [float(v) for v in t["actual"]], "predicted": [float(v) for v in predicted],
        "predicted_change": [float(v) for v in predicted / t["start"] - 1],
        "actual_change": [float(v) for v in t["actual"] / t["start"] - 1],
        "low": [float(v) for v in low], "high": [float(v) for v in high],
        "inside_range": [bool(v) for v in inside], "direction_right": [bool(v) if c else None for v, c in zip(right, clear)],
        "includes_overnight": bool(info.get("morning")), "clear_move": CLEAR_MOVE,
        "summary": {
            # Up or down is only judged on days with a clear prediction, for the simple guess too.
            "n": len(t), "n_clear": int(clear.sum()),
            "direction_right": float(right[clear].mean()) if clear.any() else None,
            "simple_guess": "up" if simple_up else "down",
            "simple_right": float((went_up == simple_up)[clear].mean()) if clear.any() else None,
            # Close to 1 means the model mostly repeats the long-run rise and says little about this share.
            "predicted_up": float((predicted > t["start"]).mean()),
            "inside_range": float(inside.mean()),
            # Average distance from the real price, next to simply repeating the last price.
            "average_miss": float((predicted / t["actual"] - 1).abs().mean()),
            "no_change_miss": float((t["start"] / t["actual"] - 1).abs().mean()),
        },
    }


def forecast(symbol: str, prices: pd.DataFrame | None = None) -> dict:
    market = market_of(symbol)
    meta, models = load_market(market)
    row, df = latest_features(symbol, prices)
    last_date = row.index.get_level_values("Date")[0]
    morning = {}
    if meta.get("morning") and _overnight_known(market, last_date):
        morning = _load("morning", market)[1]
    last_close = float(df["Close"].iloc[-1])
    out = []
    sessions = next_sessions(last_date, max(meta["horizons"].values()), market)
    used = {}
    for label in models:
        h = meta["horizons"][label]
        model = morning.get(label, models[label])
        X = row.reindex(columns=meta["morning_features"] if label in morning else meta["features"])
        used[label] = (model, X)
        p = model.predict(X).iloc[0]
        target = sessions[h - 1].date()
        # Levels were tested on shares only, so an index gets none.
        limits = meta.get("confidence", {}).get(label) if label in morning and not symbol.startswith("^") else None
        out.append(Forecast(
            horizon=label, days=h, target_date=str(target), p_up=float(p["p_up"]),
            expected_return=float(np.expm1(p["ret"])), low_return=float(np.expm1(p["q10"])),
            high_return=float(np.expm1(p["q90"])), expected_price=last_close * float(np.exp(p["ret"])),
            low_price=last_close * float(np.exp(p["q10"])), high_price=last_close * float(np.exp(p["q90"])),
            includes_overnight=label in morning,
            confidence=str(confidence.levels([p["p_up"]], limits)[0]) if limits else None,
        ).__dict__)
    drivers = explain(*used[next(iter(used))])
    return {"symbol": symbol, "market": market, "as_of": str(last_date.date()), "last_close": last_close,
            "model": "LightGBM", "trained_on": f"{meta['n_stocks']} stocks, data until {meta['data_until']}",
            "future_dates": [str(d.date()) for d in sessions], "forecasts": out, "drivers": drivers,
            "opening": _opening(symbol, meta, morning, row, str(sessions[0].date()))}


def _opening(symbol: str, meta: dict, morning: dict, row: pd.DataFrame, day: str) -> dict | None:
    """Whether the share should open above its last close. None if there is no model for it.

    ``p_up`` is None until the markets abroad have closed, because the answer depends on them.
    """
    if not meta.get("opening") or symbol.startswith("^"):  # tested on shares, not on indices
        return None
    if "opening" not in morning:
        return {"date": day, "p_up": None, "confidence": None}
    p = float(morning["opening"].predict(row.reindex(columns=meta["morning_features"]))[0])
    return {"date": day, "p_up": p, "confidence": str(confidence.levels([p], meta["opening"])[0])}


FEATURE_LABELS = {
    "night_gspc": "US market overnight", "night_vix": "US fear index overnight",
    "night_n225": "Japan's market before the US opens", "night_hsi": "Hong Kong's market before the US opens",
    "night_nsei": "India's market before the US opens",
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
    contrib = model.clf.booster_.predict(X, pred_contrib=True, num_threads=1)[0][:-1]
    s = pd.Series(contrib, index=X.columns)
    s = s.reindex(s.abs().sort_values(ascending=False).index)[:top]
    return [{"feature": f, "label": FEATURE_LABELS.get(f, f.replace("_", " ")),
             "value": None if pd.isna(X.iloc[0][f]) else float(X.iloc[0][f]),
             "effect": float(v)} for f, v in s.items()]
