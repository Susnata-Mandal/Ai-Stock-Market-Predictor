import pandas as pd
import pytest

from stockpred.sentiment import news_alert, parse_rss, score_headlines, summarize

RSS = """<?xml version="1.0"?><rss><channel>
<item><title>Reliance shares surge after record profit - Economic Times</title>
<source url="x">Economic Times</source><link>https://a</link>
<pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Reliance stock plunges on weak refining margins - Mint</title>
<source url="y">Mint</source><link>https://b</link>
<pubDate>Tue, 15 Dec 2026 08:00:00 GMT</pubDate></item>
<item><title>Reliance shares surge after record profit - Economic Times</title>
<source url="x">Economic Times</source><link>https://a</link>
<pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate></item>
</channel></rss>"""


def test_parse_rss_strips_source_and_dedupes():
    df = parse_rss(RSS)
    assert len(df) == 2
    assert df.loc[0, "title"] == "Reliance shares surge after record profit"
    assert df.loc[0, "source"] == "Economic Times"
    assert df["published"].is_monotonic_decreasing


def test_vader_finance_words():
    pytest.importorskip("vaderSentiment")
    pos, neg = score_headlines(["Shares surge after record profit",
                                "Stock plunges after earnings miss"], method="vader")
    assert pos > 0.3 and neg < -0.3


def test_summarize_weights_recent_news():
    df = parse_rss(RSS)
    s = summarize(df, [0.8, -0.8])
    assert s["score"] > 0 and s["n"] == 2 and s["label"] in {"Positive", "Neutral"}
    assert summarize(df.iloc[0:0], [])["label"] == "No recent news"


def _news(n, hours_old):
    now = pd.Timestamp("2026-12-26", tz="UTC")
    return pd.DataFrame({"published": [now - pd.Timedelta(hours=hours_old)] * n,
                         "title": [f"t{i}" for i in range(n)]}), now


def test_alert_only_when_fresh_news_is_strongly_one_sided():
    df, now = _news(5, 10)
    bad = news_alert(df, [-0.8, -0.7, -0.6, -0.9, 0.1], now)
    assert bad["direction"] == "negative" and (bad["agree"], bad["n"]) == (4, 5)
    assert news_alert(df, [0.7] * 5, now)["direction"] == "positive"
    assert news_alert(df, [0.9, -0.9, 0.8, -0.8, 0.1], now) is None  # mixed
    assert news_alert(df, [-0.2] * 5, now) is None  # only mildly negative
    assert news_alert(df.head(2), [-0.9, -0.9], now) is None  # too few
    old, now = _news(5, 100)
    assert news_alert(old, [-0.9] * 5, now) is None


def test_headlines_without_a_date_do_not_break_the_score():
    df = parse_rss(RSS.replace("Wed, 16 Dec 2026 10:00:00 GMT", "soon").replace("Tue, 15 Dec 2026 08:00:00 GMT", ""))
    assert df["published"].isna().all()
    assert summarize(df, [0.5, 0.5])["score"] == pytest.approx(0.5)
    assert news_alert(df, [0.9, 0.9]) is None
