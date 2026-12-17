"""Stock analysis page (the old Modified_Stock.py, rebuilt).

Run with:  streamlit run app/Home.py
"""

from __future__ import annotations

import pandas as pd
import streamlit as st

import _setup  # noqa: F401
from charts import price_chart, sparkline
from stockpred import indicators as ind
from stockpred.config import INDICES
from stockpred.data import NoDataError, load_prices
from stockpred.tickers import currency_symbol, default_universe, to_yahoo

st.set_page_config(page_title="AI Stock Market Predictor", page_icon="📈", layout="wide")


@st.cache_data(ttl=3600, show_spinner=False)
def get_prices(symbol: str) -> pd.DataFrame:
    return load_prices(symbol)


@st.cache_data(show_spinner=False)
def stock_options() -> dict[str, str]:
    return {s.label: s.symbol for s in default_universe()}


def pct(x: float) -> str:
    return "–" if pd.isna(x) else f"{x:+.2%}"


st.title("📈 AI Stock Market Predictor")
st.caption("Indian (NSE, BSE) and US stocks. Predictions arrive in the next version; "
           "this page shows prices, trends and indicators. Not financial advice.")

# ---- Market overview strip -------------------------------------------------
cols = st.columns(len(INDICES))
for col, (name, sym) in zip(cols, INDICES.items()):
    with col:
        try:
            idx = get_prices(sym)
            s = ind.summary_stats(idx)
            st.metric(name, f"{s['last_close']:,.0f}", pct(s["change_1d"]))
            st.plotly_chart(sparkline(idx["Close"].tail(60)), width="stretch",
                            config={"displayModeBar": False}, key=f"spark_{sym}")
        except Exception:
            st.metric(name, "–")

st.divider()

# ---- Stock picker -------------------------------------------------------------
options = stock_options()
left, right = st.columns([3, 2])
with left:
    choice = st.selectbox("Pick a stock (Nifty 50 and S&P 500)", ["Type my own ticker…"] + list(options),
                          index=list(options).index("Reliance Industries (RELIANCE.NS)") + 1)
with right:
    exchange = st.radio("Exchange for your own ticker", ["NSE", "BSE", "US"], horizontal=True,
                        disabled=choice != "Type my own ticker…")

if choice == "Type my own ticker…":
    typed = st.text_input("Ticker", placeholder="e.g. TATAPOWER, IRCTC, NVDA")
    if not typed.strip():
        st.info("Type a ticker to begin. NSE and BSE suffixes (.NS, .BO) are added for you.")
        st.stop()
    symbol = to_yahoo(typed, exchange)
else:
    symbol = options[choice]

try:
    with st.spinner(f"Loading {symbol}…"):
        df = get_prices(symbol)
except NoDataError as exc:
    st.error(str(exc))
    st.stop()
except Exception as exc:  # network problems
    st.error(f"Could not download data for {symbol}: {exc}")
    st.stop()

if df.attrs.get("source_note"):
    st.info(df.attrs["source_note"])

cur = currency_symbol(symbol)
stats = ind.summary_stats(df)

c1, c2, c3, c4, c5 = st.columns(5)
c1.metric("Last close", f"{cur}{stats['last_close']:,.2f}", pct(stats["change_1d"]))
c2.metric("1 month", pct(stats["change_1m"]))
c3.metric("1 year", pct(stats["change_1y"]))
c4.metric("52-week range", f"{cur}{stats['low_52w']:,.0f} – {cur}{stats['high_52w']:,.0f}")
c5.metric("Volatility (1y)", f"{stats['volatility_1y']:.1%}")
st.caption(f"Data up to {df.index[-1]:%d %b %Y} · {len(df):,} trading days since {df.index[0]:%Y}")

# ---- Chart -------------------------------------------------------------------
period = st.segmented_control("Period", ["6M", "1Y", "3Y", "5Y", "All"], default="1Y")
days = {"6M": 182, "1Y": 365, "3Y": 3 * 365, "5Y": 5 * 365, "All": None}[period or "1Y"]
opt1, opt2 = st.columns(2)
mas = opt1.multiselect("Moving averages", [20, 50, 100, 200], default=[50, 200])
boll = opt2.toggle("Bollinger bands")

# Indicators are computed on the full history, then the view is cut, so
# the 200-day average is correct from the first visible day.
view = df if days is None else df[df.index >= df.index[-1] - pd.Timedelta(days=days)]
fig = price_chart(df, f"{symbol} daily price ({cur})", mas=tuple(sorted(mas)), show_bollinger=boll)
fig.update_xaxes(range=[view.index[0], view.index[-1]])
st.plotly_chart(fig, width="stretch")

with st.expander("Raw data"):
    st.dataframe(df.sort_index(ascending=False), width="stretch")
    st.download_button("Download CSV", df.to_csv().encode(), file_name=f"{symbol}.csv")
