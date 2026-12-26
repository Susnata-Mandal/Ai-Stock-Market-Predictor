"""Walk-forward evaluation of all models on a stock universe.

    python scripts/evaluate.py --universe nifty50 --horizon 1
    python scripts/evaluate.py --universe sp500 --horizon 21 --limit 100

Writes reports/<universe>_h<h>_*.csv
"""

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import pandas as pd  # noqa: E402

from stockpred import confidence  # noqa: E402
from stockpred import evaluation as ev  # noqa: E402
from stockpred import overnight  # noqa: E402
from stockpred.data import load_many, load_prices  # noqa: E402
from stockpred.features import build_dataset, feature_columns  # noqa: E402
from stockpred.models import DriftBaseline, EveningLightGBM, LightGBMModel, MomentumBaseline, OpeningModel, ZeroBaseline  # noqa: E402
from stockpred.tickers import nifty50, sp500  # noqa: E402

UNIVERSES = {"nifty50": (nifty50, "^NSEI", "^INDIAVIX"), "sp500": (sp500, "^GSPC", "^VIX")}


def opening_test(data: pd.DataFrame, feats: list[str], first_test_year: int) -> pd.DataFrame:
    """Will each share open higher? Every year is predicted by a model that only saw earlier years."""
    dates, out = data.index.get_level_values("Date"), []
    for fold in ev.make_folds(pd.DatetimeIndex(dates), first_test_year, 1):
        test = data[(dates >= fold.test_start) & (dates <= fold.test_end)]
        test = test[test["y_open"].notna() & (test["y_open"] != 0)]
        model = OpeningModel().fit(data.loc[dates <= fold.train_end, feats], data.loc[dates <= fold.train_end, "y_open"])
        out.append(pd.DataFrame({"fold": fold.test_year, "p_up": model.predict(test[feats]),
                                 "simple_up": model.up_rate > 0.5, "up": test["y_open"] > 0}, index=test.index))
    return pd.concat(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--universe", choices=UNIVERSES, default="nifty50")
    ap.add_argument("--horizon", type=int, default=1)
    ap.add_argument("--limit", type=int, default=None, help="use only the first N stocks")
    ap.add_argument("--first-test-year", type=int, default=2018)
    ap.add_argument("--models", default="baselines,lightgbm",
                    help="comma list from: baselines, lightgbm, gru, lstm")
    ap.add_argument("--window", type=int, default=30, help="days of history for GRU/LSTM")
    args = ap.parse_args()

    stocks, index_sym, vix_sym = UNIVERSES[args.universe]
    symbols = [s.symbol for s in stocks()][: args.limit]
    prices = load_many(symbols)
    index, market = load_prices(index_sym), "IN" if args.universe == "nifty50" else "US"
    use_night = args.horizon in overnight.HORIZONS[market]
    night = overnight.features(index.index, market, {s: load_prices(s) for s in overnight.SOURCES[market]})
    data = build_dataset(prices, index, load_prices(vix_sym), {"h": args.horizon}, night=night)
    feats = feature_columns(data, night=use_night)
    print(f"{len(prices)} stocks, {len(data):,} rows, {len(feats)} features")

    chosen = args.models.split(",")
    factories = []
    if "baselines" in chosen:
        factories += [ZeroBaseline, DriftBaseline, MomentumBaseline]
    if "lightgbm" in chosen:
        factories += [LightGBMModel, EveningLightGBM] if use_night else [LightGBMModel]
    for cell in ("gru", "lstm"):
        if cell in chosen:
            from stockpred.deep import SEQ_FEATURES, RecurrentModel, SequenceIndex

            seq = SequenceIndex(data, SEQ_FEATURES, window=args.window)
            factories.append(lambda cell=cell, seq=seq: RecurrentModel(seq, cell=cell))
    preds = ev.walk_forward(data, feats, args.horizon, factories,
                            first_test_year=args.first_test_year)
    out = ROOT / "reports"
    out.mkdir(exist_ok=True)
    tag = f"{args.universe}_h{args.horizon}_" + "-".join(chosen)
    preds.to_parquet(out / f"{tag}_predictions.parquet")
    summary = ev.score(preds)
    by_year = ev.score_by_year(preds)
    summary.to_csv(out / f"{tag}_summary.csv")
    by_year.to_csv(out / f"{tag}_by_year.csv")
    pd.set_option("display.width", 160)
    print(summary.round(4))
    print(by_year.round(3))
    if args.horizon == 1 and "lightgbm" in chosen and args.models == "baselines,lightgbm":
        opening = opening_test(data, feats, args.first_test_year)
        close = preds[preds["model"] == "LightGBM"]
        simple = preds.loc[preds["model"] == "No-change baseline", "p_up"] > 0.5
        close = pd.DataFrame({"fold": close["fold"], "p_up": close["p_up"], "simple_up": simple, "up": close["y"] > 0})
        sure = pd.concat({"close": confidence.table(close), "opening": confidence.table(opening)}, names=["predicts"])
        sure.to_csv(out / f"{args.universe}_confidence.csv")
        years = opening.assign(right=(opening["p_up"] > 0.5) == opening["up"],
                               simple_right=opening["simple_up"] == opening["up"]).groupby("fold")
        years = years.agg(n=("right", "size"), right=("right", "mean"), simple_right=("simple_right", "mean"))
        years.to_csv(out / f"{args.universe}_opening_by_year.csv")
        print(sure.round(3))
        print(years.round(3))
    if args.horizon == 1:
        rows = {}
        # The overnight signals are only known after the closing price is gone, so a model
        # using them cannot buy at that price. Pretend trading uses the evening model.
        for m in [m for m in ["LightGBM evening", "GRU", "LSTM", "Momentum rule"] if m in set(preds["model"])]:
            daily = ev.backtest(preds, m)
            rows[m] = ev.performance(daily["strategy"])
            rows["Buy and hold"] = ev.performance(daily["buy_and_hold"])
        bt = pd.DataFrame(rows).T
        bt.to_csv(out / f"{tag}_backtest.csv")
        print(bt.round(3))


if __name__ == "__main__":
    main()
