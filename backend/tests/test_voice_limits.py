"""Voice caps, rate and concurrency as rules (feature 069)."""
from datetime import UTC, datetime, timedelta

from app.voice import limits

NOW = datetime(2026, 12, 3, 20, 0, tzinfo=UTC)


def test_quota_below_every_cap_allows():
    verdict = limits.check_quota(install_used=10, install_limit=300, user_used=1,
                                 user_limit=30, user_commands=3, user_command_limit=300,
                                 estimated=0.25)
    assert verdict.allowed


def test_installation_cap_blocks_everyone():
    verdict = limits.check_quota(install_used=299.9, install_limit=300, user_used=1,
                                 user_limit=30, user_commands=1, user_command_limit=300,
                                 estimated=0.25)
    assert not verdict.allowed and verdict.reason == "installation_cap"


def test_user_minutes_and_commands_block():
    minutes = limits.check_quota(install_used=0, install_limit=300, user_used=29.9,
                                 user_limit=30, user_commands=1, user_command_limit=300,
                                 estimated=0.2)
    assert minutes.reason == "user_cap"
    verdict = limits.check_quota(install_used=0, install_limit=300, user_used=0,
                                 user_limit=30, user_commands=300, user_command_limit=300,
                                 estimated=0.2)
    assert not verdict.allowed and verdict.reason == "user_cap"


def test_ten_commands_in_five_minutes_start_a_two_minute_cooldown():
    allowed = limits.check_rate(now=NOW, recent_count=9, cooldown_until=None)
    assert allowed.allowed
    blocked = limits.check_rate(now=NOW, recent_count=10, cooldown_until=None)
    assert not blocked.allowed and blocked.reason == "rate_limited"
    assert blocked.retry_after_seconds == limits.COOLDOWN_SECONDS


def test_the_cooldown_is_the_gate_and_reports_seconds_left():
    verdict = limits.check_rate(now=NOW, recent_count=10,
                                cooldown_until=NOW + timedelta(seconds=90))
    assert not verdict.allowed and verdict.retry_after_seconds == 90
    assert limits.check_rate(now=NOW, recent_count=10,
                             cooldown_until=NOW - timedelta(seconds=1)).allowed


def test_fifty_concurrent_is_the_provider_ceiling():
    assert limits.check_concurrency(49).allowed
    assert not limits.check_concurrency(50).allowed


def test_minutes_are_measured_from_the_clip():
    assert limits.estimated_minutes(30_000) == 0.5
    assert limits.estimated_minutes(0) == 0


def test_month_key_uses_the_calendar_month():
    assert limits.month_start(datetime(2026, 12, 3).date()).isoformat() == "2026-12-01"
    assert limits.next_month(datetime(2026, 12, 3).date()).isoformat() == "2027-01-01"
