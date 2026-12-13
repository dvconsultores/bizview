"""Analytics orchestration (feature 076): question -> query -> facts -> answer -> audit.

This package deliberately does not import Feature 069's command parser/schema/model. It reuses only
and uses the report engine for every number.
"""
from __future__ import annotations

import json
import logging
import re
import time
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.ai import AIError, get_provider
from app.ai import privacy as opp_privacy
from app.analytics import (
    answer,
    catalogue,
    facts,
    limits,
    matcher,
    parser,
    question_scope,
    result_context,
    schema,
    settings,
    timeframe,
)
from app.analytics import audit as analytics_audit
from app.analytics import privacy as analysis_privacy
from app.analytics.model import fallback as model_fallback
from app.api import reports as reports_api
from app.config import get_settings
from app.engine import periods
from app.engine import report as engine
from app.errors import ApiError
from app.i18n import t
from app.models import AppUser

log = logging.getLogger("app.analytics.service")

# DeepSeek's thinking mode is enabled by default and its reasoning tokens count against
# `max_tokens`. The provider default (1024) was exhausted while the model was still
# reasoning, so it returned `finish_reason="length"` with empty `content` and the analysis
# was rejected as `invalid_analysis`. A bounded analysis answer needs headroom for both the
# reasoning and the JSON answer; 8192 completed in ~18 s with the real model.
ANALYSIS_MAX_TOKENS = 8192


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


_FILTER_CUES = ("de", "del", "para", "por", "cliente", "vendedor", "vendedora", "producto",
                "marca", "a", "al", "from", "for", "customer", "seller", "product", "brand")
_FILTER_WORDS = {"filtra", "filtrar", "filter", "filtered", "filtrado", "muestra", "mostrar",
                 "show", "solo", "sólo", "only", "focus", "enfoca", "enfocado", "dame",
                 "give", "what", "cuanto", "cuánto", "busca", "buscar", "find", "search",
                 "pon", "poner", "set", "apply", "aplica", "aplicar", "selecciona",
                 "seleccionar", "select", "quiero", "necesito", "ensename", "enséñame",
                 "tell", "tellme"}
_SKIP_VALUES = set(timeframe.MONTHS) | set(timeframe.SHORT)


def _named_filter(question: str, ctx, sel, tz: str) -> tuple[dict | None, list[dict]]:
    """Resolve a value named in the question against the report's own dimension values.

    No value ever reaches the AI provider: the distinct values come from the access-checked
    engine and the comparison is local. A single-token value needs a filter cue before it
    ("de Jesús") so a metric or month name is not mistaken for a dimension value.
    """
    folded = matcher.fold(question)
    words = folded.split()
    found: list[tuple[float, str, str, str]] = []
    explicit_filter_request = any(word in _FILTER_WORDS for word in words)
    metric_words: set[str] = set()
    for metric_id, spec in (ctx.definition.get("metrics") or {}).items():
        spec = spec or {}
        for text in (spec.get("label"), spec.get("label_en"),
                     *catalogue.metric_aliases(metric_id, spec)):
            metric_words.update(matcher.fold(text or "").split())
    # Cheap gate before touching the warehouse: a question made only of metric, command,
    # month and stop words cannot name a dimension value. Without this, every analytics
    # question would run one distinct query per dimension twice.
    vocabulary = metric_words | set(_FILTER_WORDS) | set(timeframe.MONTHS) | set(timeframe.SHORT)
    vocabulary |= {"dime", "dame", "total", "totales", "venta", "ventas", "netas",
                   "cuanto", "cuanta", "como", "que", "cual", "cuales", "del", "las", "los",
                   "por", "para", "con", "sin", "mes", "ano", "año", "dia", "dias", "días",
                   "semana", "trimestre", "rango", "periodo", "period", "show", "tell", "give",
                   "sales", "sale", "net", "gross", "average", "the", "of", "for",
                   "and", "from", "to", "in", "on", "is", "are", "was", "were"}
    candidates = [word for word in words
                  if len(word) >= 3 and word not in vocabulary and not word.isdigit()]
    if not candidates:
        return None, []
    allowed = ((ctx.definition.get("periods") or {}).get("allowed")
               or list(periods.PRESETS))
    wide = sel
    if "custom" in allowed:
        today = _today()
        try:
            wide, _ = engine.selection(
                ctx, [("period", "custom"),
                      ("from", (today - timedelta(days=1060)).isoformat()),
                      ("to", (today + timedelta(days=31)).isoformat())], today)
        except Exception:
            wide = sel
    for dimension_id, spec in (ctx.definition.get("dimensions") or {}).items():
        label = matcher.fold((spec or {}).get("label") or dimension_id)
        dimension_mentioned = bool(label and re.search(rf"\b{re.escape(label)}\b", folded))
        options: list[str] = []
        seen: set[str] = set()
        scopes = [sel] if wide is sel else [sel, wide]
        for scope in scopes:
            try:
                values, _ = engine.filter_options(ctx, dimension_id, scope, tz, limit=1000)
            except Exception:
                continue
            for value in values:
                if value not in seen:
                    seen.add(value)
                    options.append(value)
        for value in options:
            folded_value = matcher.fold(value)
            parts = folded_value.split()
            has_cue = False
            if len(folded_value) < 3 or folded_value in _SKIP_VALUES:
                continue
            spoken_value_present = folded_value in folded or all(part in words for part in parts)
            if len(parts) == 1:
                if len(folded_value) < 4 or folded_value in metric_words:
                    continue
                cue = "|".join(_FILTER_CUES)
                has_cue = re.search(rf"\b(?:{cue})\s+{re.escape(folded_value)}\b", folded)
                # Explicit filter commands are already unambiguous: "filtra por jesus"
                # must be resolved the same way a dashboard filter is, even when
                # the spoken value is a single token.
                if not has_cue and not explicit_filter_request:
                    continue
                if explicit_filter_request and not has_cue and not dimension_mentioned:
                    # A single token without a dimension can be a metric or command word;
                    # only accept it when the same token is explicitly present in the request.
                    if len(parts) == 1 and folded_value not in words:
                        continue
                score = 0.95 if has_cue else 0.90
            elif folded_value in folded:
                score = 1.0
            elif all(part in words for part in parts):
                score = 0.9
            elif len(parts) > 1 and candidates and all(word in parts for word in candidates):
                # A partial named value ("castellano", "jesus") still identifies the entity when
                # every content word the reader said belongs to that value.
                score = 0.87
            elif explicit_filter_request and len(parts) > 1 and all(
                    part in words or any(matcher.fold(word).startswith(part[:4])
                                         for word in words) for part in parts):
                score = 0.86
            elif explicit_filter_request and len(parts) == 1 and spoken_value_present:
                score = 0.86
            elif explicit_filter_request and len(parts) == 1 and any(
                    matcher.fold(word).startswith(folded_value[:4]) for word in words):
                score = 0.84
            else:
                continue
            if label and re.search(rf"\b{re.escape(label)}\b", folded):
                score += 0.02
            if explicit_filter_request and len(parts) == 1 and not has_cue:
                score -= 0.05
            found.append((score, dimension_id, value, (spec or {}).get("label") or dimension_id))
    if not found:
        return None, []
    found.sort(key=lambda item: (-item[0], -len(matcher.fold(item[2]))))
    top = found[0]
    # A shorter name contained in a longer one ("Jesús" inside "Jesús Castellano") is not an
    # ambiguity: the longer value is the one the person said.
    tied = [item for item in found if item[0] >= top[0] - 0.05
            and matcher.fold(item[2]) not in matcher.fold(top[2])]
    if len({(item[1], item[2]) for item in tied}) > 1:
        return None, [{"id": f"filter:{item[1]}:{item[2]}", "kind": "filter",
                       "label": item[3], "value": item[2]} for item in tied[:3]]
    return {"dimension": top[1], "value": top[2]}, []


def _query_from_text(question: str, definition: dict, *, locale: str,
                     version: str | None = None):
    parsed = parser.parse_question(question, definition)
    if parsed.query is not None:
        return parsed.query, "parser", [], None
    if parsed.choices:
        return None, "none", parsed.choices, parsed.reason
    if parsed.reason in ("mixed_request", "not_supported", "filter_request"):
        return None, "none", [], parsed.reason
    if not get_settings().ai_enabled:
        return None, "none", [], parsed.reason
    catalog = catalogue.build(definition, locale=locale, today=_today().isoformat(),
                              timezone="", version=version)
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
        window = timeframe.explicit(question, _today())
        if window is not None:
            try:
                sel, filters = _selection(ctx, schema.AnalyticsSelection(
                    period="custom", from_=window.start, to=window.end,
                    compare=selection.compare, compare_from=selection.compare_from,
                    compare_to=selection.compare_to, filters=filters))
            except ApiError:
                # The report does not allow this range: answer with the dashboard's selection.
                pass

        # Resolve every explicit report value before parsing the metric. This lets natural
        # questions use arbitrary wording and still behave like a text filter command:
        # "dame la venta de jesus castellano", "por cliente jesus", or just
        # "jesus castellano" all use the access-checked API values.
        named, named_choices = _named_filter(question, ctx, sel, get_settings().timezone)
        if named is not None and not named_choices:
            filters = {**filters, named["dimension"]: [named["value"]]}

        reason = None
        choices = []
        filter_query = None
        if previous_query is not None and choice_id is not None:
            if choice_id.startswith("filter:"):
                parts = choice_id.split(":", 2)
                if len(parts) == 3:
                    filters = {**filters, parts[1]: [parts[2]]}
                query, engine_used, choices = None, "parser", []
                filter_query = schema.AnalyticsQuery(kind="summary")
            else:
                query = _choice_query(ctx.definition, previous_query, choice_id)
                if query is None:
                    query, engine_used, choices = None, "none", []
                else:
                    engine_used, choices = "parser", []
        else:
            query, engine_used, choices, reason = _query_from_text(
                question, ctx.definition, locale=locale,
                version=str(getattr(ctx.version, "checksum", "") or ""))
            if named_choices:
                query, choices = None, named_choices
                reason = "ambiguous_filter"
            elif reason == "filter_request":
                if named is not None:
                    query = schema.AnalyticsQuery(kind="summary")
                    engine_used, reason = "parser", None
                else:
                    reason = "filter_not_found"
        if query is None and filter_query is not None:
            query = filter_query
        if query is None:
            if choices:
                answer_doc = answer.clarification(
                    message=t("analytics.message.clarification"),
                    choices=choices, engine="parser",
                    duration_ms=int((time.monotonic() - started) * 1000),
                    remaining=_remaining(db, user))
                outcome = "clarification"
            else:
                allowed_refusals = {"mixed_request", "not_supported", "filter_not_found"}
                refusal = reason if reason in allowed_refusals else "unsupported"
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
    except Exception:
        # An unexpected engine/provider failure must still leave exactly one terminal attempt.
        analytics_audit.finish(db, row, outcome="error", error="internal",
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise


#: The message each analysis failure shows. Anything not listed is a provider error.
_REASON_MESSAGES = {
    "model_unavailable": "analytics.error.model_unavailable",
    "invalid_analysis": "analytics.error.invalid_analysis",
    "ai_disabled": "analytics.error.ai_disabled",
    "opp_unavailable": "analytics.error.opp_unavailable",
    "mapping_invalid": "analytics.error.mapping_invalid",
    "provider_error": "analytics.error.provider_error",
    "question_out_of_scope": "analytics.error.question_out_of_scope",
    "off_topic": "analytics.error.off_topic",
}
#: Reasons that are the request's fault, not the provider's: 422 instead of 503.
_REFUSED_REASONS = frozenset({"mapping_invalid", "question_out_of_scope", "off_topic"})




def _safe_validation_reason(detail: str) -> str:
    """Return validation diagnostics without echoing provider content or sensitive paths."""
    text = re.sub(r"\s+", " ", str(detail or "")).strip()
    text = re.sub(r"input_value=.*?(?=, |\])", "input_value=<redacted>", text)
    text = re.sub(r"input_type=\w+", "input_type=<redacted>", text)
    text = re.sub(r"(question|prompt|summary|text|evidence|value|key)=.*?(?=, |\])",
                  r"\1=<redacted>", text, flags=re.IGNORECASE)
    text = re.sub(r"[\"'](?:[^\"']{1,120})[\"']", "<redacted>", text)
    return text[:240] or "response_validation"


def _ai_reason(exc: AIError) -> str:
    """The safe analysis reason for a provider failure, from the code and redacted detail."""
    detail = (exc.detail or "").lower()
    if exc.code == "not_configured":
        return "ai_disabled"
    if "unsupported_provider" in detail:
        return "ai_disabled"
    if "mapping" in detail:
        return "mapping_invalid"
    if exc.code == "provider_down":
        # Every call goes through the proxy, so a transport failure is the proxy being
        # unreachable unless the proxy itself names an upstream failure.
        return "provider_error" if "upstream" in detail else "opp_unavailable"
    return "provider_error"


def _safe_scope(scope: dict) -> dict:
    """The report scope without the values: ids, selection and filter dimensions only."""
    report = scope.get("report") or {}
    filters = [{"dimension": item.get("dimension"),
                "values": len(item.get("values") or [])}
               for item in scope.get("filters") or [] if isinstance(item, dict)]
    return {"report": {"id": report.get("id")}, "selection": scope.get("selection"),
            "filters": filters}


def _safe_answer(document: dict) -> dict:
    """What the audit keeps of an answer: shape and counts, never restored values."""
    return {"status": document.get("status"), "engine": document.get("engine"),
            "result_version": document.get("result_version"),
            "duration_ms": document.get("duration_ms"),
            "sections": {key: len(document.get(key) or [])
                         for key in ("observations", "changes", "risks", "opportunities",
                                     "recommendations")},
            "limitations": len(document.get("limitations") or [])}


def _has_visible_values(payload: dict | None) -> bool:
    """True when the fetched result carries at least one non-null visible value to interpret."""
    if not isinstance(payload, dict):
        return False
    for view in payload.get("views") or []:
        if not isinstance(view, dict):
            continue
        if view.get("error") or view.get("empty"):
            continue
        kind = view.get("type")
        if kind == "kpis":
            if any(item.get("value") is not None for item in (view.get("items") or [])
                   if isinstance(item, dict)):
                return True
        elif kind == "trend":
            if any(point.get("value") is not None for point in (view.get("points") or [])
                   if isinstance(point, dict)):
                return True
        elif kind == "ranking":
            if any(item.get("value") is not None for item in (view.get("items") or [])
                   if isinstance(item, dict)):
                return True
        elif kind == "table":
            if view.get("rows"):
                return True
    return False


def analyze(db: Session, user: AppUser, *, body: schema.AnalyzeResultIn,
            ip: str | None = None) -> dict:
    """Feature 077: analyze the already-fetched dashboard result without a new data query.

    The scope and result version are revalidated server-side, the context is bounded and
    privacy-safe, and the AI is used only for interpretation. The same entitlement, rate limit,
    audit and usage policies as `ask` apply.
    """
    started = time.monotonic()
    # 078: the result-analysis surface has its own availability (AI + proxy + limits); it is not
    # hidden by the 076 "analytics questions" switch, which governs a different feature.
    why = settings.analysis_reason(db, user)
    if why is not None:
        _deny(db, user, why, status_code=429 if why == "rate_limited" else 403, ip=ip,
              retry_after=limits.COOLDOWN_SECONDS if why == "rate_limited" else None)
    if not limits.check_concurrency(settings.live_count(db)).allowed:
        _deny(db, user, "busy", status_code=429, ip=ip)

    # 078 (T057): a typed question can carry values nobody declared to OPP. The attempt keeps no
    # question text; the reader keeps it only by explicitly saving it with "Guardar pregunta".
    row = analytics_audit.start(db, user_id=user.id, report_id=body.report_id, question=None)
    try:
        ctx = reports_api.report_context(db, user, body.report_id)
        try:
            sel, filters = _selection(ctx, body.selection)
        except ApiError:
            # The engine re-validates the closed selection: a forged scope is refused.
            _deny_result(db, user, row, "invalid_selection", status_code=422, ip=ip,
                         started=started)
        current_version, _ = engine.data_version(db, ctx)
        result_version = body.result_version or current_version
        # A direct report's `data_version` is a cache bucket (`v{id}-d{bucket}`): when the bucket
        # rolls (the source's `cache_seconds`), a result fetched before the roll is refused here as
        # stale even if the source data did not change. The reader refreshes the dashboard and
        # analyzes the newly fetched result; the comparison itself stays a plain equality check.
        if body.result_version and body.result_version != current_version:
            _deny_result(db, user, row, "stale_result", status_code=409, ip=ip, started=started)
        payload = body.result
        if not isinstance(payload, dict):
            _deny_result(db, user, row, "invalid_result", status_code=422, ip=ip, started=started)
        if len(json.dumps(payload, default=str)) > limits.MAX_BYTES:
            _deny_result(db, user, row, "invalid_result", status_code=422, ip=ip, started=started)
        # The question must stay inside this report's visible result, and must be about the
        # dashboard at all; either refusal happens before any mapping is built or any provider is
        # called, so an unrelated request never costs a provider round trip.
        refusal = question_scope.violation(body.question or "")
        if refusal:
            _deny_result(db, user, row, refusal, status_code=422, ip=ip, started=started)
        # The project policy is mandatory for analysis: missing, unreadable or incomplete fails
        # closed instead of sending the context with product defaults.
        try:
            policy = analysis_privacy.policy_for(ctx.version, body.report_id)
        except opp_privacy.MappingRefused as exc:
            code = ("mapping_missing" if "mapping_missing" in (exc.detail or "")
                    else "mapping_invalid")
            _deny_result(db, user, row, code, status_code=422, ip=ip, started=started)
        slug = analysis_privacy.project_slug(ctx.version, body.report_id)
        if body.project_slug and body.project_slug != slug:
            _deny_result(db, user, row, "context_changed", status_code=409, ip=ip,
                         started=started)
        if body.project_id is not None:
            projects = getattr(ctx.version, "projects", None) or {}
            if not any((meta or {}).get("project_id") == body.project_id
                       for meta in projects.values()):
                _deny_result(db, user, row, "context_changed", status_code=409, ip=ip,
                             started=started)

        scope = result_context.scope_document(ctx, sel, filters, body.locale)
        tokens_in = tokens_out = 0
        if not _has_visible_values(payload):
            analysis = result_context.empty_analysis(result_version, body.locale)
            engine_used = "none"
            caveats = ["partial_period"] if sel.partial else []
        else:
            context = result_context.build_context(ctx, payload, sel, filters, result_version,
                                                   body.locale)
            context = analysis_privacy.apply_drops(context, policy)
            caveats = context.get("caveats") or []
            prompt = result_context.user_prompt(
                context, body.question, body.previous_analysis, body.locale)
            log.info(
                "result analysis request report=%s version=%s context_bytes=%d "
                "prompt_bytes=%d views=%d entities=%d",
                body.report_id,
                result_version,
                len(json.dumps(context, ensure_ascii=False).encode("utf-8")),
                len(prompt.encode("utf-8")),
                len(context.get("views") or []),
                0,
            )
            try:
                provider = get_provider(get_settings())
                plan = analysis_privacy.analysis_plan(
                    policy, body.report_id, context, question=body.question,
                    previous_analysis=body.previous_analysis)
                log.info(
                    "result analysis request mapped report=%s entities=%d",
                    body.report_id, len(plan.entities))
                with opp_privacy.scope(plan):
                    reply = provider.complete(
                        prompt,
                        system=result_context.system_prompt(),
                        max_tokens=ANALYSIS_MAX_TOKENS,
                        effort="low")
            except AIError as exc:
                raise schema.AnalyticsError(_ai_reason(exc), exc.code) from None
            try:
                analysis = result_context.parse_model_output(
                    reply.text, result_version=result_version)
            except Exception as exc:
                # Keep the public error deliberately generic. Log only a compact, redacted reason:
                # never the model response, prompt, question, entities or restored values.
                log.warning(
                    "result analysis provider reply report=%s chars=%d",
                    body.report_id, len(getattr(reply, "text", "") or ""))
                detail = type(exc).__name__
                if isinstance(exc, schema.AnalyticsError):
                    detail = exc.detail or detail
                log.warning("result analysis response rejected report=%s reason=%s",
                            body.report_id, _safe_validation_reason(detail))
                raise schema.AnalyticsError("invalid_analysis", "response_validation") from None
            engine_used = "model"
            tokens_in = getattr(reply, "tokens_in", 0) or 0
            tokens_out = getattr(reply, "tokens_out", 0) or 0

        limitations = list(analysis.limitations)
        for caveat in result_context.caveat_limitations(caveats, body.locale):
            if caveat not in limitations:
                limitations.append(caveat)

        # Count exactly once, then read the remaining quota so the returned number includes it.
        settings.add_usage(db, user.id, questions=1, prompt_tokens=tokens_in,
                           completion_tokens=tokens_out)
        document = {
            "status": "answered", "engine": engine_used, "scope": scope,
            "summary": analysis.summary,
            "observations": [item.model_dump() for item in analysis.observations],
            "changes": [item.model_dump() for item in analysis.changes],
            "risks": [item.model_dump() for item in analysis.risks],
            "opportunities": [item.model_dump() for item in analysis.opportunities],
            "recommendations": [item.model_dump() for item in analysis.recommendations],
            "limitations": limitations,
            "follow_up_questions": analysis.follow_up_questions,
            "result_version": analysis.result_version,
            "duration_ms": int((time.monotonic() - started) * 1000),
            "remaining": _remaining(db, user),
            "project": {"slug": slug},
            # `saved` reports whether this attempt already persisted the question. Analysis never
            # persists it implicitly; the explicit save endpoint does (T057).
            "saved": False,
            "store_questions": bool(settings.config(db)["store_questions"]),
        }
        # The audit keeps only metadata: the answer was restored with the project's real values,
        # and those must not be stored again (078 amendment).
        analytics_audit.finish(db, row, outcome="answered", engine=engine_used,
                               scope=_safe_scope(scope), query={"kind": "analysis"},
                               answer=_safe_answer(document),
                               duration_ms=document["duration_ms"])
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        return document
    except AnalyticsDenied:
        raise
    except ApiError:
        analytics_audit.finish(db, row, outcome="refused", error="report_unavailable",
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise
    except schema.AnalyticsError as exc:
        message_key = _REASON_MESSAGES.get(exc.reason, "analytics.error.provider_error")
        status = 422 if exc.reason in _REFUSED_REASONS else 503
        outcome = "refused" if status == 422 or exc.reason not in ("invalid_analysis",) else "error"
        analytics_audit.finish(db, row, outcome=outcome, error=exc.reason,
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise AnalyticsDenied(status, exc.reason, message_key) from None
    except Exception:
        analytics_audit.finish(db, row, outcome="error", error="internal",
                               duration_ms=int((time.monotonic() - started) * 1000))
        analytics_audit.record(db, row, ip=ip)
        db.commit()
        raise


def save_question(db: Session, user: AppUser, *, report_id: str, question: str,
                  ip: str | None = None) -> dict:
    """Store the reader's question when the installation keeps questions (feature 076/077)."""
    if not settings.config(db)["store_questions"]:
        raise AnalyticsDenied(409, "saving_disabled")
    reports_api.report_context(db, user, report_id)   # access checked, no data read
    existing = analytics_audit.find_question(db, user_id=user.id, report_id=report_id,
                                             question=question)
    if existing is not None:
        return {"saved": True, "id": existing.id, "already": True}
    row = analytics_audit.start(db, user_id=user.id, report_id=report_id, question=question)
    analytics_audit.finish(db, row, outcome="answered", engine="none",
                           query={"kind": "saved"})
    analytics_audit.record(db, row, ip=ip)
    db.commit()
    return {"saved": True, "id": row.id, "already": False}


def recent_questions(db: Session, user: AppUser, *, limit: int = 20) -> dict:
    """The reader's stored questions, or an empty list when the installation does not keep them."""
    store = bool(settings.config(db)["store_questions"])
    return {"store_questions": store,
            "items": analytics_audit.recent_for(db, user.id, limit) if store else []}


def _deny_result(db: Session, user: AppUser, row, code: str, *, status_code: int,
                 ip: str | None, started: float) -> None:
    """Refuse an analysis attempt after it started, leaving exactly one terminal audit row."""
    analytics_audit.finish(db, row, outcome="refused", error=code,
                           duration_ms=int((time.monotonic() - started) * 1000))
    analytics_audit.record(db, row, ip=ip)
    db.commit()
    raise AnalyticsDenied(status_code, code, f"analytics.error.{code}")
