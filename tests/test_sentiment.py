import pytest

from stockpred.sentiment import parse_rss, score_headlines, summarize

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
