"""Analytics settings, grants and monthly usage (feature 076)."""
from __future__ import annotations

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.analytics import limits
from app.analytics.schema import KINDS
from app.config import get_settings
from app.models import AnalyticsAttempt, AnalyticsSettings, AnalyticsUsage, AppUser

DEFAULTS = {
    "enabled": False,
    "spoken_replies": False,
    "monthly_questions": 300,
    "store_questions": True,
    "retention_days": 30,
}
EDITABLE = tuple(DEFAULTS)


def today() -> date:
    return datetime.now(ZoneInfo(get_settings().timezone)).date()


def month_key(day: date | None = None) -> date:
    return limits.month_start(day or today())


def now() -> datetime:
    return datetime.now(UTC)


def get_row(db: Session) -> AnalyticsSettings | None:
    return db.get(AnalyticsSettings, 1)


def config(db: Session) -> dict:
    row = get_row(db)
    if row is None:
        return dict(DEFAULTS)
    return {key: getattr(row, key) for key in EDITABLE}


def update(db: Session, actor_id: int, changes: dict) -> dict:
    row = get_row(db)
    if row is None:
        row = AnalyticsSettings(id=1)
        db.add(row)
        for key, value in DEFAULTS.items():
            setattr(row, key, value)
    for key in EDITABLE:
        if key in changes and changes[key] is not None:
            setattr(row, key, changes[key])
    row.updated_by = actor_id
    db.flush()
    return config(db)


def usage(db: Session, user_id: int, month: date | None = None) -> AnalyticsUsage | None:
    return db.get(AnalyticsUsage, (user_id, month or month_key()))


def usage_json(db: Session, user_id: int, month: date | None = None) -> dict:
    row = usage(db, user_id, month)
    return {"questions": row.questions if row else 0,
            "prompt_tokens": row.prompt_tokens if row else 0,
            "completion_tokens": row.completion_tokens if row else 0,
            "cooldown_until": row.cooldown_until.isoformat()
            if row and row.cooldown_until else None}


def installation_questions(db: Session, month: date | None = None) -> int:
    value = db.scalar(select(func.coalesce(func.sum(AnalyticsUsage.questions), 0))
                      .where(AnalyticsUsage.month_start == (month or month_key())))
    return int(value or 0)


def _ensure_usage(db: Session, user_id: int, month: date) -> AnalyticsUsage:
    row = db.get(AnalyticsUsage, (user_id, month))
    if row is None:
        db.execute(pg_insert(AnalyticsUsage)
                   .values(user_id=user_id, month_start=month, questions=0,
                           prompt_tokens=0, completion_tokens=0)
                   .on_conflict_do_nothing())
        db.flush()
        row = db.get(AnalyticsUsage, (user_id, month))
    return row


def add_usage(db: Session, user_id: int, *, questions: int = 0, prompt_tokens: int = 0,
              completion_tokens: int = 0, month: date | None = None) -> AnalyticsUsage:
    month = month or month_key()
    _ensure_usage(db, user_id, month)
    db.execute(
        AnalyticsUsage.__table__.update()
        .where(AnalyticsUsage.user_id == user_id, AnalyticsUsage.month_start == month)
        .values(questions=AnalyticsUsage.questions + max(0, questions),
                prompt_tokens=AnalyticsUsage.prompt_tokens + max(0, prompt_tokens),
                completion_tokens=AnalyticsUsage.completion_tokens + max(0, completion_tokens),
                updated_at=now()))
    db.flush()
    return usage(db, user_id, month)


def set_cooldown(db: Session, user_id: int, until: datetime) -> None:
    month = month_key()
    _ensure_usage(db, user_id, month)
    db.execute(AnalyticsUsage.__table__.update()
               .where(AnalyticsUsage.user_id == user_id, AnalyticsUsage.month_start == month)
               .values(cooldown_until=until, updated_at=now()))
    db.flush()


def recent_count(db: Session, user_id: int, seconds: int = limits.WINDOW_SECONDS) -> int:
    from datetime import timedelta
    since = now() - timedelta(seconds=seconds)
    return int(db.scalar(select(func.count()).select_from(AnalyticsAttempt)
                         .where(AnalyticsAttempt.user_id == user_id,
                                AnalyticsAttempt.occurred_at >= since)) or 0)


def live_count(db: Session) -> int:
    from datetime import timedelta
    since = now() - timedelta(seconds=limits.STALE_SECONDS)
    return int(db.scalar(select(func.count()).select_from(AnalyticsAttempt)
                         .where(AnalyticsAttempt.finished_at.is_(None),
                                AnalyticsAttempt.occurred_at >= since)) or 0)


def reason(db: Session, user: AppUser) -> str | None:
    """Why this user cannot ask a text analytics question, or None."""
    cfg = config(db)
    if not cfg["enabled"]:
        return "disabled"
    if not user.is_active:
        return "inactive"
    if not user.analytics_enabled:
        return "no_grant"
    if user.analytics_self_disabled:
        return "self_disabled"
    used = usage(db, user.id)
    month = month_key()
    verdict = limits.check_quota(
        install_used=installation_questions(db, month),
        install_limit=cfg["monthly_questions"],
        user_used=used.questions if used else 0,
        user_limit=user.analytics_questions_limit,
    )
    if not verdict.allowed:
        return verdict.reason
    rate = limits.check_rate(now=now(), recent_count=recent_count(db, user.id),
                             cooldown_until=used.cooldown_until if used else None)
    return rate.reason if not rate.allowed else None


def analysis_reason(db: Session, user: AppUser) -> str | None:
    """Why result analysis cannot run right now, or None.

    Feature 078: result analysis is a separate surface from the 076 question feature, so the
    installation switch and the per-user grant of "Analytics questions" do not hide the analysis
    button. Its cost is still governed by the same monthly caps and rate limit, and a user who
    turned the AI questions off for their account keeps them off."""
    if not user.is_active:
        return "inactive"
    cfg = config(db)
    used = usage(db, user.id)
    month = month_key()
    verdict = limits.check_quota(
        install_used=installation_questions(db, month),
        install_limit=cfg["monthly_questions"],
        user_used=used.questions if used else 0,
        user_limit=user.analytics_questions_limit,
    )
    if not verdict.allowed:
        return verdict.reason
    rate = limits.check_rate(now=now(), recent_count=recent_count(db, user.id),
                             cooldown_until=used.cooldown_until if used else None)
    return rate.reason if not rate.allowed else None


def analysis_status(db: Session, user: AppUser) -> dict:
    """The availability of the result-analysis surface, for the report panel (feature 077)."""
    provider = get_settings()
    ai_enabled = bool(getattr(provider, "ai_enabled", False))
    opp = bool(getattr(provider, "opp_base_url", None))
    why = analysis_reason(db, user)
    if why is None and not ai_enabled:
        why = "ai_disabled"
    if why is None and not opp:
        why = "opp_not_configured"
    return {"available": why is None, "reason": why, "opp_configured": opp,
            "ai_enabled": ai_enabled}


def status(db: Session, user: AppUser) -> dict:
    cfg = config(db)
    used = usage(db, user.id)
    provider = get_settings()
    why = reason(db, user)
    return {
        "installed": cfg["enabled"],
        "granted": bool(user.analytics_enabled),
        "self_disabled": bool(user.analytics_self_disabled),
        "enabled": why is None,
        "model_configured": provider.ai_enabled,
        "model": getattr(provider, "ai_model_effective", None),
        "store_questions": bool(cfg["store_questions"]),
        "analysis": analysis_status(db, user),
        "language": "auto",
        "questions": {"used": used.questions if used else 0,
                      "limit": user.analytics_questions_limit,
                      "left": max(0, user.analytics_questions_limit
                                  - (used.questions if used else 0))},
        "installation": {"questions_used": installation_questions(db),
                         "questions_limit": cfg["monthly_questions"]},
        "reason": why,
        "retry_after_seconds": limits.COOLDOWN_SECONDS if why == "rate_limited" else None,
        "limits": {"max_seconds": limits.MAX_SECONDS, "max_bytes": limits.MAX_BYTES,
                   "per_window": limits.PER_WINDOW, "window_seconds": limits.WINDOW_SECONDS,
                   "cooldown_seconds": limits.COOLDOWN_SECONDS,
                   "max_ranking": limits.MAX_RANKING},
        "kinds": list(KINDS),
    }


def user_json(db: Session, user: AppUser) -> dict:
    used = usage_json(db, user.id)
    return {
        "id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role,
        "analytics_enabled": bool(user.analytics_enabled),
        "analytics_self_disabled": bool(user.analytics_self_disabled),
        "usage": {"questions": used["questions"], "prompt_tokens": used["prompt_tokens"],
                  "completion_tokens": used["completion_tokens"]},
        "limits": {"questions": user.analytics_questions_limit},
    }
