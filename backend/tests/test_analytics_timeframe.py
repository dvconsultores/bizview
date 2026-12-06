"""Explicit periods in a dashboard question (feature 076 follow-up)."""
from datetime import date

from app.analytics import timeframe

TODAY = date(2026, 12, 6)


def test_a_month_and_year_are_an_exact_calendar_range():
    result = timeframe.explicit("dime las ventas de Jesús Castellano de febrero 2026", TODAY)
    assert result is not None
    assert (result.start, result.end) == (date(2026, 2, 1), date(2026, 2, 28))


def test_short_month_iso_and_english_forms():
    for text in ("feb 2026", "2026-02", "February 2026", "sales of Feb. 2026"):
        result = timeframe.explicit(text, TODAY)
        assert result is not None and result.start == date(2026, 2, 1), text


def test_a_bare_year_is_the_whole_calendar_year():
    result = timeframe.explicit("dame el total de ventas 2026", TODAY)
    assert result is not None
    assert (result.start, result.end) == (date(2026, 1, 1), date(2026, 12, 31))


def test_relative_periods_use_the_dashboard_clock():
    assert timeframe.explicit("el mes pasado", TODAY).start == date(2026, 11, 1)
    assert timeframe.explicit("este trimestre", TODAY).start == date(2026, 10, 1)
    assert timeframe.explicit("hoy", TODAY).start == TODAY
    assert timeframe.explicit("total de ventas", TODAY) is None
