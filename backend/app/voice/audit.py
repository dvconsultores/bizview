"""One row per voice attempt and one audit event (feature 069).

The row is the operational record (rate limit, live concurrency, 30-day transcript review); the
audit event is the permanent one and never carries the transcript. `voice.transcripts_purged`
deletes the stored transcripts while keeping both.
"""
from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import VoiceCommand
from app.services import audit
from app.voice import limits


def start(db: Session, *, user_id: int, report_id: str | None) -> VoiceCommand:
    row = VoiceCommand(user_id=user_id, report_id=report_id, engine="none", outcome="error",
                       intent={}, choices=[])
    db.add(row)
    db.flush()
    return row


def finish(db: Session, row: VoiceCommand, *, outcome: str, engine: str = "none",
           intent: dict | None = None, transcript: str | None = None,
           choices: list | None = None, error: str | None = None,
           duration_ms: int = 0) -> None:
    row.outcome = outcome
    row.engine = engine
    row.intent = intent or {}
    row.transcript = transcript
    row.choices = choices or []
    row.error = error
    row.duration_ms = max(0, duration_ms)
    row.finished_at = datetime.now(UTC)
    db.flush()


def record(db: Session, row: VoiceCommand, *, ip: str | None = None) -> None:
    """The permanent audit event: actor, dashboard, duration, engine, intent, outcome."""
    audit.record(db, "voice_command", actor_id=row.user_id, ip=ip,
                 detail={"dashboard": row.report_id or "",
                         "duration_ms": row.duration_ms,
                         "engine": row.engine,
                         "outcome": row.outcome,
                         "intent": row.intent,
                         **({"error": row.error} if row.error else {})})


def purge(db: Session, days: int = 30) -> int:
    """Delete attempts older than the retention window; returns how many rows went."""
    cutoff = datetime.now(UTC) - timedelta(days=days)
    result = db.execute(delete(VoiceCommand).where(VoiceCommand.occurred_at < cutoff))
    removed = result.rowcount or 0
    if removed:
        audit.record(db, "voice_transcripts_purged",
                     detail={"count": removed, "days": days})
    return removed


def clear_transcripts(db: Session) -> int:
    """Delete every stored transcript now, keeping the command rows."""
    result = db.execute(VoiceCommand.__table__.update()
                        .where(VoiceCommand.transcript.is_not(None))
                        .values(transcript=None))
    removed = result.rowcount or 0
    audit.record(db, "voice_transcripts_purged", detail={"count": removed, "days": 0})
    return removed


def recent(db: Session, limit: int = 100) -> list[VoiceCommand]:
    return list(db.scalars(select(VoiceCommand).order_by(VoiceCommand.occurred_at.desc())
                           .limit(max(1, min(limit, 500)))).all())


def summary(db: Session, days: int = 30) -> list[dict]:
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(
        select(VoiceCommand.outcome, func.count())
        .where(VoiceCommand.occurred_at >= since)
        .group_by(VoiceCommand.outcome)).all()
    return [{"outcome": outcome, "count": count} for outcome, count in rows]


def stale_before() -> datetime:
    return datetime.now(UTC) - timedelta(seconds=limits.STALE_SECONDS)
