"""Deterministic voice-command parser (feature 069), Spanish and English.

No model: periods, comparisons, verbs, dimensions, components and dashboard names are recognised
from fixed lexicons and the report's own names. The result is a raw intent; the service validates
and resolves it. `None` means "not understood" and lets the model fallback try.

The parser is pure: `today` and the installation time zone arrive in `ParseContext`, which is what
makes the 60 ES / 40 EN test table reproducible.
"""
from __future__ import annotations

import calendar
import re
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.voice import matcher, normalize


@dataclass(frozen=True)
class DashboardName:
    code: str
    title: str
    report_id: str | None = None
    title_en: str | None = None


@dataclass(frozen=True)
class DimensionName:
    id: str
    label: str
    label_en: str | None = None


@dataclass(frozen=True)
class ComponentName:
    id: str
    title: str
    title_en: str | None = None


@dataclass(frozen=True)
class ParseContext:
    today: date
    timezone: str
    locale: str
    dashboards: tuple[DashboardName, ...] = ()
    report_id: str | None = None
    report_title: str | None = None
    metrics: tuple[DimensionName, ...] = ()
    dimensions: tuple[DimensionName, ...] = ()
    components: tuple[ComponentName, ...] = ()
    periods_allowed: tuple[str, ...] = ()
    comparisons_allowed: tuple[str, ...] = ()


@dataclass
class ParsedIntent:
    action: str
    dashboard: str | None = None
    period: str | None = None
    from_: date | None = None
    to: date | None = None
    compare: str | None = None
    compare_from: date | None = None
    compare_to: date | None = None
    filters: list[dict] = field(default_factory=list)
    component: str | None = None
    reason: str | None = None

    def to_document(self) -> dict:
        out: dict = {"action": self.action}
        for key, value in (("dashboard", self.dashboard), ("period", self.period),
                           ("compare", self.compare)):
            if value is not None:
                out[key] = value
        if self.from_:
            out["from"] = self.from_.isoformat()
        if self.to:
            out["to"] = self.to.isoformat()
        if self.compare_from:
            out["compare_from"] = self.compare_from.isoformat()
        if self.compare_to:
            out["compare_to"] = self.compare_to.isoformat()
        if self.filters:
            out["filters"] = self.filters
        if self.component:
            out["component"] = self.component
        return out


# --- vocabulary -----------------------------------------------------------------------------------

MONTHS = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10,
    "noviembre": 11, "diciembre": 12,
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
    "ene": 1, "feb": 2, "abr": 4, "jun": 6, "jul": 7, "ago": 8, "sep": 9,
    "sept": 9, "oct": 10, "nov": 11, "dic": 12,
    "jan": 1, "apr": 4, "aug": 8, "dec": 12,
}
#: "mar" is deliberately absent: it is the first three letters of "marca" and a false period would
#: be worse than not understanding "mar".
YEAR = re.compile(r"\b(?:19|20)\d{2}\b")

FORBIDDEN = re.compile(
    r"\b(descarga|descargar|descargame|download|pdf|csv|excel|xlsx|correo|email|mail|"
    r"envia|enviar|enviame|send|comparte|compartir|share|enlace|link|whatsapp|"
    r"tema|theme|oscuro|dark|claro|light|paleta|palette|color|colores|"
    r"letra|font|tipografia|tamano|size|"
    r"crea|crear|create|"
    r"administracion|admin|usuario|usuarios|user|users|fuente|fuentes|source|sources|"
    r"integracion|integraciones|integration|proyecto|proyectos|project|"
    r"contrasena|password|configura|configurar|ajusta|ajustes|settings|"
    r"pregunta|question|explica|explain|"
    r"cocina|cocinar|cook|cooking|receta|recipe|bistec|steak|chiste|joke|clima|weather|"
    r"noticias|news|deporte|musica|pelicula|temperatura|cafe|coffee|datos|data|"
    r"base de datos)\b")

QUESTION_START = re.compile(
    r"^(que|qué|cual|cuál|como|cómo|cuanto|cuánto|cuantos|cuántos|por que|por qué|"
    r"quien|quién|quienes|quiénes|who|what|which|how|why|tell me|dime|cuentame|cuéntame|"
    r"explicame|explícame)\b")

#: Analytics requests name a computation or an insight, not a dashboard control. The pattern is
#: deliberately broad but the guard below protects named filters: a soft request that names a
#: dimension («dame el cliente Total») and an explicit filter («filtra por producto Total») still
#: keep their value for local matching. Only an analytics clause without a named dimension is
#: refused, so Feature 069 never turns a data question into a filter.
_ANALYTICS_PHRASES = re.compile(
    r"\b(?:"
    r"total|totales|ventas totales|total de ventas|monto total|total de ingresos|total general|"
    r"total sales|total revenue|total amount|"
    r"promedio|average|mean|"
    r"ranking|rankings|clasificacion|clasificaciones|"
    r"mejor vendedor|mejores vendedores|peor vendedor|peores vendedores|"
    r"best seller|best sellers|worst seller|worst sellers|top seller|top sellers|"
    r"bottom seller|bottom sellers|top vendedor|top vendedores|bottom vendedor|"
    r"top|growth|crecimiento|tendencia|trend|"
    r"pronostico|proyeccion|proyecciones|forecast|forecasts|"
    r"recomendacion|recomendaciones|recommendation|recommendations|recomienda|recommend|"
    r"causa|causas|cause|causes|resumen|summary|summaries"
    r")\b")

NEXT = re.compile(r"\b(siguiente|next)\b")
PREVIOUS = re.compile(r"\b(anterior|previa|previo|previous|prev)\b")
CLOSE = re.compile(r"\b(cierra|cerrar|cierre|close)\b")
TABLE = re.compile(r"\b(tabla|table)\b")
MAXIMIZE = re.compile(r"\b(amplia|ampliar|amplifica|maximiza|maximizar|maximize|maximise|"
                      r"pantalla completa)\b")
CLEAR = re.compile(
    r"\b(limpia|limpiar|limpialo|limpia todo|clear|clear all|quita todos|quitar todos|"
    r"quita todas|borra todos|borra todas|borra los filtros|borra el filtro)\b")
UNFILTER = re.compile(r"\b(quita|quitar|remove|elimina|eliminar)\b")
FILTER = re.compile(
    r"\b(filtra|filtrame|filtralo|filtrar|filtro|filter|solo|solamente|only|agrega|añade|anade|"
    r"add|busca|buscar|search|restringe|restringir|aplica|aplicar|limita|limitar|selecciona|"
    r"seleccionar|escoge|escoger|unicamente|únicamente|muestra solo|show only)\b")
#: Request verbs that are filler when the sentence already names a period ("dame diciembre").
SOFT_FILTER = re.compile(r"\b(dame|pon|poner|muestra|mostrar|necesito|quiero)\b")
OPEN = re.compile(r"\b(abre|abrir|abreme|open|ve a|ir a|go to|muestrame|muéstrame|show me|"
                  r"llevame|lleva me|navega a)\b")
COMPARE_LEAD = re.compile(
    r"\b(comparado|comparada|comparado a|comparar con|compara con|comparame con|"
    r"compárame con|versus|vs\.?|contra|against|frente a|en comparación con|"
    r"en comparacion con|respecto a|comparado al|comparada al|compared (?:to|with|against)|"
    r"compare (?:to|with)|in comparison with)\b")
SAME_PERIOD_YEAR = re.compile(
    r"\b(mismo (?:mes|trimestre|periodo|período) del (?:ano|año) pasado|"
    r"same (?:month|quarter|period) last year)\b")
NO_COMPARE = re.compile(
    r"\b(sin comparacion|sin comparación|sin comparar|no compares|no comparar|"
    r"without comparison|no comparison|sin comparativo)\b")
COMPARE_PREVIOUS_PERIOD = re.compile(
    r"\b(el mes pasado|el mes anterior|mes pasado|mes anterior|periodo anterior|"
    r"período anterior|el periodo anterior|el período anterior|last month|previous month|"
    r"the previous month|last period|previous period)\b")
COMPARE_PREVIOUS_YEAR = re.compile(
    r"\b(el ano pasado|el año pasado|el ano anterior|el año anterior|ano pasado|año pasado|"
    r"ano anterior|año anterior|last year|previous year|the previous year|"
    r"mismo periodo del ano pasado|mismo período del año pasado|"
    r"mismo mes del ano pasado|mismo mes del año pasado|mismo trimestre del ano pasado|"
    r"mismo trimestre del año pasado|same (?:month|quarter|period) last year)\b")
COMPARE_PREVIOUS_QUARTER = re.compile(r"\b(el trimestre pasado|trimestre pasado|last quarter|"
                                      r"previous quarter)\b")

PERIODS = (
    (re.compile(r"\b(este ano|este año|ano en curso|año en curso|this year|year to date|ytd)\b"),
     "ytd"),
    (re.compile(r"\b(el ano pasado|el año pasado|ano pasado|año pasado|last year|"
                r"previous year)\b"), "last_year"),
    (re.compile(r"\b(este trimestre|trimestre en curso|this quarter|quarter to date|qtd)\b"),
     "qtd"),
    (re.compile(r"\b(el trimestre pasado|trimestre pasado|ultimo trimestre|último trimestre|"
                r"trimestre anterior|last quarter|previous quarter)\b"), "last_quarter"),
    (re.compile(r"\b(este mes|mes en curso|this month|month to date|mtd)\b"), "mtd"),
    (re.compile(r"\b(el mes pasado|el mes anterior|mes pasado|mes anterior|last month|"
                r"previous month)\b"), "last_month"),
    (re.compile(r"\b(esta semana|this week|semana en curso)\b"), "this_week"),
    (re.compile(r"\b(la semana pasada|semana pasada|last week|previous week)\b"), "last_week"),
    (re.compile(r"\b(hoy|today)\b"), "today"),
    (re.compile(r"\b(ayer|yesterday)\b"), "yesterday"),
    (re.compile(r"\b(ultimos 7 dias|últimos 7 días|ultimos siete dias|last 7 days|last seven "
                r"days|past week)\b"), "last_7_days"),
    (re.compile(r"\b(ultimos 12 meses|últimos 12 meses|ultimos doce meses|last 12 months|"
                r"last twelve months)\b"), "last_12_months"),
)

#: What a preset becomes when the report does not allow it but does allow `custom`.
#: (start, end) relative to `today`.
_CUSTOM_EQUIVALENTS = {
    "ytd": lambda today: (date(today.year, 1, 1), today),
    "qtd": lambda today: (date(today.year, 3 * ((today.month - 1) // 3) + 1, 1), today),
    "mtd": lambda today: (date(today.year, today.month, 1), today),
    "last_7_days": lambda today: (today - timedelta(days=7), today - timedelta(days=1)),
    "last_12_months": None,
}

ES_RANGE = (
    re.compile(r"\bdel? (\d{1,2}) al (\d{1,2}) de ([a-z]+)\b"),
    re.compile(r"\bentre el (\d{1,2}) y el (\d{1,2}) de ([a-z]+)\b"),
    re.compile(r"\b(\d{1,2}) al (\d{1,2}) de ([a-z]+)\b"),
)
ES_CROSS = re.compile(r"\bdel? (\d{1,2}) de ([a-z]+) al (\d{1,2}) de ([a-z]+)\b")
EN_RANGE = (
    re.compile(r"\bfrom ([a-z]+) (\d{1,2})(?:st|nd|rd|th)? to (\d{1,2})(?:st|nd|rd|th)?\b"),
    re.compile(r"\bfrom the (\d{1,2})(?:st|nd|rd|th)? to the (\d{1,2})(?:st|nd|rd|th)? "
               r"of ([a-z]+)\b"),
    re.compile(r"\bbetween (\d{1,2}) and (\d{1,2}) (?:of )?([a-z]+)\b"),
)
EN_CROSS = re.compile(r"\bfrom ([a-z]+) (\d{1,2})(?:st|nd|rd|th)? to ([a-z]+) "
                      r"(\d{1,2})(?:st|nd|rd|th)?\b")


def _fold(text: str) -> str:
    return matcher.fold(text)


def _standalone(pattern: re.Pattern[str], text: str) -> bool:
    """A verb that is the whole command (possibly with «la tarjeta»/«card»)."""
    match = pattern.search(text)
    if not match:
        return False
    rest = " ".join((text[:match.start()] + " " + text[match.end():]).split())
    return rest in ("", "la", "el", "tarjeta", "card", "la tarjeta", "the card")


def _month_range(year: int, month: int) -> tuple[date, date]:
    return date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1])


def _month_year(month: int, today: date) -> int:
    return today.year - 1 if month > today.month else today.year


def _absolute_month(month: int, today: date) -> tuple[date, date]:
    return _month_range(_month_year(month, today), month)


def _quarter_range(year: int, quarter: int) -> tuple[date, date]:
    first = date(year, 3 * (quarter - 1) + 1, 1)
    last_month = 3 * quarter
    return first, date(year, last_month, calendar.monthrange(year, last_month)[1])


def _previous_quarter(today: date) -> tuple[date, date]:
    quarter = (today.month - 1) // 3 + 1
    if quarter == 1:
        return _quarter_range(today.year - 1, 4)
    return _quarter_range(today.year, quarter - 1)


def _previous_month(today: date) -> tuple[date, date]:
    first = date(today.year, today.month, 1)
    previous_end = first - timedelta(days=1)
    return date(previous_end.year, previous_end.month, 1), previous_end


def _previous_year(today: date) -> tuple[date, date]:
    return date(today.year - 1, 1, 1), date(today.year - 1, 12, 31)


def _this_week(today: date) -> tuple[date, date]:
    return today - timedelta(days=today.weekday()), today


def _last_week(today: date) -> tuple[date, date]:
    start = today - timedelta(days=today.weekday()) - timedelta(days=7)
    return start, start + timedelta(days=6)


def _date_in_month(month: int, day: int, today: date) -> date | None:
    year = _month_year(month, today)
    if day < 1 or day > calendar.monthrange(year, month)[1]:
        return None
    return date(year, month, day)


def _match_range(text: str, today: date) -> tuple[date, date] | None:
    match = ES_CROSS.search(text)
    if match:
        d1, m1, d2, m2 = match.groups()
        first = _date_in_month(MONTHS.get(m1, 0), int(d1), today)
        second = _date_in_month(MONTHS.get(m2, 0), int(d2), today)
        if first and second and first <= second:
            return first, second
    match = EN_CROSS.search(text)
    if match:
        m1, d1, m2, d2 = match.groups()
        first = _date_in_month(MONTHS.get(m1, 0), int(d1), today)
        second = _date_in_month(MONTHS.get(m2, 0), int(d2), today)
        if first and second and first <= second:
            return first, second
    for pattern in ES_RANGE:
        match = pattern.search(text)
        if match:
            first_day, second_day, month = match.groups()
            month_number = MONTHS.get(month)
            if month_number:
                first = _date_in_month(month_number, int(first_day), today)
                second = _date_in_month(month_number, int(second_day), today)
                if first and second and first <= second:
                    return first, second
    for index, pattern in enumerate(EN_RANGE):
        match = pattern.search(text)
        if not match:
            continue
        groups = match.groups()
        if index == 0:
            month, first_day, second_day = groups
            month_number = MONTHS.get(month)
            if month_number:
                first = _date_in_month(month_number, int(first_day), today)
                second = _date_in_month(month_number, int(second_day), today)
                if first and second and first <= second:
                    return first, second
        elif index == 1:
            first_day, second_day, month = groups
            month_number = MONTHS.get(month)
            if month_number:
                first = _date_in_month(month_number, int(first_day), today)
                second = _date_in_month(month_number, int(second_day), today)
                if first and second and first <= second:
                    return first, second
        else:
            first_day, second_day, month = groups
            month_number = MONTHS.get(month)
            if month_number:
                first = _date_in_month(month_number, int(first_day), today)
                second = _date_in_month(month_number, int(second_day), today)
                if first and second and first <= second:
                    return first, second
    return None


def _custom_range_for(preset: str, today: date) -> tuple[date, date] | None:
    if preset == "ytd":
        return date(today.year, 1, 1), today
    if preset == "qtd":
        return _CUSTOM_EQUIVALENTS["qtd"](today)
    if preset == "mtd":
        return date(today.year, today.month, 1), today
    if preset == "last_month":
        return _previous_month(today)
    if preset == "last_year":
        return _previous_year(today)
    if preset == "last_quarter":
        return _previous_quarter(today)
    if preset == "this_week":
        return _this_week(today)
    if preset == "last_week":
        return _last_week(today)
    if preset == "last_7_days":
        return today - timedelta(days=7), today - timedelta(days=1)
    if preset == "last_12_months":
        first = date(today.year, today.month, 1)
        for _ in range(12):
            first = date(first.year - (first.month == 1), (first.month - 2) % 12 + 1, 1)
        return first, date(today.year, today.month, 1) - timedelta(days=1)
    return None


def _period(text: str, today: date) -> tuple[str | None, date | None, date | None, str]:
    """Return (preset, from, to, remaining text). Keeps the original preset name for `_CUSTOM`."""
    explicit = _match_range(text, today)
    if explicit:
        return "custom", explicit[0], explicit[1], ""
    for pattern, preset in PERIODS:
        match = pattern.search(text)
        if not match:
            continue
        if preset in ("ytd", "qtd", "mtd", "last_month", "last_7_days", "last_12_months"):
            return preset, None, None, text
        if preset == "today":
            return "today", None, None, text
        if preset == "yesterday":
            return "yesterday", None, None, text
        custom = _custom_range_for(preset, today)
        if custom:
            return "custom", custom[0], custom[1], text
    year_match = YEAR.search(text)
    if year_match:
        year = int(year_match.group())
        for word, month in MONTHS.items():
            if re.search(rf"\b{re.escape(word)}\b", text):
                first, last = _month_range(year, month)
                return "custom", first, last, text
        return "custom", date(year, 1, 1), date(year, 12, 31), text
    for word, month in MONTHS.items():
        if re.search(rf"\b{re.escape(word)}\b", text):
            first, last = _absolute_month(month, today)
            return "custom", first, last, text
    return None, None, None, text


def _comparison(text: str, today: date) -> tuple[str | None, date | None, date | None, str]:
    """Return (mode, from, to, text without the comparison phrase)."""
    if NO_COMPARE.search(text):
        return "none", None, None, NO_COMPARE.sub(" ", text)
    same = SAME_PERIOD_YEAR.search(text)
    if same and not COMPARE_LEAD.search(text):
        return "previous_year", None, None, (text[:same.start()] + " " +
                                             text[same.end():]).strip()
    lead = COMPARE_LEAD.search(text)
    if not lead:
        return None, None, None, text
    after = text[lead.end():]
    tail = after.strip()
    # A comparison ends at a conjunction that starts a new clause.
    tail = re.split(r"\b(y|and)\b", tail, maxsplit=1)[0].strip()
    if COMPARE_PREVIOUS_YEAR.search(tail):
        return "previous_year", None, None, _without(text, lead, after, tail)
    if COMPARE_PREVIOUS_QUARTER.search(tail):
        first, last = _previous_quarter(today)
        return "custom", first, last, _without(text, lead, after, tail)
    if COMPARE_PREVIOUS_PERIOD.search(tail):
        return "previous_period", None, None, _without(text, lead, after, tail)
    for word, month in MONTHS.items():
        if re.search(rf"\b{re.escape(word)}\b", tail):
            first, last = _absolute_month(month, today)
            return "custom", first, last, _without(text, lead, after, tail)
    year = YEAR.search(tail)
    if year:
        y = int(year.group())
        return "custom", date(y, 1, 1), date(y, 12, 31), _without(text, lead, after, tail)
    if not tail:
        return None, None, None, text
    # "compara con X" where X is not a recognised period: leave it to the model.
    return None, None, None, text


def _without(text: str, lead: re.Match[str], after: str, tail: str) -> str:
    """The phrase with the comparison removed; used only to read the period from the rest."""
    offset = after.find(tail) if tail else 0
    end = lead.end() + offset + len(tail)
    return (text[:lead.start()] + " " + text[end:]).strip()


def _preferred_months(
    period: str | None, from_: date | None, to: date | None,
    compare: str | None, compare_from: date | None, compare_to: date | None,
    ctx: ParseContext,
) -> tuple[str | None, date | None, date | None, str | None, date | None, date | None]:
    """Express «noviembre contra octubre» with the presets the report allows.

    A report may allow a custom period but only the preset comparisons (the usual shape). When the
    period is the previous calendar month and the comparison is the one before it, `last_month` +
    `previous_period` is exact and keeps the Parámetros selectors meaningful. If the report allows
    a custom comparison, keep it: it can express any two months. Other month pairs that need a
    custom comparison stay custom and the service refuses them with a message the reader can see.
    """
    if compare != "custom":
        return period, from_, to, compare, compare_from, compare_to
    if (not ctx.comparisons_allowed or "custom" in ctx.comparisons_allowed
            or "previous_period" not in ctx.comparisons_allowed
            or (ctx.periods_allowed and "last_month" not in ctx.periods_allowed)):
        return period, from_, to, compare, compare_from, compare_to
    previous_start, previous_end = _previous_month(ctx.today)
    if period == "last_month":
        compare_start, compare_end = _previous_month(previous_start)
        if compare_from == compare_start and compare_to == compare_end:
            return period, from_, to, "previous_period", None, None
        return period, from_, to, compare, compare_from, compare_to
    if period != "custom" or from_ != previous_start or to != previous_end:
        return period, from_, to, compare, compare_from, compare_to
    compare_start, compare_end = _previous_month(from_)
    if compare_from != compare_start or compare_to != compare_end:
        return period, from_, to, compare, compare_from, compare_to
    return "last_month", None, None, "previous_period", None, None


def _split_values(phrase: str) -> list[str]:
    # ASR often leaves polite/request words after the filter verb. Remove only words that are
    # unambiguously command glue; never maintain a closed list of actual warehouse values.
    parts = re.split(r"\s+(?:y|and|e)\s+|\s*,\s*", phrase)
    cleaned = []
    for part in parts:
        value = part.strip(" .;:¡!¿?\"'")
        value = re.sub(r"^(el|la|los|las|the)\s+", "", value)
        value = re.sub(r"^(por favor|please)\s+", "", value)
        value = re.sub(r"\s+(?:por favor|please)$", "", value)
        if value and value not in cleaned:
            cleaned.append(value)
    return cleaned


def _dimension_phrase(phrase: str, ctx: ParseContext) -> tuple[str | None, str]:
    """Split a filter phrase into a dimension id (when named) and the remaining value text."""
    folded = _fold(phrase)
    for prefix in ("por ", "con ", "de ", "en ", "by ", "with ", "for ", "solo ", "solamente ",
                   "unicamente ", "únicamente ", "only "):
        if folded.startswith(prefix):
            folded = folded[len(prefix):]
            break
    for article in ("el ", "la ", "los ", "las ", "the "):
        if folded.startswith(article):
            folded = folded[len(article):]
            break
    for dimension in sorted(ctx.dimensions, key=lambda item: -len(item.label)):
        variants = matcher.dimension_variants(dimension.label, dimension.id)
        if dimension.label_en:
            variants |= matcher.dimension_variants(dimension.label_en, dimension.id)
        for variant in variants:
            if folded == variant:
                return dimension.id, ""
            if folded.startswith(variant + " "):
                return dimension.id, folded[len(variant) + 1:]
    return None, folded


def _filter_phrase(action: str, text: str, ctx: ParseContext) -> tuple[list[dict], bool]:
    """Extract one or more dimension/value filters from the phrase after a filter verb.

    A clause may name a dimension or only a value. Once a dimension is named, following value
    clauses inherit it until another dimension appears: «marca reveex y calbos» is one dimension
    with two values, while «marca reveex y vendedor jesus» is two dimensions.
    """
    if action == "clear":
        return [], True
    if action == "unfilter":
        if UNFILTER.search(text):
            rest = text[UNFILTER.search(text).end():]
        else:
            rest = text
        rest = re.sub(r"\b(el|la|los|las|the)?\s*(filtro|filtros|filter|filters)\b", " ", rest)
    else:
        match = FILTER.search(text) or SOFT_FILTER.search(text)
        rest = text[match.end():] if match else text
    clauses = [part for part in re.split(r"\s+(?:y|and|e)\s+|\s*,\s*", rest) if part.strip()]
    if not clauses:
        return [], False
    out: list[dict] = []
    current: str | None = None
    for clause in clauses:
        dimension, values = _dimension_phrase(clause, ctx)
        if dimension:
            current = dimension
        cleaned = _split_values(values)
        if cleaned:
            if current:
                if out and out[-1]["dimension"] == current:
                    out[-1]["values"].extend(value for value in cleaned
                                             if value not in out[-1]["values"])
                else:
                    out.append({"dimension": current, "values": cleaned})
            else:
                out.extend({"dimension": "__value__", "values": [value]} for value in cleaned)
        elif dimension:
            out.append({"dimension": dimension, "values": []})
    return out, bool(out)


def _component_phrase(text: str, ctx: ParseContext) -> str | None:
    for component in sorted(ctx.components, key=lambda item: -len(item.title)):
        for title in (component.title, component.title_en):
            if title and _fold(title) in text:
                return component.id
    return None


def _dashboard_phrase(text: str, ctx: ParseContext) -> DashboardName | None:
    best: DashboardName | None = None
    best_length = 0
    for dashboard in ctx.dashboards:
        for title in (dashboard.title, dashboard.title_en):
            folded_title = _fold(title or "")
            if folded_title and folded_title in text and len(folded_title) > best_length:
                best, best_length = dashboard, len(folded_title)
    return best


def _current_is(dashboard: DashboardName | None, ctx: ParseContext) -> bool:
    if dashboard is None or ctx.report_id is None:
        return False
    return dashboard.report_id == ctx.report_id or dashboard.code == ctx.report_id


def _is_analytics_question(folded: str, ctx: ParseContext) -> bool:
    """Whether any clause asks for a computation/insight instead of a dashboard control.

    Explicit filters win: «filtra por producto Total» and «dame el vendedor Jesús» are filters.
    Only an analytics clause with no named dimension is refused. A mixed filter + analytics
    command is refused as a whole, because Feature 069 never applies half a command.
    """
    if not _ANALYTICS_PHRASES.search(folded):
        return False
    for clause in re.split(r"\s+(?:y|and|e)\s+", folded):
        if not _ANALYTICS_PHRASES.search(clause):
            continue
        if ((TABLE.search(clause) or MAXIMIZE.search(clause) or CLOSE.search(clause))
                and _component_phrase(clause, ctx) is not None):
            continue
        match = FILTER.search(clause) or SOFT_FILTER.search(clause)
        if match:
            dimension, _ = _dimension_phrase(clause[match.end():], ctx)
            if dimension:
                continue
        if OPEN.search(clause) and _dashboard_phrase(clause, ctx) is not None:
            continue
        return True
    return False


def _names_metric(folded: str, ctx: ParseContext) -> bool:
    for metric in ctx.metrics:
        for name in (metric.id, metric.label, metric.label_en):
            variant = matcher.fold(name or "")
            if variant and re.search(rf"\b{re.escape(variant)}\b", folded):
                return True
    return False


def parse(text: str, ctx: ParseContext) -> ParsedIntent | None:
    """Parse one transcript. `None` = not understood (the caller may try the model)."""
    if not text or not text.strip():
        return None
    folded = normalize.normalize(text)
    if not folded:
        return None

    if FORBIDDEN.search(folded):
        return ParsedIntent(action="refused", reason="forbidden")
    if QUESTION_START.match(folded):
        if _ANALYTICS_PHRASES.search(folded) or _names_metric(folded, ctx):
            return ParsedIntent(action="refused", reason="analytics_question")
        return ParsedIntent(action="refused", reason="forbidden")
    if _is_analytics_question(folded, ctx):
        return ParsedIntent(action="refused", reason="analytics_question")

    # The comparison phrase is removed before the period is read, so "comparado con el mes pasado"
    # is a comparison and not the period.
    compare, compare_from, compare_to, without_compare = _comparison(folded, ctx.today)
    period_text = without_compare
    period, from_, to, _ = _period(period_text, ctx.today)
    period, from_, to, compare, compare_from, compare_to = _preferred_months(
        period, from_, to, compare, compare_from, compare_to, ctx)

    action: str | None = None
    filters: list[dict] = []
    component: str | None = None

    if CLEAR.search(folded):
        action, filters = "clear", []
    elif UNFILTER.search(folded):
        action = "unfilter"
        filters, ok = _filter_phrase("unfilter", folded, ctx)
        if not ok:
            return None
    elif TABLE.search(folded):
        action = "table"
        component = _component_phrase(folded, ctx)
    elif MAXIMIZE.search(folded):
        action = "maximize"
        component = _component_phrase(folded, ctx)
    elif _standalone(NEXT, folded):
        action = "next"
    elif _standalone(PREVIOUS, folded):
        action = "previous"
    elif CLOSE.search(folded):
        action = "close"
    elif FILTER.search(folded) or (SOFT_FILTER.search(folded) and not (period or compare)):
        action = "filter"
        filters, ok = _filter_phrase("filter", folded, ctx)
        if not ok:
            return None
    else:
        dashboard = _dashboard_phrase(folded, ctx)
        if dashboard is not None and not _current_is(dashboard, ctx):
            action = "open"
        elif dashboard is not None and OPEN.search(folded):
            return ParsedIntent(action="refused", reason="already_open")
        elif period or compare:
            action = "set"

    if action is None:
        # "abre X" with no named dashboard: let the model fallback try the catalogue.
        return None

    dashboard = _dashboard_phrase(folded, ctx) if action in ("open", "set", "filter") else None
    if action == "open" and dashboard is None:
        return None
    intent = ParsedIntent(
        action=action, filters=filters, component=component,
        dashboard=dashboard.code if dashboard and action == "open" else None,
        period=period, from_=from_, to=to, compare=compare,
        compare_from=compare_from, compare_to=compare_to,
    )
    # A comparison phrase with no match means the parser did not understand it; do not pretend the
    # whole phrase was consumed.
    if COMPARE_LEAD.search(folded) and compare is None:
        return None
    return intent


def is_control_utterance(text: str, ctx: ParseContext) -> bool:
    """Whether a transcript is anchored in something the current dashboard actually offers.

    This is the guard that keeps the model fallback from turning arbitrary speech into a command.
    It deliberately does not demand a complete parse: the model may recover a different phrasing,
    but only when the transcript names a control verb, a period, a dashboard, a dimension or a
    component. Forbidden requests are never anchored.
    """
    folded = normalize.normalize(text)
    if not folded or FORBIDDEN.search(folded):
        return False
    if QUESTION_START.match(folded) or _is_analytics_question(folded, ctx):
        return False
    controls = (CLEAR, UNFILTER, FILTER, SOFT_FILTER, TABLE, MAXIMIZE, CLOSE, NEXT, PREVIOUS,
                OPEN, COMPARE_LEAD, NO_COMPARE)
    if any(pattern.search(folded) for pattern in controls):
        return True
    if YEAR.search(folded) or any(re.search(rf"\b{re.escape(word)}\b", folded)
                                  for word in MONTHS):
        return True
    for pattern, _preset in PERIODS:
        if pattern.search(folded):
            return True
    for dashboard in ctx.dashboards:
        if any(matcher.fold(title) and matcher.fold(title) in folded
               for title in (dashboard.title, dashboard.title_en) if title):
            return True
    for component in ctx.components:
        if any(matcher.fold(title) and matcher.fold(title) in folded
               for title in (component.title, component.title_en) if title):
            return True
    for dimension in ctx.dimensions:
        variants = matcher.dimension_variants(dimension.label, dimension.id)
        if dimension.label_en:
            variants |= matcher.dimension_variants(dimension.label_en, dimension.id)
        if any(re.search(rf"\b{re.escape(variant)}\b", folded) for variant in variants):
            return True
    return False


def custom_equivalent(preset: str, today: date) -> tuple[date, date] | None:
    """The explicit range for a preset an author did not allow (service converts to custom)."""
    return _custom_range_for(preset, today)
