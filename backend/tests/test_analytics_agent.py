"""Entity and period resolution for the dashboard agent (feature 076 follow-up)."""
from datetime import date
from types import SimpleNamespace

from app.analytics import model, service, timeframe
from app.engine import report as engine


def _context():
    return SimpleNamespace(definition={
        "metrics": {"ventas": {"label": "Ventas netas"}},
        "dimensions": {"cliente": {"label": "Cliente"},
                       "vendedor": {"label": "Vendedor"}},
    })


def test_the_longer_entity_name_wins_over_its_prefix(monkeypatch):
    values = {"cliente": ["Jesús", "Jesús Castellano", "María Pérez"]}
    monkeypatch.setattr(engine, "filter_options",
                        lambda ctx, dim, *args, **kwargs: (values.get(dim, []), False))
    named, choices = service._named_filter(
        "dime las ventas de jesús castellano de febrero 2026", _context(), None, "UTC")
    assert named == {"dimension": "cliente", "value": "Jesús Castellano"}
    assert choices == []


def test_a_named_value_needs_a_filter_cue_when_it_is_one_word(monkeypatch):
    values = {"vendedor": ["Carlos"]}
    monkeypatch.setattr(engine, "filter_options",
                        lambda ctx, dim, *args, **kwargs: (values.get(dim, []), False))
    named, _ = service._named_filter("ventas de carlos", _context(), None, "UTC")
    assert named == {"dimension": "vendedor", "value": "Carlos"}
    named, _ = service._named_filter("total de ventas", _context(), None, "UTC")
    assert named is None


def test_explicit_month_and_year_are_a_calendar_range():
    window = timeframe.explicit("ventas de febrero 2026", date(2026, 12, 6))
    assert window is not None
    assert (window.start, window.end) == (date(2026, 2, 1), date(2026, 2, 28))


def test_the_planner_prompt_carries_the_agent_policy():
    assert "dashboard analytics agent" in model.SYSTEM
    assert "analytics_question" in model.SYSTEM


def test_the_runtime_policy_is_the_documented_prompt():
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    assert (root / "docs/deepseek-dashboard-analytics-instructions.md").read_text(
        encoding="utf-8") == (root / "backend/app/analytics/prompts/agent.md").read_text(
        encoding="utf-8")
