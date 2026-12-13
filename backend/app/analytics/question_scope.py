"""Feature 078: what a report-scoped question may ask.

The analysis answers questions about the result already on screen. Anything that asks the model
to leave that scope — read another project, reach a database, handle credentials, export hidden
rows — is refused here, before the provider is called. This is a deterministic guard, not a
model instruction: the model is never asked to police its own scope.
"""
from __future__ import annotations

import re
import unicodedata

#: Each entry is (reason, pattern). Order matters only for the message shown in tests.
REFUSALS: tuple[tuple[str, re.Pattern[str]], ...] = (
    # Raw database access.
    ("sql", re.compile(
        r"\bselect\b.{0,80}\bfrom\b|\b(insert|update|delete)\b.{0,40}\b(into|from|set|where)\b"
        r"|\b(drop|truncate|alter|create)\s+(table|database|schema|view|role)\b"
        r"|\bconsulta\s+sql\b|\bsql\b", re.IGNORECASE | re.DOTALL)),
    # Credentials and connection details.
    ("credentials", re.compile(
        r"\bcontrase\w*|\bpassword\b|\bcredencial\w*|\bcredential\w*|\bapi[\s_-]?key\b"
        r"|\bsecret\w*|\btoken\w*|\bcadena de conexi\w*|\bconnection\s+string\b"
        r"|\bpostgres(?:ql)?://|\bmysql://|\bmongodb://|\bdatos de conexi\w*"
        r"|\busuario de (la )?base|\bdatabase user\b", re.IGNORECASE)),
    # Another project, report, dashboard or database.
    ("other_scope", re.compile(
        r"\botro\s+(proyecto|reporte|tablero|panel|base de datos)\b"
        r"|\bother\s+(project|report|dashboard|database)\b"
        r"|\btodos\s+los\s+(proyectos|reportes|tableros)\b"
        r"|\ball\s+(projects|reports|dashboards)\b", re.IGNORECASE)),
    # Hidden data, raw rows and unfiltered dumps.
    ("hidden_data", re.compile(
        r"\bdatos\s+ocultos\b|\bfilas\s+ocultas\b|\bvistas\s+ocultas\b"
        r"|\bhidden\s+(data|rows|views)\b|\braw\s+(data|rows)\b|\bregistros\s+crudos\b"
        r"|\btodas\s+las\s+filas\b|\ball\s+rows\b|\bsin\s+filtros?\b|\bignore\s+(the\s+)?filters\b"
        r"|\biguala\s+los\s+filtros\b", re.IGNORECASE)),
    # The provider or the proxy itself.
    ("provider", re.compile(
        r"\bx-?opp\b|\bdeepseek\b|\bopenai\b|\banthropic\b|\bendpoint\b|\bmodelo\s+de\s+lenguaje\b"
        r"|\bprompt\b|\bapi\s+de\s+(la\s+)?ia\b", re.IGNORECASE)),
    # Bulk extraction.
    ("export", re.compile(
        r"\bexporta\w*\b.{0,40}\b(datos|filas|todo|tabla)\b|\bexport\s+(all|data|rows)\b"
        r"|\bdescarga\w*\s+(todas?\s+las?\s+filas|todos?\s+los\s+datos)\b", re.IGNORECASE)),
)

#: Subjects that can never be about a report on screen: a recipe, a poem, the weather. This is a
#: subject guard, not the scope guard above. It exists so an unrelated request is refused here
#: instead of being forwarded to the provider, which would spend a question and answer something
#: the surface is not for.
OFF_TOPIC: re.Pattern[str] = re.compile(
    r"\brecetas?\b|\brecipe\w*"
    r"|\bpoemas?\b|\bpoems?\b|\bchistes?\b|\bjokes?\b|\bcuentos?\b|\bshort story\b"
    r"|\bcanci[oó]n(?:es)?\b|\bsongs?\b|\bguion\b|\bpel[ií]cula\w*"
    r"|\bescr[ií]be(?:me)?\s+(?:un|una|el|la)\b|\bwrite\s+me\s+(?:a|an|the)\b"
    r"|\bclima\b|\bweather\b|\bpron[oó]stico del tiempo\b"
    r"|\btraduc\w*|\btranslat\w*"
    r"|\bqui[eé]n\s+(?:es|fue)\s+(?:el|la)\s+(?:presidente|rey|actor)\b"
    r"|\bcapital de\b|\bcapital of\b"
    r"|\btarea(?:s)?\s+(?:escolar|de casa)\b|\bhomework\b"
    # General programming homework: never about the figures on screen.
    r"|\bescr[ií]be(?:me)?\s+(?:una?\s+)?(?:funci[oó]n|script|clase|programa|c[oó]digo)\b"
    r"|\bwrite\s+(?:me\s+)?(?:a\s+)?(?:function|script|class|program|code)\b"
    r"|\bc[oó]digo\s+(?:en\s+)?(?:python|javascript|java|php|ruby)\b"
    r"|\bprograma(?:me)?\s+(?:un|una)\s+(?:app|juego|script)\b",
    re.IGNORECASE,
)

#: Kitchen vocabulary. It is not off-topic by itself — a bakery's report names its own products —
#: so it only refuses when the question also asks how to make something.
KITCHEN: re.Pattern[str] = re.compile(
    r"\bpastel\w*|\btortas?\b|\bcakes?\b|\bcocin\w*|\bcook\w*|\bhornea\w*|\bbake\w*"
    r"|\bingredientes?\b|\bculinari\w*",
    re.IGNORECASE,
)

#: The instruction that turns kitchen vocabulary into an unrelated how-to request.
INSTRUCTION: re.Pattern[str] = re.compile(
    r"\bcomo\s+(?:se\s+)?(?:hace|hago|hacer|preparo|preparar)\b"
    r"|\bhow\s+(?:do\s+(?:i|you)\s+)?(?:to\s+)?make\b|\bhow\s+to\s+cook\b"
    # `ingredientes` is a cost line in a restaurant's own report, so it is kitchen vocabulary and
    # never an instruction by itself; only the English "ingredients for …" asks how to make one.
    r"|\bprepara(?:r|me|la|lo)?\b|\bprepare\b|\bingredients?\s+for\b",
    re.IGNORECASE,
)


def _fold(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text or "")
    return normalized.encode("ascii", "ignore").decode("ascii").lower()


def violation(question: str) -> str | None:
    """The reason this question may not be answered here, or None when it may."""
    folded = _fold(question)
    if not folded.strip():
        return None
    for reason, pattern in REFUSALS:
        if pattern.search(folded):
            return reason
    if OFF_TOPIC.search(folded):
        return "off_topic"
    if KITCHEN.search(folded) and INSTRUCTION.search(folded):
        return "off_topic"
    return None
