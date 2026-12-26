"""A diary of real forecasts: saved before the result is known, checked afterwards.

Past predictions made today for old dates have to be taken on trust. This record does not:
every row in predictions.csv has the time it was made, rows are only ever added, and the
real result goes into a second file, results.csv. Commit and push both files regularly, so
Git shows that the predictions existed before the results.
"""

from __future__ import annotations

import csv
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from . import forecast as fc
from .config import RECORD_DIR
from .data import load_prices
from .sessions import closing_now, last_session
from .tickers import market_of, nifty50

# The Nifty 50 and the four US shares on the home page: enough to judge, quick to download.
US_RECORDED = ("AAPL", "NVDA", "MSFT", "GOOGL")
KEY = ["symbol", "as_of", "days"]
PREDICTION_COLUMNS = KEY + ["made_at", "target_date", "last_close", "predicted", "low", "high", "p_up",
                            "model_trained_at"]
RESULT_COLUMNS = KEY + ["result_date", "actual", "direction_right", "inside_range", "checked_at"]
GIVE_UP_AFTER = 5  # failures in a row: offline, or Yahoo is limiting requests


def recorded_symbols() -> list[str]:
    return [s for s in [*(x.symbol for x in nifty50()), *US_RECORDED] if fc.models_available(market_of(s))]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _append(path: Path, columns: list[str], rows: list[dict]) -> None:
    if not rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, columns, lineterminator="\n")
        if new:
            w.writeheader()
        w.writerows(rows)


def _read(path: Path, columns: list[str]) -> pd.DataFrame:
    if not path.exists():
        return pd.DataFrame(columns=columns)
    # If something was ever saved twice, the first one counts.
    return pd.read_csv(path).drop_duplicates(KEY, keep="first")


def predictions(folder: Path | None = None) -> pd.DataFrame:
    return _read((folder or RECORD_DIR) / "predictions.csv", PREDICTION_COLUMNS)


def results(folder: Path | None = None) -> pd.DataFrame:
    return _read((folder or RECORD_DIR) / "results.csv", RESULT_COLUMNS)


def joined(folder: Path | None = None) -> pd.DataFrame:
    """Every saved prediction, with its result where that is known."""
    df = predictions(folder).merge(results(folder), on=KEY, how="left")
    # Judged here rather than read from the file, so old and new rows follow the same rule.
    df["direction_right"] = [_right(p.predicted, p.last_close, p.actual) for p in df.itertuples()]
    return df


def _right(predicted: float, last: float, actual: float) -> bool | None:
    """Did the price go the predicted way? None without a result or a clear prediction."""
    if pd.isna(actual) or not fc.is_clear(predicted, last):
        return None
    return bool((predicted > last) == (actual > last))


def _predict(symbol: str, prices: pd.DataFrame) -> list[dict]:
    f = fc.forecast(symbol, prices)
    trained_at = fc.load_market(f["market"])[0]["trained_at"]
    return [{"symbol": symbol, "as_of": f["as_of"], "days": x["days"], "made_at": _now(),
             "target_date": x["target_date"], "last_close": round(f["last_close"], 4),
             "predicted": round(x["expected_price"], 4), "low": round(x["low_price"], 4),
             "high": round(x["high_price"], 4), "p_up": round(x["p_up"], 4), "model_trained_at": trained_at}
            for x in f["forecasts"]]


def _check(prices: pd.DataFrame, waiting: pd.DataFrame) -> list[dict]:
    """Results for the predictions whose day has come."""
    close, rows = prices["Close"], []
    for p in waiting.itertuples():
        made_on = pd.Timestamp(p.as_of)
        if made_on not in close.index:
            continue
        i = close.index.get_loc(made_on) + p.days
        if i >= len(close):
            continue
        # Yahoo rewrites old prices after a share split. Using the change since the day of
        # the prediction keeps the result on the same scale as the saved prediction.
        actual = p.last_close * close.iloc[i] / close.loc[made_on]
        rows.append({"symbol": p.symbol, "as_of": p.as_of, "days": p.days,
                     "result_date": str(close.index[i].date()), "actual": round(float(actual), 4),
                     "direction_right": _right(p.predicted, p.last_close, actual),
                     "inside_range": bool(p.low <= actual <= p.high), "checked_at": _now()})
    return rows


def update(symbols: list[str], folder: Path | None = None, stop: Callable[[], bool] = lambda: False) -> dict:
    """Save new forecasts and fill in finished results. Does nothing for a day already saved."""
    folder = folder or RECORD_DIR
    all_rows = joined(folder)
    saved = checked = in_a_row = 0
    for s in symbols:
        if stop():
            break
        mine = all_rows[all_rows["symbol"] == s]
        today = last_session(market_of(s))
        # A forecast saved while the market closes could look as if it knew the closing price.
        if closing_now(market_of(s)) or str(today.date()) in set(mine["as_of"]):
            continue
        try:
            prices = load_prices(s)
            done = _check(prices, mine[mine["actual"].isna()])
            _append(folder / "results.csv", RESULT_COLUMNS, done)
            checked += len(done)
            # With older prices the "future" day may already be over, so wait for the newest ones.
            if prices.index[-1] >= today and str(prices.index[-1].date()) not in set(mine["as_of"]):
                rows = _predict(s, prices)
                _append(folder / "predictions.csv", PREDICTION_COLUMNS, rows)
                saved += len(rows)
            in_a_row = 0
        except Exception as exc:
            in_a_row += 1
            print(f"No forecast saved for {s}: {exc}")
            if in_a_row >= GIVE_UP_AFTER:
                break
    return {"predictions_saved": saved, "results_added": checked}


def summary(folder: Path | None = None, rows: pd.DataFrame | None = None) -> dict:
    """How the saved forecasts did, per number of days ahead."""
    df = joined(folder) if rows is None else rows
    out = {}
    for days, g in df.groupby("days"):
        done = g.dropna(subset=["actual"])
        judged = done["direction_right"].dropna().astype(bool)
        out[str(days)] = {
            "saved": len(g), "finished": len(done),
            "clear": len(judged), "direction_right": float(judged.mean()) if len(judged) else None,
            "inside_range": float(done["inside_range"].astype(bool).mean()) if len(done) else None}
    return {"stocks": int(df["symbol"].nunique()), "first_day": None if df.empty else str(df["as_of"].min()),
            "last_day": None if df.empty else str(df["as_of"].max()), "by_days": out}
