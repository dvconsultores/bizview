"""Analytics retention is wired to the worker and the CLI bootstrap (feature 076)."""
from datetime import UTC, datetime, timedelta

from app.analytics import audit as analytics_audit
from app.analytics import settings as analytics_settings
from app.db import get_sessionmaker
from app.models import AnalyticsAttempt, AuditEvent
from app.worker import Worker


def test_purge_removes_only_rows_older_than_the_window(superuser):
    with get_sessionmaker().begin() as db:
        old = AnalyticsAttempt(user_id=superuser.id, outcome="refused", engine="none",
                               scope={}, query={}, answer={}, choices=[],
                               occurred_at=datetime.now(UTC) - timedelta(days=40))
        recent = AnalyticsAttempt(user_id=superuser.id, outcome="answered", engine="parser",
                                  scope={}, query={}, answer={}, choices=[],
                                  occurred_at=datetime.now(UTC) - timedelta(days=1))
        db.add_all([old, recent])
        db.flush()
        old_id = old.id
        recent_id = recent.id
    with get_sessionmaker().begin() as db:
        removed = analytics_audit.purge(db, days=30)
        assert removed == 1
        assert db.get(AnalyticsAttempt, old_id) is None
        assert db.get(AnalyticsAttempt, recent_id) is not None
        event = db.query(AuditEvent).filter(
            AuditEvent.kind == "analytics_questions_purged").one()
        assert event.detail["count"] == 1
        assert event.detail["days"] == 30


def test_worker_housekeeping_uses_the_configured_retention(superuser, monkeypatch):
    calls = []
    monkeypatch.setattr("app.worker.direct.prune_log", lambda db: None)
    monkeypatch.setattr("app.worker.voice_audit.purge", lambda db, days: None)
    monkeypatch.setattr("app.worker.analytics_audit.purge",
                        lambda db, days: calls.append(days))
    monkeypatch.setattr("app.worker.bi_ready.recheck_all", lambda *args: None)
    monkeypatch.setattr("app.worker.snapshot.snapshot_all", lambda *args: None)
    monkeypatch.setattr("app.worker.get_sessionmaker", lambda: get_sessionmaker())
    with get_sessionmaker().begin() as db:
        analytics_settings.update(db, 1, {"retention_days": 45})
    worker = Worker()
    worker.last_housekeeping = None
    worker.housekeeping()
    assert calls == [45]
