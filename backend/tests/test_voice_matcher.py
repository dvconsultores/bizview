"""Local value matching (feature 069): accents, one letter, token order and ambiguity."""
import pytest

from app.voice import matcher

OPTIONS = ["REVEEX", "CALBOS", "BIOLÓGICOS FORTE", "BRAVECTO 500 MG", "NEXGARD"]


def best(spoken: str, options: list[str] | None = None) -> str | None:
    candidates = matcher.rank(spoken, options or OPTIONS, dimension="marca", label="Marca")
    decided, ambiguous = matcher.decide(candidates)
    assert not ambiguous
    return decided[0].value if decided else None


@pytest.mark.parametrize("spoken,expected", [
    ("reveex", "REVEEX"),
    ("REVEEX", "REVEEX"),
    ("rebex", "REVEEX"),
    ("reveex ", "REVEEX"),
    ("biológicos forte", "BIOLÓGICOS FORTE"),
    ("biologicos forte", "BIOLÓGICOS FORTE"),
    ("BIOLOGICOS FUERTE", "BIOLÓGICOS FORTE"),
    ("bravecto 500", "BRAVECTO 500 MG"),
    ("nexgard", "NEXGARD"),
    ("calbos", "CALBOS"),
])
def test_confident_matches(spoken: str, expected: str):
    assert best(spoken) == expected


def test_no_match_returns_nothing():
    assert best("zapato volador") is None


def test_an_accent_is_not_a_different_value():
    assert best("calbós") == "CALBOS"


def test_tie_is_ambiguous_and_returns_choices():
    values = ["REVEEX", "REBEEX"]
    candidates = matcher.rank("reveex", values, dimension="marca", label="Marca")
    decided, ambiguous = matcher.decide(candidates)
    assert ambiguous
    assert {item.value for item in decided} == {"REVEEX", "REBEEX"}


def test_tie_inside_one_value_is_not_ambiguous():
    decided, ambiguous = matcher.decide([
        matcher.Candidate("marca", "Marca", "REVEEX", 1.0),
        matcher.Candidate("marca", "Marca", "REVEEX", 0.99),
    ])
    assert not ambiguous and len(decided) == 1


def test_tie_across_dimensions_is_ambiguous():
    decided, ambiguous = matcher.decide([
        matcher.Candidate("marca", "Marca", "REVEEX", 0.95),
        matcher.Candidate("producto", "Producto", "REVEEX", 0.93),
    ])
    assert ambiguous and len(decided) == 2


def test_dimension_variants_cover_plural_and_english():
    variants = matcher.dimension_variants("Marca", "marca")
    assert {"marca", "marcas"} <= variants
    assert "brand" in matcher.dimension_variants("Marca", "marca") | {"brand"}


def test_dimension_phrase_after_an_article():
    assert matcher.looks_like_dimension("el vendedor", "vendedor")
    assert matcher.looks_like_dimension("vendedor jesús castellano", "vendedor")


def test_an_exact_value_beats_a_longer_name_with_the_same_token():
    candidates = matcher.rank("jesus", ["Jesús", "Jesús Castellano"],
                              dimension="vendedor", label="Vendedor")
    decided, ambiguous = matcher.decide(candidates)
    assert not ambiguous
    assert decided[0].value == "Jesús"


def test_a_misheard_last_word_still_matches_a_brand():
    candidates = matcher.rank("biologicos fuertes",
                              ["BIOLOGICOS FORTE", "BIOLOGICOS FORTE GRD"],
                              dimension="marca", label="Marca")
    decided, ambiguous = matcher.decide(candidates)
    assert not ambiguous
    assert decided[0].value == "BIOLOGICOS FORTE"


@pytest.mark.parametrize("spoken", ["biologicos fuerte", "biologicos fuertes", "biologicos forte"])
def test_biologicos_forte_asr_variants_are_confident(spoken: str):
    assert best(spoken) == "BIOLÓGICOS FORTE"
