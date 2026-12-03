"""Feature 068: one human number formatter on the backend, grouping from 1.000 in both locales."""
from app.i18n import use_locale
from app.reports.numbers import fmt


def _clean(text: str) -> str:
    return text.replace("\u00a0", " ").replace("\u202f", " ")


def test_spanish_groups_four_digit_values():
    with use_locale("es"):
        assert _clean(fmt(1370.52, "currency", "USD")) == "1.370,52 USD"
        assert _clean(fmt(5348.25, "currency", "USD")) == "5.348,25 USD"
        assert _clean(fmt(999.5, "currency", "USD")) == "999,50 USD"
        assert fmt(1234, "integer") == "1.234"
        assert fmt(-1370.52, "currency", "USD") == "-1.370,52 USD"
        assert _clean(fmt(1234.5, "percent")) == "1.234,5 %"


def test_english_is_unchanged():
    with use_locale("en"):
        assert _clean(fmt(1370.52, "currency", "USD")) == "USD 1,370.52"
        assert fmt(1234, "integer") == "1,234"
        assert _clean(fmt(5348.25, "currency", "USD")) == "USD 5,348.25"


def test_pdf_module_still_reexports_the_same_formatter():
    from app.reports.pdf import fmt as pdf_fmt

    with use_locale("es"):
        assert pdf_fmt(1370.52, "currency", "USD") == "1.370,52 USD"
