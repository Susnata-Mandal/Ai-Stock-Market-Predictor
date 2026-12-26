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
| `web/` | Next.js 16 website (React 19, Tailwind 4, TradingView Lightweight Charts, Recharts, three.js). The 3D home page is in `web/src/components/home/`. Theme colours are in `web/src/app/globals.css` and `web/src/lib/theme.ts`. The dot board behind the pages is `web/src/components/Backdrop.tsx`, and the fonts (Hanken Grotesk, Bodoni Moda) are set in `web/src/app/layout.tsx` |
| `app/` | First Streamlit prototype (kept for reference) |
| `scripts/` | `download_data.py`, `train.py`, `evaluate.py`, `save_news.py`, `save_forecasts.py` |
| `render.yaml` | Settings for the online prediction server |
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

## Put it online

The website runs on [Vercel](https://vercel.com) and the prediction server on
[Render](https://render.com), both on free plans. Each updates itself after every `git push`.

1. **Models.** The server uses the models trained on the laptop, so they are in Git. After each
   training: `git add models && git commit -m "Update trained models" && git push`.
2. **Render.** New > Blueprint > choose this repository. `render.yaml` holds all settings. Copy the
   address it gives (`https://....onrender.com`) and check that `/api/health` opens.
3. **Vercel.** Add New > Project > import this repository. Set **Root Directory** to `web` and add the
   variable `NEXT_PUBLIC_API_URL` with the Render address. If that address changes, redeploy.

The free server sleeps after 15 minutes without visitors and needs about a minute to wake up. The
website says so and fills in by itself. Open it a few minutes before showing it to someone.

The online server does not save forecasts or headlines, because its files are lost when it sleeps.
The laptop keeps doing that. The website shows the forecasts that were last pushed to GitHub.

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
| `/api/stocks/TCS.NS/forecast` | Prediction for 1 day, 1 week, 1 month and 3 months, and `opening` for Indian shares |
| `/api/stocks/TCS.NS/past?days=1` | Last year's predictions next to the real prices (`days`: 1, 5, 21 or 63) |
| `/api/stocks/TCS.NS/news` | Headlines, their mood, and `alert` when recent news is strongly one-sided |
| `/api/stocks/TCS.NS/record?days=1` | Forecasts saved in advance, with the real result once it is known |
| `/api/record` | How all saved forecasts have done so far |
| `/api/report` | Results of the past-year tests |
| `/api/report/confidence` | How often high, medium and low confidence predictions were right |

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
| Next day, in the evening | 51.9% | 50.8% | 79.6% |
| 1 week, in the morning | 53.5% | 53.3% | 79.6% |
| 1 week, in the evening | 53.1% | 53.3% | 79.6% |
| 1 month | 57.1% | 56.9% | 79.6% |
| 3 months | 61.3% | 61.3% | 78.8% |

### US stocks (120 S&P 500 stocks)

| Horizon | LightGBM direction right | Simple guess | 80% range held |
| --- | --- | --- | --- |
| Next day, in the morning | 54.5% | 52.3% | 79.6% |
| Next day, in the evening | 51.9% | 52.3% | 79.5% |
| 1 week | 53.4% | 54.3% | 79.6% |
| 1 month | 55.8% | 56.5% | 79.9% |
| 3 months | 59.8% | 59.8% | 79.3% |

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

### Price ranges that fit each share

The 80% ranges are calibrated so that about 80% of real prices fall inside them. That used to be true
on average but not for each share: ranges were too wide for calm shares and too narrow for jumpy ones.
The ranges are now scaled by how much each share moved per day in the last three months.

| Shares whose next-day range held 77% to 83% of the time | Before | Now |
| --- | --- | --- |
| Nifty 50, 2021–2024 (used to choose the method) | 28 of 50 | 48 of 50 |
| US, 2021–2024 (used to choose the method) | 50 of 120 | 101 of 120 |
| Nifty 50, 2025–2026 (checked once) | 33 of 50 | 39 of 50 |
| US, 2025–2026 (checked once) | 78 of 120 | 92 of 120 |

This changes only the ranges, not the predicted price or the up or down direction.

### Next opening and confidence (Indian shares)

The stock page also says whether a share should open above or below its last close, and how sure the
model is about the next day. Both need the overnight moves abroad, so they appear only in the hours
before the market opens. "High" is as sure as the surest 20% of predictions in the year before,
"medium" the next 30%, and "low" the rest.

| Model right (simple guess) | High | Medium | Low | All |
| --- | --- | --- | --- | --- |
| Nifty 50 next close, 2019–2026 | 61.5% (49.8%) | 55.0% (50.9%) | 51.8% (51.5%) | 54.7% (51.0%) |
| Nifty 50 next close, 2025–2026 | 57.9% (52.5%) | 53.0% (47.3%) | 52.0% (48.9%) | 53.6% (49.2%) |
| Nifty 50 next opening, 2019–2026 | 82.5% (80.8%) | 74.6% (67.6%) | 60.5% (54.4%) | 69.2% (63.7%) |
| Nifty 50 next opening, 2025–2026 | 77.3% (72.1%) | 64.1% (56.7%) | 54.8% (50.7%) | 61.6% (56.4%) |
| US next close, 2025–2026 | 52.9% (54.6%) | 51.7% (50.2%) | 53.1% (51.7%) | 52.7% (52.0%) |
| US next opening, 2025–2026 | 57.9% (55.7%) | 54.8% (53.4%) | 52.0% (51.5%) | 54.1% (53.0%) |

**Not shown for US shares.** Both looked useful on 2021–2024, but in the single check on 2025–2026
high confidence was no better than the simple guess, and the opening was barely better. The Model
report still shows those results. The opening is not a way to make money either: by the first trade,
the overnight news is already in the price.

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
