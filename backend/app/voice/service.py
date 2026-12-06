"""Voice command orchestration (feature 069): audio → transcript → intent → validation → audit.

The server is the only place that sees the provider; the browser only sees a validated, resolved
intent and one sentence. Every branch finishes the `voice_command` row and writes the audit event,
including refusals and provider failures.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.analytics import catalogue as analytics_catalogue
from app.analytics import parser as analytics_parser
from app.analytics import service as analytics_service
from app.api import reports as reports_api
from app.engine import periods
from app.errors import ApiError
from app.i18n import current, t
from app.models import AppUser
from app.services import dashboards as dashboards_service
from app.voice import audio, catalogue, limits, matcher, parser, schema
from app.voice import audit as voice_audit
from app.voice import model as voice_model
from app.voice import settings as voice_settings
from app.voice.provider import VoiceError, get_provider

MAX_OPTIONS = 5_000
MAX_CHOICES = 5


class VoiceDenied(Exception):
    """A hard stop before/inside the provider path, with the HTTP answer the API should send."""

    def __init__(self, status: int, code: str, message_key: str | None = None,
                 params: dict | None = None, retry_after: int | None = None) -> None:
        self.status = status
        self.code = code
        self.message_key = message_key or f"voice.error.{code}"
        self.params = params or {}
        self.retry_after = retry_after
        super().__init__(code)


@dataclass
class CommandResult:
    status: str
    transcript: str
    engine: str
    intent: dict | None
    resolved: dict | None
    choices: list[dict] = field(default_factory=list)
    message_key: str | None = None
    message_params: dict = field(default_factory=dict)
    error: str | None = None
    duration_ms: int = 0


def status(db: Session, user: AppUser) -> dict:
    return voice_settings.status(db, user)


# --- helpers ------------------------------------------------------------------------------------

def _today() -> date:
    return voice_settings.today()


def _all_definitions(db: Session) -> dict[str, dict]:
    return dashboards_service.report_definitions(db)


def _dashboard_names(db: Session, user: AppUser) -> tuple[list[parser.DashboardName], list[dict]]:
    rows = dashboards_service.visible_for(db, user)
    definitions = _all_definitions(db)
    items = [dashboards_service.to_json(row, definitions) for row in rows]
    return catalogue.dashboards_of(items), items


def _current_context(db: Session, user: AppUser, report_id: str | None):
    if not report_id:
        return None
    try:
        return reports_api.report_context(db, user, report_id)
    except ApiError:
        return None


def _parse_context(db: Session, user: AppUser, ctx, report_id: str | None,
                   names: list[parser.DashboardName]) -> parser.ParseContext:
    definition = ctx.definition if ctx is not None else {}
    return parser.ParseContext(
        today=_today(), timezone=voice_settings.get_settings().timezone,
        locale=current(),
        dashboards=tuple(names),
        report_id=report_id,
        report_title=definition.get("title"),
        metrics=tuple(catalogue.metrics_of(definition)) if definition else (),
        dimensions=tuple(catalogue.dimensions_of(definition)) if definition else (),
        components=tuple(catalogue.components_of(definition)) if definition else (),
        periods_allowed=tuple((definition.get("periods") or {}).get("allowed") or periods.PRESETS),
        comparisons_allowed=tuple((definition.get("compare") or {}).get("allowed")
                                  or periods.COMPARISONS),
    )


def _current_selection(ctx, report_id: str | None, context: dict) -> periods.Selection:
    """The dashboard's selection, as the browser sent it; defaults if it is missing or invalid."""
    pairs: list[tuple[str, str]] = []
    sent = context.get("selection") if isinstance(context, dict) else None
    if isinstance(sent, dict):
        for key in ("period", "from", "to", "compare", "compare_from", "compare_to"):
            value = sent.get(key)
            if isinstance(value, str) and value:
                pairs.append((key, value))
        filters = sent.get("filters")
        if isinstance(filters, dict):
            for dimension, values in filters.items():
                if isinstance(values, list):
                    for value in values[:50]:
                        if isinstance(value, str) and value:
                            pairs.append((f"filter.{dimension}", value))
    try:
        sel, _ = reports_api.engine.selection(ctx, pairs, _today())
        return sel
    except Exception:
        sel, _ = reports_api.engine.selection(ctx, [], _today())
        return sel


def _definition_label(definition: dict, dimension: str) -> str:
    spec = (definition.get("dimensions") or {}).get(dimension) or {}
    return str(spec.get("label") or dimension)


def _vocabulary_selection(ctx, sel):
    """A selection wide enough to list every value the report has ever used.

    Filter options are normally computed inside the period on screen, which is right for the
    filter sheet but wrong for speech: a customer who bought last month is still a valid value
    today. The engine limits a custom range to three years, so this covers the report's recent
    history and the requested month without unbounded scans.
    """
    definition = getattr(ctx, "definition", None) or {}
    allowed = (definition.get("periods") or {}).get("allowed") or list(periods.PRESETS)
    if "custom" not in allowed:
        return sel
    today = _today()
    start = today - timedelta(days=1060)
    end = today + timedelta(days=31)
    try:
        wide, _ = reports_api.engine.selection(
            ctx, [("period", "custom"), ("from", start.isoformat()), ("to", end.isoformat())],
            today)
        return wide
    except Exception:
        return sel


def _options(db: Session, ctx, sel, dimension: str, spoken: str | None = None) -> list[str]:
    """Distinct values for one dimension, narrowed by the spoken text when the database can.

    `q` is an ILIKE substring, so it accelerates the common case but is accent-sensitive; when it
    returns nothing (for example "jesus" against "Jesús") the full distinct list is ranked locally
    by the accent-insensitive matcher. The larger ceiling is what lets a value outside the filter
    sheet's first page still be found by voice.
    """
    timezone = voice_settings.get_settings().timezone
    wide = _vocabulary_selection(ctx, sel)
    scopes = [sel] if wide is sel else [sel, wide]
    collected: list[str] = []
    seen: set[str] = set()
    for scope in scopes:
        if spoken:
            try:
                values, _ = reports_api.engine.filter_options(ctx, dimension, scope, timezone,
                                                             q=spoken, limit=MAX_OPTIONS)
                for value in values:
                    if value not in seen:
                        seen.add(value)
                        collected.append(value)
            except Exception:
                # Older engines/direct reports may not accept `q`; the full list below still works.
                pass
        try:
            values, _ = reports_api.engine.filter_options(ctx, dimension, scope, timezone,
                                                         limit=MAX_OPTIONS)
            for value in values:
                if value not in seen:
                    seen.add(value)
                    collected.append(value)
        except Exception:
            continue
    return collected


def _match_one(spoken: str, db: Session, ctx, sel, dimensions: list[parser.DimensionName],
               fixed: str | None) -> tuple[list[matcher.Candidate], list[parser.DimensionName]]:
    """Candidates for one spoken value; `fixed` limits the search to one dimension."""
    searched: list[parser.DimensionName] = []
    candidates: list[matcher.Candidate] = []
    for dimension in dimensions:
        if fixed is not None and dimension.id != fixed:
            continue
        searched.append(dimension)
        options = _options(db, ctx, sel, dimension.id, spoken)
        if not options:
            continue
        candidates.extend(matcher.rank(spoken, options, dimension=dimension.id,
                                       label=dimension.label))
    return candidates, searched


def _labels(searched: list[parser.DimensionName]) -> str:
    labels = [item.label.lower() for item in searched]
    if not labels:
        return t("voice.dimensions.none")
    if len(labels) == 1:
        return labels[0]
    return ", ".join(labels[:-1]) + t("voice.dimensions.and") + labels[-1]


def _resolve_filters(db: Session, ctx, sel, definition: dict,
                     items: list[schema.IntentFilter], *, unfilter: bool):
    """Resolve every spoken value locally. Returns (resolved, choices) or raises VoiceDenied."""
    dimensions = catalogue.dimensions_of(definition)
    by_id = {item.id: item for item in dimensions}
    resolved: list[schema.ResolvedFilter] = []
    choices: list[schema.Choice] = []
    searched_all: list[parser.DimensionName] = []
    for item in items:
        fixed = None if item.dimension == "__value__" else item.dimension
        if fixed is not None and fixed not in by_id:
            raise VoiceDenied(200, "unknown_dimension", "voice.message.unknown_dimension",
                              {"name": fixed})
        selected: dict[str, tuple[str, list[str]]] = {}
        for spoken in item.values:
            candidates, searched = _match_one(spoken, db, ctx, sel, dimensions, fixed)
            searched_all.extend(searched)
            decided, ambiguous = matcher.decide(candidates)
            if ambiguous:
                for candidate in decided:
                    choices.append(schema.Choice(dimension=candidate.dimension,
                                                 label=candidate.label,
                                                 value=candidate.value))
                continue
            if not decided:
                raise VoiceDenied(
                    200, "no_match", "voice.message.no_match",
                    {"value": spoken, "dimensions": _labels(searched)})
            best = decided[0]
            dimension_id = best.dimension
            label = by_id[dimension_id].label
            current_values = selected.get(dimension_id, (label, []))[1]
            if best.value not in current_values:
                current_values.append(best.value)
            selected[dimension_id] = (label, current_values)
        if choices:
            # Do not apply any part of an ambiguous command.
            return [], choices[:MAX_CHOICES]
        if (unfilter and fixed is not None and not item.values):
            resolved.append(schema.ResolvedFilter(dimension=fixed,
                                                  label=by_id[fixed].label, values=[]))
            continue
        if not unfilter and not item.values:
            raise VoiceDenied(200, "no_match", "voice.message.no_match",
                              {"value": "", "dimensions": _labels(
                                  [by_id[fixed]] if fixed else searched_all)})
        for dimension_id, (label, values) in selected.items():
            resolved.append(schema.ResolvedFilter(dimension=dimension_id, label=label,
                                                  values=values))
    if unfilter and not resolved and not items:
        return [], []
    # Merge by dimension: "reveex y calbos" arrives as two items (one per spoken value) and must
    # become one `Marca: REVEEX, CALBOS` filter, not two overwriting each other in the URL.
    merged: dict[str, schema.ResolvedFilter] = {}
    for item in resolved:
        existing = merged.get(item.dimension)
        if existing is None:
            merged[item.dimension] = schema.ResolvedFilter(
                dimension=item.dimension, label=item.label, values=list(item.values))
        else:
            for value in item.values:
                if value not in existing.values:
                    existing.values.append(value)
    return list(merged.values()), []


def _resolve_period(intent: schema.Intent, definition: dict) -> schema.ResolvedRange | None:
    if intent.period is None:
        return None
    allowed = (definition.get("periods") or {}).get("allowed") or list(periods.PRESETS)
    today = _today()
    if intent.period in allowed:
        if intent.period == "custom":
            return schema.ResolvedRange("custom", intent.from_, intent.to)
        rng = periods.current_range(intent.period, today)
        return schema.ResolvedRange(intent.period, rng.start, rng.end)
    if "custom" in allowed:
        if intent.period == "custom":
            return schema.ResolvedRange("custom", intent.from_, intent.to)
        custom = parser.custom_equivalent(intent.period, today)
        if custom:
            return schema.ResolvedRange("custom", custom[0], custom[1])
    raise VoiceDenied(200, "period_not_allowed", "voice.message.period_not_allowed",
                      {"periods": ", ".join(allowed)})


def _resolve_compare(intent: schema.Intent, definition: dict) -> schema.ResolvedCompare | None:
    if intent.compare is None:
        return None
    allowed = (definition.get("compare") or {}).get("allowed") or list(periods.COMPARISONS)
    mode = periods.COMPARISON_ALIASES.get(intent.compare, intent.compare)
    if mode not in allowed and mode != "none":
        raise VoiceDenied(200, "compare_not_allowed", "voice.message.compare_not_allowed",
                          {"options": ", ".join(allowed)})
    if mode == "custom":
        return schema.ResolvedCompare("custom", intent.compare_from, intent.compare_to)
    return schema.ResolvedCompare(mode)


def _find_component(definition: dict, wanted: str | None):
    components = catalogue.components_of(definition)
    if wanted:
        for component in components:
            if component.id == wanted:
                return component
        folded = matcher.fold(wanted)
        for component in components:
            if any(matcher.fold(title) == folded for title in (component.title,
                                                               component.title_en) if title):
                return component
        return None
    return components[0] if components else None


def _find_dashboard(names: list[parser.DashboardName], items: list[dict], wanted: str | None):
    if not wanted:
        return None
    for name in names:
        if name.code == wanted or name.report_id == wanted:
            return next((item for item in items if item.get("code") == name.code), None)
    folded = matcher.fold(wanted)
    for name in names:
        if matcher.fold(name.title) == folded:
            return next((item for item in items if item.get("code") == name.code), None)
    for item in items:
        if matcher.fold(str(item.get("name_en") or "")) == folded:
            return item
    return None


_ACTION_WORDS = {"table", "maximize", "close", "next", "previous", "open",
                 "unfilter", "clear"}


def _names_a_metric(parsed, transcript: str, definition: dict | None) -> bool:
    """Whether a command-shaped transcript is really a question about a metric.

    The command grammar treats "dame las ventas de Jesús 2026" as a period change, because it
    sees the year and no filter verb. The transcript still names the metric, so it must be
    answered by the report engine instead of silently changing the dashboard period.
    """
    if parsed is None or not definition:
        return False
    if parsed.action in _ACTION_WORDS:
        return False
    metric_words: set[str] = set()
    for metric_id, spec in (definition.get("metrics") or {}).items():
        spec = spec or {}
        for text in (spec.get("label"), spec.get("label_en"),
                     *analytics_catalogue.metric_aliases(metric_id, spec)):
            metric_words.update(matcher.fold(text or "").split())
    return any(word in metric_words for word in matcher.fold(transcript).split())


def _should_answer_analytics(parsed, transcript: str, hint, definition: dict | None) -> bool:
    if hint is None:
        return False
    return (parsed is None or parsed.reason == "analytics_question"
            or _names_a_metric(parsed, transcript, definition))


def _analytics_hint(transcript: str, definition: dict | None):
    if not definition:
        return None
    result = analytics_parser.parse_question(transcript, definition)
    if result.query is not None or result.reason == "filter_request" or result.choices:
        return result
    return None


def _analytics_resolved(analytics: dict, current: dict | None = None) -> dict:
    """The dashboard changes the answer implies, in the same shape a voice intent uses.

    A filter or period already on screen is not sent again: the answer stays, the URL does not
    churn, and the follow-up keeps the same scope.
    """
    resolved = schema.ResolvedIntent(action="filter")
    scope = analytics.get("scope") or {}
    current = current or {}
    existing = current.get("filters") if isinstance(current.get("filters"), dict) else {}
    for item in scope.get("filters") or []:
        dimension = str(item.get("dimension") or "")
        values = [str(value) for value in item.get("values") or []]
        if existing.get(dimension) == values:
            continue
        resolved.filters.append(schema.ResolvedFilter(
            dimension=dimension, label=str(item.get("label") or dimension), values=values))
    selection = scope.get("selection") or {}
    current_range = selection.get("current") or {}
    if (current_range.get("from") and current_range.get("to")
            and (str(current_range["from"]) != str(current.get("from"))
                 or str(current_range["to"]) != str(current.get("to")))):
        resolved.period = schema.ResolvedRange(
            "custom", date.fromisoformat(str(current_range["from"])),
            date.fromisoformat(str(current_range["to"])))
    compare = selection.get("compare")
    if compare and compare != "none" and str(compare) != str(current.get("compare")):
        resolved.compare = schema.ResolvedCompare(str(compare))
    document = resolved.to_json()
    document["analytics"] = analytics
    return document


def _answer_analytics(db: Session, user: AppUser, row, *, cfg: dict, transcript: str,
                      duration_ms: int, context: dict, report_id: str | None,
                      locale: str, ip: str | None, engine: str) -> CommandResult:
    selection_doc = (context.get("selection")
                     if isinstance(context.get("selection"), dict) else {})
    try:
        selection = analytics_service.schema.AnalyticsSelection(**selection_doc)
    except ValueError:
        selection = analytics_service.schema.AnalyticsSelection()
    try:
        analytics = analytics_service.ask(
            db, user, question=transcript, report_id=report_id or "",
            selection=selection, previous_scope=context.get("analytics_scope"),
            locale=locale, ip=ip, for_voice=True)
    except analytics_service.AnalyticsDenied as exc:
        if exc.code in {"no_asr_key", "no_model_key"}:
            return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine,
                           transcript=transcript, duration_ms=duration_ms,
                           message_key="voice.message.analytics_failed", error=exc.code)
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine,
                       transcript=transcript, duration_ms=duration_ms,
                       message_key=f"analytics.error.{exc.code}", error=exc.code)
    except ApiError as exc:
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine,
                       transcript=transcript, duration_ms=duration_ms,
                       message_key="voice.message.analytics_failed", error=exc.code)
    resolved_doc = _analytics_resolved(analytics, selection_doc)
    return _finish(db, row, ip=ip, cfg=cfg, status="applied", engine=engine,
                   transcript=transcript, duration_ms=duration_ms,
                   intent={"action": "analytics_question"}, resolved=resolved_doc)


# --- the command --------------------------------------------------------------------------------

def command(db: Session, user: AppUser, *, data: bytes, declared_ms: int | None,
            report_id: str | None, context: dict | None, locale: str,
            filename: str = "command", content_type: str = "application/octet-stream",
            ip: str | None = None) -> CommandResult:
    context = context or {}
    # 1. The clip is checked before anything is spent.
    try:
        kind = audio.check(data, declared_ms)
    except audio.AudioError as exc:
        _deny_without_row(db, user, exc.reason, ip=ip)
    try:
        provider = get_provider(voice_settings.get_settings())
    except VoiceError as exc:
        _deny_without_row(db, user, exc.code, ip=ip)

    # 2. Caps, rate and concurrency, before the provider is called.
    reason = voice_settings.reason(db, user)
    if reason is not None:
        retry = None
        if reason == "rate_limited":
            retry = voice_settings.retry_after(db, user)
            if retry is None:
                voice_settings.set_cooldown(db, user.id, limits.cooldown_until(
                    voice_settings.now()))
                retry = limits.COOLDOWN_SECONDS
        _deny_without_row(db, user, reason, ip=ip, retry_after=retry)
    if not limits.check_concurrency(voice_settings.live_count(db)).allowed:
        _deny_without_row(db, user, "busy", ip=ip)

    cfg = voice_settings.config(db)
    month = voice_settings.month_key()
    usage = voice_settings.usage(db, user.id, month)
    verdict = limits.check_quota(
        install_used=voice_settings.installation_minutes(db, month),
        install_limit=cfg["monthly_minutes"],
        user_used=float(usage.minutes) if usage else 0.0,
        user_limit=user.voice_minutes_limit,
        user_commands=usage.commands if usage else 0,
        user_command_limit=user.voice_commands_limit,
        estimated=limits.estimated_minutes(declared_ms or 0),
    )
    if not verdict.allowed:
        _deny_without_row(db, user, verdict.reason, ip=ip)
    if usage and usage.cooldown_until is not None and usage.cooldown_until > voice_settings.now():
        retry = int((usage.cooldown_until - voice_settings.now()).total_seconds())
        _deny_without_row(db, user, "rate_limited", ip=ip, retry_after=max(1, retry))

    row = voice_audit.start(db, user_id=user.id, report_id=report_id)
    transcript = ""
    try:
        result = provider.transcribe(data, filename=audio.file_name(kind),
                                     content_type=audio.content_type(kind))
    except VoiceError as exc:
        message_key = _provider_message(exc.code)
        voice_audit.finish(db, row, outcome="error", error=exc.code,
                           transcript=None)
        voice_audit.record(db, row, ip=ip)
        db.commit()
        raise VoiceDenied(502, exc.code, message_key,
                          retry_after=int(exc.retry_after or 0) or None) from None

    transcript = result.text.strip()
    duration_ms = result.duration_ms or (declared_ms or 0)
    if not transcript:
        voice_audit.finish(db, row, outcome="error", error="empty_transcript",
                           duration_ms=duration_ms, transcript=None)
        voice_audit.record(db, row, ip=ip)
        voice_settings.add_usage(db, user.id, minutes=0, commands=0, month=month)
        db.commit()
        return CommandResult(status="error", transcript="", engine="none", intent=None,
                             resolved=None, message_key="voice.message.not_understood",
                             error="empty_transcript", duration_ms=duration_ms)

    voice_settings.add_usage(db, user.id, minutes=duration_ms / 60_000, commands=1, month=month)

    # 3. Names only, then the deterministic parser.
    names, dashboards_items = _dashboard_names(db, user)
    ctx = _current_context(db, user, report_id)
    parse_ctx = _parse_context(db, user, ctx, report_id, names)
    parsed = parser.parse(transcript, parse_ctx)
    engine_used = "parser" if parsed is not None else "none"
    hint = _analytics_hint(transcript, ctx.definition if ctx is not None else None)
    # Only a transcript without a dashboard action, or one the parser explicitly marked as an
    # analytics question, may be answered from the report. Otherwise "dame la tabla de productos"
    # would be hijacked by the analytics filter branch merely because it starts with "dame".
    analytics_question = _should_answer_analytics(
        parsed, transcript, hint, ctx.definition if ctx is not None else None)
    if parsed is not None and parsed.action == "refused":
        if parsed.reason == "analytics_question" and hint is not None:
            analytics_question = True
        else:
            return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine="parser",
                           transcript=transcript, duration_ms=duration_ms,
                           message_key="voice.message.refused",
                           error=parsed.reason or "refused")

    candidate: dict | None = None
    # Analytics questions are answered with the same access-checked report engine as text
    # questions. The audio endpoint still returns the transcript and the numeric answer in text.
    if analytics_question:
        return _answer_analytics(
            db, user, row, cfg=cfg, transcript=transcript, duration_ms=duration_ms,
            context=context, report_id=report_id, locale=locale, ip=ip, engine="parser")
    if parsed is not None:
        candidate = parsed.to_document()
    elif not parser.is_control_utterance(transcript, parse_ctx):
        # Arbitrary speech ("cook a steak", "dime un chiste") never reaches the model and can
        # never be turned into a dashboard action. Forbidden phrases already returned refused above.
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                       transcript=transcript, duration_ms=duration_ms,
                       message_key="voice.message.refused", error="not_a_command")
    else:
        engine_used = "model"
        try:
            definition = ctx.definition if ctx is not None else None
            cat = catalogue.build(dashboards=names, definition=definition,
                                  definitions=_all_definitions(db), locale=locale,
                                  today=_today().isoformat(),
                                  timezone=voice_settings.get_settings().timezone,
                                  version=str(getattr(getattr(ctx, "version", None),
                                                     "checksum", "") or ""))
            candidate = voice_model.fallback(transcript, cat, locale=locale,
                                             settings=voice_settings.get_settings())
        except VoiceError as exc:
            voice_audit.finish(db, row, outcome="error", engine="model", error=exc.code,
                               transcript=transcript if cfg["store_transcripts"] else None,
                               duration_ms=duration_ms)
            voice_audit.record(db, row, ip=ip)
            db.commit()
            raise VoiceDenied(503, exc.code, "voice.error.model_unavailable") from None
        if candidate is not None and candidate.get("__analytics__"):
            return _answer_analytics(
                db, user, row, cfg=cfg, transcript=transcript, duration_ms=duration_ms,
                context=context, report_id=report_id, locale=locale, ip=ip, engine="model")

    if candidate is None:
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                       transcript=transcript, duration_ms=duration_ms,
                       message_key="voice.message.not_understood", error="not_understood")

    try:
        intent = schema.parse_document(candidate)
    except schema.IntentError as exc:
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                       transcript=transcript, duration_ms=duration_ms,
                       message_key="voice.message.refused", error=f"invalid_intent:{exc.reason}")

    target = None
    open_dashboard = None
    if intent.action == "open" or intent.dashboard:
        target = _find_dashboard(names, dashboards_items, intent.dashboard)
        if target is None:
            return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                           transcript=transcript, duration_ms=duration_ms,
                           intent=intent.to_document(),
                           message_key="voice.message.unknown_dashboard")
        target_report = _report_of(target)
        if intent.action == "open":
            open_dashboard = schema.ResolvedDashboard(
                code=str(target["code"]), report_id=target_report,
                path=str(target.get("path")), title=str(target.get("name") or target["code"]))
            if target_report:
                report_id = target_report
                ctx = _current_context(db, user, report_id)
                if ctx is None:
                    return _finish(db, row, ip=ip, cfg=cfg, status="refused",
                                   engine=engine_used, transcript=transcript,
                                   duration_ms=duration_ms, intent=intent.to_document(),
                                   message_key="voice.message.no_access")
            elif intent.period or intent.compare or intent.filters:
                return _finish(db, row, ip=ip, cfg=cfg, status="refused",
                               engine=engine_used, transcript=transcript,
                               duration_ms=duration_ms, intent=intent.to_document(),
                               message_key="voice.message.no_dashboard")
        else:
            if target_report and report_id and target_report != report_id:
                return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                               transcript=transcript, duration_ms=duration_ms,
                               intent=intent.to_document(),
                               message_key="voice.message.not_in_dashboard")
            if target_report:
                report_id = target_report
                ctx = _current_context(db, user, report_id)

    if intent.action in ("next", "previous", "maximize", "table") and ctx is None:
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                       transcript=transcript, duration_ms=duration_ms,
                       intent=intent.to_document(),
                       message_key=("voice.message.no_access" if report_id
                                    else "voice.message.no_dashboard"))

    if intent.action not in ("open",):
        if ctx is None:
            return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                           transcript=transcript, duration_ms=duration_ms,
                           intent=intent.to_document(),
                           message_key=("voice.message.no_access" if report_id
                                        else "voice.message.no_dashboard"))
        definition = ctx.definition
    else:
        definition = ctx.definition if ctx is not None else {}

    resolved = schema.ResolvedIntent(action=intent.action)
    try:
        if intent.period is not None or intent.compare is not None:
            resolved.period = _resolve_period(intent, definition) if intent.period else None
            resolved.compare = (_resolve_compare(intent, definition)
                                if intent.compare else None)
        if intent.action == "clear":
            resolved.clear = True
        elif intent.action in ("filter", "unfilter"):
            if ctx is None:
                raise VoiceDenied(200, "no_dashboard", "voice.message.no_dashboard")
            sel = _current_selection(ctx, report_id, context)
            resolved_filters, choices = _resolve_filters(
                db, ctx, sel, definition, intent.filters or [],
                unfilter=intent.action == "unfilter")
            if choices:
                return _finish(db, row, ip=ip, cfg=cfg, status="ambiguous",
                               engine=engine_used, transcript=transcript,
                               duration_ms=duration_ms, intent=intent.to_document(),
                               choices=[item.to_json() for item in choices],
                               message_key="voice.message.ambiguous")
            if intent.action == "filter":
                resolved.filters = resolved_filters
            else:
                resolved.unfilter = resolved_filters
        elif intent.action in ("next", "previous"):
            component = _move_component(definition, context, intent.action)
            if component is None:
                return _finish(db, row, ip=ip, cfg=cfg, status="refused",
                               engine=engine_used, transcript=transcript,
                               duration_ms=duration_ms, intent=intent.to_document(),
                               message_key="voice.message.no_maximized")
            resolved.component = {"id": component.id, "title": component.title}
        elif intent.action in ("maximize", "table"):
            component = _find_component(definition, intent.component)
            if component is None:
                return _finish(db, row, ip=ip, cfg=cfg, status="refused",
                               engine=engine_used, transcript=transcript,
                               duration_ms=duration_ms, intent=intent.to_document(),
                               message_key="voice.message.unknown_component")
            resolved.component = {"id": component.id, "title": component.title}
        elif intent.action == "close":
            resolved.component = None
    except VoiceDenied as exc:
        return _finish(db, row, ip=ip, cfg=cfg, status="refused", engine=engine_used,
                       transcript=transcript, duration_ms=duration_ms,
                       intent=intent.to_document(), message_key=exc.message_key,
                       message_params=exc.params, error=exc.code)

    if intent.action == "open":
        resolved.action = "open"
        resolved.dashboard = open_dashboard
    return _finish(db, row, ip=ip, cfg=cfg, status="applied", engine=engine_used,
                   transcript=transcript, duration_ms=duration_ms,
                   intent=intent.to_document(), resolved=resolved.to_json())


def _report_of(item: dict) -> str | None:
    path = item.get("path")
    return path[3:] if isinstance(path, str) and path.startswith("/r/") else None


def _move_component(definition: dict, context: dict, direction: str):
    components = catalogue.components_of(definition)
    if not components:
        return None
    current = context.get("maximized")
    if not isinstance(current, str):
        return None
    ids = [component.id for component in components]
    if current not in ids:
        return None
    index = ids.index(current) + (1 if direction == "next" else -1)
    if index < 0 or index >= len(components):
        return None
    return components[index]


def _finish(db: Session, row, *, ip: str | None, cfg: dict, status: str, engine: str,
            transcript: str, duration_ms: int, intent: dict | None = None,
            resolved: dict | None = None, choices: list | None = None,
            message_key: str | None = None, message_params: dict | None = None,
            error: str | None = None) -> CommandResult:
    outcome = "applied" if status == "applied" else status
    voice_audit.finish(db, row, outcome=outcome, engine=engine if engine in ("parser", "model")
                       else "none", intent=intent or {}, transcript=(
                           transcript if cfg.get("store_transcripts") else None),
                       choices=choices or [], error=error, duration_ms=duration_ms)
    voice_audit.record(db, row, ip=ip)
    if voice_settings.recent_count(db, row.user_id) >= limits.PER_WINDOW:
        voice_settings.set_cooldown(db, row.user_id,
                                    limits.cooldown_until(voice_settings.now()))
    db.commit()
    return CommandResult(status=status, transcript=transcript, engine=engine,
                         intent=intent, resolved=resolved, choices=choices or [],
                         message_key=message_key, message_params=message_params or {},
                         error=error, duration_ms=duration_ms)


def _deny_without_row(db: Session, user: AppUser, code: str, *, ip: str | None,
                      retry_after: int | None = None) -> None:
    from app.services import audit

    audit.record(db, "voice_command", actor_id=user.id, ip=ip,
                 detail={"dashboard": "", "duration_ms": 0, "engine": "none",
                         "outcome": "error", "intent": {}, "error": code})
    db.commit()
    status_code = {
        "rate_limited": 429, "busy": 429, "installation_cap": 403, "user_cap": 403,
        "disabled": 403, "no_key": 403, "not_granted": 403, "self_disabled": 403,
        "inactive": 403, "not_configured": 403, "audio_too_large": 413, "audio_too_long": 422,
        "unsupported_audio": 422, "empty_audio": 422, "missing_duration": 422,
    }.get(code, 400)
    raise VoiceDenied(status_code, code, retry_after=retry_after)


def _provider_message(code: str) -> str:
    known = {"rate_limited", "timeout", "unavailable", "invalid_audio", "audio_too_large",
             "bad_key", "no_credit", "provider_error", "not_configured"}
    return f"voice.error.{code}" if code in known else "voice.error.provider_error"


# --- spoken reply -------------------------------------------------------------------------------

def speak(db: Session, user: AppUser, facts: dict) -> bytes:
    cfg = voice_settings.config(db)
    if not cfg["spoken_replies"]:
        raise VoiceDenied(403, "replies_off", "voice.error.replies_off")
    # The reply belongs to a command that already passed every cap; only the installation and the
    # grant are checked again, so the sentence is not dropped by the minute the command consumed.
    if not voice_settings.get_settings().voice_available:
        raise VoiceDenied(403, "no_key", "voice.error.no_key")
    if not user.voice_enabled or user.voice_self_disabled or not user.is_active:
        raise VoiceDenied(403, "not_granted", "voice.error.not_granted")
    from pydantic import ValidationError

    from app.voice.reply import ReplyFacts

    try:
        parsed = ReplyFacts.model_validate(facts)
    except ValidationError:
        raise VoiceDenied(422, "invalid_facts", "voice.error.invalid_facts") from None
    try:
        provider = get_provider(voice_settings.get_settings())
        return provider.synthesize(parsed.spoken())
    except VoiceError as exc:
        raise VoiceDenied(502, exc.code, _provider_message(exc.code)) from None


def outcome_for(row) -> dict:
    return {"id": row.id, "outcome": row.outcome}
