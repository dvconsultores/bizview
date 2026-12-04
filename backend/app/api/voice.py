"""Voice command routes (feature 069).

`/api/voice` is the viewer's surface: status, one raw-audio command and the optional spoken reply.
`/api/admin/voice` is the super user's card. The key is never part of any response.
"""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.api.schemas import VoiceGrantIn, VoiceSettingsIn
from app.auth.deps import client_ip, current_user, require_superuser
from app.db import DB
from app.errors import ApiError
from app.i18n import M, t
from app.models import AppUser
from app.services import audit, users
from app.voice import audio as audio_rules
from app.voice import audit as voice_audit
from app.voice import service as voice_service
from app.voice import settings as voice_settings

router = APIRouter(prefix="/api/voice")
admin_router = APIRouter(prefix="/api/admin/voice")


def _message(result) -> str | None:
    if not result.message_key:
        return None
    return t(result.message_key, **result.message_params)


def _remaining(db: Session, user: AppUser) -> dict:
    data = voice_settings.status(db, user)
    return {"minutes": data["minutes"]["left"], "commands": data["commands"]["left"]}


@router.get("/status")
def voice_status(user: AppUser = Depends(current_user), db: Session = DB):
    return voice_settings.status(db, user)


@router.post("/command")
async def voice_command(request: Request, user: AppUser = Depends(current_user), db: Session = DB):
    """One raw audio body plus small headers.

    Raw bytes rather than multipart keep the product free of a new dependency and make the size
    ceiling explicit before the body is read. The recorded clip is never stored.
    """
    from starlette.concurrency import run_in_threadpool

    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            if int(declared) > audio_rules.MAX_BYTES:
                raise ApiError(413, "audio_too_large", M("voice.error.audio_too_large"))
        except ValueError:
            pass
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > audio_rules.MAX_BYTES:
            raise ApiError(413, "audio_too_large", M("voice.error.audio_too_large"))
        chunks.append(chunk)
    data = b"".join(chunks)
    duration_header = request.headers.get("x-voice-duration-ms")
    try:
        duration_ms = int(duration_header) if duration_header else None
    except ValueError:
        duration_ms = None
    context_data: dict = {}
    raw_context = request.headers.get("x-voice-context")
    if raw_context:
        try:
            parsed_context = json.loads(raw_context)
            if isinstance(parsed_context, dict):
                context_data = parsed_context
        except ValueError:
            context_data = {}
    locale = request.headers.get("x-voice-locale", "es")
    try:
        result = await run_in_threadpool(
            voice_service.command, db, user,
            data=data, declared_ms=duration_ms,
            report_id=(request.headers.get("x-voice-report") or None),
            context=context_data, locale=locale if locale in ("es", "en") else "es",
            filename="command", content_type=request.headers.get("content-type",
                                                                 "application/octet-stream"),
            ip=client_ip(request),
        )
    except voice_service.VoiceDenied as exc:
        raise ApiError(exc.status, exc.code, M(exc.message_key, **exc.params),
                       extra={"retry_after_seconds": exc.retry_after}
                       if exc.retry_after else None) from None
    return {
        "status": result.status,
        "transcript": result.transcript,
        "engine": result.engine,
        "intent": result.intent,
        "resolved": result.resolved,
        "choices": result.choices,
        "message": _message(result),
        "reply": None,
        "duration_ms": result.duration_ms,
        "remaining": _remaining(db, user),
    }


@router.post("/speak")
def voice_speak(body: dict, user: AppUser = Depends(current_user), db: Session = DB):
    try:
        wav = voice_service.speak(db, user, body)
    except voice_service.VoiceDenied as exc:
        raise ApiError(exc.status, exc.code, M(exc.message_key, **exc.params)) from None
    return Response(content=wav, media_type="audio/wav",
                    headers={"Cache-Control": "no-store"})


# --- administration -----------------------------------------------------------------------------

def _options() -> dict:
    return {"providers": ["deepseek"], "languages": ["es", "en", "auto"]}


def _admin_json(db: Session) -> dict:
    cfg = voice_settings.config(db)
    month = voice_settings.month_key()
    granted = db.scalar(select(func.count()).select_from(AppUser).where(
        AppUser.voice_enabled.is_(True), AppUser.is_active.is_(True))) or 0
    return {
        "settings": cfg,
        "key_configured": voice_settings.get_settings().voice_key_configured,
        "provider_available": voice_settings.get_settings().voice_available,
        "provider_env": voice_settings.get_settings().voice_provider,
        "base_url": voice_settings.get_settings().voice_base_url,
        "options": _options(),
        "month": month.isoformat(),
        "usage": {"minutes": round(voice_settings.installation_minutes(db, month), 2),
                  "limit": cfg["monthly_minutes"]},
        "granted_users": int(granted),
        "outcomes": voice_audit.summary(db),
    }


@admin_router.get("")
def voice_admin(_: AppUser = Depends(require_superuser), db: Session = DB):
    return _admin_json(db)


@admin_router.patch("")
def voice_admin_update(body: VoiceSettingsIn, request: Request,
                       actor: AppUser = Depends(require_superuser), db: Session = DB):
    changes = body.model_dump(exclude_unset=True)
    voice_settings.update(db, actor.id, changes)
    audit.record(db, "voice_settings_updated", actor_id=actor.id,
                 ip=client_ip(request), detail={"fields": sorted(changes)})
    db.flush()
    return _admin_json(db)


@admin_router.get("/users")
def voice_users(q: str | None = Query(default=None, max_length=100),
                actor: AppUser = Depends(require_superuser), db: Session = DB):
    rows, total = users.list_users(db, q, None, None, 100, 0)
    return {"items": [voice_settings.user_json(db, user) for user in rows], "total": total}


@admin_router.post("/grant")
def voice_bulk_grant(body: VoiceGrantIn, request: Request,
                     actor: AppUser = Depends(require_superuser), db: Session = DB):
    result = db.execute(update(AppUser)
                        .where(AppUser.role == body.role, AppUser.is_active.is_(True))
                        .values(voice_enabled=body.enabled))
    count = result.rowcount or 0
    audit.record(db, "voice_access_changed", actor_id=actor.id, ip=client_ip(request),
                 detail={"role": body.role, "enabled": body.enabled, "count": count})
    db.flush()
    return {"role": body.role, "enabled": body.enabled, "count": count}


@admin_router.get("/transcripts")
def voice_transcripts(limit: int = Query(default=100, ge=1, le=500),
                      actor: AppUser = Depends(require_superuser), db: Session = DB):
    rows = voice_audit.recent(db, limit)
    people = {user.id: user.email for user in db.scalars(
        select(AppUser).where(AppUser.id.in_({row.user_id for row in rows})))} if rows else {}
    return {
        "store_transcripts": voice_settings.config(db)["store_transcripts"],
        "items": [{
            "id": row.id,
            "at": row.occurred_at.isoformat() if row.occurred_at else None,
            "user": people.get(row.user_id),
            "dashboard": row.report_id,
            "transcript": row.transcript,
            "engine": row.engine,
            "outcome": row.outcome,
            "duration_ms": row.duration_ms,
            "intent": row.intent,
            "error": row.error,
        } for row in rows],
    }


@admin_router.delete("/transcripts")
def voice_transcripts_delete(request: Request, actor: AppUser = Depends(require_superuser),
                             db: Session = DB):
    removed = voice_audit.clear_transcripts(db)
    db.flush()
    return {"removed": removed}
