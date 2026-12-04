"""The model fallback (feature 069): names only, strict JSON, validated by the server."""
import json

import pytest

from app.ai import AIReply
from app.voice import catalogue, model, parser, schema
from app.voice.provider import VoiceError

DEFINITION = {
    "id": "ventas-marca",
    "title": "Ventas por marca",
    "periods": {"allowed": ["mtd", "last_month", "custom"]},
    "compare": {"allowed": ["none", "previous_period", "custom"]},
    "dimensions": {"marca": {"label": "Marca"}, "producto": {"label": "Producto"}},
    "layout": {"web": {"components": [{"id": "c1", "type": "bar", "view": "marcas",
                                       "title": "Ventas por marca"}]}},
}


class Capture:
    def __init__(self, text):
        self.text = text
        self.prompts = []

    def complete(self, prompt, **kwargs):
        self.prompts.append(prompt)
        return AIReply(text=self.text, model="fake")


def build_catalogue():
    dashboards = [parser.DashboardName("ventas-marca", "Ventas por marca", "ventas-marca")]
    return catalogue.build(dashboards=dashboards, definition=DEFINITION, locale="es",
                           today="2026-12-03", timezone="America/Bogota")


def fake_provider(monkeypatch, text):
    capture = Capture(text)
    monkeypatch.setattr(model, "get_provider", lambda settings: capture)
    return capture


def test_the_catalogue_carries_names_only():
    body = json.dumps(build_catalogue(), ensure_ascii=False)
    assert "Ventas por marca" in body and "marca" in body
    for forbidden in ("REVEEX", "CALBOS", "243", "rows", "email"):
        assert forbidden not in body


def test_the_model_answer_is_just_a_candidate(monkeypatch):
    capture = fake_provider(monkeypatch, json.dumps({
        "classification": "dashboard_command",
        "intent": {"action": "filter",
                   "filters": [{"dimension": "marca", "values": ["reveex"]}]},
    }))
    from app.config import get_settings

    candidate = model.fallback("solo reveex", build_catalogue(), locale="es",
                               settings=get_settings())
    assert candidate["action"] == "filter"
    intent = schema.parse_document(candidate)
    assert intent.filters[0].values == ["reveex"]
    # The prompt carries the transcript and the names; never a warehouse value.
    assert "reveex" in capture.prompts[0]
    assert "REVEEX" not in capture.prompts[0]


def test_unsupported_is_not_an_intent(monkeypatch):
    fake_provider(monkeypatch, json.dumps({"classification": "unsupported"}))
    from app.config import get_settings

    assert model.fallback("hazme un café", build_catalogue(), locale="es",
                          settings=get_settings()) is None


def test_bad_json_is_a_provider_failure(monkeypatch):
    fake_provider(monkeypatch, "not json at all")
    from app.config import get_settings

    with pytest.raises(VoiceError):
        model.fallback("hazme un café", build_catalogue(), locale="es",
                       settings=get_settings())


@pytest.mark.parametrize("document", [
    {"action": "download", "dashboard": "ventas-marca"},
    {"action": "set", "period": "mtd", "download": True},
    {"action": "filter", "filters": [{"dimension": "marca", "values": []}], "extra": 1},
])
def test_an_invalid_model_answer_is_rejected(document):
    with pytest.raises(schema.IntentError):
        schema.parse_document(document)


def test_a_direct_intent_without_classification_is_rejected(monkeypatch):
    fake_provider(monkeypatch, json.dumps({
        "action": "filter", "filters": [{"dimension": "marca", "values": ["reveex"]}],
    }))
    from app.config import get_settings

    with pytest.raises(VoiceError):
        model.fallback("solo reveex", build_catalogue(), locale="es",
                       settings=get_settings())


def test_the_prompt_names_the_two_classes_and_forbids_irrelevant_actions(monkeypatch):
    capture = fake_provider(monkeypatch, json.dumps({"classification": "unsupported"}))
    from app.config import get_settings

    model.fallback("cocina un bistec", build_catalogue(), locale="es",
                   settings=get_settings())
    assert "dashboard_command" in model.SYSTEM and "unsupported" in model.SYSTEM
    assert "cocina" in model.SYSTEM and "correo" in model.SYSTEM
    assert "cocina un bistec" in capture.prompts[0]
