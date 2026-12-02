"""The installation's logo (feature 066): one logo, set by the super user, shown everywhere.

This module is the single answer to "what is this installation's logo?". Every door — the admin
card, the public document, the asset routes, the PDF renderer and the mailer — comes through here,
so the precedence (uploaded → `LOGO_URL` → built-in tile), the validation and the cache addresses
cannot diverge.

The image rules are feature 044's, reused rather than copied: `assets.sniff` decides the real type
from the magic bytes and `assets.sanitise_svg` applies the published allow-list. Rasters are
re-encoded with Pillow (already in the image as ReportLab's dependency), which strips the metadata
of the file the super user selected.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import io
import json
from dataclasses import dataclass
from typing import Any

from PIL import Image, ImageOps
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    BRANDING_SLOTS,
    BRANDING_TEXT_MODES,
    DEFAULT_LOGO_TEXT_MODE,
    FAVICON_SIZES,
    AppearanceSettings,
    AppUser,
    BrandingLogo,
    BrandingLogoAsset,
)
from app.projects import assets

MAX_BYTES = 512 * 1024
MIN_RASTER = 128
#: A decompression bomb: a tiny file can declare enormous dimensions. A logo never needs more.
MAX_PIXELS = 40_000_000
#: The two raster renditions, by their variant name and long side (feature 066, FR-004).
RASTER_SIZES = {"64": 64, "256": 256}
#: A logo further from square than this is usually a wordmark; a square crop would be unreadable.
FAVICON_MAX_ASPECT = 2.0
PNG = "image/png"
SVG = "image/svg+xml"
#: A base64 body carries the file at ~4/3 its size; the raster companion of an SVG can add one more.
MAX_BASE64_CHARS = 1_400_000


@dataclass(frozen=True)
class Problem:
    """One reason an upload cannot be stored; the card shows `reason` translated + `detail`."""

    reason: str
    detail: str = ""


class UploadRefused(Exception):
    def __init__(self, problems: list[Problem]) -> None:
        self.problems = problems
        super().__init__(problems[0].reason if problems else "invalid")


@dataclass(frozen=True)
class Prepared:
    """What the store step needs: the row's facts and the bytes to serve, by variant."""

    kind: str
    content_type: str
    width: int
    height: int
    uploaded_bytes: int
    sha256: str
    assets: dict[str, tuple[str, int, int, bytes]]


def decode(data: str) -> bytes:
    """The base64 body as bytes; a body that is not base64 is refused like a corrupt image."""
    try:
        return base64.b64decode("".join(data.split()), validate=True)
    except (binascii.Error, ValueError):
        raise UploadRefused([Problem("corrupt", "base64")]) from None


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    # A fresh image built from the decoded one: EXIF, ICC and text chunks do not survive.
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def _raster_assets(data: bytes, *, favicons: bool) -> tuple[dict[str, tuple[str, int, int, bytes]],
                                                            int, int]:
    """Re-encode every rendition of a raster; the measured size and the reason if it fails."""
    try:
        with Image.open(io.BytesIO(data)) as opened:
            if opened.width * opened.height > MAX_PIXELS:
                raise UploadRefused([Problem("raster_too_large",
                                             f"{opened.width}x{opened.height}")])
            opened.load()
            image = ImageOps.exif_transpose(opened).convert("RGBA")
    except UploadRefused:
        raise
    except Exception:
        raise UploadRefused([Problem("corrupt", "")]) from None

    width, height = image.size
    if width < MIN_RASTER or height < MIN_RASTER:
        raise UploadRefused([Problem("raster_too_small", f"{width}x{height}")])

    out: dict[str, tuple[str, int, int, bytes]] = {}
    for name, long_side in RASTER_SIZES.items():
        copy = image.copy()
        copy.thumbnail((long_side, long_side), Image.LANCZOS)
        out[name] = (PNG, copy.width, copy.height, _png(copy))

    if favicons and max(width, height) / min(width, height) <= FAVICON_MAX_ASPECT:
        edge = min(width, height)
        left, top = (width - edge) // 2, (height - edge) // 2
        square = image.crop((left, top, left + edge, top + edge))
        for size in FAVICON_SIZES:
            icon = square.resize((size, size), Image.LANCZOS)
            out[f"favicon{size}"] = (PNG, size, size, _png(icon))
    return out, width, height


def _svg_assets(data: bytes, filename: str) -> dict[str, tuple[str, int, int, bytes]]:
    try:
        safe = assets.sanitise_svg(data, filename)
    except assets.AssetRefused as exc:
        raise UploadRefused([Problem("svg_refused", exc.detail or exc.reason)]) from None
    return {"svg": (SVG, 0, 0, safe), "favicon32": (SVG, 0, 0, safe)}


def prepare(data: bytes, *, filename: str, raster: bytes | None = None) -> Prepared:
    """Validate the chosen file and return what to store, or the reasons it cannot be stored."""
    if not data:
        raise UploadRefused([Problem("not_image", filename)])
    if len(data) > MAX_BYTES:
        raise UploadRefused([Problem("too_large", f"{len(data)}")])

    try:
        kind = assets.sniff(data, filename)
    except assets.AssetRefused:
        raise UploadRefused([Problem("not_image", filename)]) from None

    if kind == "svg":
        stored = _svg_assets(data, filename)
        width = height = 0
        if raster is not None:
            if len(raster) > MAX_BYTES:
                raise UploadRefused([Problem("too_large", f"{len(raster)}")])
            companions, width, height = _raster_assets(raster, favicons=True)
            # The vector is the icon; the companion only supplies the raster renditions and the
            # larger favicons (the 32 px icon stays the crisp vector).
            companions.pop("favicon32", None)
            stored.update(companions)
        return Prepared(kind="svg", content_type=SVG, width=width, height=height,
                        uploaded_bytes=len(data), sha256=_sha(data), assets=stored)

    variants, width, height = _raster_assets(data, favicons=True)
    return Prepared(kind="raster", content_type=PNG, width=width, height=height,
                    uploaded_bytes=len(data), sha256=_sha(data), assets=variants)


def store(db: Session, actor: AppUser, *, slot: str, prepared: Prepared) -> BrandingLogo:
    """Replace the slot's logo and its renditions in one transaction (keeps no history)."""
    if slot not in BRANDING_SLOTS:
        raise UploadRefused([Problem("invalid_slot", slot)])
    if slot == "dark" and db.get(BrandingLogo, "light") is None:
        raise UploadRefused([Problem("dark_requires_light", "")])

    db.execute(delete(BrandingLogoAsset).where(BrandingLogoAsset.slot == slot))
    row = db.get(BrandingLogo, slot)
    if row is None:
        row = BrandingLogo(slot=slot)
        db.add(row)
    row.kind = prepared.kind
    row.content_type = prepared.content_type
    row.width = prepared.width
    row.height = prepared.height
    row.uploaded_bytes = prepared.uploaded_bytes
    row.sha256 = prepared.sha256
    row.created_by = actor.id
    db.flush()
    for variant, (content_type, width, height, data) in prepared.assets.items():
        db.add(BrandingLogoAsset(slot=slot, variant=variant, content_type=content_type,
                                 width=width, height=height, bytes=data, sha256=_sha(data)))
    db.flush()
    return row


def remove(db: Session, slot: str) -> BrandingLogo | None:
    """Drop the slot's upload (the target and its renditions). Returns the removed row."""
    row = db.get(BrandingLogo, slot)
    if row is None:
        return None
    if slot == "light":
        # The dark variant is a variant of the light logo; it cannot outlive it.
        dark = db.get(BrandingLogo, "dark")
        if dark is not None:
            db.execute(delete(BrandingLogoAsset).where(BrandingLogoAsset.slot == "dark"))
            db.delete(dark)
    db.execute(delete(BrandingLogoAsset).where(BrandingLogoAsset.slot == slot))
    db.delete(row)
    db.flush()
    return row


def text_mode_of(db: Session) -> str:
    row = db.get(AppearanceSettings, 1)
    mode = row.logo_text_mode if row is not None else None
    return mode if mode in BRANDING_TEXT_MODES else DEFAULT_LOGO_TEXT_MODE


def _url(size: str, theme: str, sha: str) -> str:
    return f"/api/branding/logo?theme={theme}&size={size}&v={sha[:12]}"


def _favicon_url(size: int, sha: str) -> str:
    return f"/api/branding/favicon?size={size}&v={sha[:12]}"


def _asset(db: Session, slot: str, variant: str) -> BrandingLogoAsset | None:
    return db.get(BrandingLogoAsset, (slot, variant))


def _asset_index(db: Session, slot: str) -> dict[str, tuple[str, str]]:
    """The slot's renditions as `variant -> (sha, content type)`, without transferring the bytes.

    This runs on every page load (the public document), so it must not read the image columns.
    """
    rows = db.execute(select(BrandingLogoAsset.variant, BrandingLogoAsset.sha256,
                             BrandingLogoAsset.content_type)
                      .where(BrandingLogoAsset.slot == slot)).all()
    return {variant: (sha, content_type) for variant, sha, content_type in rows}


def _logo_view(db: Session, row: BrandingLogo) -> dict[str, Any]:
    index = _asset_index(db, row.slot)
    if row.kind == "svg":
        sha = index.get("svg", (row.sha256, SVG))[0]
        url = _url("256", row.slot, sha)
        urls = {"64": url, "256": url}
    else:
        urls = {name: _url(name, row.slot, index.get(name, (row.sha256, PNG))[0])
                for name in RASTER_SIZES}
    return {"kind": row.kind, "width": row.width, "height": row.height, "urls": urls}


def _favicon_view(db: Session) -> dict[str, dict[str, str]] | None:
    index = _asset_index(db, "light")
    found: dict[str, dict[str, str]] = {}
    for size in FAVICON_SIZES:
        entry = index.get(f"favicon{size}")
        if entry is not None:
            found[str(size)] = {"url": _favicon_url(size, entry[0]), "type": entry[1]}
    return found or None


def _server_kind(url: str) -> str:
    return "svg" if url.lower().split("?", 1)[0].endswith(".svg") else "raster"


def resolve(db: Session) -> dict[str, Any]:
    """The public branding document: names, text mode, logo by theme/size and the favicon."""
    settings = get_settings()
    base: dict[str, Any] = {
        "product_name": settings.product_name,
        "organization_name": settings.organization_name,
        "text_mode": text_mode_of(db),
    }
    light = db.get(BrandingLogo, "light")
    if light is not None:
        dark = db.get(BrandingLogo, "dark")
        return {
            **base,
            "logo": {
                "source": "upload",
                "server_url": None,
                "light": _logo_view(db, light),
                "dark": _logo_view(db, dark) if dark is not None else None,
            },
            "favicon": _favicon_view(db),
        }

    server_url = (settings.logo_url or "").strip() or None
    if server_url:
        url = server_url
        return {
            **base,
            "logo": {
                "source": "url",
                "server_url": server_url,
                "light": {"kind": _server_kind(url), "width": 0, "height": 0,
                          "urls": {"64": url, "256": url}},
                "dark": None,
            },
            "favicon": None,
        }
    return {**base, "logo": {"source": "default", "server_url": None, "light": None,
                             "dark": None}, "favicon": None}


def etag(db: Session) -> str:
    """A version of the whole brand, so `/api/branding` can answer 304 and bust its own cache."""
    settings = get_settings()
    state: dict[str, Any] = {
        "product": settings.product_name, "organization": settings.organization_name,
        "logo_url": settings.logo_url, "text_mode": text_mode_of(db), "logos": {},
    }
    for slot in ("light", "dark"):
        row = db.get(BrandingLogo, slot)
        if row is not None:
            state["logos"][slot] = {
                "sha": row.sha256, "kind": row.kind,
                "assets": {variant: sha for variant, (sha, _) in
                           _asset_index(db, slot).items()},
            }
    digest = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
    return digest


def asset_for(db: Session, slot: str, size: str,
              raster: bool = False) -> BrandingLogoAsset | None:
    """The bytes to serve for `size`; a vector returns the sanitised file unless `raster` is asked.

    `raster=True` is the mailer's choice: an email client may not render an SVG, so the companion
    raster the app rendered at upload time is preferred when it exists.
    """
    row = db.get(BrandingLogo, slot)
    if row is None:
        return None
    if row.kind == "svg":
        companion = _asset(db, slot, "256") if raster else None
        return companion if companion is not None else _asset(db, slot, "svg")
    variant = size if size in RASTER_SIZES else "256"
    return _asset(db, slot, variant)


def favicon_for(db: Session, size: int) -> BrandingLogoAsset | None:
    return _asset(db, "light", f"favicon{size}")


def pdf_logo(db: Session) -> bytes | None:
    """The bytes the PDF header embeds: the raster rendition of the light logo, if there is one.

    A vector logo without the browser-rendered companion has no raster the backend can embed
    (ReportLab reads rasters, not SVG); the renderer then falls back to the names, exactly as it
    did before this feature.
    """
    light = db.get(BrandingLogo, "light")
    if light is None:
        return None
    # A vector's served asset is the SVG; the PDF needs the companion raster, when there is one.
    found = _asset(db, "light", "256")
    if found is None or found.content_type != PNG:
        return None
    return found.bytes


def mail_logo(db: Session, base: str | None) -> str | None:
    """The absolute address an email embeds, or the `LOGO_URL` fallback the mailer already had."""
    from app.mail import send as mail_send

    light = db.get(BrandingLogo, "light")
    if light is not None and base and base.startswith(("https://", "http://")):
        # A vector is served as a vector to the browser (crisp) but an email client may drop it,
        # so the mail asks for the companion raster when the upload brought one.
        companion = _asset(db, "light", "256") if light.kind == "svg" else None
        asset = companion or asset_for(db, "light", "256")
        query = "&raster=1" if companion is not None else ""
        return f'{base.rstrip("/")}/api/branding/logo?theme=light&size=256&v=' \
               f'{(asset.sha256 if asset is not None else light.sha256)[:12]}{query}'
    return mail_send.logo_src(get_settings().logo_url, base)


def admin_body(db: Session) -> dict[str, Any]:
    """The super user's view: the public document plus what the card needs to show and audit."""
    body = resolve(db)
    body["text_modes"] = list(BRANDING_TEXT_MODES)
    source = body["logo"]["source"]
    body["source"] = source
    body["server_url"] = body["logo"]["server_url"]
    body["light"] = None
    body["dark"] = None
    if source == "upload":
        for slot in ("light", "dark"):
            row = db.get(BrandingLogo, slot)
            if row is None:
                continue
            view = body["logo"][slot] or {}
            body[slot] = {
                **view,
                "kind": row.kind,
                "content_type": row.content_type,
                "width": row.width,
                "height": row.height,
                "bytes": row.uploaded_bytes,
                "created_at": row.created_at.isoformat() if row.created_at else None,
                "updated_at": row.updated_at.isoformat() if row.updated_at else None,
            }
    elif source == "url":
        body["light"] = body["logo"]["light"]
    return body
