"""Save today's news headlines for the stocks the models were trained on.

    python scripts/save_news.py

The API does this by itself once a day while it is running. Use this script on days
when the website is not open. Safe to run twice: finished stocks are skipped.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred import news_store  # noqa: E402
from stockpred.forecast import tracked_symbols  # noqa: E402
from stockpred.tickers import default_universe, nifty50  # noqa: E402

if __name__ == "__main__":
    symbols = tracked_symbols() or [s.symbol for s in nifty50()]
    names = {s.symbol: s.name for s in default_universe()}
    print(news_store.collect(symbols, names))
    print("Saved so far:", news_store.status())
