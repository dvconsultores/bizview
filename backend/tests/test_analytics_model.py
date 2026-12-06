"""Analytics model fallback receives names only (feature 076)."""
import json
from types import SimpleNamespace

import pytest

from app.ai import AIReply
from app.analytics import catalogue, model
from app.analytics.schema import AnalyticsError

DEFINITION = {
    "id": "ventas", "title": "Ventas", "title_en": "Sales",
    "metrics": {"ventas": {"label": "Ventas netas", "label_en": "Net sales",
                           "format": "currency", "better": "higher"}},
    "dimensions": {"producto": {"label": "Producto", "label_en": "Product"}},
}
CATALOGUE = catalogue.build(DEFINITION, locale="es", today="2026-12-05",
                            timezone="America/Bogota")


class Capture:
    def __init__(self, text):
        self.text = text
        self.prompts = []

    def complete(self, prompt, **kwargs):
        self.prompts.append(prompt)
        return AIReply(text=self.text, model="fake")


def test_the_prompt_carries_names_and_question_but_no_figures(monkeypatch):
    capture = Capture(json.dumps({"classification": "unsupported"}))
    monkeypatch.setattr(model, "get_provider", lambda settings: capture)
    model.fallback("¿Cuánto vendimos?", CATALOGUE, locale="es",
                   settings=SimpleNamespace())
    prompt = capture.prompts[0]
    assert "Ventas netas" in prompt
    assert "Producto" in prompt
    assert "¿Cuánto vendimos?" in prompt
    for forbidden in ("243700", "REVEEX", "root@example.com", "secret", "row"):
        assert forbidden not in prompt


def test_a_candidate_is_closed_and_validated(monkeypatch):
    capture = Capture(json.dumps({"classification": "analytics_question",
                                  "query": {"kind": "total", "metric": "ventas"}}))
    monkeypatch.setattr(model, "get_provider", lambda settings: capture)
    query = model.fallback("total", CATALOGUE, locale="es", settings=SimpleNamespace())
    assert query is not None and query.kind == "total"


def test_extra_model_fields_are_rejected(monkeypatch):
    capture = Capture(json.dumps({"classification": "analytics_question",
                                  "query": {"kind": "total", "metric": "ventas",
                                            "sql": "select * from users"}}))
    monkeypatch.setattr(model, "get_provider", lambda settings: capture)
    with pytest.raises(AnalyticsError):
        model.fallback("total", CATALOGUE, locale="es", settings=SimpleNamespace())
