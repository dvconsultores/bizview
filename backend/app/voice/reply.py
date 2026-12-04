"""The one spoken sentence Bizview says back (feature 069), built by a template, never a model.

The dashboard already computed the figures; the browser sends them as *structured facts* and this
module turns them into one sentence. The same sentence is shown as the reply and — with spoken
replies on — sent to text to speech. Numbers are spelled in words for speech because the provider
reads digits badly (research R2); the visible sentence keeps the locale's formatted figures.
"""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

CURRENCY_NAMES = {
    "USD": ("dólares", "dollars"),
    "EUR": ("euros", "euros"),
    "COP": ("pesos", "pesos"),
    "MXN": ("pesos", "pesos"),
    "CLP": ("pesos", "pesos"),
    "ARS": ("pesos", "pesos"),
    "PEN": ("soles", "soles"),
    "GBP": ("libras", "pounds"),
    "BRL": ("reales", "reais"),
}
PERIOD_NAMES = {
    "es": {"today": "hoy", "yesterday": "ayer", "last_7_days": "los últimos 7 días",
           "mtd": "este mes", "last_month": "el mes pasado", "qtd": "este trimestre",
           "ytd": "este año", "last_12_months": "los últimos 12 meses"},
    "en": {"today": "today", "yesterday": "yesterday", "last_7_days": "the last 7 days",
           "mtd": "this month", "last_month": "last month", "qtd": "this quarter",
           "ytd": "this year", "last_12_months": "the last 12 months"},
}
COMPARE_NAMES = {
    "es": {"previous_period": "el período anterior", "previous_year": "el año anterior",
           "same_period_previous_year": "el mismo período del año anterior",
           "custom": "el período de comparación"},
    "en": {"previous_period": "the previous period", "previous_year": "the previous year",
           "same_period_previous_year": "the same period last year",
           "custom": "the comparison period"},
}


class ReplyFacts(BaseModel):
    """Closed facts for one sentence. No free text, no rows, no identities."""

    model_config = ConfigDict(extra="forbid")
    metric: str = Field(min_length=1, max_length=120)
    value: float | None = None
    previous: float | None = None
    change_pct: float | None = None
    format: str = Field(default="number", pattern="^(currency|integer|number|percent|text)$")
    currency: str = Field(default="USD", max_length=8)
    period: str = Field(default="", max_length=40)
    compare: str = Field(default="", max_length=40)
    locale: str = Field(default="es", pattern="^(es|en)$")

    def display(self) -> str:
        return _sentence(self, spoken=False)

    def spoken(self) -> str:
        return _sentence(self, spoken=True)


def _number(value: float, facts: ReplyFacts) -> str:
    if facts.format == "percent":
        text = f"{value:.1f}".rstrip("0").rstrip(".")
        return f"{text} %"
    if facts.format == "integer":
        value = round(value)
    if abs(value) >= 1_000_000 and facts.format != "integer":
        text = f"{value / 1_000_000:.1f}".rstrip("0").rstrip(".")
        return text.replace(".", ",") if facts.locale == "es" else f"{text} M"
    if facts.locale == "es":
        text = f"{value:,.2f}"
        text = text.replace(",", "_").replace(".", ",").replace("_", ".")
        text = text.rstrip("0").rstrip(",")
    else:
        text = f"{value:,.2f}".rstrip("0").rstrip(".")
    if facts.format == "currency":
        return f"{text} {facts.currency}"
    return text


def _words(value: float, locale: str) -> str:
    number = round(abs(value))
    words = _int_words(number, locale)
    return ("menos " if value < 0 else "") + words


def _int_words(number: int, locale: str) -> str:
    if locale == "en":
        return _en_words(number)
    return _es_words(number)


_ES_UNITS = ("cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
             "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete",
             "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés",
             "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho",
             "veintinueve")
_ES_TENS = {30: "treinta", 40: "cuarenta", 50: "cincuenta", 60: "sesenta", 70: "setenta",
            80: "ochenta", 90: "noventa"}
_ES_HUNDREDS = {100: "ciento", 200: "doscientos", 300: "trescientos", 400: "cuatrocientos",
                500: "quinientos", 600: "seiscientos", 700: "setecientos", 800: "ochocientos",
                900: "novecientos"}

_EN_UNITS = ("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
             "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
             "seventeen", "eighteen", "nineteen")
_EN_TENS = {20: "twenty", 30: "thirty", 40: "forty", 50: "fifty", 60: "sixty", 70: "seventy",
            80: "eighty", 90: "ninety"}


def _es_below_100(number: int) -> str:
    if number < 30:
        return _ES_UNITS[number]
    tens, unit = divmod(number, 10)
    return _ES_TENS[tens * 10] + (f" y {_ES_UNITS[unit]}" if unit else "")


def _es_below_1000(number: int) -> str:
    if number == 100:
        return "cien"
    hundreds, rest = divmod(number, 100)
    prefix = _ES_HUNDREDS[hundreds * 100] if hundreds else ""
    if not rest:
        return prefix
    return (prefix + " " if prefix else "") + _es_below_100(rest)


def _es_words(number: int) -> str:
    if number < 1000:
        return _es_below_1000(number)
    millions, rest = divmod(number, 1_000_000)
    if millions:
        prefix = "un millón" if millions == 1 else f"{_es_words(millions)} millones"
        return prefix + (f" {_es_words(rest)}" if rest else "")
    thousands, rest = divmod(number, 1000)
    prefix = "mil" if thousands == 1 else f"{_es_below_1000(thousands)} mil"
    return prefix + (f" {_es_below_1000(rest)}" if rest else "")


def _en_below_100(number: int) -> str:
    if number < 20:
        return _EN_UNITS[number]
    tens, unit = divmod(number, 10)
    return _EN_TENS[tens * 10] + (f"-{_EN_UNITS[unit]}" if unit else "")


def _en_below_1000(number: int) -> str:
    hundreds, rest = divmod(number, 100)
    prefix = f"{_EN_UNITS[hundreds]} hundred" if hundreds else ""
    if not rest:
        return prefix
    return (prefix + " " if prefix else "") + _en_below_100(rest)


def _en_words(number: int) -> str:
    if number < 1000:
        return _en_below_1000(number)
    millions, rest = divmod(number, 1_000_000)
    if millions:
        prefix = f"{_en_words(millions)} million"
        return prefix + (f" {_en_words(rest)}" if rest else "")
    thousands, rest = divmod(number, 1000)
    prefix = f"{_en_words(thousands)} thousand"
    return prefix + (f" {_en_words(rest)}" if rest else "")


def _currency_words(facts: ReplyFacts) -> str:
    es, en = CURRENCY_NAMES.get(facts.currency.upper(), ("", ""))
    return es if facts.locale == "es" else en


def _period_label(facts: ReplyFacts) -> str:
    if not facts.period:
        return ""
    if facts.period in PERIOD_NAMES[facts.locale]:
        return PERIOD_NAMES[facts.locale][facts.period]
    return facts.period[:40]


def _compare_label(facts: ReplyFacts) -> str:
    if not facts.compare:
        return ""
    return COMPARE_NAMES[facts.locale].get(facts.compare, facts.compare[:40])


def _change_words(pct: float, locale: str) -> str:
    rounded = abs(round(pct))
    if locale == "es":
        return f"{_int_words(rounded, 'es')} por ciento"
    return f"{_int_words(rounded, 'en')} percent"


def _sentence(facts: ReplyFacts, *, spoken: bool) -> str:
    period = _period_label(facts)
    compare = _compare_label(facts)
    es = facts.locale == "es"
    if spoken:
        value = _words(facts.value, facts.locale) if facts.value is not None else ""
        if facts.format == "currency" and value:
            value = f"{value} {_currency_words(facts)}".strip()
        if facts.format == "percent" and value:
            value = f"{value} por ciento" if es else f"{value} percent"
        elif facts.format == "integer" and value:
            value = value
        elif facts.format == "number" and value:
            pass
    else:
        value = _number(facts.value, facts) if facts.value is not None else ""
    if not value:
        return f"{facts.metric}." if not period else (
            f"{facts.metric} de {period}." if es else f"{facts.metric} for {period}.")
    head = (f"{facts.metric} de {period}" if es and period
            else f"{facts.metric} for {period}" if period else facts.metric)
    sentence = f"{head}: {value}"
    if facts.change_pct is not None and compare:
        if spoken:
            change = _change_words(facts.change_pct, facts.locale)
            direction = ("más" if facts.change_pct > 0 else "menos") if es else (
                "more" if facts.change_pct > 0 else "less")
            sentence += (f", {change} {direction} que {compare}" if es
                         else f", {change} {direction} than {compare}")
        else:
            change = f"{abs(facts.change_pct):.1f}".rstrip("0").rstrip(".")
            change = change.replace(".", ",") if es else change
            direction = ("más" if facts.change_pct > 0 else "menos") if es else (
                "more" if facts.change_pct > 0 else "less")
            sentence += (f", {change} % {direction} que {compare}" if es
                         else f", {change}% {direction} than {compare}")
    return sentence + "."
