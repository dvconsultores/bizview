"""The one human number formatter of the backend (feature 068).

Python's `,` format already groups from 1.000 in both languages — unlike the browser's Spanish
`minimumGroupingDigits: 2` — which is why the PDF was right while the phone was not. Keeping the
implementation here (and covering it with the same case table as the frontend) makes that a tested
contract instead of an accident.
"""
from datetime import date

from app.i18n import current, t


def _group(n: float, decimals: int) -> str:
    if current() == "en":
        text = f"{abs(n):,.{decimals}f}"
        return ("-" if n < 0 else "") + text
    text = f"{abs(n):,.{decimals}f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return ("-" if n < 0 else "") + text


def fmt(value, kind: str = "number", currency: str = "USD") -> str:
    """Number formatting that follows the current report language."""
    if value is None:
        return "—"
    if kind == "text" or isinstance(value, str):
        return str(value)
    v = float(value)
    if kind == "currency":
        return f"{_group(v, 2)} {currency}"
    if kind == "integer":
        return _group(round(v), 0)
    if kind == "percent":
        return t("pdf.percent", value=_group(v, 1))
    return _group(v, 2) if v % 1 else _group(v, 0)


def fmt_change(change: dict | None) -> str:
    if not change:
        return "—"
    if change.get("new"):
        return t("pdf.new")
    if change.get("pct") is None:
        return "—"
    return ("+" if change["pct"] > 0 else "") + t("pdf.percent", value=_group(change["pct"], 1))


def fmt_date(d: str | date) -> str:
    d = date.fromisoformat(d) if isinstance(d, str) else d
    months = t("pdf.months").split(",")
    day = f"{d.day:02d}" if current() == "es" else str(d.day)
    return t("pdf.date", day=day, month=months[d.month - 1], year=str(d.year))
