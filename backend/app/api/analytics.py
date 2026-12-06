"""Analytics-question routes (feature 076).

Viewer routes are separate from `/api/voice/command`; the command parser is never called here.
"""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.analytics import audit as analytics_audit
from app.analytics import limits as analytics_limits
from app.analytics import service as analytics_service
from app.analytics import settings as analytics_settings
from app.analytics.schema import (
    AnalyticsAccessIn,
    AnalyticsAskIn,
    AnalyticsSelection,
    AnalyticsSettingsIn,
)
from app.api.schemas import VoiceGrantIn
from app.auth.deps import client_ip, current_user, require_admin, require_superuser
from app.config import get_settings
from app.db import DB
from app.errors import ApiError
from app.i18n import M, t
from app.models import AppUser
from app.services import audit, users
from app.voice.provider import VoiceError, get_provider

router = APIRouter(prefix="/api/analytics")
admin_router = APIRouter(prefix="/api/admin/analytics")
users_router = APIRouter(prefix="/api/admin/users")
me_router = APIRouter(prefix="/api/me")


def _message(result: dict) -> str | None:
    return result.get("message")


def _remaining(db: Session, user: AppUser) -> dict:
    data = analytics_settings.status(db, user)
    return {"questions": data["questions"]["left"],
            "month": analytics_settings.month_key().isoformat()}


@router.get("/status")
def analytics_status(user: AppUser = Depends(current_user), db: Session = DB):
    return analytics_settings.status(db, user)


@router.post("/ask")
def analytics_ask(body: AnalyticsAskIn, request: Request,
                  user: AppUser = Depends(current_user), db: Session = DB):
    try:
        return analytics_service.ask(
            db, user, question=body.question, report_id=body.report_id,
            selection=body.selection, previous_scope=body.previous_scope,
            previous_query=body.previous_query, choice_id=body.choice_id,
            locale=body.locale, ip=client_ip(request))
    except analytics_service.AnalyticsDenied as exc:
        raise ApiError(exc.status, exc.code, t(exc.message_key)) from None


@router.post("/ask/audio")
async def analytics_ask_audio(request: Request, user: AppUser = Depends(current_user),
                              db: Session = DB):
    from starlette.concurrency import run_in_threadpool

    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            if int(declared) > analytics_limits.MAX_BYTES:
                raise ApiError(413, "audio_too_large", M("analytics.error.audio_too_large"))
        except ValueError:
            pass
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > analytics_limits.MAX_BYTES:
            raise ApiError(413, "audio_too_large", M("analytics.error.audio_too_large"))
        chunks.append(chunk)
    data = b"".join(chunks)
    duration_header = request.headers.get("x-analytics-duration-ms")
    try:
        declared_ms = int(duration_header) if duration_header else None
    except ValueError:
        declared_ms = None
    selection = _selection_header(request.headers.get("x-analytics-selection"))
    previous_scope = _json_header(request.headers.get("x-analytics-previous-scope"))
    locale = request.headers.get("x-analytics-locale", "es")
    try:
        return await run_in_threadpool(
            analytics_service.ask_audio, db, user, data=data, declared_ms=declared_ms,
            report_id=(request.headers.get("x-analytics-report") or ""),
            selection=selection, previous_scope=previous_scope,
            locale=locale if locale in ("es", "en") else "es",
            filename="question", content_type=request.headers.get("content-type",
                                                                  "application/octet-stream"),
            ip=client_ip(request))
    except analytics_service.AnalyticsDenied as exc:
        raise ApiError(exc.status, exc.code, t(exc.message_key)) from None


def _json_header(raw: str | None) -> dict | None:
    if not raw:
        return None
    try:
        value = json.loads(raw)
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def _selection_header(raw: str | None) -> AnalyticsSelection:
    if not raw:
        return AnalyticsSelection()
    try:
        value = json.loads(raw)
        if not isinstance(value, dict):
            raise ValueError
        return AnalyticsSelection.model_validate(value)
    except ValueError:
        raise ApiError(422, "invalid_selection", M("analytics.error.invalid_selection")) from None


@router.post("/speak")
def analytics_speak(body: dict, user: AppUser = Depends(current_user), db: Session = DB):
    if not analytics_settings.config(db)["spoken_replies"]:
        raise ApiError(403, "spoken_off", M("analytics.error.spoken_off"))
    if analytics_settings.reason(db, user) is not None:
        raise ApiError(403, "not_available", M("analytics.error.not_available"))
    from app.voice.reply import ReplyFacts
    try:
        facts = ReplyFacts.model_validate(body)
    except ValueError:
        raise ApiError(422, "invalid_facts", M("analytics.error.invalid_facts")) from None
    try:
        provider = get_provider(get_settings())
        return _wav(provider.synthesize(facts.spoken()))
    except VoiceError as exc:
        raise ApiError(502, exc.code, M("analytics.error.provider")) from None


def _wav(data: bytes):
    from fastapi import Response
    return Response(content=data, media_type="audio/wav", headers={"Cache-Control": "no-store"})


@me_router.patch("/analytics")
def analytics_me(body: dict, request: Request, user: AppUser = Depends(current_user),
                 db: Session = DB):
    enabled = bool(body.get("enabled"))
    user.analytics_self_disabled = not enabled
    audit.record(db, "analytics_access_changed", actor_id=user.id, ip=client_ip(request),
                 detail={"self": True, "enabled": enabled})
    db.flush()
    return {"enabled": enabled}


# --- administration -----------------------------------------------------------------------------

def _admin_json(db: Session) -> dict:
    cfg = analytics_settings.config(db)
    month = analytics_settings.month_key()
    granted = db.scalar(select(func.count()).select_from(AppUser).where(
        AppUser.analytics_enabled.is_(True), AppUser.is_active.is_(True))) or 0
    provider = get_settings()
    return {
        "settings": cfg,
        "asr_configured": provider.voice_available,
        "model_configured": provider.ai_enabled,
        "provider_env": provider.voice_provider,
        "month": month.isoformat(),
        "usage": {"questions": analytics_settings.installation_questions(db, month),
                  "limit": cfg["monthly_questions"]},
        "granted_users": int(granted),
        "outcomes": analytics_audit.summary(db),
    }


@admin_router.get("")
def analytics_admin(_: AppUser = Depends(require_superuser), db: Session = DB):
    return _admin_json(db)


@admin_router.patch("")
def analytics_admin_update(body: AnalyticsSettingsIn, request: Request,
                           actor: AppUser = Depends(require_superuser), db: Session = DB):
    changes = body.model_dump(exclude_unset=True)
    analytics_settings.update(db, actor.id, changes)
    audit.record(db, "analytics_settings_updated", actor_id=actor.id,
                 ip=client_ip(request), detail={"fields": sorted(changes)})
    db.flush()
    return _admin_json(db)


@admin_router.get("/users")
def analytics_users(q: str | None = Query(default=None, max_length=100),
                    _: AppUser = Depends(require_superuser), db: Session = DB):
    rows, total = users.list_users(db, q, None, None, 100, 0)
    return {"items": [analytics_settings.user_json(db, user) for user in rows], "total": total}


@admin_router.post("/grant")
def analytics_bulk_grant(body: VoiceGrantIn, request: Request,
                         actor: AppUser = Depends(require_superuser), db: Session = DB):
    result = db.execute(update(AppUser)
                        .where(AppUser.role == body.role, AppUser.is_active.is_(True))
                        .values(analytics_enabled=body.enabled))
    count = result.rowcount or 0
    audit.record(db, "analytics_access_changed", actor_id=actor.id, ip=client_ip(request),
                 detail={"role": body.role, "enabled": body.enabled, "count": count})
    db.flush()
    return {"role": body.role, "enabled": body.enabled, "count": count}


@users_router.patch("/{user_id}/analytics")
def analytics_user_update(user_id: int, body: AnalyticsAccessIn, request: Request,
                          actor: AppUser = Depends(require_admin), db: Session = DB):
    target = db.get(AppUser, user_id)
    if target is None:
        raise ApiError(404, "not_found", M("users.not_found"))
    users.ensure_can_manage(actor, target, "edit")
    if body.enabled is not None:
        target.analytics_enabled = body.enabled
    if body.questions_limit is not None:
        target.analytics_questions_limit = body.questions_limit
    audit.record(db, "analytics_access_changed", actor_id=actor.id, ip=client_ip(request),
                 detail={"user_id": user_id, "fields": sorted(body.model_dump(exclude_unset=True))})
    db.flush()
    return {"user": analytics_settings.user_json(db, target)}


@admin_router.get("/questions")
def analytics_questions(limit: int = Query(default=100, ge=1, le=500),
                        _: AppUser = Depends(require_superuser), db: Session = DB):
    rows = analytics_audit.recent(db, limit)
    people = {user.id: user.email for user in db.scalars(
        select(AppUser).where(AppUser.id.in_({row.user_id for row in rows})))} if rows else {}
    return {"store_questions": analytics_settings.config(db)["store_questions"],
            "items": [{"id": row.id,
                       "at": row.occurred_at.isoformat() if row.occurred_at else None,
                       "user": people.get(row.user_id),
                       "report": row.report_id,
                       "question": row.question,
                       "scope": row.scope,
                       "engine": row.engine,
                       "outcome": row.outcome,
                       "duration_ms": row.duration_ms,
                       "error": row.error} for row in rows]}


@admin_router.delete("/questions")
def analytics_questions_delete(request: Request, actor: AppUser = Depends(require_superuser),
                               db: Session = DB):
    removed = analytics_audit.clear_questions(db, actor_id=actor.id)
    db.flush()
    return {"removed": removed}
