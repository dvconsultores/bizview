"""Feature 071: the durable «Generar estructura con IA» job.

The API creates a row and answers `202` at once; the integration worker owns the run. Everything
that used to be raised by the synchronous route is kept as data:

- `result` — the same payload the route answered on success (`pack`, `usage`, `markdown`,
  `previous`);
- `error` — the same error object `app.errors` nests under `"error"`, so the status route can
  answer the envelope the card already knows and show the cause and its action after the fact.

The run is one source at a time (`uq_source_structure_job_active`). The worker checks
`cancel_requested` between stages and between AI chunks; a cancellation finishes the job as
`failed` with code `cancelled`, never as an unhandled exception.
"""
from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_sessionmaker
from app.engine.extract import Cancelled
from app.errors import ApiError, error_body, is_timeout_text, not_found
from app.i18n import M
from app.models import (
    ACTIVE_STRUCTURE_JOB_STATUSES,
    DataSource,
    SourceStructureJob,
)
from app.services import audit
from app.sources import service as source_service
from app.sources import structure_ai

log = logging.getLogger("app.structure_jobs")


def active(db: Session, source_id: int) -> SourceStructureJob | None:
    return db.scalar(
        select(SourceStructureJob)
        .where(SourceStructureJob.source_id == source_id,
               SourceStructureJob.status.in_(ACTIVE_STRUCTURE_JOB_STATUSES))
        .order_by(SourceStructureJob.id.desc()))


def create(db: Session, source: DataSource, *, actor_id: int | None,
           ip: str | None) -> SourceStructureJob:
    job = SourceStructureJob(source_id=source.id, requested_by=actor_id, ip=ip)
    db.add(job)
    db.flush()
    return job


def get(db: Session, source_id: int, job_id: int) -> SourceStructureJob:
    job = db.get(SourceStructureJob, job_id)
    if job is None or job.source_id != source_id:
        raise not_found(M("sourceStructure.job_not_found"))
    return job


def cancel(db: Session, job: SourceStructureJob) -> SourceStructureJob:
    """Ask the worker to stop; a job still queued is finished here so it never starts."""
    job.cancel_requested = True
    if job.status == "queued":
        job.status = "failed"
        job.error = _cancelled_error()
        job.finished_at = datetime.now(UTC)
    return job


def to_json(job: SourceStructureJob) -> dict:
    out = {"id": job.id, "status": job.status, "created_at": _iso(job.created_at),
           "started_at": _iso(job.started_at), "finished_at": _iso(job.finished_at),
           "cancel_requested": bool(job.cancel_requested)}
    if job.status == "done":
        out["result"] = job.result or {}
    if job.status == "failed":
        out["error"] = job.error or _cancelled_error()
    return out


def claim_queued(db: Session, limit: int = 2) -> list[int]:
    """Mark up to `limit` queued jobs as running, in one short transaction.

    `FOR UPDATE SKIP LOCKED` is what lets two worker processes coexist: each takes different rows.
    """
    rows = list(db.scalars(
        select(SourceStructureJob)
        .where(SourceStructureJob.status == "queued")
        .order_by(SourceStructureJob.id)
        .with_for_update(skip_locked=True)
        .limit(limit)))
    now = datetime.now(UTC)
    for job in rows:
        job.status = "running"
        job.started_at = now
    return [job.id for job in rows]


def sweep_orphaned(db: Session) -> int:
    """A worker that died leaves `running` rows; nobody else will finish them."""
    rows = list(db.scalars(
        select(SourceStructureJob).where(SourceStructureJob.status == "running")))
    for job in rows:
        job.status = "failed"
        job.error = _unexpected_error("El proceso que generaba la estructura se reinició.")
        job.finished_at = datetime.now(UTC)
    return len(rows)


def process(job_id: int) -> None:
    """Run one job to completion. Called by the worker (and directly by the tests)."""
    with get_sessionmaker().begin() as db:
        job = db.get(SourceStructureJob, job_id)
        if job is None or job.status != "running":
            return
        if job.cancel_requested:
            _finish_cancelled(db, job)
            return
        source = db.get(DataSource, job.source_id)
        if source is None:
            job.status = "failed"
            job.error = _unexpected_error("La fuente ya no existe.")
            job.finished_at = datetime.now(UTC)
            return
        try:
            result = structure_ai.generate(db, source, _settings(),
                                           cancel=lambda: _cancel_requested(job_id))
        except Cancelled:
            _finish_cancelled(db, job)
            return
        except ApiError as e:
            job.status = "failed"
            job.error = _error(e.code, e.message, e.fields, e.extra)
            job.finished_at = datetime.now(UTC)
            log.warning("structure job %s failed: %s", job.id, e.code)
            return
        except Exception as e:                    # an unreachable source, a broken tab, …
            secrets = {}
            try:
                secrets = source_service.secrets_of(source)
            except Exception:
                pass
            from app.engine.runner import _safe_message

            message = _safe_message(e, secrets)
            code = "source_timeout" if is_timeout_text(message) else "source_error"
            job.status = "failed"
            job.error = _error(code, message,
                               extra={"ai": {"action": "retry"}})
            job.finished_at = datetime.now(UTC)
            log.warning("structure job %s failed: %s", job.id, type(e).__name__)
            return
        pack = result["pack"]
        job.result = {**result,
                      "previous": dict(source.structure_pack_prev or {}) or None}
        job.status = "done"
        job.finished_at = datetime.now(UTC)
        audit.record(db, "source_structure_generated", actor_id=job.requested_by, ip=job.ip,
                     # counts only; `tokens` is in the guard's secret vocabulary, so it nests under
                     # `usage` — the audit records what a run cost, never what it read.
                     detail={"source": source.name,
                             "model": pack["generator"].get("model"),
                             "tables": len(pack.get("tables") or []),
                             "dropped": len(pack.get("dropped") or []),
                             "usage": {"total": pack["generator"].get("tokens", 0)}})
        log.info("structure job %s done: %d tables", job.id, len(pack.get("tables") or []))


def _settings():
    from app.config import get_settings

    return get_settings()


def _cancel_requested(job_id: int) -> bool:
    """Read the flag in its own short session: the worker's transaction must not go stale."""
    try:
        with get_sessionmaker()() as db:
            return bool(db.scalar(
                select(SourceStructureJob.cancel_requested)
                .where(SourceStructureJob.id == job_id)))
    except Exception:          # a database hiccup must not cancel a run by itself
        return False


def _finish_cancelled(db: Session, job: SourceStructureJob) -> None:
    job.status = "failed"
    job.error = _cancelled_error()
    job.finished_at = datetime.now(UTC)
    log.info("structure job %s cancelled", job.id)


def _cancelled_error() -> dict:
    return _error("cancelled", M("sourceStructure.cancelled_run"),
                  extra={"ai": {"action": None}})


def _unexpected_error(message: str) -> dict:
    return _error("source_error", M("sourceStructure.job_restarted", detail=message),
                  extra={"ai": {"action": "retry"}})


def _error(code: str, message, fields=None, extra=None) -> dict:
    """The inner error object, exactly as `error_body` nests it under `"error"`."""
    return error_body(code, message, fields, extra)["error"]


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None
