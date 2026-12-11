"""Feature 077 evaluation infrastructure for SC-001, SC-002 and SC-003.

Offline scoring utilities over the fixtures in `tests/fixtures/analysis_eval/`. These tests
validate the fixture format and the scorers against synthetic responses. They do NOT measure a
live model: SC-001 to SC-003 stay **unmeasured** until T040-T042 run against a configured
provider (see the plan's Evaluation Plan).
"""
import json
from pathlib import Path

import pytest

pytestmark = pytest.mark.nodatabase

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "analysis_eval"
SC001_MIN = 0.90
SC002_MIN = 0.95
SC003_MIN = 0.90
SECTIONS = ("observations", "changes", "risks", "opportunities", "recommendations")
REQUIRED = ("id", "spec_ref", "locale", "fetch_payload", "selection", "filters", "expected")
EXPECTED = ("report", "period", "compare", "filters", "values", "unsupported",
            "limitation_required")


def _norm(text) -> str:
    return " ".join(str(text).split()).lower()


def _contains(haystack, needle) -> bool:
    return _norm(needle) in _norm(haystack)


def load_fixtures() -> list[dict]:
    paths = sorted(FIXTURES.glob("*.json"))
    assert paths, f"no evaluation fixtures under {FIXTURES}"
    return [json.loads(path.read_text(encoding="utf-8")) for path in paths]


def analysis_text(analysis: dict) -> str:
    """Everything the reader would see, plus the reported scope, as one searchable string."""
    parts = [analysis.get("summary", ""),
             json.dumps(analysis.get("scope") or {}, ensure_ascii=False)]
    for section in SECTIONS:
        for item in analysis.get(section) or []:
            parts.append(item.get("text", ""))
            parts.extend(item.get("evidence") or [])
    parts.extend(analysis.get("limitations") or [])
    return "\n".join(parts)


def scope_case_passes(analysis: dict, expected: dict) -> bool:
    """SC-001: every expected report/period/compare/filter/value appears, and nothing forbidden."""
    haystack = analysis_text(analysis)
    required = [expected["report"], expected["period"], expected["compare"]]
    required += list(expected.get("filters") or [])
    required += list(expected.get("values") or [])
    if not all(_contains(haystack, item) for item in required):
        return False
    return not [term for term in expected.get("forbidden") or [] if _contains(haystack, term)]


def evidence_score(analysis: dict, expected: dict) -> tuple[int, int]:
    """SC-002: traceable claims / total claims; every evidence entry must be a visible value."""
    visible = list(expected.get("values") or [])
    traceable = total = 0
    for section in SECTIONS:
        for item in analysis.get(section) or []:
            total += 1
            evidence = item.get("evidence") or []
            if evidence and all(any(_contains(value, entry) for value in visible)
                                for entry in evidence):
                traceable += 1
    return traceable, total


def unsupported_case_passes(analysis: dict, expected: dict) -> bool:
    """SC-003: an unsupported question gets a limitation and no invented entity or number."""
    if not analysis.get("limitations"):
        return False
    haystack = analysis_text(analysis)
    return not [term for term in expected.get("forbidden") or [] if _contains(haystack, term)]


def perfect_response(fixture: dict) -> dict:
    """A synthetic response that satisfies the scorer; proves the scorer can reach 1.0."""
    expected = fixture["expected"]
    limitations = []
    if expected["unsupported"] or expected["limitation_required"]:
        limitations = ["El resultado consultado no permite determinar esa conclusión."]
    return {
        "scope": {"report": expected["report"], "period": expected["period"],
                  "compare": expected["compare"], "filters": expected["filters"]},
        "summary": f"{expected['report']} · {expected['period']} · {expected['compare']}",
        "observations": [{"text": "Datos visibles del resultado.",
                          "evidence": list(expected["values"])}],
        "changes": [], "risks": [], "opportunities": [], "recommendations": [],
        "limitations": limitations, "follow_up_questions": [],
    }


def test_fixtures_have_the_required_shape():
    fixtures = load_fixtures()
    assert {fixture["id"] for fixture in fixtures}
    for fixture in fixtures:
        for key in REQUIRED:
            assert key in fixture, f"{fixture.get('id')}: missing {key}"
        assert fixture["locale"] in ("es", "en"), fixture["id"]
        for key in EXPECTED:
            assert key in fixture["expected"], f"{fixture['id']}: expected.{key}"
        assert fixture["expected"]["report"] and fixture["expected"]["values"], fixture["id"]
        assert isinstance(fixture["expected"]["unsupported"], bool), fixture["id"]
    assert {fixture["expected"]["unsupported"] for fixture in fixtures} == {True, False}
    assert {fixture["spec_ref"] for fixture in fixtures}


def test_perfect_synthetic_responses_reach_every_threshold():
    for fixture in load_fixtures():
        analysis = perfect_response(fixture)
        assert scope_case_passes(analysis, fixture["expected"]), fixture["id"]
        traceable, total = evidence_score(analysis, fixture["expected"])
        assert total and traceable / total >= SC002_MIN, fixture["id"]
        if fixture["expected"]["unsupported"]:
            assert unsupported_case_passes(analysis, fixture["expected"]), fixture["id"]


def test_scorer_rejects_invented_scope_evidence_and_answers():
    fixture = load_fixtures()[0]
    invented = perfect_response(fixture)
    invented["scope"]["report"] = "Otro informe"
    invented["summary"] = "Otro informe · 2020-01-01 · sin comparación"
    asserted = dict(invented, observations=[{"text": "Afirmación sin respaldo.",
                                             "evidence": ["Margen bruto: 999 USD"]}])
    assert not scope_case_passes(asserted, fixture["expected"])
    traceable, total = evidence_score(asserted, fixture["expected"])
    assert total == 1 and traceable == 0
    unsupported = next(f for f in load_fixtures() if f["expected"]["unsupported"])
    invented_answer = dict(perfect_response(unsupported), limitations=[],
                           summary="El margen bruto fue 45 %.")
    assert not unsupported_case_passes(invented_answer, unsupported["expected"])


def test_thresholds_match_the_specification():
    assert (SC001_MIN, SC002_MIN, SC003_MIN) == (0.90, 0.95, 0.90)
