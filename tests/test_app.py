"""Smoke test: the Streamlit pages run end to end with fake (offline) data."""

from pathlib import Path

import pytest

st_testing = pytest.importorskip("streamlit.testing.v1")
APP = Path(__file__).resolve().parents[1] / "app"


@pytest.fixture
def offline(monkeypatch, prices):
    import stockpred.data as data

    monkeypatch.syspath_prepend(str(APP))
    monkeypatch.setattr(data, "load_prices", lambda symbol, **kw: prices)


def test_home_runs(offline):
    at = st_testing.AppTest.from_file(str(APP / "Home.py"), default_timeout=60).run()
    assert not at.exception, at.exception
    assert any("Last close" in m.label for m in at.metric)


def test_home_handles_bad_ticker(monkeypatch, offline):
    import stockpred.data as data

    def boom(symbol, **kw):
        raise data.NoDataError(f"No price data for {symbol!r}")

    at = st_testing.AppTest.from_file(str(APP / "Home.py"), default_timeout=60).run()
    monkeypatch.setattr(data, "load_prices", boom)
    at.selectbox[0].select("Type my own ticker…").run()
    at.text_input[0].input("NOTREAL").run()
    assert not at.exception
    assert at.error and "NOTREAL" in at.error[0].value


def test_about_runs():
    at = st_testing.AppTest.from_file(str(APP / "pages" / "1_About.py")).run()
    assert not at.exception
