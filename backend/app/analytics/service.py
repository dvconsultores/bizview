"""Analytics orchestration (feature 076): question -> query -> facts -> answer -> audit.

This package deliberately does not import Feature 069's command parser/schema/model. It reuses only
the generic audio checks and ASR/TTS provider, then uses the report engine for every number.
"""
from __future__ import annotations

import time
from datetime import date

from sqlalchemy.orm import Session

from app.analytics import answer, catalogue, facts, limits, parser, schema, settings
from app.analytics import audit as analytics_audit
from app.analytics.model import fallback as model_fallback
from app.api import reports as reports_api
from app.config import get_settings
from app.engine import periods
from app.engine import report as engine
from app.errors import ApiError
from app.i18n import t
from app.models import AppUser
from app.voice import audio as audio_rules
from app.voice.provider import VoiceError, get_provider


class AnalyticsDenied(Exception):
    def __init__(self, status: int, code: str, message_key: str | None = None,
                 retry_after: int | None = None) -> None:
        self.status = status
        self.code = code
        self.message_key = message_key or f"analytics.error.{code}"
        self.retry_after = retry_after
        super().__init__(code)


def status(db: Session, user: AppUser) -> dict:
    return settings.status(db, user)


def _today() -> date:
    return settings.today()


def _remaining(db: Session, user: AppUser) -> dict:
    data = settings.status(db, user)
    return {"questions": data["questions"]["left"], "month": settings.month_key().isoformat()}


def _deny(db: Session, user: AppUser, code: str, *, status_code: int = 403,
          ip: str | None = None, retry_after: int | None = None) -> None:
    row = analytics_audit.start(db, user_id=user.id)
    analytics_audit.finish(db, row, outcome="refused", engine="none", error=code)
    analytics_audit.record(db, row, ip=ip)
    db.commit()
    raise AnalyticsDenied(status_code, code, f"analytics.error.{code}", retry_after)


def _selection(ctx, selection: schema.AnalyticsSelection) -> tuple[periods.Selection, dict]:
    return engine.selection(ctx, selection.pairs(), _today())


def _scope_selection(scope: dict | None, report_id: str) -> schema.AnalyticsSelection | None:
    """Rebuild the exact previous scope, or `None` when the client sent something else.

    The scope is still untrusted: the engine revalidates every period, comparison and dimension.
    """
    if not isinstance(scope, dict):
        return None
    report = scope.get("report")
    if not isinstance(report, dict) or report.get("id") != report_id:
        return None
    selection = scope.get("selection")
    if not isinstance(selection, dict):
        return None
    current = selection.get("current")
    if not isinstance(current, dict):
        return None
    try:
        start = date.fromisoformat(str(current.get("from")))
        end = date.fromisoformat(str(current.get("to")))
    except ValueError:
        return None
    previous = selection.get("previous")
    compare = str(selection.get("compare") or "none")
    compare_from = compare_to = None
    if compare == "custom" and isinstance(previous, dict):
        try:
            compare_from = date.fromisoformat(str(previous.get("from")))
            compare_to = date.fromisoformat(str(previous.get("to")))
        except ValueError:
            return None
    elif compare == "custom":
        return None
    filters: dict[str, list[str]] = {}
    for item in scope.get("filters") or []:
        if not isinstance(item, dict):
            continue
        dim = item.get("dimension")
        values = item.get("values")
        if isinstance(dim, str) and isinstance(values, list):
            filters[dim] = [str(value) for value in values]
    # Rebuild through the same closed selection model used for the live request. This rejects
    # forged/invalid custom ranges and comparison payloads instead of silently widening scope.
    try:
        return schema.AnalyticsSelection(period="custom", from_=start, to=end, compare=compare,
                                         compare_from=compare_from, compare_to=compare_to,
                                         filters=filters)
    except ValueError:
        return None


def _choice_query(definition: dict, previous_query: dict | None,
                  choice_id: str | None) -> schema.AnalyticsQuery | None:
    """Validate a clarification choice against the catalogue and its closed query."""
    if not isinstance(previous_query, dict) or not choice_id:
        return None
    prefix, _, value = choice_id.partition(":")
    if prefix not in ("metric", "dimension") or not value:
        return None
    wanted = (definition.get("metrics") if prefix == "metric"
              else definition.get("dimensions")) or {}
    if value not in wanted:
        return None
    try:
        query = schema.AnalyticsQuery.model_validate(previous_query)
    except ValueError:
        return None
    if prefix == "metric" and query.metric != value:
        return None
    if prefix == "dimension" and query.dimension != value:
        return None
    return query


def _query_from_text(question: str, definition: dict, *, locale: str):
    parsed = parser.parse_question(question, definition)
    if parsed.query is not None:
        return parsed.query, "parser", [], None
    if parsed.choices:
        return None, "none", parsed.choices, parsed.reason
    if parsed.reason in ("mixed_request", "not_supported"):
        return None, "none", [], parsed.reason
    if not get_settings().ai_enabled:
        return None, "none", [], parsed.reason
    catalog = catalogue.build(definition, locale=locale, today=_today().isoformat(),
                              timezone="")
    try:
        candidate = model_fallback(question, catalog, locale=locale, settings=get_settings())
    except schema.AnalyticsError as exc:
        if exc.reason in ("model_unavailable",):
            raise
        return None, "none", [], exc.reason
    return candidate, "model" if candidate is not None else "none", [], parsed.reason


def ask(db: Session, user: AppUser, *, question: str, report_id: str,
        selection: schema.AnalyticsSelection, previous_scope: dict | None = None,
        previous_query: dict | None = None, choice_id: str | None = None,
        locale: str = "es", ip: str | None = None) -> dict:
    started = time.monotonic()
    why = settings.reason(db, user)
    if why is not None:
        _deny(db, user, why, status_code=429 if why == "rate_limited" else 403, ip=ip,
              retry_after=limits.COOLDOWN_SECONDS if why == "rate_limited" else None)
    if not limits.check_concurrency(settings.live_count(db)).allowed:
        _deny(db, user, "busy", status_code=429, ip=ip)

    stored = question if settings.config(db)["store_questions"] else None
    row = analytics_audit.start(db, user_id=user.id, report_id=report_id, question=stored)
    try:
        ctx = reports_api.report_context(db, user, report_id)
        scope_selection = None
        if previous_scope is not None and analytics_audit.has_scope(
                db, user_id=user.id, report_id=report_id, scope=previous_scope):
            scope_selection = _scope_selection(previous_scope, report_id)
        try:
            sel, filters = _selection(ctx, scope_selection or selection)
        except ApiError:
            if scope_selection is None:
                raise
            sel, filters = _selection(ctx, selection)
        reason = None
        if previous_query is not None and choice_id is not None:
            query = _choice_query(ctx.definition, previous_query, choice_id)
            if query is None:
                query, engine_used, choices = None, "none", []
            else:
                engine_used, choices = "parser", []
        else:
            query, engine_used, choices, reason = _query_from_text(
                question, ctx.definition, locale=locale)
        if query is None:
            if choices:
                answer_doc = answer.clarification(
                    message=t("analytics.message.clarification"),
                    choices=choices, engine="parser",
                    duration_ms=int((time.monotonic() - started) * 1000),
                    remaining=_remaining(db, user))
                outcome = "clarification"
            else:
                refusal = reason if reason in ("mixed_request", "not_supported") else "unsupported"
                answer_doc = answer.refused(reason=refusal,
                                            message=t(f"analytics.message.{refusal}"),
                                            duration_ms=int((time.monotonic() - started) * 1000),
                                            remaining=_remaining(db, user))
                outcome = "refused"
        else:
            try:
                fact_result = facts.build_facts(ctx, query, sel, filters,
                                                get_settings().timezone, locale=locale)
                answer_doc = answer.answered(
                    ctx=ctx, sel=sel, filters=filters, query=query,
                    facts=fact_result.facts, method=fact_result.method,
                    caveats=fact_result.caveats, series=fact_result.series,
                    recommendation=fact_result.recommendation, locale=locale,
                    duration_ms=int((time.monotonic() - started) * 1000),
                    remaining=_remaining(db, user), engine=engine_used)
                outcome = "answered"
            except facts.FactsError as exc:
                answer_doc = answer.refused(reason=exc.reason,
                                            message=t(f"analytics.message.{exc.reason}"),
                                            engine=engine_used,
                                            duration_ms=int((time.monotonic() - started) * 1000),
                                            remaining=_remaining(db, user))
                outcome = "refused"
        analytics_audit.finish(db, row, outcome=outcome, engine=engine_used,
                               scope=(answer_doc.get("scope") or {}),
                               query=query.to_document() if query is not None else {},
                               answer=answer_doc, choices=answer_doc.get("choices") or [],
                               error=answer_doc.get("error"),
                               duration_ms=answer_doc.get("duration_ms", 0))
        analytics_audit.record(db, row, ip=ip)
        settings.add_usage(db, user.id, questions=1)
        db.commit()
        return answer_doc
    except AnalyticsDenied:
        raise
    except ApiError:
        analytics_audit.finish(db, row, outcome="refused", error="report_unavailable",
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise
    except schema.AnalyticsError as exc:
        analytics_audit.finish(db, row, outcome="error", error=exc.reason,
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise AnalyticsDenied(503, exc.reason, "analytics.error.model_unavailable") from None
    except VoiceError as exc:
        analytics_audit.finish(db, row, outcome="error", error=exc.code,
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise AnalyticsDenied(502, exc.code, "analytics.error.provider") from None
    except Exception:
        # An unexpected engine/provider failure must still leave exactly one terminal attempt.
        analytics_audit.finish(db, row, outcome="error", error="internal",
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise


def _check_audio(data: bytes) -> str:
    """Analytics clips are 30 s; do not reuse 069's 20 s ceiling."""
    if not data:
        raise audio_rules.AudioError("empty_audio")
    if len(data) > limits.MAX_BYTES:
        raise audio_rules.AudioError("audio_too_large")
    kind = audio_rules.sniff(data)
    duration = (audio_rules.wav_duration_ms(data) if kind == "wav"
                else audio_rules.ogg_duration_ms(data))
    if duration is None:
        raise audio_rules.AudioError("missing_duration")
    if duration <= 0:
        raise audio_rules.AudioError("empty_audio")
    if duration > limits.MAX_SECONDS * 1000:
        raise audio_rules.AudioError("audio_too_long")
    return kind


def ask_audio(db: Session, user: AppUser, *, data: bytes, declared_ms: int | None,
              report_id: str, selection: schema.AnalyticsSelection,
              previous_scope: dict | None = None, locale: str = "es",
              filename: str = "question", content_type: str = "application/octet-stream",
              ip: str | None = None) -> dict:
    why = settings.reason(db, user)
    if why is not None:
        _deny(db, user, why, status_code=429 if why == "rate_limited" else 403, ip=ip)
    try:
        kind = _check_audio(data)
    except audio_rules.AudioError as exc:
        _deny(db, user, exc.reason, status_code=422, ip=ip)
    try:
        provider = get_provider(get_settings())
    except VoiceError as exc:
        _deny(db, user, exc.code, status_code=403, ip=ip)
    try:
        transcript = provider.transcribe(
            data, filename=filename,
            content_type=content_type or audio_rules.content_type(kind))
    except VoiceError as exc:
        row = analytics_audit.start(db, user_id=user.id, report_id=report_id)
        analytics_audit.finish(db, row, outcome="error", error=exc.code)
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise AnalyticsDenied(502, exc.code, "analytics.error.provider") from None
    except Exception:
        row = analytics_audit.start(db, user_id=user.id, report_id=report_id)
        analytics_audit.finish(db, row, outcome="error", error="internal")
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise
    if not transcript.text.strip():
        row = analytics_audit.start(db, user_id=user.id, report_id=report_id)
        analytics_audit.finish(db, row, outcome="error", error="empty_transcript")
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        return answer.error(code="empty_transcript",
                            message=t("analytics.message.not_understood"),
                            remaining=_remaining(db, user))
    return ask(db, user, question=transcript.text, report_id=report_id, selection=selection,
               previous_scope=previous_scope, locale=locale, ip=ip)
