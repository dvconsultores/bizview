"""Closed analytics-question documents (feature 076).

The deterministic parser and the model fallback only produce a *candidate*. This module is the
closed shape; the service revalidates every id and scope against the access-checked report.
"""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

KINDS = ("total", "average", "ranking", "comparison", "trend", "summary", "recommendation")
DIRECTIONS = ("top", "bottom")
PERIODS = ("today", "yesterday", "last_7_days", "mtd", "last_month", "qtd", "ytd",
           "last_12_months", "custom")
COMPARISONS = ("none", "previous_period", "previous_year", "same_period_previous_year",
               "custom")
STATUSES = ("answered", "clarification", "refused", "error")
ENGINES = ("parser", "model", "none")
MAX_FILTERS = 8
MAX_VALUES = 50
MAX_CUSTOM_DAYS = 3 * 366
MAX_RANKING = 10


class AnalyticsError(ValueError):
    """A candidate document is invalid; `reason` is a stable machine code."""

    def __init__(self, reason: str, detail: str | None = None) -> None:
        self.reason = reason
        self.detail = detail
        super().__init__(reason)


class AnalyticsFilter(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dimension: str = Field(min_length=1, max_length=64)
    values: list[str] = Field(default_factory=list, max_length=MAX_VALUES)

    @model_validator(mode="after")
    def _values(self):
        for value in self.values:
            if not isinstance(value, str) or len(value) > 200:
                raise ValueError("filter value too long")
        return self


class AnalyticsQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    kind: Literal["total", "average", "ranking", "comparison", "trend", "summary",
                  "recommendation"]
    metric: str | None = Field(default=None, max_length=64)
    dimension: str | None = Field(default=None, max_length=64)
    direction: Literal["top", "bottom"] = "top"
    limit: int = Field(default=5, ge=1, le=MAX_RANKING)
    period: str | None = None
    from_: date | None = Field(default=None, alias="from")
    to: date | None = None
    compare: str | None = None
    compare_from: date | None = None
    compare_to: date | None = None
    filters: list[AnalyticsFilter] = Field(default_factory=list, max_length=MAX_FILTERS)

    @model_validator(mode="after")
    def _combinations(self):
        if self.kind not in KINDS:
            raise ValueError("unknown kind")
        if self.kind != "summary" and not self.metric:
            raise ValueError("metric required")
        if self.kind == "ranking" and not self.dimension:
            raise ValueError("ranking needs dimension")
        if self.kind not in ("ranking", "average", "recommendation") and self.dimension:
            raise ValueError("dimension not allowed")
        if self.period is not None and self.period not in PERIODS:
            raise ValueError("unknown period")
        if self.compare is not None and self.compare not in COMPARISONS:
            raise ValueError("unknown comparison")
        if self.period != "custom" and (self.from_ is not None or self.to is not None):
            raise ValueError("dates need custom period")
        if self.period == "custom" and (self.from_ is None or self.to is None):
            raise ValueError("custom period needs from/to")
        if self.from_ and self.to:
            if self.from_ > self.to:
                raise ValueError("from after to")
            if (self.to - self.from_).days + 1 > MAX_CUSTOM_DAYS:
                raise ValueError("custom period too long")
        if self.compare != "custom" and (self.compare_from is not None
                                         or self.compare_to is not None):
            raise ValueError("comparison dates need custom comparison")
        if self.compare == "custom" and (self.compare_from is None or self.compare_to is None):
            raise ValueError("custom comparison needs both dates")
        if self.compare_from and self.compare_to and self.compare_from > self.compare_to:
            raise ValueError("comparison from after to")
        return self

    def to_document(self) -> dict:
        return self.model_dump(by_alias=True, exclude_none=True)


class AnalyticsSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    period: str | None = None
    from_: date | None = Field(default=None, alias="from")
    to: date | None = None
    compare: str | None = None
    compare_from: date | None = None
    compare_to: date | None = None
    filters: dict[str, list[str]] = Field(default_factory=dict)

    def pairs(self) -> list[tuple[str, str]]:
        out: list[tuple[str, str]] = []
        if self.period:
            out.append(("period", self.period))
        if self.from_:
            out.append(("from", self.from_.isoformat()))
        if self.to:
            out.append(("to", self.to.isoformat()))
        if self.compare:
            out.append(("compare", self.compare))
        if self.compare_from:
            out.append(("compare_from", self.compare_from.isoformat()))
        if self.compare_to:
            out.append(("compare_to", self.compare_to.isoformat()))
        for dim, values in self.filters.items():
            for value in values:
                out.append((f"filter.{dim}", value))
        return out


class AnalyticsAskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=2000)
    report_id: str = Field(min_length=1, max_length=120)
    selection: AnalyticsSelection = Field(default_factory=AnalyticsSelection)
    previous_scope: dict | None = None
    previous_query: dict | None = None
    choice_id: str | None = Field(default=None, max_length=120)
    locale: Literal["es", "en"] = "es"


class AnalyticsSettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool | None = None
    spoken_replies: bool | None = None
    monthly_questions: int | None = Field(default=None, ge=1, le=100000)
    store_questions: bool | None = None
    retention_days: int | None = Field(default=None, ge=1, le=365)


class AnalyticsAccessIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool | None = None
    questions_limit: int | None = Field(default=None, ge=1, le=100000)


def parse_query(document: object) -> AnalyticsQuery:
    """Validate a model/parser candidate; never accept extra keys."""
    try:
        return AnalyticsQuery.model_validate(document)
    except ValueError as exc:
        raise AnalyticsError("invalid_query", str(exc)) from None


# --- Feature 077: result-based AI analysis -----------------------------------------------------

ANALYSIS_MAX_SECTION_ITEMS = 20
ANALYSIS_MAX_EVIDENCE = 8
ANALYSIS_MAX_TEXT = 2000
# Limitations and suggested follow-up questions are short lines, not paragraphs.
ANALYSIS_MAX_SHORT_TEXT = 400


class ResultAnalysisItem(BaseModel):
    """One evidence-backed finding inside a section (feature 077).

    `text` is a plain-language claim and `evidence` lists the visible labels/values that support
    it. Nothing else is accepted, so the model cannot smuggle in internal ids or extra keys.
    """
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=ANALYSIS_MAX_TEXT)
    evidence: list[str] = Field(default_factory=list, max_length=ANALYSIS_MAX_EVIDENCE)

    @model_validator(mode="after")
    def _evidence(self):
        for entry in self.evidence:
            if not isinstance(entry, str) or not entry.strip() or len(entry) > ANALYSIS_MAX_TEXT:
                raise ValueError("evidence entry invalid")
        return self


class ResultAnalysis(BaseModel):
    """The closed, structured analysis the AI returns (feature 077).

    Sections are capped so a runaway provider cannot produce an unbounded payload, and every item
    is a plain string or an evidence-backed finding — never a nested object or an identifier the
    client would have to trust.
    """
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1, max_length=ANALYSIS_MAX_TEXT)
    observations: list[ResultAnalysisItem] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    changes: list[ResultAnalysisItem] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    risks: list[ResultAnalysisItem] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    opportunities: list[ResultAnalysisItem] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    recommendations: list[ResultAnalysisItem] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    limitations: list[str] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    follow_up_questions: list[str] = Field(
        default_factory=list, max_length=ANALYSIS_MAX_SECTION_ITEMS)
    result_version: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def _texts(self):
        for limitation in self.limitations:
            if not isinstance(limitation, str) or not limitation.strip() \
                    or len(limitation) > ANALYSIS_MAX_SHORT_TEXT:
                raise ValueError("limitation entry invalid")
        for question in self.follow_up_questions:
            if not isinstance(question, str) or not question.strip() \
                    or len(question) > ANALYSIS_MAX_SHORT_TEXT:
                raise ValueError("follow-up question invalid")
        # FR-006: a factual observation or a recommendation that cites no visible evidence is not
        # grounded, so the closed schema refuses it instead of showing an unsupported claim.
        for section in (self.observations, self.recommendations):
            for item in section:
                if not item.evidence:
                    raise ValueError("grounded item needs evidence")
        return self


def parse_analysis(document: object) -> ResultAnalysis:
    """Validate the AI's structured analysis; never accept extra keys or unknown fields."""
    try:
        return ResultAnalysis.model_validate(document)
    except ValueError as exc:
        raise AnalyticsError("invalid_analysis", str(exc)) from None


class AnalyzeResultIn(BaseModel):
    """A request to analyze one already-fetched dashboard result (feature 077).

    `result` is the payload the dashboard already fetched (`GET /api/reports/{id}/data`), sent back
    so the analysis uses exactly what the reader saw without triggering a new data query. The
    backend re-validates the scope and result version and bounds the context it sends to the AI.
    """
    model_config = ConfigDict(extra="forbid")

    report_id: str = Field(min_length=1, max_length=120)
    # 078: the caller may pin the project the report belongs to; the server validates it against
    # the applied version and refuses a mismatch instead of analyzing another project's report.
    project_slug: str | None = Field(default=None, max_length=80)
    project_id: int | None = Field(default=None, ge=1)
    selection: AnalyticsSelection = Field(default_factory=AnalyticsSelection)
    result_version: str = Field(default="", max_length=200)
    result: dict | None = Field(default=None)
    question: str | None = Field(default=None, max_length=2000)
    previous_analysis: dict | None = None
    locale: Literal["es", "en"] = "es"


class SavedQuestionIn(BaseModel):
    """One question the reader asks to keep (feature 078), scoped to their report."""
    model_config = ConfigDict(extra="forbid")

    report_id: str = Field(min_length=1, max_length=120)
    question: str = Field(min_length=1, max_length=2000)
