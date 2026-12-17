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

from stockpred import evaluation as ev  # noqa: E402
from stockpred.data import load_many, load_prices  # noqa: E402
from stockpred.features import build_dataset, feature_columns  # noqa: E402
from stockpred.models import DriftBaseline, LightGBMModel, MomentumBaseline, ZeroBaseline  # noqa: E402
from stockpred.tickers import nifty50, sp500  # noqa: E402

UNIVERSES = {"nifty50": (nifty50, "^NSEI", "^INDIAVIX"), "sp500": (sp500, "^GSPC", "^VIX")}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--universe", choices=UNIVERSES, default="nifty50")
    ap.add_argument("--horizon", type=int, default=1)
    ap.add_argument("--limit", type=int, default=None, help="use only the first N stocks")
    ap.add_argument("--first-test-year", type=int, default=2018)
    args = ap.parse_args()

    stocks, index_sym, vix_sym = UNIVERSES[args.universe]
    symbols = [s.symbol for s in stocks()][: args.limit]
    prices = load_many(symbols)
    data = build_dataset(prices, load_prices(index_sym), load_prices(vix_sym), {"h": args.horizon})
    feats = feature_columns(data)
    print(f"{len(prices)} stocks, {len(data):,} rows, {len(feats)} features")

    preds = ev.walk_forward(data, feats, args.horizon,
                            [ZeroBaseline, DriftBaseline, MomentumBaseline, LightGBMModel],
                            first_test_year=args.first_test_year)
    out = ROOT / "reports"
    out.mkdir(exist_ok=True)
    tag = f"{args.universe}_h{args.horizon}"
    summary = ev.score(preds)
    by_year = ev.score_by_year(preds)
    summary.to_csv(out / f"{tag}_summary.csv")
    by_year.to_csv(out / f"{tag}_by_year.csv")
    pd.set_option("display.width", 160)
    print(summary.round(4))
    print(by_year.round(3))
    if args.horizon == 1:
        rows = {}
        for m in ["LightGBM", "Momentum rule"]:
            daily = ev.backtest(preds, m)
            rows[m] = ev.performance(daily["strategy"])
            rows["Buy and hold"] = ev.performance(daily["buy_and_hold"])
        bt = pd.DataFrame(rows).T
        bt.to_csv(out / f"{tag}_backtest.csv")
        print(bt.round(3))


if __name__ == "__main__":
    main()
