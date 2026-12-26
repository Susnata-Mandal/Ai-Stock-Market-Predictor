"""Project-wide paths and settings."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
UNIVERSE_DIR = DATA_DIR / "universe"
MODELS_DIR = ROOT / "models"
RECORD_DIR = DATA_DIR / "forecast_record"  # kept in Git, as proof of when forecasts were made
NEWS_DB = DATA_DIR / "news" / "headlines.db"

# Earliest date we download. 2010 gives enough history for walk-forward tests.
DEFAULT_START = "2010-01-01"

# Cached files older than this are refreshed (hours).
CACHE_MAX_AGE_HOURS = 12

# Market indices used as context and on the overview page.
INDICES = {
    "NIFTY 50": "^NSEI",
    "SENSEX": "^BSESN",
    "S&P 500": "^GSPC",
    "NASDAQ": "^IXIC",
}
VOLATILITY_INDICES = {"IN": "^INDIAVIX", "US": "^VIX"}

# Prediction horizons in trading days (used from Phase 2).
HORIZONS = {"1 day": 1, "1 week": 5, "1 month": 21, "3 months": 63}
