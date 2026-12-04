"""The one-sentence spoken reply (feature 069): template, words, no model."""
import pytest
from pydantic import ValidationError

from app.voice.reply import ReplyFacts


def facts(**overrides) -> ReplyFacts:
    data = {"metric": "Ventas netas", "value": 243_700, "previous": 164_600,
            "change_pct": 48.1, "format": "currency", "currency": "USD",
            "period": "diciembre", "compare": "previous_period", "locale": "es"}
    data.update(overrides)
    return ReplyFacts(**data)


def test_one_sentence_with_the_aggregates_the_reader_sees():
    sentence = facts().display()
    assert sentence == "Ventas netas de diciembre: 243.700 USD, 48,1 % más que el período anterior."
    assert sentence.count(".") >= 1 and sentence.endswith(".")


def test_the_spoken_form_spells_the_numbers_in_words():
    sentence = facts().spoken()
    assert "doscientos cuarenta y tres mil setecientos dólares" in sentence
    assert "cuarenta y ocho por ciento" in sentence
    assert "243" not in sentence


def test_a_negative_change_says_less():
    sentence = facts(change_pct=-12.5, locale="en", metric="Net sales").spoken()
    assert "twelve percent less than the previous period" in sentence


def test_no_comparison_keeps_one_clause():
    assert facts(compare="", change_pct=None).display() == (
        "Ventas netas de diciembre: 243.700 USD.")


def test_english_template():
    assert facts(locale="en", period="december").display().startswith(
        "Ventas netas for december: 243,700 USD")


def test_no_value_still_says_what_it_can():
    assert "Ventas netas" in facts(value=None).display()


def test_closed_facts_reject_free_text_and_unknown_fields():
    with pytest.raises(ValidationError):
        ReplyFacts(metric="x", locale="fr")
    with pytest.raises(ValidationError):
        ReplyFacts(metric="x", extra="a whole row")
    with pytest.raises(ValidationError):
        ReplyFacts(metric="", locale="es")


def test_words_for_thousands_and_millions():
    assert "mil" in facts(value=1000).spoken()
    assert "millones" in facts(value=2_500_000).spoken()
    assert "two million" in facts(value=2_500_000, locale="en").spoken()
