"""One row per analytics attempt and one audit event (feature 076)."""
from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.analytics import limits
from app.models import AnalyticsAttempt
from app.services import audit


def start(db: Session, *, user_id: int, report_id: str | None = None,
          question: str | None = None) -> AnalyticsAttempt:
    row = AnalyticsAttempt(user_id=user_id, report_id=report_id, question=question,
                           scope={}, query={}, answer={}, outcome="error", engine="none",
                           choices=[])
    db.add(row)
    db.flush()
    return row


def finish(db: Session, row: AnalyticsAttempt, *, outcome: str, engine: str = "none",
           scope: dict | None = None, query: dict | None = None, answer: dict | None = None,
           choices: list | None = None, error: str | None = None,
           duration_ms: int = 0) -> None:
    row.outcome = outcome
    row.engine = engine
    row.scope = scope or {}
    row.query = query or {}
    row.answer = answer or {}
    row.choices = choices or []
    row.error = error
    row.duration_ms = max(0, duration_ms)
    row.finished_at = datetime.now(UTC)
    db.flush()


def _audit_scope(scope: object) -> dict:
    """The scope an audit event may carry: ids, dates and filter dimensions, never values.

    `AnalyticsAttempt.scope` keeps the exact scope a 076 follow-up is validated against; the
    audit trail is a different boundary, so a filter's values become a count here.
    """
    scope = scope if isinstance(scope, dict) else {}
    report = scope.get("report")
    filters = []
    for item in scope.get("filters") or []:
        if not isinstance(item, dict):
            continue
        values = item.get("values")
        filters.append({"dimension": item.get("dimension"),
                        "values": len(values) if isinstance(values, list)
                        else values if isinstance(values, int) else 0})
    return {"report": {"id": report.get("id")} if isinstance(report, dict) else None,
            "selection": scope.get("selection"), "filters": filters}


def record(db: Session, row: AnalyticsAttempt, *, ip: str | None = None) -> None:
    kind = (row.query or {}).get("kind") if isinstance(row.query, dict) else None
    detail = {
        "dashboard": row.report_id or "",
        "duration_ms": row.duration_ms,
        "engine": row.engine,
        "outcome": row.outcome,
        **({"kind": kind} if kind else {}),
        **({"error": row.error} if row.error else {}),
        "scope": _audit_scope(row.scope),
    }
    audit.record(db, "analytics_question", actor_id=row.user_id, ip=ip, detail=detail)


def purge(db: Session, days: int = 30) -> int:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    result = db.execute(delete(AnalyticsAttempt).where(AnalyticsAttempt.occurred_at < cutoff))
    removed = result.rowcount or 0
    if removed:
        audit.record(db, "analytics_questions_purged", detail={"count": removed, "days": days})
    return removed


def clear_questions(db: Session, *, actor_id: int | None = None) -> int:
    result = db.execute(AnalyticsAttempt.__table__.update()
                        .where(AnalyticsAttempt.question.is_not(None))
                        .values(question=None))
    removed = result.rowcount or 0
    audit.record(db, "analytics_questions_purged", actor_id=actor_id,
                 detail={"count": removed, "days": 0})
    return removed


def has_scope(db: Session, *, user_id: int, report_id: str, scope: dict | None) -> bool:
    """True only when this exact scope was returned by a previous attempt for this reader."""
    if not isinstance(scope, dict):
        return False
    return db.scalar(select(AnalyticsAttempt.id)
                     .where(AnalyticsAttempt.user_id == user_id,
                            AnalyticsAttempt.report_id == report_id,
                            AnalyticsAttempt.scope == scope)
                     .limit(1)) is not None


def find_question(db: Session, *, user_id: int, report_id: str,
                  question: str) -> AnalyticsAttempt | None:
    """The latest stored attempt holding this exact question, if there is one."""
    return db.scalar(select(AnalyticsAttempt)
                     .where(AnalyticsAttempt.user_id == user_id,
                            AnalyticsAttempt.report_id == report_id,
                            AnalyticsAttempt.question == question)
                     .order_by(AnalyticsAttempt.occurred_at.desc())
                     .limit(1))


def recent_for(db: Session, user_id: int, limit: int = 20) -> list[dict]:
    """The reader's own stored questions, safe metadata only (no answers, no figures)."""
    rows = db.scalars(select(AnalyticsAttempt)
                      .where(AnalyticsAttempt.user_id == user_id,
                             AnalyticsAttempt.question.is_not(None))
                      .order_by(AnalyticsAttempt.occurred_at.desc())
                      .limit(max(1, min(limit, 100)))).all()
    return [{"id": row.id, "question": row.question, "report_id": row.report_id,
             "occurred_at": row.occurred_at.isoformat() if row.occurred_at else None,
             "outcome": row.outcome} for row in rows]


def recent(db: Session, limit: int = 100) -> list[AnalyticsAttempt]:
    return list(db.scalars(select(AnalyticsAttempt)
                           .order_by(AnalyticsAttempt.occurred_at.desc())
                           .limit(max(1, min(limit, 500)))).all())


def summary(db: Session, days: int = 30) -> list[dict]:
    since = datetime.now(UTC) - timedelta(days=days)
    rows = db.execute(select(AnalyticsAttempt.outcome, func.count())
                      .where(AnalyticsAttempt.occurred_at >= since)
                      .group_by(AnalyticsAttempt.outcome)).all()
    return [{"outcome": outcome, "count": count} for outcome, count in rows]


def stale_before() -> datetime:
    return datetime.now(UTC) - timedelta(seconds=limits.STALE_SECONDS)
