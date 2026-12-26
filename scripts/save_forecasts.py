"""Save today's forecasts to the record and fill in results that are now known.

    python scripts/save_forecasts.py

The API does this by itself while it is running. Safe to run twice.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from stockpred import record  # noqa: E402

if __name__ == "__main__":
    print(record.update(record.recorded_symbols()))
    print("Record so far:", record.summary())
