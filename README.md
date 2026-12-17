# AI Stock Market Predictor

Forecasts for Indian (NSE, BSE) and US stocks, next-day and longer-term, built with
machine learning and deep learning and tested honestly on years the models never saw.

> College project by Susnata, Neel and Shriyank. For learning only, **not financial advice**.

## Status

| Phase | What | State |
| --- | --- | --- |
| 1 | Clean project, data download and cache, rebuilt analysis app | done |
| 2 | Baselines, LightGBM, LSTM/GRU, walk-forward evaluation | next |
| 3 | Prediction, report card, compare and watchlist pages | planned |
| 4 | Deployment, README screenshots, report material | planned |

## Run it

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
streamlit run app/Home.py
```

Optional: pre-download data for Nifty 50 and the indices (add `--us` for the S&P 500):

```bash
python scripts/download_data.py
```

Run the tests:

```bash
pytest -q
```

## Tickers

| Market | Yahoo symbol | Example |
| --- | --- | --- |
| NSE | `SYMBOL.NS` | `RELIANCE.NS` |
| BSE | `SYMBOL.BO` | `RELIANCE.BO` |
| US | plain symbol | `AAPL`, `BRK-B` |
| Indices | `^` prefix | `^NSEI`, `^BSESN`, `^GSPC` |

In the app you can type `RELIANCE` and pick NSE; the suffix is added for you.

The Nifty 50 list in `data/universe/nifty50.csv` should be checked against
[NSE's official list](https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50)
before training, since index members change twice a year.

## Project layout

```
app/                 Streamlit app (Home.py + pages/)
src/stockpred/       data download, tickers, indicators (models come in Phase 2)
data/universe/       stock lists (Nifty 50, S&P 500)
data/cache/          downloaded prices (git-ignored)
scripts/             command-line helpers
tests/               pytest tests (run offline with synthetic data)
```

## What was fixed from the first version

- Model path hard-coded to one Windows computer.
- Predicted prices converted back from 0-1 scaling with the wrong formula (shifted every price).
- Scaler fit on the test period (data leakage).
- "Predictions" were for days already past; Buy/Sell labels used hindsight.
- Data stopped at a fixed 2024-10-18.
- Broke with yfinance 1.x multi-level columns; no check for wrong tickers; no caching.
- Extra pages were not in a `pages/` folder, so Streamlit never showed them.
