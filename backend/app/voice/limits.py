"""Voice limits and caps (feature 069), as pure rules the service applies to rows.

- installation: `voice_settings.monthly_minutes` (default 300) summed over every user this month;
- per user: minutes (default 30) and commands (default 300), editable per account;
- rate: 10 commands per user per 5 minutes, then a 2-minute cool-down;
- concurrency: 50 requests in progress per installation (the provider's own cap).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

PER_WINDOW = 10
WINDOW_SECONDS = 300
COOLDOWN_SECONDS = 120
CONCURRENT = 50
STALE_SECONDS = 130          # > the provider's 120 s ceiling: a crashed request is stale
DEFAULT_USER_MINUTES = 30
DEFAULT_USER_COMMANDS = 300
DEFAULT_INSTALL_MINUTES = 300


@dataclass(frozen=True)
class MonthUsage:
    minutes: float = 0.0
    commands: int = 0
    cooldown_until: datetime | None = None


@dataclass(frozen=True)
class Verdict:
    """Whether a command may proceed, and the stable reason when it may not."""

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


def estimated_minutes(duration_ms: int) -> float:
    return max(0, duration_ms) / 60_000


def check_quota(*, install_used: float, install_limit: int, user_used: float,
                user_limit: int, user_commands: int, user_command_limit: int,
                estimated: float) -> Verdict:
    """The monthly caps, checked before the provider is called (using the declared duration)."""
    if install_used + estimated > install_limit:
        return Verdict.no("installation_cap")
    if user_used + estimated > user_limit:
        return Verdict.no("user_cap")
    if user_commands >= user_command_limit:
        return Verdict.no("user_cap")
    return Verdict.ok()


def check_rate(*, now: datetime, recent_count: int, cooldown_until: datetime | None) -> Verdict:
    """10 commands in 5 minutes, then a 2-minute cool-down (the cool-down is the gate)."""
    if cooldown_until is not None:
        if cooldown_until > now:
            seconds = max(1, int((cooldown_until - now).total_seconds()))
            return Verdict.no("rate_limited", seconds)
        # The cool-down already ran; it is the gate, not the older command count.
        return Verdict.ok()
    if recent_count >= PER_WINDOW:
        return Verdict.no("rate_limited", COOLDOWN_SECONDS)
    return Verdict.ok()


def check_concurrency(live: int) -> Verdict:
    return Verdict.no("busy") if live >= CONCURRENT else Verdict.ok()


def cooldown_until(now: datetime) -> datetime:
    return now + timedelta(seconds=COOLDOWN_SECONDS)
