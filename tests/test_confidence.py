import numpy as np
import pandas as pd

from stockpred import confidence as cf


def test_levels_use_the_distance_from_half():
    limits = {"medium": 0.05, "high": 0.1}
    assert list(cf.levels([0.5, 0.56, 0.44, 0.65, 0.3], limits)) == ["low", "medium", "medium", "high", "high"]


def test_table_takes_its_limits_from_the_year_before():
    p = np.linspace(0.3, 0.7, 100)
    year = lambda fold, p: pd.DataFrame({"fold": fold, "p_up": p, "simple_up": True, "up": p > 0.5})  # noqa: E731
    # The second year is far less sure, so by the first year's limits nothing in it is "high".
    t = cf.table(pd.concat([year(2020, p), year(2021, 0.5 + (p - 0.5) / 10)]))
    assert t.loc["all", "n"] == 100 and list(t.index) == ["low", "all"]
    assert t.loc["all", "recent_right"] == t.loc["all", "right"] == 1 and t.loc["all", "simple_right"] == 0.5
