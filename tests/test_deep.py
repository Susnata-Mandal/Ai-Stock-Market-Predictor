import numpy as np
import pandas as pd
import pytest

pytest.importorskip("keras")

from stockpred import evaluation as ev  # noqa: E402
from stockpred.deep import SEQ_FEATURES, RecurrentModel, SequenceIndex  # noqa: E402
from stockpred.features import build_dataset, feature_columns  # noqa: E402
from tests_helpers import synthetic_panel  # noqa: E402


def test_sequence_windows_use_only_the_past():
    idx = pd.MultiIndex.from_product([pd.bdate_range("2020-01-01", periods=10), ["A"]],
                                     names=["Date", "symbol"])
    data = pd.DataFrame({"ret_1": np.arange(10.0)}, index=idx)
    seq = SequenceIndex(data, ["ret_1"], window=4)
    w = seq.windows(idx[[0, 5]])
    assert np.isnan(w[0, :3, 0]).all() and w[0, 3, 0] == 0
    assert list(w[1, :, 0]) == [2, 3, 4, 5]


def test_gru_walk_forward_runs():
    stocks, index = synthetic_panel(n=3, start="2016-01-01")
    data = build_dataset(stocks, index, None, {"h": 1})
    seq = SequenceIndex(data, SEQ_FEATURES, window=10)

    def make():
        return RecurrentModel(seq, units=8, epochs=1)

    preds = ev.walk_forward(data, feature_columns(data), 1, [make], first_test_year=2020)
    assert (preds["model"] == "GRU").all()
    assert preds["p_up"].between(0, 1).all() and (preds["q10"] <= preds["q90"]).all()
