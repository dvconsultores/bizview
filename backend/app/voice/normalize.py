"""Transcript normalization for voice commands (feature 069).

The ASR provider returns free text; the deterministic parser expects folded, punctuation-free
text with a few command-word variants. Normalization is deliberately conservative: it folds
accents, removes only known command glue and repairs only a fixed set of command verbs. It must
never rewrite a possible warehouse value, because filter values are matched later against the
report's own options.
"""
from __future__ import annotations

import re

from app.voice import matcher

#: Leading greetings and politeness that never change the command's meaning.
_LEAD_FILLER = re.compile(
    r"^(?:(?:por favor|please|hola|buenas|buenos dias|buenas tardes|buenas noches|oye|oiga|"
    r"ok|okay|bueno|entonces|pues)[,\s]+)+"
)
_ANY_PLEASE = re.compile(r"\b(?:por favor|please)\b")
#: A request wrapper around the actual command ("necesito que me muestres...").
_REQUEST_WRAPPER = re.compile(
    r"^\s*(?:(?:necesito|quiero|quisiera|me gustaria|podrias|puedes|ayudame a|seria posible)"
    r"\s+(?:que\s+)?(?:me\s+)?(?:ver\s+)?)+"
)
_LEAD_CONJUNCTION = re.compile(r"^\s*(?:y|and|e)\s+")
#: Only command verbs are repaired. Warehouse values are parsed later by the local matcher.
_COMMAND_REPAIRS = (
    (re.compile(r"\b(?:genera|generar|generame|generá|generáme)\b"), "genera"),
    (re.compile(r"\b(?:mostrame|mostrá|mostrar|ensename|enséñame|muestres|muestre)\b"),
     "muestra"),
    (re.compile(r"\b(?:filtrame|filtra me|filtrame por)\b"), "filtra"),
    (re.compile(r"\b(?:ponme|ponerme|ponme el|ponme la)\b"), "pon"),
    (re.compile(r"\b(?:damelo|dámelo|dame el|dame la)\b"), "dame"),
    (re.compile(r"\b(?:quitame|quítame)\b"), "quita"),
    (re.compile(r"\b(?:compará|comparame|compárame|comparar)\b"), "compara"),
    (re.compile(r"\b(?:únicamente|unicamente)\b"), "solo"),
)
_MULTI = re.compile(r"\s+")


def normalize(text: str) -> str:
    """Return the parser's folded form of one transcript, keeping meaningful value words."""
    # The folder removes punctuation; turn list separators into the conjunction the filter
    # parser understands before folding so "reveex, calbos" stays two values.
    text = re.sub(r"[,;]", " y ", text or "")
    folded = matcher.fold(text)
    if not folded:
        return ""
    folded = _ANY_PLEASE.sub(" ", folded).strip()
    folded = _LEAD_FILLER.sub("", folded)
    folded = _LEAD_CONJUNCTION.sub("", folded)
    folded = _REQUEST_WRAPPER.sub("", folded)
    folded = _LEAD_CONJUNCTION.sub("", folded)
    for pattern, replacement in _COMMAND_REPAIRS:
        folded = pattern.sub(replacement, folded)
    return _MULTI.sub(" ", folded).strip()

