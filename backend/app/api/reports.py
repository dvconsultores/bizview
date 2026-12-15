"""Reports of the active workspace version (feature 005, contracts/api.md). Access follows the
dashboard catalogue (feature 002): administrators always, users by grant, or every user when the
report spec declares `access.roles: [user]`."""
import json
import logging
from collections.abc import Iterable
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Request, Response
from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.config import get_settings
from app.db import DB
from app.engine import direct, snapshot
from app.engine import report as engine
from app.errors import ApiError, not_found
from app.i18n import M
from app.images import cache as images_cache
from app.models import AppUser, Dashboard, ReportCache
from app.projects import fs
from app.reports import images as report_images
from app.reports import palette, pdf
from app.services import branding, dashboards
from app.workspace import service as workspace

router = APIRouter(prefix="/api/reports")
log = logging.getLogger("app.reports")


def _check_scope(db: Session, definition: dict) -> None:
    """048: a direct report may only read what its source's declaration exposes.

    The validator refused it when the project was checked; this refuses it again for a definition
    that reached the workspace some other way, so the answer does not depend on which door it
    came through."""
    cfg = definition.get("direct")
    if not isinstance(cfg, dict):
        return
    message = direct.scope_refusal(db, str(cfg.get("source", "")), cfg.get("tables") or {})
    if message:
        raise ApiError(409, "direct_not_allowed", message)


def report_context(db: Session, user: AppUser, report_id: str) -> engine.Context:
    """The report a caller may read, with its definition and access checks (features 005/002).

    Public since 069: analytics questions resolve against exactly the same report the dashboard
    renders and the user may open — no second access path.
    """
    return _context(db, user, report_id)


def _context(db: Session, user: AppUser, report_id: str) -> engine.Context:
    version = workspace.active_for_reads(db)
    dash = db.scalar(select(Dashboard).where(Dashboard.report_id == report_id))
    if version is None or dash is None or report_id not in version.artifacts.get("reports", {}):
        raise not_found(M("report.not_found"))
    ctx = engine.cached_context(version, report_id)
    _check_scope(db, ctx.definition)
    access = ctx.definition.get("access") or {}
    roles = access.get("roles") or ["admin"]
    # `grants: true` in the report means per-user grants are **also** required (schema:
    # "si además se requieren permisos por usuario"): skipping the check because the report lists
    # the `user` role let any user read a report meant to be granted one by one (found while
    # reviewing the owner's ventas-facturacion report, 2026-10-22).
    per_user = access.get("grants") is True
    if per_user or "user" not in roles or dash.status != "available":
        dashboards.check_open(db, user, dash)
    return ctx


def _today():
    return datetime.now(ZoneInfo(get_settings().timezone)).date()


def _cached(db: Session, ctx: engine.Context, key: str, version: str, kind: str, build,
            *, looked_up: bool = False, hit: dict | None = None):
    """The stored payload for this selection and data version, built and stored on a miss.
    `looked_up`: the cache was already read together with the data version (`hit`)."""
    if looked_up:
        if hit is not None:
            return hit
    else:
        row = db.get(ReportCache, (ctx.report_id, key, version, kind))
        if row is not None:
            return row.payload
    payload = jsonable_encoder(build())
    # One round trip: drop entries of older data versions and store this one (a concurrent
    # request for the same key stores the same payload, so a conflict is simply skipped).
    stale = (delete(ReportCache)
             .where(ReportCache.report_id == ctx.report_id, ReportCache.kind == kind,
                    ReportCache.data_version != version)
             .returning(ReportCache.report_id).cte("stale"))
    db.execute(pg_insert(ReportCache)
               .values(report_id=ctx.report_id, selection_hash=key, data_version=version,
                       kind=kind, payload=payload)
               .on_conflict_do_nothing()
               .add_cte(stale))
    return payload


def _table_data(db: Session, ctx: engine.Context, pairs: list[tuple[str, str]],
                sel, filters, table_compare: bool = True) -> dict:
    """Feature 067: one page of a ranking/table view's complete result for the table dialog.

    The dialog never inherits the chart's cut: `limit` and `top_n` are ignored here. Direct reports
    keep their BI-ready row cap, so the page is built over the rows the engine could read."""
    tz = get_settings().timezone
    view = engine.table_view(ctx, pairs)
    page, size, sort, direction, q = engine.table_query(pairs)
    version, updated = engine.data_version(db, ctx)
    # Feature 063b/067: the dialog is one more card, so it obeys the same source rule — the card
    # whose dimension was clicked keeps every value of that dimension, with the selected ones
    # marked by the web, while every other card's table is narrowed by the filter.
    sources = engine.source_components(pairs)
    owner = next((value for key, value in pairs if key == "component"), None)
    own = {dimension for dimension, card in sources.items() if owner and card == owner}
    shown = {dimension: values for dimension, values in filters.items() if dimension not in own}
    if ctx.direct is not None:
        key = engine.selection_hash(sel, shown, f"table:{owner or ''}") + ":table:c072"
        if not table_compare:
            key += ":tc0"
        payload = direct.cached_data(db, ctx, sel, shown, key, tz, full=True,
                                     table_compare=table_compare)
        table = engine.dialog_table_from_payload(ctx, payload, view, page=page, size=size,
                                                 sort=sort, direction=direction, q=q)
    else:
        table = engine.dialog_table(engine.routed(db, ctx), view, sel, shown, tz,
                                    page=page, size=size, sort=sort, direction=direction, q=q,
                                    table_compare=table_compare)
    return {"selection": sel.to_json(), "filters": filters,
            "render_reference": engine.render_reference(),
            "freshness": {"updated_at": updated, "data_version": version},
            "table": table, "etag": f'"{version}-table-{view.get("id") or "view"}"'}


def _offered_dimensions(node, out: set[str]) -> None:
    """Every dimension a view (or layout card) of the definition shows: the ones a reader can
    click to cross-filter."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "dimension" and isinstance(value, str):
                out.add(value)
            elif key == "dimensions" and isinstance(value, list):
                out.update(v for v in value if isinstance(v, str))
            else:
                _offered_dimensions(value, out)
    elif isinstance(node, list):
        for item in node:
            _offered_dimensions(item, out)


def public_pairs(ctx: engine.Context, params: Iterable[tuple[str, str]]) -> list[tuple[str, str]]:
    """Anonymous doors (share links, widgets) serve only what the author published.

    The interface hides the data table when `interactions.data_table` is false and only offers the
    declared filters and the dimensions shown on cards; without this gate the address alone could
    still page the complete table (`table=1`), drop the views' cut (`full=1`) or slice the figures
    by a dimension the report never shows (`filter.<any dimension>`)."""
    definition = ctx.definition or {}
    interactions = definition.get("interactions") or {}
    pairs = list(params)
    if interactions.get("data_table") is False:
        if any(key == "table" and value in ("1", "true") for key, value in pairs):
            raise not_found()
        pairs = [(key, value) for key, value in pairs if key != "full"]
    allowed = {d for d in (definition.get("filters") or []) if isinstance(d, str)}
    if interactions.get("cross_filter") is not False:
        _offered_dimensions(definition.get("views") or [], allowed)
        _offered_dimensions(definition.get("layout") or [], allowed)
    return [(key, value) for key, value in pairs
            if not key.startswith("filter.") or key[len("filter."):] in allowed]


def _data(db: Session, ctx: engine.Context, params: Iterable[tuple[str, str]]) -> dict:
    tz = get_settings().timezone
    pairs = list(params)
    # Feature 064's `full=1` (kept for API compatibility) asks the same payload without the view's
    # own cut. Feature 067's dialog uses `table=1` instead, which the engine pages itself.
    full = any(key == "full" and value in ("1", "true") for key, value in pairs)
    # Feature 072: the reader's table switch. It only changes the table columns; the cards keep
    # comparing, so it is not a change of the report's comparison mode.
    table_compare = not any(key == "table_compare" and value in ("0", "false", "no")
                            for key, value in pairs)
    sel, filters = engine.selection(ctx, pairs, _today())
    # Feature 067: the table dialog's own payload, computed and paged by the engine.
    if any(key == "table" and value in ("1", "true") for key, value in pairs):
        return _table_data(db, ctx, pairs, sel, filters, table_compare)
    # Feature 063b: which card keeps its unfiltered-by-own-dimension data is part of the payload,
    # so it is part of the cache key; without a source the key is the one 063 always used.
    sources = engine.source_components(pairs)
    key = engine.selection_hash(
        sel, filters, json.dumps(sources, sort_keys=True) if sources else "")
    # Feature 072: the payload shape changed (comparison columns), so old cache rows must not be
    # reused; `data_version` invalidation itself is unchanged.
    key += ":c072"
    key += ":full" if full else ""
    if not table_compare:
        key += ":tc0"
    if ctx.direct is not None:
        # 048: a `materialize: daily` report reads the figures the worker stored, and says so.
        if not full and snapshot.is_daily(ctx.definition):
            stored = snapshot.latest(db, ctx.report_id, selection=sel.to_json(),
                                     filters=filters)
            if stored is not None:
                payload = snapshot.labelled(stored["payload"], stored["day"])
                fr = payload.get("freshness") or {}
                return {**payload, "etag": f'"{fr.get("data_version")}-{key}-snap"'}
        payload = direct.cached_data(db, ctx, sel, filters, key, tz, full=full,
                                     table_compare=table_compare)
        fr = payload.get("freshness") or {}
        etag = (f'"{fr.get("data_version")}-{key}-stale"' if fr.get("stale")
                else f'"{fr.get("data_version")}-{key}"')
        return {**payload, "etag": etag}
    version, updated, hit = engine.data_version_and_cached(db, ctx, key, "data")
    reference = engine.render_reference()

    def build() -> dict:
        routed = engine.routed(db, ctx)
        return {
            "selection": sel.to_json(), "filters": filters,
            "render_reference": reference,
            "freshness": {"updated_at": updated, "data_version": version},
            "views": engine.run_views(routed, sel, filters, tz, reference=reference, full=full,
                                      table_compare=table_compare),
            **engine.cross_views(routed, sel, filters, tz, reference=reference, sources=sources,
                                 table_compare=table_compare),
        }

    payload = _cached(db, ctx, key, version, "data", build, looked_up=True, hit=hit)
    return {**payload, "etag": f'"{version}-{key}"'}


def filter_values(ctx: engine.Context, dimension: str, sel,
                  q: str | None, db: Session | None = None) -> tuple[list[str], bool]:
    """Filter options; for direct reports the source errors become API errors."""
    if db is not None:
        ctx = engine.routed(db, ctx)
    try:
        return engine.filter_options(ctx, dimension, sel, get_settings().timezone, q=q)
    except direct.DirectError as e:
        raise direct.api_error(e) from None


@router.get("/{report_id}")
def get_report(report_id: str, user: AppUser = Depends(current_user), db: Session = DB):
    # Feature 063b: the layout warnings are an author's note; only whoever can edit the project
    # receives them (the editor's «Problemas» panel), never a viewer or a share link.
    return engine.definition_json(_context(db, user, report_id),
                                  assets_base=f"/api/reports/{report_id}/assets",
                                  images_base=f"/api/reports/{report_id}/images",
                                  include_layout_problems=user.is_superuser)


def cached_image_response(name: str, request: Request) -> Response:
    """One cached image: the file, its ETag and a year of private caching.

    The name is the content hash, so the ETag is the name and a changed picture is a different
    URL. Nothing is proxied: only files the cache already holds are served.
    """
    try:
        data, content_type, digest = images_cache.read(name)
    except (FileNotFoundError, OSError):
        raise not_found(M("images.not_cached")) from None
    etag = f'"{digest}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    return Response(data, media_type=content_type, headers={
        "ETag": etag,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
    })


def asset_response(ctx: engine.Context, base: str, set_name: str, key: str,
                   request: Request) -> Response:
    """One image of a declared set (044): bytes, ETag and a year of private caching.

    `base` is the door the caller used, so a share link reads its own report's images. A missing
    set or key answers 404: the client draws its fallback circle, it never retries a guess.
    """
    from app.projects import assets as asset_rules

    try:
        data, content_type, digest = report_images.resolve(ctx, set_name, key)
    except (asset_rules.AssetRefused, fs.ProjectPathError, FileNotFoundError) as e:
        raise not_found(M("projects.file_not_found", path=key)) from e

    etag = f'"{digest}"'
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    return Response(data, media_type=content_type, headers={
        "ETag": etag,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/{report_id}/images/{name}")
def report_cached_image(report_id: str, name: str, request: Request,
                        user: AppUser = Depends(current_user), db: Session = DB):
    """A cached URL image by content hash (044 US2), behind the report's own access check."""
    _context(db, user, report_id)
    return cached_image_response(name, request)


@router.get("/{report_id}/assets/{set_name}/{key}")
def report_asset(report_id: str, set_name: str, key: str, request: Request,
                 user: AppUser = Depends(current_user), db: Session = DB):
    return asset_response(_context(db, user, report_id),
                          f"/api/reports/{report_id}/assets", set_name, key, request)


@router.get("/{report_id}/data")
def report_data(report_id: str, request: Request, response: Response,
                user: AppUser = Depends(current_user), db: Session = DB):
    payload = _data(db, _context(db, user, report_id), request.query_params.multi_items())
    etag = payload.pop("etag")
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers={"ETag": etag})
    response.headers["ETag"] = etag
    return payload


@router.get("/{report_id}/version")
def report_version(report_id: str, response: Response,
                   user: AppUser = Depends(current_user), db: Session = DB):
    version, updated = engine.data_version(db, _context(db, user, report_id))
    response.headers["Cache-Control"] = "no-store"
    return {"data_version": version, "updated_at": updated}


@router.get("/{report_id}/filters/{dimension}")
def filter_options(report_id: str, dimension: str, request: Request,
                   user: AppUser = Depends(current_user), db: Session = DB):
    ctx = _context(db, user, report_id)
    if dimension not in (ctx.definition.get("filters") or []):
        raise not_found(M("report.filter_not_found"))
    sel, _ = engine.selection(ctx, request.query_params.multi_items(), _today())
    q = request.query_params.get("q")
    items, truncated = filter_values(ctx, dimension, sel, q, db=db)
    return {"items": items, "truncated": truncated}


@router.post("/{report_id}/pdf")
def report_pdf(report_id: str, request: Request, user: AppUser = Depends(current_user),
               db: Session = DB):
    ctx = _context(db, user, report_id)
    definition = engine.definition_json(ctx)
    if not definition["pdf"]:
        raise not_found(M("report.pdf_not_allowed"))
    payload = _data(db, ctx, request.query_params.multi_items())
    settings = get_settings()
    content = pdf.render(definition, payload, organization=settings.organization_name,
                         product=settings.product_name, viewer=user.full_name,
                         palette=palette.resolve(definition, palette.installation_preset(db), db),
                         images=report_images.reader(ctx), logo=branding.pdf_logo(db))
    period = payload["selection"]["current"]
    name = f"{report_id}-{period['from']}-{period['to']}.pdf"
    return Response(content, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
