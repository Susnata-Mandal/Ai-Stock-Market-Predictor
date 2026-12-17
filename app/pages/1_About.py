import streamlit as st

st.set_page_config(page_title="About", page_icon="👋", layout="wide")
st.title("About")
st.markdown(
    """
**AI Stock Market Predictor** is a college project that forecasts Indian (NSE, BSE)
and US stocks for the next day and for longer horizons, using machine learning and
deep learning, and reports its accuracy honestly on years the models never saw.

### Team
- **Susnata** (lead developer)
- **Neel**
- **Shriyank**

### How it works
1. Daily prices come from Yahoo Finance through the `yfinance` library.
2. Technical indicators (moving averages, RSI, MACD, Bollinger bands, ATR) are computed
   using only past data.
3. Models (baselines, LightGBM, LSTM/GRU) predict returns and direction with a
   confidence range. *(next version)*
4. Walk-forward testing measures accuracy on later years only. *(next version)*

### Disclaimer
This tool is for learning. It is **not financial advice**. Stock prices are hard to
predict, and past accuracy does not guarantee future results.
"""
)
