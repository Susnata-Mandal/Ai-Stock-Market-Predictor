import numpy as np
import pandas as pd


def synthetic_panel(n=4, start="2014-01-01", end="2020-12-31"):
    idx = pd.bdate_range(start, end, name="Date")

    def fake(seed):
        rng = np.random.default_rng(seed)
        c = 100 * np.exp(np.cumsum(rng.normal(0.0003, 0.012, len(idx))))
        return pd.DataFrame({"Open": c, "High": c * 1.01, "Low": c * 0.99, "Close": c,
                             "Adj Close": c, "Volume": rng.integers(1e5, 1e6, len(idx)).astype(float)},
                            index=idx)

    return {f"S{i}.NS": fake(i) for i in range(n)}, fake(99)
