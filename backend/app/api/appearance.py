"""Installation appearance (feature 030): the palette preset, chosen by the super user.

Singleton row (`appearance_settings`), the `telegram_settings` precedent: a super-user `GET`/`PUT`
pair and an audit event. The value is also exposed by `GET /api/config`, because the shared view is
unauthenticated and must render with the installation's preset.
"""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth.deps import client_ip, require_superuser
from app.db import DB
from app.errors import validation
from app.i18n import current
from app.models import (
    DEFAULT_TEXT_SIZE,
    PALETTE_PRESET_IDS,
    TEXT_SIZES,
    AppearanceSettings,
    AppUser,
)
from app.services import audit

router = APIRouter()

UNKNOWN_PRESET = {
    "es": "Esa paleta no existe. Elige una de las disponibles.",
    "en": "That palette does not exist. Choose one of the available ones.",
}


class AppearanceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    palette_preset: str = Field(max_length=32)


class TextSizeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text_size: str = Field(max_length=12)


def preset_ids() -> tuple[str, ...]:
    """The preset ids, from the product data (`app/reports/palette.py`) both renderers read."""
    try:
        from app.reports.palette import PRESET_IDS
    except ImportError:   # the model keeps the mirror for exactly this fallback
        return PALETTE_PRESET_IDS
    return tuple(PRESET_IDS)


def preset_of(db: Session) -> str:
    """The installation's preset; a missing row behaves as the default (`impacto`)."""
    row = db.get(AppearanceSettings, 1)
    return row.palette_preset if row is not None else PALETTE_PRESET_IDS[0]


def text_size_of(db: Session) -> str:
    """Feature 065: the installation's dashboard text size; `grande` when the row is missing."""
    row = db.get(AppearanceSettings, 1)
    return row.text_size if row is not None and row.text_size else DEFAULT_TEXT_SIZE


def _set_text_size(db: Session, actor: AppUser, value: str) -> str:
    row = db.get(AppearanceSettings, 1, with_for_update=True)
    previous = row.text_size if row is not None and row.text_size else DEFAULT_TEXT_SIZE
    if row is None:
        row = AppearanceSettings(id=1, text_size=value)
        db.add(row)
    else:
        row.text_size = value
    row.updated_by = actor.id
    return previous


@router.get("/api/admin/appearance")
def get_appearance(_actor: AppUser = Depends(require_superuser), db: Session = DB):
    return {"palette_preset": preset_of(db), "presets": list(preset_ids()),
            "text_size": text_size_of(db), "text_sizes": list(TEXT_SIZES)}


@router.put("/api/admin/appearance")
def put_appearance(
    body: AppearanceIn,
    request: Request,
    actor: AppUser = Depends(require_superuser),
    db: Session = DB,
):
    if body.palette_preset not in preset_ids():
        raise validation({"palette_preset": "invalid"}, UNKNOWN_PRESET[current()])

    row = db.get(AppearanceSettings, 1, with_for_update=True)
    previous = row.palette_preset if row is not None else PALETTE_PRESET_IDS[0]
    if row is None:
        row = AppearanceSettings(id=1, palette_preset=body.palette_preset)
        db.add(row)
    else:
        row.palette_preset = body.palette_preset
    row.updated_by = actor.id
    audit.record(db, "appearance_updated", actor_id=actor.id, ip=client_ip(request),
                 detail={"palette_preset": {"from": previous, "to": body.palette_preset}})
    return {"palette_preset": row.palette_preset,
            "text_size": row.text_size or DEFAULT_TEXT_SIZE}


@router.get("/api/admin/settings/text-size")
def get_text_size(_actor: AppUser = Depends(require_superuser), db: Session = DB):
    return {"text_size": text_size_of(db), "text_sizes": list(TEXT_SIZES)}


@router.put("/api/admin/settings/text-size")
def set_text_size(body: TextSizeIn, request: Request,
                  actor: AppUser = Depends(require_superuser), db: Session = DB):
    """The installation default every dashboard, share link, widget and PDF starts from."""
    if body.text_size not in TEXT_SIZES:
        raise validation({"text_size": "invalid"},
                         {"es": "Ese tamaño de texto no existe.",
                          "en": "That text size does not exist."}[current()])
    previous = _set_text_size(db, actor, body.text_size)
    audit.record(db, "appearance_updated", actor_id=actor.id, ip=client_ip(request),
                 detail={"text_size": {"from": previous, "to": body.text_size}})
    return {"text_size": body.text_size}
