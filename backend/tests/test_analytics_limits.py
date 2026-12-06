"""Pure analytics limits (feature 076)."""
from datetime import UTC, datetime, timedelta

from app.analytics import limits


def test_quota_checks_installation_then_user():
    assert limits.check_quota(install_used=0, install_limit=300, user_used=0,
                              user_limit=100).allowed
    assert limits.check_quota(install_used=300, install_limit=300, user_used=0,
                              user_limit=100).reason == "installation_cap"
    assert limits.check_quota(install_used=1, install_limit=300, user_used=100,
                              user_limit=100).reason == "user_cap"


def test_rate_window_and_cooldown():
    now = datetime(2026, 12, 5, 12, tzinfo=UTC)
    assert limits.check_rate(now=now, recent_count=9, cooldown_until=None).allowed
    verdict = limits.check_rate(now=now, recent_count=10, cooldown_until=None)
    assert verdict.reason == "rate_limited" and verdict.retry_after_seconds == 120
    verdict = limits.check_rate(now=now, recent_count=1,
                                cooldown_until=now + timedelta(seconds=30))
    assert verdict.reason == "rate_limited" and verdict.retry_after_seconds == 30


def test_concurrency_is_bounded():
    assert limits.check_concurrency(4).allowed
    assert limits.check_concurrency(5).reason == "busy"
