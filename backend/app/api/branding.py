"""Installation branding (feature 066): the logo the super user sets, and what every viewer reads.

Two public reads let the browser paint the installation's identity without a session — the small
branding document and the image itself — and the admin writes are the super user's. Every answer
comes from `app.services.branding`, so the API, the PDF and the mailer cannot diverge.
"""
from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth.deps import client_ip, require_superuser
from app.db import DB
from app.errors import ApiError, not_found, validation
from app.i18n import M
from app.models import (
    BRANDING_SLOTS,
    BRANDING_TEXT_MODES,
    AppearanceSettings,
    AppUser,
)
from app.services import audit, branding

router = APIRouter()

IMMUTABLE = "public, max-age=31536000, immutable"
REVALIDATE = "public, no-cache"
DOCUMENT = "public, max-age=60, must-revalidate"


class LogoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slot: str = Field(default="light", max_length=10)
    filename: str = Field(max_length=200)
    data: str = Field(max_length=branding.MAX_BASE64_CHARS)
    #: An SVG is served as a vector; the browser also renders it to a PNG so the PDF, which embeds
    #: rasters, and the larger favicons can use it. Optional for a direct API caller.
    raster: str | None = Field(default=None, max_length=branding.MAX_BASE64_CHARS)


class TextModeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: str = Field(max_length=20)


def _invalid(problems: list[branding.Problem]) -> ApiError:
    return ApiError(
        422, "branding_invalid", M("branding.invalid"),
        extra={"problems": [{"reason": p.reason, "detail": p.detail} for p in problems]},
    )


def _slot(value: str) -> str:
    if value not in BRANDING_SLOTS:
        raise validation({"slot": "invalid"}, M("branding.unknown_slot"))
    return value


@router.get("/api/branding")
def public_branding(request: Request, response: Response, db: Session = DB):
    """The installation's names, text mode, logo and favicon. One small cached document."""
    version = branding.etag(db)
    tag = f'"{version}"'
    headers = {"ETag": tag, "Cache-Control": DOCUMENT}
    if request.headers.get("if-none-match") == tag:
        return Response(status_code=304, headers=headers)
    for key, value in headers.items():
        response.headers[key] = value
    return branding.resolve(db)


@router.get("/api/branding/logo")
def logo(size: str = Query(default="256"), theme: str = Query(default="light"),
         v: str | None = Query(default=None), raster: bool = Query(default=False),
         db: Session = DB):
    """The stored rendition. The address carries the content hash, so a change shows at once.

    `raster=1` asks for the PNG companion of a vector logo; the mailer uses it because some email
    clients do not render SVG.
    """
    if theme not in BRANDING_SLOTS:
        raise validation({"theme": "invalid"}, M("branding.unknown_slot"))
    if size not in ("64", "256"):
        raise validation({"size": "invalid"}, M("branding.unknown_size"))
    asset = branding.asset_for(db, theme, size, raster=raster)
    if asset is None and theme == "dark":     # the light logo is the floor of the dark surface
        asset = branding.asset_for(db, "light", size)
    if asset is None:
        raise not_found(M("branding.no_logo"))
    return _file(asset, v)


@router.get("/api/branding/favicon")
def favicon(size: int = Query(default=32), v: str | None = Query(default=None), db: Session = DB):
    if size not in (32, 180, 192):
        raise validation({"size": "invalid"}, M("branding.unknown_size"))
    asset = branding.favicon_for(db, size)
    if asset is None:
        raise not_found(M("branding.no_logo"))
    return _file(asset, v)


def _file(asset, v: str | None) -> Response:
    """The bytes with the cache rule of the contract: immutable only for the current hash."""
    current = asset.sha256[:12]
    return Response(
        asset.bytes,
        media_type=asset.content_type,
        headers={"ETag": f'"{asset.sha256}"',
                 "Cache-Control": IMMUTABLE if v == current else REVALIDATE},
    )


@router.get("/api/admin/branding")
def get_branding(_actor: AppUser = Depends(require_superuser), db: Session = DB):
    return branding.admin_body(db)


@router.post("/api/admin/branding/logo", status_code=201)
def upload_logo(
    body: LogoIn,
    request: Request,
    actor: AppUser = Depends(require_superuser),
    db: Session = DB,
):
    slot = _slot(body.slot)
    try:
        data = branding.decode(body.data)
        raster = branding.decode(body.raster) if body.raster else None
        prepared = branding.prepare(data, filename=body.filename, raster=raster)
        row = branding.store(db, actor, slot=slot, prepared=prepared)
    except branding.UploadRefused as exc:
        raise _invalid(exc.problems) from None

    audit.record(
        db, "branding_logo_set", actor_id=actor.id, ip=client_ip(request),
        detail={"slot": slot, "kind": row.kind, "content_type": row.content_type,
                "bytes": row.uploaded_bytes, "width": row.width, "height": row.height},
    )
    return branding.admin_body(db)


@router.delete("/api/admin/branding/logo")
def remove_logo(
    request: Request,
    slot: str = Query(default="light"),
    actor: AppUser = Depends(require_superuser),
    db: Session = DB,
):
    slot = _slot(slot)
    row = branding.remove(db, slot)
    if row is None:
        raise not_found(M("branding.nothing_to_remove"))
    audit.record(db, "branding_logo_removed", actor_id=actor.id, ip=client_ip(request),
                 detail={"slot": slot, "kind": row.kind})
    return branding.admin_body(db)


@router.put("/api/admin/branding/text-mode")
def set_text_mode(
    body: TextModeIn,
    request: Request,
    actor: AppUser = Depends(require_superuser),
    db: Session = DB,
):
    """Which text travels beside the logo; an installation-wide choice."""
    if body.mode not in BRANDING_TEXT_MODES:
        raise validation({"mode": "invalid"}, M("branding.unknown_mode"))
    row = db.get(AppearanceSettings, 1, with_for_update=True)
    previous = branding.text_mode_of(db)
    if row is None:
        row = AppearanceSettings(id=1)
        db.add(row)
    row.logo_text_mode = body.mode
    row.updated_by = actor.id
    audit.record(db, "appearance_updated", actor_id=actor.id, ip=client_ip(request),
                 detail={"logo_text_mode": {"from": previous, "to": body.mode}})
    return branding.admin_body(db)
