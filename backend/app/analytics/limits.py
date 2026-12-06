"""Analytics limits (feature 076), as pure rules the service applies to rows."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

PER_WINDOW = 10
WINDOW_SECONDS = 300
COOLDOWN_SECONDS = 120
CONCURRENT = 5
STALE_SECONDS = 130
DEFAULT_USER_QUESTIONS = 100
DEFAULT_INSTALL_QUESTIONS = 300
MAX_SECONDS = 30
MAX_BYTES = 1_048_576
MAX_RANKING = 10


@dataclass(frozen=True)
class MonthUsage:
    questions: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cooldown_until: datetime | None = None


@dataclass(frozen=True)
class Verdict:
    allowed: bool
    reason: str | None = None
    retry_after_seconds: int | None = None

    @classmethod
    def ok(cls) -> Verdict:
        return cls(True)

    @classmethod
    def no(cls, reason: str, retry_after_seconds: int | None = None) -> Verdict:
        return cls(False, reason, retry_after_seconds)


def month_start(day: date) -> date:
    return day.replace(day=1)


def next_month(day: date) -> date:
    return date(day.year + (day.month == 12), day.month % 12 + 1, 1)


def check_quota(*, install_used: int, install_limit: int, user_used: int,
                user_limit: int) -> Verdict:
    if install_used >= install_limit:
        return Verdict.no("installation_cap")
    if user_used >= user_limit:
        return Verdict.no("user_cap")
    return Verdict.ok()


def check_rate(*, now: datetime, recent_count: int, cooldown_until: datetime | None) -> Verdict:
    if cooldown_until is not None and cooldown_until > now:
        seconds = max(1, int((cooldown_until - now).total_seconds()))
        return Verdict.no("rate_limited", seconds)
    if cooldown_until is None and recent_count >= PER_WINDOW:
        return Verdict.no("rate_limited", COOLDOWN_SECONDS)
    return Verdict.ok()


def check_concurrency(live: int) -> Verdict:
    return Verdict.no("busy") if live >= CONCURRENT else Verdict.ok()


def cooldown_until(now: datetime) -> datetime:
    return now + timedelta(seconds=COOLDOWN_SECONDS)
