# AI Stock Market Predictor

Forecasts for Indian (NSE, BSE) and US stocks, for the next day, week, month and three
months, built with machine learning (LightGBM) and deep learning (GRU/LSTM), with news
sentiment, and tested honestly on years the models never saw.

> College project by Susnata, Neel and Shriyank. For learning only, **not financial advice**.

## How it fits together

```
Yahoo Finance ──► src/stockpred (data, features, models, evaluation, sentiment)
                        │
          scripts/train.py ──► models/*.joblib
          scripts/evaluate.py ──► reports/*.csv
                        │
                 api/ (FastAPI) ──► web/ (Next.js + React website)
```

| Folder | What it holds |
| --- | --- |
| `src/stockpred/` | Python package: tickers, data download and cache, indicators, features, models, deep learning, evaluation, sentiment, forecasting |
| `api/` | FastAPI backend serving prices, forecasts, news and the model report |
| `web/` | Next.js 16 website (React 19, Tailwind 4, TradingView Lightweight Charts, Recharts) |
| `app/` | First Streamlit prototype (kept for reference) |
| `scripts/` | `download_data.py`, `train.py`, `evaluate.py`, `save_news.py`, `save_forecasts.py` |
| `reports/` | Walk-forward results shown on the Model report page |
| `data/market_holidays.csv` | Days the Indian and US markets are closed, used for prediction dates. Add each new year's list in December |
| `tests/` | pytest suite, runs offline with synthetic data |

## Run it on your laptop

You need Python 3.12+ and Node.js 20+.

```bash
# 1. Python side
python -m venv .venv
source .venv/bin/activate              # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

python scripts/train.py --market IN               # about 5 minutes
python scripts/train.py --market US --limit 120   # about 10 minutes

uvicorn api.main:app --reload          # API on http://localhost:8000 (docs at /docs)

# 2. Website, in a second terminal
cd web
cp .env.example .env.local
npm install
npm run dev                             # open http://localhost:3000
```

Optional extras:

```bash
pip install -r requirements-dl.txt     # TensorFlow, for the GRU/LSTM model
pip install transformers torch         # FinBERT news sentiment (VADER is used without it)
```

## Test the models

```bash
python scripts/evaluate.py --universe nifty50 --horizon 1
python scripts/evaluate.py --universe sp500 --limit 120 --horizon 1
python scripts/evaluate.py --universe nifty50 --horizon 1 --models baselines,lightgbm,gru --first-test-year 2024
pytest -q
```

## What the API offers

Full list with a try-it page: http://localhost:8000/docs

| Address | What it returns |
| --- | --- |
| `/api/health` | Whether the models are trained and how much news is saved |
| `/api/search?q=tata` | Matching shares |
| `/api/indices` | Nifty 50, Sensex, S&P 500, NASDAQ |
| `/api/stocks/TCS.NS/summary` | Last price and key numbers |
| `/api/stocks/TCS.NS/prices?period=1Y` | Prices and indicators |
| `/api/stocks/TCS.NS/forecast` | Prediction for 1 day, 1 week, 1 month and 3 months |
| `/api/stocks/TCS.NS/past?days=1` | Last year's predictions next to the real prices (`days`: 1, 5, 21 or 63) |
| `/api/stocks/TCS.NS/news` | Headlines, their mood, and `alert` when recent news is strongly one-sided |
| `/api/stocks/TCS.NS/record?days=1` | Forecasts saved in advance, with the real result once it is known |
| `/api/record` | How all saved forecasts have done so far |
| `/api/report` | Results of the past-year tests |

**Past predictions.** `train.py` makes two models for each period. The live one learns from all
prices. The other never sees the last year, and only that one is used for past predictions.

**Forecast record.** While the API runs, it saves the day's forecasts for the Nifty 50, AAPL, NVDA,
MSFT and GOOGL to `data/forecast_record/predictions.csv`, with the time they were made. Rows are only
added, never changed, also after retraining: `model_trained_at` says which model made each one. When the real price is known, it goes into `results.csv` beside it. On days the
site is not open, run `python scripts/save_forecasts.py`. Commit and push the folder the same day, so
Git shows that the forecasts came before the results:

```bash
git add data/forecast_record && git commit -m "Save today's forecasts" && git push
```

Set `SAVE_FORECASTS=0` to turn this off.

**News is not part of the prediction.** Free sources keep only recent headlines, so there is no
history to test it on yet. While the API runs, it saves headlines once a day for the stocks the
models were trained on, to `data/news/headlines.db`. On days the site is not open, run
`python scripts/save_news.py`. Keep a copy of that file: it is not in Git and cannot be
downloaded again later. Set `SAVE_NEWS=0` to turn saving off.

## Results so far (walk-forward, test years 2018–2026)

Every year is predicted by a model trained only on the years before it. The simple guess always
picks whichever was more common before, up or down.

### Nifty 50

| Horizon | LightGBM direction right | Simple guess | 80% range held |
| --- | --- | --- | --- |
| Next day, in the morning | 54.5% | 50.8% | 79.6% |
| Next day, in the evening | 51.9% | 50.8% | 79.5% |
| 1 week, in the morning | 53.4% | 53.3% | 79.4% |
| 1 week, in the evening | 53.1% | 53.3% | 79.5% |
| 1 month | 57.1% | 56.9% | 79.8% |
| 3 months | 61.3% | 61.3% | 78.5% |

### US stocks (120 S&P 500 stocks)

| Horizon | LightGBM direction right | Simple guess | 80% range held |
| --- | --- | --- | --- |
| Next day, in the morning | 54.6% | 52.3% | 79.3% |
| Next day, in the evening | 52.0% | 52.3% | 79.2% |
| 1 week | 53.5% | 54.3% | 79.3% |
| 1 month | 55.8% | 56.5% | 79.4% |
| 3 months | 59.8% | 59.8% | 79.4% |

**Morning and evening.** After India closes, the US trades through the Indian night. Before the US
opens, Asia has already traded. The morning model also reads those moves, so it can only be used
once they are over. The site switches to it by itself. On the Nifty 50, what it predicts is
the opening jump (correlation 0.30). It says nothing about the rest of the day after the opening
(correlation 0.00), and nobody can still buy at the previous close to earn that jump. The pretend trading in the
Model report therefore uses the evening model, which did not beat buying and holding.

**How the model was tuned.** Settings and signals were compared on 2021–2024 only. Then the old
and new versions were compared once on 2025–2026:

| Next day, 2025–2026 | Old | New, morning | Always up |
| --- | --- | --- | --- |
| Nifty 50 | 50.9% | 53.7% | 49.2% |
| US | 50.3% | 52.7% | 52.0% |

Training longer (1,000 trees) made results worse, because the model learned noise. The best one is
smaller than before. Beyond one day the new model is about level with the simple guess or a little
below it. The size of daily moves is still mostly unpredictable: on average the predicted price
misses by almost as much as assuming no change.

The GRU got 51.9% on the Nifty 50 for 2024–2026, against 49.9% for the simple guess. It was tested
before the overnight signals were added.

The 80% price ranges are calibrated so that about 80% of real outcomes fall inside them.
See `reports/` or the website's Model report page for full numbers.

## Tickers

| Market | Yahoo symbol | Example |
| --- | --- | --- |
| NSE | `SYMBOL.NS` | `RELIANCE.NS` |
| BSE | `SYMBOL.BO` | `TCS.BO` |
| US | plain symbol | `AAPL`, `BRK-B` |
| Indices | `^` prefix | `^NSEI`, `^BSESN`, `^GSPC` |

Yahoo has little history for a few BSE listings (e.g. `RELIANCE.BO`); the app then uses the
NSE listing and says so. Check `data/universe/nifty50.csv` against
[NSE's official list](https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50)
before training, since index members change twice a year.

## What was fixed from the first version

- Model path hard-coded to one Windows computer.
- Predicted prices converted back from 0-1 scaling with the wrong formula (shifted every price).
- Scaler fit on the test period (data leakage).
- "Predictions" were for days already past; Buy/Sell labels used hindsight.
- One model trained on one stock's raw prices, used for every stock.
- Data stopped at a fixed 2024-10-18; broke with yfinance 1.x; no check for wrong tickers.
