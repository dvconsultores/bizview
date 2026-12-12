"""Analytics-question routes (feature 076).

Text analytics questions are answered by the report engine; no audio route exists.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.analytics import audit as analytics_audit
from app.analytics import service as analytics_service
from app.analytics import settings as analytics_settings
from app.analytics.schema import (
    AnalyticsAccessIn,
    AnalyticsAskIn,
    AnalyticsSettingsIn,
    AnalyzeResultIn,
    SavedQuestionIn,
)
from app.api.schemas import RoleGrantIn
from app.auth.deps import client_ip, current_user, require_admin, require_superuser
from app.config import get_settings
from app.db import DB
from app.errors import ApiError
from app.i18n import M, t
from app.models import AppUser
from app.services import audit, users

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


@router.post("/analyze")
def analytics_analyze(body: AnalyzeResultIn, request: Request,
                      user: AppUser = Depends(current_user), db: Session = DB):
    try:
        return analytics_service.analyze(db, user, body=body, ip=client_ip(request))
    except analytics_service.AnalyticsDenied as exc:
        raise ApiError(exc.status, exc.code, t(exc.message_key)) from None


@router.get("/recent")
def analytics_recent(limit: int = Query(default=20, ge=1, le=100),
                     user: AppUser = Depends(current_user), db: Session = DB):
    """The reader's own stored questions; empty when the installation does not keep them."""
    return analytics_service.recent_questions(db, user, limit=limit)


@router.post("/questions")
def analytics_save_question(body: SavedQuestionIn, request: Request,
                            user: AppUser = Depends(current_user), db: Session = DB):
    """Keep one question about the report the reader is looking at (feature 078)."""
    try:
        return analytics_service.save_question(
            db, user, report_id=body.report_id, question=body.question,
            ip=client_ip(request))
    except analytics_service.AnalyticsDenied as exc:
        raise ApiError(exc.status, exc.code, t(exc.message_key)) from None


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
    return {
        "settings": cfg,
        "model_configured": get_settings().ai_enabled,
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
def analytics_bulk_grant(body: RoleGrantIn, request: Request,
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
