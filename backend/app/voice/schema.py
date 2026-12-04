"""The closed intent document (feature 069).

The parser and the model fallback both produce this document; the server validates it and never
trusts it. Unknown fields are rejected (`extra="forbid"`), the allowed combinations of fields are
enforced, and the result is what the service resolves against the report definition and the user's
access.

`from`, `to`, `compare_from` and `compare_to` are Python aliases because `from` is reserved: the
wire document keeps the names of the brief, and `to_document()` is what a caller sees.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

ACTIONS = ("open", "set", "filter", "unfilter", "clear", "maximize", "close", "table",
           "next", "previous")
PERIODS = ("today", "yesterday", "last_7_days", "mtd", "last_month", "qtd", "ytd",
           "last_12_months", "custom")
COMPARISONS = ("none", "previous_period", "previous_year", "same_period_previous_year",
               "custom")
MAX_FILTERS = 8
MAX_VALUES = 50
MAX_CUSTOM_DAYS = 3 * 366


class IntentError(ValueError):
    """The document is not a valid intent; `reason` is a stable machine code."""

    def __init__(self, reason: str, detail: str | None = None) -> None:
        self.reason = reason
        self.detail = detail
        super().__init__(reason)


class IntentFilter(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dimension: str = Field(min_length=1, max_length=64)
    values: list[str] = Field(default_factory=list, max_length=MAX_VALUES)


class Intent(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    action: str
    dashboard: str | None = Field(default=None, max_length=120)
    period: str | None = None
    from_: date | None = Field(default=None, alias="from")
    to: date | None = None
    compare: str | None = None
    compare_from: date | None = None
    compare_to: date | None = None
    filters: list[IntentFilter] | None = None
    component: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _combinations(self):
        if self.action not in ACTIONS:
            raise ValueError("unknown action")
        if self.period is not None and self.period not in PERIODS:
            raise ValueError("unknown period")
        if self.compare is not None and self.compare not in COMPARISONS:
            raise ValueError("unknown comparison")
        if self.period != "custom" and (self.from_ is not None or self.to is not None):
            raise ValueError("dates need a custom period")
        if self.period == "custom" and (self.from_ is None or self.to is None):
            raise ValueError("custom period needs from and to")
        if self.from_ and self.to:
            if self.from_ > self.to:
                raise ValueError("from after to")
            if (self.to - self.from_).days + 1 > MAX_CUSTOM_DAYS:
                raise ValueError("custom period too long")
        if self.compare != "custom" and (self.compare_from is not None
                                         or self.compare_to is not None):
            raise ValueError("comparison dates need a custom comparison")
        if self.compare == "custom" and (self.compare_from is None or self.compare_to is None):
            raise ValueError("custom comparison needs both dates")
        if self.compare_from and self.compare_to and self.compare_from > self.compare_to:
            raise ValueError("comparison from after to")
        if self.action == "open" and not self.dashboard:
            raise ValueError("open needs a dashboard")
        if self.action == "set" and self.period is None and self.compare is None:
            raise ValueError("set needs a period or a comparison")
        if self.action == "filter" and not self.filters:
            raise ValueError("filter needs filters")
        if self.action == "unfilter" and not self.filters:
            raise ValueError("unfilter needs a filter")
        if self.filters:
            if len(self.filters) > MAX_FILTERS:
                raise ValueError("too many dimensions")
            seen = set()
            for item in self.filters:
                if item.dimension in seen:
                    raise ValueError("repeated dimension")
                seen.add(item.dimension)
                if any(len(value) > 200 for value in item.values):
                    raise ValueError("value too long")
        return self

    def to_document(self) -> dict:
        """The wire form: aliases, dates as ISO strings, absent fields omitted."""
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)


def parse_document(data: dict) -> Intent:
    """Validate a raw mapping (parser or model output). Raises IntentError."""
    if not isinstance(data, dict):
        raise IntentError("not_an_object")
    try:
        return Intent.model_validate(data)
    except ValidationError as exc:
        # The first error is the one the tests and the audit need; never echo the input back.
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(part) for part in first.get("loc", ()))
        raise IntentError(f"invalid:{loc or 'intent'}", first.get("msg")) from None


@dataclass(frozen=True)
class ResolvedDashboard:
    code: str
    report_id: str | None
    path: str
    title: str

    def to_json(self) -> dict:
        return {"code": self.code, "report_id": self.report_id, "path": self.path,
                "title": self.title}


@dataclass(frozen=True)
class ResolvedRange:
    preset: str
    from_: date
    to: date

    def to_json(self) -> dict:
        return {"preset": self.preset, "from": self.from_.isoformat(),
                "to": self.to.isoformat()}


@dataclass(frozen=True)
class ResolvedCompare:
    mode: str
    from_: date | None = None
    to: date | None = None

    def to_json(self) -> dict:
        return {"mode": self.mode,
                "from": self.from_.isoformat() if self.from_ else None,
                "to": self.to.isoformat() if self.to else None}


@dataclass(frozen=True)
class ResolvedFilter:
    dimension: str
    label: str
    values: list[str]

    def to_json(self) -> dict:
        return {"dimension": self.dimension, "label": self.label, "values": self.values}


@dataclass(frozen=True)
class Choice:
    dimension: str
    label: str
    value: str

    def to_json(self) -> dict:
        return {"dimension": self.dimension, "label": self.label, "value": self.value}


@dataclass
class ResolvedIntent:
    action: str
    dashboard: ResolvedDashboard | None = None
    period: ResolvedRange | None = None
    compare: ResolvedCompare | None = None
    filters: list[ResolvedFilter] = field(default_factory=list)
    unfilter: list[ResolvedFilter] = field(default_factory=list)
    clear: bool = False
    component: dict | None = None
    noop: bool = False
    reason: str | None = None

    def to_json(self) -> dict:
        return {
            "action": self.action,
            "dashboard": self.dashboard.to_json() if self.dashboard else None,
            "period": self.period.to_json() if self.period else None,
            "compare": self.compare.to_json() if self.compare else None,
            "filters": [item.to_json() for item in self.filters],
            "unfilter": [item.to_json() for item in self.unfilter],
            "clear": self.clear,
            "component": self.component,
            "noop": self.noop,
            "reason": self.reason,
        }
