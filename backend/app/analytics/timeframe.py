"""Explicit date ranges named in a dashboard question (feature 076 follow-up).

The analytics question may carry its own period ("febrero 2026", "last month", "this
quarter"). Resolving it here keeps the rule in one pure, testable place: the service only
turns the result into a closed `AnalyticsSelection`.
"""
from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta

MONTHS = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10,
    "noviembre": 11, "diciembre": 12,
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
}
#: Short forms are accepted only next to a year ("feb 2026"), never alone.
SHORT = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7,
         "ago": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dic": 12,
         "jan": 1, "apr": 4, "aug": 8, "dec": 12}

_MONTH_YEAR = re.compile(
    r"\b(?:de|del|en|during|in)?\s*(" + "|".join(sorted(MONTHS, key=len, reverse=True))
    + r")\s+(?:de\s+|del\s+|of\s+)?((?:19|20)\d{2})\b")
_SHORT_YEAR = re.compile(r"\b(" + "|".join(SHORT) + r")\.?\s+((?:19|20)\d{2})\b")
_ISO_MONTH = re.compile(r"\b((?:19|20)\d{2})-(\d{2})\b")
_YEAR = re.compile(r"\b((?:19|20)\d{2})\b")
_MONTH_ONLY = re.compile(
    r"\b(?:de|del|en|during|in)?\s*(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\b")

_RELATIVE = (
    (re.compile(r"\b(hoy|today)\b"), "today"),
    (re.compile(r"\b(ayer|yesterday)\b"), "yesterday"),
    (re.compile(r"\b(esta semana|this week)\b"), "this_week"),
    (re.compile(r"\b(la semana pasada|semana pasada|last week)\b"), "last_week"),
    (re.compile(r"\b(este mes|mes en curso|this month|month to date|mtd)\b"), "mtd"),
    (re.compile(r"\b(el mes pasado|el mes anterior|mes pasado|mes anterior|last month|"
                r"previous month)\b"), "last_month"),
    (re.compile(r"\b(este trimestre|trimestre en curso|this quarter|qtd)\b"), "qtd"),
    (re.compile(r"\b(el trimestre pasado|trimestre pasado|last quarter|previous quarter)\b"),
     "last_quarter"),
    (re.compile(r"\b(este ano|este año|ano en curso|año en curso|this year|ytd)\b"), "ytd"),
    (re.compile(r"\b(el ano pasado|el año pasado|ano pasado|año pasado|last year)\b"),
     "last_year"),
    (re.compile(r"\b(ultimos 7 dias|últimos 7 días|last 7 days|past week)\b"), "last_7_days"),
    (re.compile(r"\b(ultimos 12 meses|últimos 12 meses|last 12 months)\b"), "last_12_months"),
)


@dataclass(frozen=True)
class Range:
    start: date
    end: date
    label: str

    def to_selection(self) -> dict:
        return {"period": "custom", "from": self.start.isoformat(), "to": self.end.isoformat()}


def _month_range(year: int, month: int) -> tuple[date, date]:
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _quarter(today: date, offset: int = 0) -> tuple[date, date]:
    quarter = (today.month - 1) // 3 + offset
    year = today.year + quarter // 4
    quarter %= 4
    start = date(year, 3 * quarter + 1, 1)
    end_month = 3 * quarter + 3
    return start, date(year, end_month, calendar.monthrange(year, end_month)[1])


def _shift_months(value: date, months: int) -> date:
    total = value.year * 12 + (value.month - 1) + months
    year, month = divmod(total, 12)
    day = min(value.day, calendar.monthrange(year, month + 1)[1])
    return date(year, month + 1, day)


def explicit(question: str, today: date) -> Range | None:
    """The most specific explicit range in `question`, or None when it names no period."""
    text = (question or "").lower().replace("_", " ")

    iso = _ISO_MONTH.search(text)
    if iso:
        year, month = int(iso.group(1)), int(iso.group(2))
        if 1 <= month <= 12:
            start, end = _month_range(year, month)
            return Range(start, end, iso.group(0))

    for pattern, month_name in ((_SHORT_YEAR, SHORT), (_MONTH_YEAR, MONTHS)):
        match = pattern.search(text)
        if match:
            month = month_name[match.group(1)]
            year = int(match.group(2))
            start, end = _month_range(year, month)
            return Range(start, end, f"{year}-{month:02d}")

    month_match = _MONTH_ONLY.search(text)
    if month_match:
        month = MONTHS[month_match.group(1)]
        # A bare month means the most recent one that already happened ("febrero" in December
        # is this year's February; in January it is last year's).
        year = today.year - 1 if month > today.month else today.year
        start, end = _month_range(year, month)
        return Range(start, end, f"{year}-{month:02d}")

    year_match = _YEAR.search(text)
    if year_match:
        year = int(year_match.group(1))
        return Range(date(year, 1, 1), date(year, 12, 31), str(year))

    for pattern, name in _RELATIVE:
        if not pattern.search(text):
            continue
        if name in ("today", "yesterday"):
            day = today if name == "today" else date.fromordinal(today.toordinal() - 1)
            return Range(day, day, name)
        if name == "this_week":
            start = date.fromordinal(today.toordinal() - today.weekday())
            return Range(start, today, name)
        if name == "last_week":
            end = date.fromordinal(today.toordinal() - today.weekday() - 1)
            return Range(date.fromordinal(end.toordinal() - 6), end, name)
        if name == "mtd":
            return Range(date(today.year, today.month, 1), today, name)
        if name == "last_month":
            last = date(today.year, today.month, 1) - timedelta(days=1)
            return Range(date(last.year, last.month, 1), last, name)
        if name == "qtd":
            start, _ = _quarter(today)
            return Range(start, today, name)
        if name == "last_quarter":
            start, end = _quarter(today, -1)
            return Range(start, end, name)
        if name == "ytd":
            return Range(date(today.year, 1, 1), today, name)
        if name == "last_year":
            return Range(date(today.year - 1, 1, 1), date(today.year - 1, 12, 31), name)
        if name == "last_7_days":
            return Range(date.fromordinal(today.toordinal() - 6), today, name)
        if name == "last_12_months":
            start = _shift_months(date(today.year, today.month, 1), -11)
            return Range(start, today, name)
    return None
