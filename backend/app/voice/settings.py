"""The voice settings, grants and monthly usage (feature 069).

The installation row is read with defaults when absent, so an installation that never opened the
card behaves as "voice off". The provider key lives in the environment (research R3); this module
only says whether it is configured.
"""
from __future__ import annotations

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AppUser, VoiceSettings, VoiceUsage
from app.voice import limits

DEFAULTS = {
    "enabled": False,
    "provider": "deepseek",
    "language": "auto",
    "spoken_replies": False,
    "monthly_minutes": 300,
    "desktop_visible": False,
    "store_transcripts": True,
}
EDITABLE = ("enabled", "provider", "language", "spoken_replies", "monthly_minutes",
            "desktop_visible", "store_transcripts")


def today() -> date:
    return datetime.now(ZoneInfo(get_settings().timezone)).date()


def month_key(day: date | None = None) -> date:
    return limits.month_start(day or today())


def now() -> datetime:
    return datetime.now(UTC)


def get_row(db: Session) -> VoiceSettings | None:
    return db.get(VoiceSettings, 1)


def config(db: Session) -> dict:
    """The effective settings (defaults when the row does not exist)."""
    row = get_row(db)
    if row is None:
        return dict(DEFAULTS)
    return {key: getattr(row, key) for key in EDITABLE}


def update(db: Session, actor_id: int, changes: dict) -> dict:
    row = get_row(db)
    if row is None:
        row = VoiceSettings(id=1)
        db.add(row)
        for key, value in DEFAULTS.items():
            setattr(row, key, value)
    for key in EDITABLE:
        if key in changes and changes[key] is not None:
            setattr(row, key, changes[key])
    row.updated_by = actor_id
    db.flush()
    return config(db)


def usage(db: Session, user_id: int, month: date | None = None) -> VoiceUsage | None:
    return db.get(VoiceUsage, (user_id, month or month_key()))


def usage_json(db: Session, user_id: int, month: date | None = None) -> dict:
    row = usage(db, user_id, month)
    return {"minutes": float(row.minutes) if row else 0.0,
            "commands": row.commands if row else 0,
            "cooldown_until": row.cooldown_until.isoformat()
            if row and row.cooldown_until else None}


def installation_minutes(db: Session, month: date | None = None) -> float:
    value = db.scalar(select(func.coalesce(func.sum(VoiceUsage.minutes), 0))
                      .where(VoiceUsage.month_start == (month or month_key())))
    return float(value or 0)


def _ensure_usage(db: Session, user_id: int, month: date) -> VoiceUsage:
    row = db.get(VoiceUsage, (user_id, month))
    if row is None:
        db.execute(pg_insert(VoiceUsage)
                   .values(user_id=user_id, month_start=month, minutes=0, commands=0)
                   .on_conflict_do_nothing())
        db.flush()
        row = db.get(VoiceUsage, (user_id, month))
    return row


def add_usage(db: Session, user_id: int, *, minutes: float, commands: int,
              month: date | None = None) -> VoiceUsage:
    month = month or month_key()
    _ensure_usage(db, user_id, month)
    db.execute(
        VoiceUsage.__table__.update()
        .where(VoiceUsage.user_id == user_id, VoiceUsage.month_start == month)
        .values(minutes=VoiceUsage.minutes + max(0.0, minutes),
                commands=VoiceUsage.commands + max(0, commands), updated_at=func.now()))
    db.flush()
    return _ensure_usage(db, user_id, month)


def set_cooldown(db: Session, user_id: int, until: datetime,
                 month: date | None = None) -> None:
    month = month or month_key()
    _ensure_usage(db, user_id, month)
    db.execute(VoiceUsage.__table__.update()
               .where(VoiceUsage.user_id == user_id, VoiceUsage.month_start == month)
               .values(cooldown_until=until, updated_at=func.now()))
    db.flush()


def reason(db: Session, user: AppUser, *, check_rate: bool = True) -> str | None:
    """Why this user cannot use the mic right now, or None."""
    cfg = config(db)
    settings = get_settings()
    if not cfg["enabled"]:
        return "disabled"
    if not settings.voice_available:
        return "no_key"
    if not user.is_active:
        return "inactive"
    if not user.voice_enabled:
        return "not_granted"
    if user.voice_self_disabled:
        return "self_disabled"
    usage_row = usage(db, user.id)
    used = float(usage_row.minutes) if usage_row else 0.0
    commands = usage_row.commands if usage_row else 0
    if installation_minutes(db) >= cfg["monthly_minutes"]:
        return "installation_cap"
    if used >= user.voice_minutes_limit or commands >= user.voice_commands_limit:
        return "user_cap"
    if check_rate:
        verdict = limits.check_rate(now=now(),
                                    recent_count=recent_count(db, user.id),
                                    cooldown_until=usage_row.cooldown_until
                                    if usage_row else None)
        if not verdict.allowed:
            return verdict.reason
    return None


def retry_after(db: Session, user: AppUser) -> int | None:
    row = usage(db, user.id)
    if row is None or row.cooldown_until is None:
        return None
    seconds = int((row.cooldown_until - now()).total_seconds())
    return max(1, seconds) if seconds > 0 else None


def recent_count(db: Session, user_id: int, seconds: int = limits.WINDOW_SECONDS) -> int:
    from app.models import VoiceCommand

    since = now().timestamp() - seconds
    return int(db.scalar(
        select(func.count()).select_from(VoiceCommand).where(
            VoiceCommand.user_id == user_id,
            VoiceCommand.occurred_at >= datetime.fromtimestamp(since, UTC))) or 0)


def live_count(db: Session) -> int:
    from app.models import VoiceCommand

    since = now().timestamp() - limits.STALE_SECONDS
    return int(db.scalar(
        select(func.count()).select_from(VoiceCommand).where(
            VoiceCommand.finished_at.is_(None),
            VoiceCommand.occurred_at >= datetime.fromtimestamp(since, UTC))) or 0)


def status(db: Session, user: AppUser) -> dict:
    """What the browser needs to decide whether to render the mic."""
    cfg = config(db)
    installed = get_settings().voice_available
    pending = reason(db, user)
    month = month_key()
    used = usage_json(db, user.id, month)
    install_used = installation_minutes(db, month)
    return {
        "installed": installed,
        "key_configured": get_settings().voice_key_configured,
        "granted": bool(user.voice_enabled),
        "self_disabled": bool(user.voice_self_disabled),
        "enabled": pending is None,
        "desktop_visible": cfg["desktop_visible"],
        "language": cfg["language"],
        "spoken_replies": cfg["spoken_replies"],
        "store_transcripts": cfg["store_transcripts"],
        "minutes": {"used": round(used["minutes"], 2),
                    "limit": user.voice_minutes_limit,
                    "left": round(max(0.0, user.voice_minutes_limit - used["minutes"]), 2)},
        "commands": {"used": used["commands"], "limit": user.voice_commands_limit,
                     "left": max(0, user.voice_commands_limit - used["commands"])},
        "installation": {"minutes_used": round(install_used, 2),
                         "minutes_limit": cfg["monthly_minutes"]},
        "reason": pending,
        "retry_after_seconds": retry_after(db, user) if pending == "rate_limited" else None,
        "limits": {"max_seconds": 20, "max_bytes": 1_048_576,
                   "per_window": limits.PER_WINDOW,
                   "window_seconds": limits.WINDOW_SECONDS,
                   "cooldown_seconds": limits.COOLDOWN_SECONDS},
    }


def access_json(db: Session, user: AppUser) -> dict:
    """The shape the user page's grant form reads (enabled + caps + this month's usage)."""
    used = usage_json(db, user.id)
    return {
        "enabled": bool(user.voice_enabled),
        "self_disabled": bool(user.voice_self_disabled),
        "minutes_limit": user.voice_minutes_limit,
        "commands_limit": user.voice_commands_limit,
        "usage": {"minutes": used["minutes"], "commands": used["commands"],
                  "cooldown_until": used["cooldown_until"]},
    }


def user_json(db: Session, user: AppUser) -> dict:
    used = usage_json(db, user.id)
    return {
        "id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role,
        "voice_enabled": bool(user.voice_enabled),
        "voice_self_disabled": bool(user.voice_self_disabled),
        "months": {"minutes": round(used["minutes"], 2), "commands": used["commands"]},
        "limits": {"minutes": user.voice_minutes_limit,
                   "commands": user.voice_commands_limit},
    }
