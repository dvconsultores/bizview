"""Match a spoken filter value to a warehouse value without sending it anywhere (feature 069).

The dashboard's filter options are already the distinct values the engine computed for the report's
optimized model; this module compares the transcript against them. It is deliberately pure: the
service does the (access-scoped) I/O and this decides.

Scoring: exact folded match > token containment > sequence + phonetic similarity. A score at or
above `CONFIDENT` is applied; candidates within `TIE` of the best become choices, so an ambiguous
name never applies silently.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from difflib import SequenceMatcher

CONFIDENT = 0.82
TIE = 0.15
_SPACE = re.compile(r"[^a-z0-9ñ ]+")
_MULTI = re.compile(r"\s+")


def fold(text: str) -> str:
    """Accent- and case-insensitive form used for every comparison."""
    decomposed = unicodedata.normalize("NFKD", text or "")
    without = "".join(char for char in decomposed if not unicodedata.combining(char))
    cleaned = _SPACE.sub(" ", without.lower().replace("_", " ").replace("-", " "))
    return _MULTI.sub(" ", cleaned).strip()


def tokens(text: str) -> list[str]:
    return [token for token in fold(text).split(" ") if token]


def phonetic(text: str) -> str:
    """A coarse Spanish/English key: b/v, c/s/z, ll/y, silent h, qu/k, x/ks, doubled letters."""
    word = fold(text).replace(" ", "")
    for old, new in (("qu", "k"), ("ll", "y"), ("gue", "ge"), ("gui", "gi"), ("ch", "x")):
        word = word.replace(old, new)
    out: list[str] = []
    for index, char in enumerate(word):
        if char == "h":
            continue
        if char == "v":
            char = "b"
        elif char == "z":
            char = "s"
        elif char == "c":
            nxt = word[index + 1] if index + 1 < len(word) else ""
            char = "s" if nxt in "eiy" else "k"
        elif char == "x":
            char = "ks"
        elif char == "y":
            char = "y"
        if out and out[-1] == char:
            continue
        out.append(char)
    return "".join(out)


def _contains(spoken: str, option: str) -> bool:
    spoken_tokens, option_tokens = tokens(spoken), tokens(option)
    if not spoken_tokens or len(spoken_tokens) > len(option_tokens):
        return False
    remaining = list(option_tokens)
    for token in spoken_tokens:
        for index, candidate in enumerate(remaining):
            if candidate == token:
                remaining.pop(index)
                break
        else:
            return False
    return True


def score(spoken: str, option: str) -> float:
    a, b = fold(spoken), fold(option)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if a in b.split() or b in a.split():
        return 0.92
    if _contains(a, b):
        return 0.95
    ratio = SequenceMatcher(None, a, b).ratio()
    # Match multi-word names when ASR changes one token ("fuerte(s)" → "forte"). Require the
    # same number of words and at least half exact tokens so unrelated values do not become hits.
    ta, tb = tokens(a), tokens(b)
    if len(ta) == len(tb) and len(ta) > 1:
        token_scores = [SequenceMatcher(None, left, right).ratio()
                        for left, right in zip(ta, tb, strict=True)]
        exact_tokens = sum(left == right for left, right in zip(ta, tb, strict=True))
        if exact_tokens >= len(ta) / 2 and min(token_scores) >= 0.60:
            return min(0.89, 0.78 + 0.08 * (sum(token_scores) / len(token_scores)))
    # One word right and one word slightly wrong ("biológicos fuerte" → "BIOLÓGICOS FORTE"): a
    # spoken command should not fail because a product's last word was misheard by one letter.
    ta, tb = tokens(a), tokens(b)
    if ta and len(ta) == len(tb):
        exact = sum(1 for left, right in zip(ta, tb, strict=True) if left == right)
        if exact and exact / len(ta) >= 0.5:
            rest = [SequenceMatcher(None, left, right).ratio()
                    for left, right in zip(ta, tb, strict=True) if left != right]
            if rest and sum(rest) / len(rest) >= 0.65:
                return 0.86
    if min(len(a), len(b)) >= 3 and phonetic(a) == phonetic(b):
        # "rebex" heard for "REVEEX": the words sound the same even though two letters differ.
        return max(0.88, 0.6 * ratio + 0.4)
    prefix = 0.05 if a[:3] == b[:3] else 0.0
    return min(1.0, 0.75 * ratio + prefix + 0.08 * _token_overlap(a, b))


def _token_overlap(a: str, b: str) -> float:
    left, right = set(tokens(a)), set(tokens(b))
    if not left or not right:
        return 0.0
    return len(left & right) / max(len(left), len(right))


@dataclass(frozen=True)
class Candidate:
    dimension: str
    label: str
    value: str
    score: float

    def to_json(self) -> dict:
        return {"dimension": self.dimension, "label": self.label, "value": self.value}


def rank(spoken: str, options: list[str], *, dimension: str, label: str) -> list[Candidate]:
    scored = [Candidate(dimension, label, value, score(spoken, value)) for value in options]
    return sorted(scored, key=lambda item: (-item.score, fold(item.value)))


def decide(candidates: list[Candidate]) -> tuple[list[Candidate], bool]:
    """The confident best, or the tie set. Second value is True when ambiguous."""
    if not candidates:
        return [], False
    # "Jesús" is an exact match for "jesus" and only a token match for "Jesús Castellano";
    # prefer the exact value instead of asking «¿Cuál?» for a suffix that happens to be another
    # person. The same exact value in two dimensions is still a real ambiguity.
    exact = [item for item in candidates if item.score >= 1.0]
    if exact and len({(item.dimension, fold(item.value)) for item in exact}) == 1:
        # The warehouse may store the same name with different casing ("JESUS CASTELLANO" and
        # "Jesús Castellano"); that is one value to a reader, not a real ambiguity.
        return [exact[0]], False
    if len({(item.dimension, item.value) for item in exact}) == 1:
        # Only prefer the exact value over a *longer name that starts with it* ("Jesús" vs
        # "Jesús Castellano"); a near-homophone ("REVEEX" vs "REBEEX") must still ask.
        base = fold(exact[0].value)
        rest = [item for item in candidates
                if item.value != exact[0].value and item.score >= CONFIDENT]
        if all(fold(item.value).startswith(base + " ") for item in rest):
            return [exact[0]], False
    best = candidates[0]
    if best.score < CONFIDENT:
        return [], False
    tied = [item for item in candidates
            if best.score - item.score <= TIE and item.score >= CONFIDENT]
    # A tie inside one dimension with the same value twice cannot happen (options are unique);
    # a tie across dimensions is real ambiguity even when the value reads the same.
    pairs = {(item.dimension, item.value) for item in tied}
    if len(pairs) <= 1:
        return [best], False
    return tied[:5], True


def dimension_variants(label: str, dimension: str) -> set[str]:
    """How a person may name a dimension: its label, id, plural and English label."""
    out = set()
    for raw in (label, dimension):
        base = fold(raw)
        if not base:
            continue
        out.add(base)
        out.add(base + "s")
        if base.endswith("z"):
            out.add(base[:-1] + "ces")
        elif base.endswith(("s", "x")):
            out.add(base + "es")
    return out


def looks_like_dimension(text: str, variant: str) -> bool:
    """Whether `text` starts with (or is) a dimension name, allowing a leading article."""
    folded = fold(text)
    for article in ("el ", "la ", "los ", "las ", "the "):
        if folded.startswith(article):
            folded = folded[len(article):]
            break
    return folded == variant or folded.startswith(variant + " ")
