"""Plotly figures shared by the app pages."""

from __future__ import annotations

import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

import _setup  # noqa: F401
from stockpred import indicators as ind

UP, DOWN = "#22c55e", "#ef4444"
MA_COLORS = {50: "#facc15", 100: "#38bdf8", 200: "#c084fc"}


def price_chart(df: pd.DataFrame, title: str, mas=(50, 100, 200), show_bollinger=False) -> go.Figure:
    close = df["Close"]
    fig = make_subplots(
        rows=4, cols=1, shared_xaxes=True, vertical_spacing=0.03,
        row_heights=[0.55, 0.15, 0.15, 0.15],
        subplot_titles=(title, "Volume", "RSI (14)", "MACD (12, 26, 9)"),
    )
    fig.add_trace(go.Candlestick(
        x=df.index, open=df["Open"], high=df["High"], low=df["Low"], close=close,
        name="Price", increasing_line_color=UP, decreasing_line_color=DOWN), row=1, col=1)
    for n in mas:
        fig.add_trace(go.Scatter(x=df.index, y=ind.sma(close, n), name=f"MA {n}",
                                 line=dict(width=1.4, color=MA_COLORS.get(n))), row=1, col=1)
    if show_bollinger:
        bb = ind.bollinger(close)
        fig.add_trace(go.Scatter(x=df.index, y=bb["upper"], name="Bollinger upper",
                                 line=dict(width=1, dash="dot", color="#94a3b8")), row=1, col=1)
        fig.add_trace(go.Scatter(x=df.index, y=bb["lower"], name="Bollinger lower",
                                 line=dict(width=1, dash="dot", color="#94a3b8"),
                                 fill="tonexty", fillcolor="rgba(148,163,184,0.08)"), row=1, col=1)
    colors = [UP if c >= o else DOWN for o, c in zip(df["Open"], close)]
    fig.add_trace(go.Bar(x=df.index, y=df["Volume"], marker_color=colors, name="Volume",
                         showlegend=False), row=2, col=1)
    fig.add_trace(go.Scatter(x=df.index, y=ind.rsi(close), name="RSI",
                             line=dict(color="#38bdf8", width=1.3), showlegend=False), row=3, col=1)
    for level in (30, 70):
        fig.add_hline(y=level, line=dict(color="#64748b", dash="dash", width=1), row=3, col=1)
    m = ind.macd(close)
    fig.add_trace(go.Bar(x=df.index, y=m["hist"], name="MACD hist", showlegend=False,
                         marker_color=[UP if v >= 0 else DOWN for v in m["hist"].fillna(0)]),
                  row=4, col=1)
    fig.add_trace(go.Scatter(x=df.index, y=m["macd"], name="MACD", showlegend=False,
                             line=dict(color="#facc15", width=1.2)), row=4, col=1)
    fig.add_trace(go.Scatter(x=df.index, y=m["signal"], name="Signal", showlegend=False,
                             line=dict(color="#c084fc", width=1.2)), row=4, col=1)
    fig.update_layout(
        template="plotly_dark", height=820, margin=dict(l=10, r=10, t=40, b=10),
        xaxis_rangeslider_visible=False, hovermode="x unified",
        legend=dict(orientation="h", y=1.04, x=0), paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
    )
    fig.update_xaxes(rangebreaks=[dict(bounds=["sat", "mon"])])
    return fig


def sparkline(series: pd.Series) -> go.Figure:
    color = UP if series.iloc[-1] >= series.iloc[0] else DOWN
    fig = go.Figure(go.Scatter(x=series.index, y=series, line=dict(color=color, width=2),
                               hoverinfo="skip"))
    fig.update_layout(template="plotly_dark", height=80, margin=dict(l=0, r=0, t=0, b=0),
                      xaxis=dict(visible=False), yaxis=dict(visible=False),
                      paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", showlegend=False)
    return fig
