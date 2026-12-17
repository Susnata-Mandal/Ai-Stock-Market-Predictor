"""Download and cache prices for the default stock lists and indices.

    python scripts/download_data.py            # Nifty 50 + indices
    python scripts/download_data.py --us       # also all S&P 500 stocks
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred.config import INDICES, VOLATILITY_INDICES  # noqa: E402
from stockpred.data import load_many  # noqa: E402
from stockpred.tickers import nifty50, sp500  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--us", action="store_true", help="include S&P 500 stocks")
    args = ap.parse_args()
    symbols = list(INDICES.values()) + list(VOLATILITY_INDICES.values())
    symbols += [s.symbol for s in nifty50()]
    if args.us:
        symbols += [s.symbol for s in sp500()]
    got = load_many(symbols)
    print(f"cached {len(got)}/{len(symbols)} tickers")


if __name__ == "__main__":
    main()
