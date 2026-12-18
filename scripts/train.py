"""Train the final forecasting models used by the website.

    python scripts/train.py --market IN
    python scripts/train.py --market US --limit 150
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred.forecast import train_market  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", choices=["IN", "US"], required=True)
    ap.add_argument("--limit", type=int, default=None, help="use only the first N stocks")
    args = ap.parse_args()
    train_market(args.market, limit=args.limit)
