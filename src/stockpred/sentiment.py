"""News sentiment: fetch recent headlines for a stock and score how positive or
negative they sound, from -1 (very negative) to +1 (very positive).

Sources: Google News RSS search (works for NSE, BSE and US names).
Scorers: FinBERT (a finance-tuned BERT model, best quality, needs ``transformers``
and ``torch``) or VADER (a small word-list scorer, no download, used as fallback).

Free news sources only keep recent headlines, so sentiment cannot be tested
over past years the way prices can. The app shows it as live context next to
the model's forecast. ``news_store`` saves the headlines daily, so a history builds up over time.
"""

from __future__ import annotations

import email.utils
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from functools import lru_cache

import pandas as pd

from .tickers import market_of

# Extra finance words VADER does not know (weights on VADER's -4..+4 scale).
FINANCE_LEXICON = {
    "beat": 2.0, "beats": 2.0, "surge": 2.5, "surges": 2.5, "soar": 2.5, "soars": 2.5,
    "rally": 2.0, "rallies": 2.0, "upgrade": 2.0, "upgraded": 2.0, "outperform": 2.0,
    "record": 1.5, "profit": 1.5, "dividend": 1.0, "buyback": 1.5, "bullish": 2.5,
    "miss": -2.0, "misses": -2.0, "plunge": -2.5, "plunges": -2.5, "slump": -2.5,
    "tumble": -2.5, "tumbles": -2.5, "downgrade": -2.0, "downgraded": -2.0,
    "underperform": -2.0, "loss": -1.5, "losses": -1.5, "bearish": -2.5, "fraud": -3.0,
    "probe": -1.5, "penalty": -2.0, "default": -2.5, "layoffs": -2.0, "selloff": -2.5,
}


def _query_for(symbol: str, name: str | None) -> tuple[str, str]:
    base = symbol.split(".")[0].lstrip("^")
    q = f'"{name}" stock' if name else f"{base} stock"
    region = "hl=en-IN&gl=IN&ceid=IN:en" if market_of(symbol) == "IN" else "hl=en-US&gl=US&ceid=US:en"
    return q, region


def parse_rss(xml_text: str) -> pd.DataFrame:
    root = ET.fromstring(xml_text)
    rows = []
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "").strip()
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3]
        pub = item.findtext("pubDate")
        try:
            ts = pd.to_datetime(email.utils.parsedate_to_datetime(pub), utc=True) if pub else pd.NaT
        except ValueError:
            ts = pd.NaT
        rows.append({"published": ts, "title": title, "source": source, "link": item.findtext("link")})
    df = pd.DataFrame(rows, columns=["published", "title", "source", "link"])
    df = df[df["title"] != ""]
    df["published"] = pd.to_datetime(df["published"], utc=True)
    return df.drop_duplicates("title").sort_values("published", ascending=False, ignore_index=True)


def fetch_headlines(symbol: str, name: str | None = None, days: int = 7, timeout: float = 10) -> pd.DataFrame:
    """Recent headlines from Google News for a stock."""
    q, region = _query_for(symbol, name)
    url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q + f' when:{days}d')}&{region}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (stock-predictor research)"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return parse_rss(resp.read().decode("utf-8", "replace"))


@lru_cache(maxsize=1)
def _vader():
    from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

    sia = SentimentIntensityAnalyzer()
    sia.lexicon.update(FINANCE_LEXICON)
    return sia


@lru_cache(maxsize=1)
def _finbert():
    from transformers import pipeline

    return pipeline("text-classification", model="ProsusAI/finbert", top_k=None, truncation=True)


def score_headlines(titles: list[str], method: str = "auto") -> list[float]:
    """Sentiment per headline in [-1, 1]. ``method``: 'finbert', 'vader' or 'auto'."""
    if not titles:
        return []
    if method in ("finbert", "auto"):
        try:
            out = _finbert()(list(titles), batch_size=16)
            return [sum(d["score"] * {"positive": 1, "negative": -1}.get(d["label"], 0) for d in r)
                    for r in out]
        except Exception:
            if method == "finbert":
                raise
    sia = _vader()
    return [sia.polarity_scores(t)["compound"] for t in titles]


def summarize(headlines: pd.DataFrame, scores: list[float], half_life_days: float = 2.0) -> dict:
    """One number for the stock: recency-weighted average sentiment and a label."""
    if headlines.empty:
        return {"score": 0.0, "label": "No recent news", "n": 0}
    df = headlines.assign(score=scores)
    now = df["published"].max()
    age = (now - df["published"]).dt.total_seconds() / 86400
    w = 0.5 ** (age.fillna(7.0) / half_life_days)
    s = float((df["score"] * w).sum() / w.sum())
    label = "Positive" if s > 0.15 else "Negative" if s < -0.15 else "Neutral"
    return {"score": s, "label": label, "n": len(df),
            "positive": int((df["score"] > 0.15).sum()), "negative": int((df["score"] < -0.15).sum())}


# A warning needs several fresh headlines that mostly agree, so one odd headline is not enough.
ALERT_DAYS, ALERT_MIN_HEADLINES, ALERT_SCORE, ALERT_SHARE = 3, 3, 0.35, 0.6


def news_alert(headlines: pd.DataFrame, scores: list[float], now: pd.Timestamp | None = None) -> dict | None:
    """Warning for the forecast when the last days' news is strongly one-sided, else None.

    The forecast itself reads prices only and is not changed by this.
    """
    if headlines.empty:
        return None
    now = now or pd.Timestamp.now(tz="UTC")
    fresh = (headlines["published"] >= now - pd.Timedelta(days=ALERT_DAYS)).to_numpy()
    s = pd.Series(scores, dtype=float)[fresh]
    if len(s) < ALERT_MIN_HEADLINES or abs(s.mean()) < ALERT_SCORE:
        return None
    direction = "positive" if s.mean() > 0 else "negative"
    agree = int((s > 0.15).sum() if direction == "positive" else (s < -0.15).sum())
    if agree < ALERT_SHARE * len(s):
        return None
    return {"direction": direction, "score": float(s.mean()), "agree": agree, "n": len(s),
            "message": f"Recent news is strongly {direction}: {agree} of {len(s)} headlines from the last "
                       f"{ALERT_DAYS} days. The prediction is made from prices only and does not include this news, "
                       "so the real price could move more than shown."}
