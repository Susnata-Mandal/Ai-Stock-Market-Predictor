"""How sure a prediction is: high, medium or low.

A chance of 50% means the model has no idea, so the distance from 50% says how sure it is.
The limits come from predictions made in the year before, never from the days being judged:
the surest 20% of that year is "high", the next 30% "medium" and the rest "low".
"""

from __future__ import annotations

import numpy as np
import pandas as pd

LEVELS = ("low", "medium", "high")
# Only the next-day model with overnight signals gets a level. In tests on 2021-2024 being surer
# did not reliably mean being right more often for the evening model or for longer periods.
DAYS = (1,)
# Opening direction and levels are shown for these markets only. For US shares they looked good on
# 2021-2024 but did not hold in the single check on 2025-2026, so the site leaves them out.
MARKETS = ("IN",)


def cutoffs(p_up) -> dict[str, float]:
    """Limits taken from earlier predictions."""
    medium, high = np.quantile(np.abs(np.asarray(p_up, dtype=float) - 0.5), [0.5, 0.8])
    return {"medium": float(medium), "high": float(high)}


def levels(p_up, limits: dict[str, float]) -> np.ndarray:
    sure = np.abs(np.asarray(p_up, dtype=float) - 0.5)
    return np.where(sure >= limits["high"], "high", np.where(sure >= limits["medium"], "medium", "low"))


def table(preds: pd.DataFrame) -> pd.DataFrame:
    """How often each level was right in the past-year tests.

    ``preds`` needs fold (test year), p_up, simple_up (what the simple guess says) and up (what
    happened). The first test year only provides limits for the second one, so it is not counted.
    """
    parts, years = [], sorted(preds["fold"].unique())
    for before, year in zip(years, years[1:]):
        g = preds[preds["fold"] == year]
        parts.append(g.assign(level=levels(g["p_up"], cutoffs(preds.loc[preds["fold"] == before, "p_up"]))))
    df = pd.concat(parts)
    df = pd.concat([df, df.assign(level="all")])
    df["right"] = (df["p_up"] > 0.5) == df["up"]
    df["simple_right"] = df["simple_up"] == df["up"]
    out = df.groupby("level").agg(n=("right", "size"), right=("right", "mean"), simple_right=("simple_right", "mean"))
    worst = df.groupby(["level", "fold"])["right"].mean().groupby("level").min()
    out["share"], out["worst_year"] = out["n"] / out.loc["all", "n"], worst
    # The newest two years separately, so that a level which stopped working is easy to see.
    recent = df[df["fold"] >= years[-1] - 1].groupby("level")[["right", "simple_right"]].mean()
    out["recent_right"], out["recent_simple_right"] = recent["right"], recent["simple_right"]
    out["years"] = f"{years[1]}-{years[-1]}"
    return out.reindex(["high", "medium", "low", "all"]).dropna(subset=["n"])
