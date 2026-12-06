"""ORM models (see specs/002-auth-admin-home/data-model.md). Tables live in the database's
default schema, `public`; no schema is hard-coded."""
import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, INET, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

AUDIT_KINDS = (
    "login_ok", "login_failed", "login_locked", "logout",
    "user_created", "user_created_without_password", "user_updated", "user_deactivated",
    "user_reactivated", "role_changed", "password_changed", "password_reset",
    "password_removed",
    "dashboard_granted", "dashboard_revoked",
    "superuser_created", "superuser_promoted", "superuser_recovered",
    # feature 004
    "source_created", "source_updated", "source_deleted", "source_tested", "source_enabled",
    "source_disabled", "source_imported", "mfa_enabled", "mfa_disabled", "mfa_reset",
    "recovery_code_used", "recovery_codes_regenerated", "reauth_ok", "reauth_failed",
    "login_rate_limited", "admin_address_refused", "secret_key_rotated",
    # feature 005
    "workspace_validated", "workspace_applied", "workspace_rolled_back",
    "integration_run_requested", "token_created", "token_revoked", "source_described",
    # feature 007
    "telegram_settings_updated", "telegram_checked", "telegram_enabled", "telegram_disabled",
    "telegram_linked", "telegram_unlinked",
    # feature 013
    "integration_paused", "integration_resumed", "integration_schedule_changed",
    "integration_run_stopped",
    # 060: one event per streak of busy runs, written when the operators were told.
    "integration_busy",
    # feature 018
    "share_link_created", "share_link_revoked", "sharing_toggled",
    "email_settings_updated", "email_test_sent", "email_sent",
    "email_subscription_created", "email_subscription_updated",
    "email_subscription_deleted",
    # 058: reusable lists of addresses (the addresses themselves never reach the event).
    "mail_list_created", "mail_list_updated", "mail_list_deleted", "mail_send_resent",
    # feature 019
    "source_direct_reports_changed",
    # feature 020
    "project_created", "project_updated", "project_deleted", "project_purged", "project_applied",
    "project_withdrawn", "project_imported", "project_exported", "project_converted",
    # 055: the same project came back as a revision, and a revert applied an older one.
    "project_reimported", "project_reverted",
    "project_fix_applied",
    # feature 049
    "project_limits_changed",
    # feature 057
    "starter_downloaded",
    # feature 027
    "google_sign_in", "google_sign_in_refused", "google_linked",
    # feature 030
    "appearance_updated",
    # feature 047
    "theme_uploaded", "theme_replaced", "theme_deleted", "theme_applied",
    # feature 048
    "source_bi_ready_changed", "source_bi_ready_verified", "source_bi_ready_unverified",
    # feature 052 — the structure pack, the samples and the AI-assisted generation
    "source_structure_notes_updated", "source_structure_flag_changed", "source_sample_created",
    "source_sample_updated", "source_sample_deleted", "source_sample_run",
    "source_structure_generated",
    # feature 054 — the Google policy: domains, provisioning and role rules
    "google_settings_updated", "google_rule_created", "google_rule_updated",
    "google_rule_deleted", "google_user_provisioned", "google_rule_applied",
    # feature 065 — widgets embedded in other sites
    "widget_created", "widget_updated", "widget_key_replaced", "widget_revoked",
    "widget_deleted",
    # 066 — the installation logo the super user set or removed
    "branding_logo_set", "branding_logo_removed",
    # 069 — voice commands: the card, the grants and every attempt
    "voice_settings_updated", "voice_access_changed", "voice_command",
    "voice_transcripts_purged",
    # 076 — analytics questions: separate settings, grants and attempts
    "analytics_settings_updated", "analytics_access_changed", "analytics_question",
    "analytics_questions_purged",
)
#: Audit kinds a database may already contain that the product no longer emits (feature 045
#: removed the in-app authoring agent). They exist so historical rows stay readable and so the
#: database's check constraint keeps accepting them: `AUDIT_KINDS` above is what may be *written*,
#: this tuple is what may be *found*. Never add a kind here to emit it — add it to `AUDIT_KINDS`.
HISTORICAL_AUDIT_KINDS: tuple[str, ...] = (
    # 014, 017, 024, 028, 036 — the removed in-app authoring agent
    "assistant_draft_applied", "assistant_session_archived", "assistant_session_deleted",
    "assistant_budget_extended", "assistant_conversation_repaired",
    "assistant_attachment_uploaded", "assistant_attachment_deleted",
    "assistant_mode_changed", "assistant_contract_confirmed",
    "assistant_run_started", "assistant_run_applied", "assistant_run_stopped",
    "assistant_run_rolled_back",
    "assistant_profile_created", "assistant_profile_edited", "assistant_profile_deleted",
    # 052's first pass shipped a structure chat; the owner replaced it with one generator button,
    # and audit history is immutable, so the two kinds it wrote stay readable. vocab-allow
    "source_chat_asked", "source_chat_cleared",  # vocab-allow
)
#: Every kind the `audit_event.kind` check constraint accepts: what may be written, plus what the
#: history already holds. Migrations that recreate the constraint use this set, frozen by each one.
AUDIT_KINDS_ALLOWED: tuple[str, ...] = AUDIT_KINDS + HISTORICAL_AUDIT_KINDS

DIRECT_OUTCOMES = ("ok", "timeout", "unreachable", "busy", "structure_changed", "not_allowed",
                   "product_table", "error")
RUN_KINDS = ("incremental", "full", "manual_incremental", "manual_full")
#: Feature 060: `skipped_busy` is the origin having no free connection slot after every retry — a
#: pause the product waits out, not a defect, and the only "failure" that is shown amber.
RUN_STATUSES = ("running", "succeeded", "failed", "skipped", "stopped", "skipped_busy")
VERSION_STATES = ("active", "previous", "archived")
#: Feature 061 adds the SQL engines and the two Google APIs; `connectors/registry.py` is the list
#: the product reads at run time, and this tuple only mirrors it for the database constraint.
SOURCE_KINDS = ("postgresql", "soap", "rest", "supabase", "sqlite", "mysql", "mssql", "bigquery",
                "sheets")
DASHBOARD_STATUSES = ("available", "coming_soon", "hidden")
ROLES = ("admin", "user")
#: Feature 054: how the account was created — Google provisioning writes `google` and no password.
#: Convergence 054b adds `telegram` for an account an administrator creates for Telegram only.
AUTH_PROVIDERS = ("password", "google", "telegram")
#: Convergence 054b: the credential a session was opened with. The forced password change is
#: evaluated only for `password`: a Google or Telegram sign-in has nothing to change.
SESSION_CREDENTIALS = ("password", "google", "telegram")
#: Feature 054: how a Google account obtains a role and dashboards.
GOOGLE_CONDITIONS = ("domain", "email", "group")     # `group` waits for a Workspace service account
GOOGLE_ACCESS_MODES = ("none", "all_public", "list")
THEMES = ("system", "light", "dark")
LOCALES = ("es", "en")
#: Feature 069: voice language, the engines and the outcomes of one command.
VOICE_LANGUAGES = ("es", "en", "auto")
VOICE_ENGINES = ("parser", "model", "none")
VOICE_OUTCOMES = ("applied", "ambiguous", "refused", "error")
#: Feature 076: analytics questions are a separate surface with their own closed outcomes/engines.
ANALYTICS_ENGINES = ("parser", "model", "none")
ANALYTICS_OUTCOMES = ("answered", "clarification", "refused", "error")
TELEGRAM_PURPOSES = ("sign_in", "link")
TELEGRAM_STATUSES = ("pending", "started", "approved", "refused", "expired", "consumed")
EMAIL_SEND_STATUSES = ("queued", "sending", "sent", "partial", "failed")
EMAIL_DELIVERY_STATUSES = ("queued", "sent", "failed", "skipped")
SUBSCRIPTION_FREQUENCIES = ("daily", "weekly", "monthly")
# Feature 030: the palette presets an installation may choose from. Must stay in step with
# `app.reports.palette.PRESET_IDS`, the product data both renderers read; this mirror exists
# because the ORM and the migrations never import product modules.
PALETTE_PRESET_IDS: tuple[str, ...] = (
    "impacto", "clasico", "elegante", "monocromo", "contraste", "daltonico",
)
DEFAULT_PALETTE_PRESET = "impacto"
# Feature 030 (T047): the theme a share link forces on its first load; NULL follows the viewer.
SHARE_THEMES = ("light", "dark")
# Feature 047: where a theme came from. A built-in is refreshed from the product's file and can be
# neither replaced nor deleted; an upload is the super user's; a project row arrives with a zip.
THEME_ORIGINS = ("builtin", "upload", "project")
THEME_MODES = ("light", "dark")
# Feature 065: the three text sizes a report may use; one more step than the product's own scale.
TEXT_SIZES = ("normal", "grande", "muy_grande")
DEFAULT_TEXT_SIZE = "grande"
# 066: the installation's logo. `light` is the active one; `dark` is the optional variant for dark
# surfaces. The variants are what is actually served: a raster keeps 64/256 px renditions, a vector
# keeps its sanitised file, and the favicon renditions exist only for a square-ish light logo.
BRANDING_SLOTS = ("light", "dark")
BRANDING_KINDS = ("raster", "svg")
BRANDING_VARIANTS = ("64", "256", "svg", "favicon32", "favicon180", "favicon192")
FAVICON_VARIANTS = ("favicon32", "favicon180", "favicon192")
FAVICON_SIZES = (32, 180, 192)
# 066: what text travels beside the logo (and what the built-in tile is labelled with).
BRANDING_TEXT_MODES = ("organization", "product", "logo")
DEFAULT_LOGO_TEXT_MODE = "organization"


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "pk": "pk_%(table_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "ix": "ix_%(table_name)s_%(column_0_name)s",
        },
    )


class AppUser(Base):
    __tablename__ = "app_user"
    __table_args__ = (
        CheckConstraint("email = lower(btrim(email))", name="email_normalised"),
        CheckConstraint("char_length(email) BETWEEN 3 AND 254 AND position('@' in email) > 1",
                        name="email_format"),
        CheckConstraint("char_length(btrim(full_name)) BETWEEN 1 AND 120", name="full_name_len"),
        CheckConstraint(_in("role", ROLES), name="role"),
        CheckConstraint("NOT is_superuser OR role = 'admin'", name="superuser_is_admin"),
        CheckConstraint(_in("theme", THEMES), name="theme"),
        CheckConstraint("locale IS NULL OR " + _in("locale", LOCALES), name="locale"),
        CheckConstraint("text_size IS NULL OR " + _in("text_size", TEXT_SIZES),
                        name="text_size"),
        CheckConstraint("is_active OR NOT is_superuser", name="superuser_active"),
        CheckConstraint(_in("auth_provider", AUTH_PROVIDERS), name="auth_provider"),
        CheckConstraint("voice_minutes_limit BETWEEN 1 AND 100000",
                        name="voice_minutes_limit"),
        CheckConstraint("voice_commands_limit BETWEEN 1 AND 100000",
                        name="voice_commands_limit"),
        CheckConstraint("analytics_questions_limit BETWEEN 1 AND 100000",
                        name="analytics_questions_limit"),
        Index("uq_app_user_single_superuser", text("(true)"), unique=True,
              postgresql_where=text("is_superuser")),
        Index("ix_app_user_role_active", "role", "is_active"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    email: Mapped[str] = mapped_column(Text, unique=True)
    full_name: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(Text)
    is_superuser: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # Feature 054: an account provisioned from Google has no password until an admin sets one.
    password_hash: Mapped[str | None] = mapped_column(Text)
    auth_provider: Mapped[str] = mapped_column(Text, server_default=text("'password'"))
    must_change_password: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    failed_attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    # Two-step sign-in (feature 004): secret encrypted with BIZVIEW_SECRET_KEY.
    totp_secret_ct: Mapped[bytes | None] = mapped_column(LargeBinary)
    totp_key_id: Mapped[str | None] = mapped_column(Text)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)
    # Dark mode (feature 006): "system" follows the device appearance.
    theme: Mapped[str] = mapped_column(Text, server_default=text("'system'"))
    locale: Mapped[str | None] = mapped_column(Text)
    # Feature 065: the viewer's text size for every dashboard; NULL follows the report/installation.
    text_size: Mapped[str | None] = mapped_column(Text)
    # Feature 024: when this person accepted the one-time notice that an attached image
    # leaves the installation to the configured AI provider (null = not accepted yet).
    attachments_notice_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Feature 069: the administrator's grant, the user's own switch and the per-user month caps.
    voice_enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    voice_self_disabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    voice_minutes_limit: Mapped[int] = mapped_column(Integer, server_default=text("30"))
    voice_commands_limit: Mapped[int] = mapped_column(Integer, server_default=text("300"))
    # Feature 076: analytics is a separate grant and limit; it does not reuse the voice columns.
    analytics_enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    analytics_self_disabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    analytics_questions_limit: Mapped[int] = mapped_column(Integer, server_default=text("100"))


class UserSession(Base):
    __tablename__ = "user_session"
    __table_args__ = (
        CheckConstraint(_in("credential", SESSION_CREDENTIALS), name="credential"),
    )

    id_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    user_agent: Mapped[str | None] = mapped_column(Text)
    ip: Mapped[str | None] = mapped_column(INET)
    mfa_pending: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # Convergence 054b: how this session signed in. A Google/Telegram session skips the forced
    # password change; the account's flag stays until a password sign-in asks for it.
    credential: Mapped[str] = mapped_column(Text, server_default=text("'password'"))
    reauth_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Dashboard(Base):
    __tablename__ = "dashboard"
    __table_args__ = (
        CheckConstraint("code ~ '^[a-z][a-z0-9-]{1,39}$'", name="code_format"),
        CheckConstraint("char_length(description) <= 200", name="description_len"),
        CheckConstraint(_in("status", DASHBOARD_STATUSES), name="status"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, Identity(), primary_key=True)
    code: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    icon: Mapped[str] = mapped_column(Text)
    sort_order: Mapped[int] = mapped_column(Integer, server_default=text("100"))
    status: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    # feature 005: dashboards created from applied workspace reports
    report_id: Mapped[str | None] = mapped_column(Text, unique=True)
    managed_by: Mapped[str] = mapped_column(Text, server_default=text("'product'"))


class DashboardAccess(Base):
    __tablename__ = "dashboard_access"

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True)
    dashboard_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("dashboard.id", ondelete="CASCADE"), primary_key=True)
    granted_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditEvent(Base):
    __tablename__ = "audit_event"
    __table_args__ = (
        CheckConstraint(_in("kind", AUDIT_KINDS), name="kind"),
        Index("ix_audit_event_occurred_at", text("occurred_at DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    kind: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    target_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id"), index=True)
    ip: Mapped[str | None] = mapped_column(INET)
    detail: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))


class DataSource(Base):
    """Origin system (feature 004). Credentials live only in `secrets_ct`, encrypted."""
    __tablename__ = "data_source"
    __table_args__ = (
        CheckConstraint(_in("kind", SOURCE_KINDS), name="kind"),
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 80", name="name_len"),
        CheckConstraint("char_length(description) <= 300", name="description_len"),
        CheckConstraint("(secrets_ct IS NULL) = (secrets_key_id IS NULL)", name="secrets_pair"),
        CheckConstraint("direct_reports = false OR kind = 'postgresql'",
                        name="direct_reports_kind"),
        Index("uq_data_source_name_ci", text("lower(name)"), unique=True),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, server_default=text("''"))
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    settings: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    secrets_ct: Mapped[bytes | None] = mapped_column(LargeBinary)
    secrets_key_id: Mapped[str | None] = mapped_column(Text)
    secret_fields: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    imported: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    direct_reports: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # Feature 048: what reports may read from this source, and with which limits. `{}` means the
    # source is not BI-ready; `direct_reports` above is the 019 switch it overrides.
    bi_ready: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    # Feature 052: the "Observaciones" of the structure pack — what the source does not have, the
    # plan or API budget notes the super user writes.
    notes: Mapped[str] = mapped_column(Text, server_default=text("''"))
    # Feature 052 (converged): the generated structure pack (`structure.schema.json`) and the one it
    # replaced, so the tab can show what changed. `{}` means no run has succeeded yet.
    structure_pack: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    structure_pack_prev: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    last_test_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_test_ok: Mapped[bool | None] = mapped_column(Boolean)
    last_test: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


SAMPLE_METHODS = ("GET",)


class SourceSampleRequest(Base):
    """A saved sample request of a REST or Supabase source (feature 052, FR-002).

    Holds the path and the query parameters only — never a secret: the credential is the source's
    own, and `last_shape` keeps keys and types, never a response value.
    """

    __tablename__ = "source_sample_request"
    __table_args__ = (
        Index("uq_source_sample_request_name_ci", "source_id", text("lower(name)"), unique=True),
        CheckConstraint(_in("method", SAMPLE_METHODS), name="method"),
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 80", name="name_len"),
        CheckConstraint("path NOT LIKE '%://%' AND path NOT LIKE '/%'", name="path_relative"),
        CheckConstraint("char_length(notes) <= 1000", name="notes_len"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    source_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("data_source.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    method: Mapped[str] = mapped_column(Text, server_default=text("'GET'"))
    path: Mapped[str] = mapped_column(Text)
    params: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    notes: Mapped[str] = mapped_column(Text, server_default=text("''"))
    last_shape: Mapped[dict | None] = mapped_column(JSONB)
    last_suggestions: Mapped[dict | None] = mapped_column(JSONB)
    last_status: Mapped[int | None] = mapped_column(Integer)
    last_error: Mapped[str | None] = mapped_column(Text)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SourceStructureFlag(Base):
    """The super user's override of the personal-data heuristic for one column (feature 052)."""

    __tablename__ = "source_structure_flag"

    source_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("data_source.id", ondelete="CASCADE"), primary_key=True)
    schema_name: Mapped[str] = mapped_column(Text, primary_key=True)
    table_name: Mapped[str] = mapped_column(Text, primary_key=True)
    column_name: Mapped[str] = mapped_column(Text, primary_key=True)
    personal: Mapped[bool] = mapped_column(Boolean)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


STRUCTURE_JOB_STATUSES = ("queued", "running", "done", "failed")
ACTIVE_STRUCTURE_JOB_STATUSES = ("queued", "running")


class SourceStructureJob(Base):
    """Feature 071: one durable «Generar estructura con IA» run.

    The request used to be the whole generation (a 70-90 s HTTP call on a 30-tab sheet). It is now
    a row the integration worker picks up, so a proxy timeout, a deploy or a worker restart cannot
    turn a handled failure into a blind `502`. `result` keeps the same payload the synchronous
    route answered; `error` keeps the same `{"error": …}` envelope so the card can show the cause.
    """

    __tablename__ = "source_structure_job"
    __table_args__ = (
        CheckConstraint(_in("status", STRUCTURE_JOB_STATUSES), name="status"),
        Index("ix_source_structure_job_source", "source_id", "created_at"),
        # One active run per source: a second click returns the running job instead of racing it.
        Index("uq_source_structure_job_active", "source_id", unique=True,
              postgresql_where=text("status IN ('queued', 'running')")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    source_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("data_source.id", ondelete="CASCADE"))
    requested_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="SET NULL"))
    ip: Mapped[str | None] = mapped_column(INET)
    status: Mapped[str] = mapped_column(Text, server_default=text("'queued'"))
    cancel_requested: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    result: Mapped[dict | None] = mapped_column(JSONB)
    error: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SecurityState(Base):
    """Singleton: which key encrypts the data, and a known value to verify it at start."""
    __tablename__ = "security_state"
    __table_args__ = (CheckConstraint("id = 1", name="singleton"),)

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    key_id: Mapped[str] = mapped_column(Text)
    key_check: Mapped[bytes] = mapped_column(LargeBinary)
    key_rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    legacy_origin_notice: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class RecoveryCode(Base):
    __tablename__ = "recovery_code"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(Text)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LoginThrottle(Base):
    __tablename__ = "login_throttle"

    ip: Mapped[str] = mapped_column(INET, primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    failures: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    limited_audited: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class WorkspaceVersion(Base):
    """An applied, validated workspace (feature 005). The engine runs from this copy."""
    __tablename__ = "workspace_version"
    __table_args__ = (
        CheckConstraint(_in("state", VERSION_STATES), name="state"),
        Index("uq_workspace_version_active", "state", unique=True,
              postgresql_where=text("state = 'active'")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    commit: Mapped[str | None] = mapped_column(Text)
    checksum: Mapped[str] = mapped_column(Text)
    lock: Mapped[dict] = mapped_column(JSONB)
    artifacts: Mapped[dict] = mapped_column(JSONB)
    specs: Mapped[dict] = mapped_column(JSONB)
    projects: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    state: Mapped[str] = mapped_column(Text)
    applied_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    applied_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class IntegrationRun(Base):
    __tablename__ = "integration_run"
    __table_args__ = (
        CheckConstraint(_in("kind", RUN_KINDS), name="kind"),
        CheckConstraint(_in("status", RUN_STATUSES), name="status"),
        Index("ix_integration_run_integration_started", "integration_id", text("started_at DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    integration_id: Mapped[str] = mapped_column(Text)
    version_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("workspace_version.id"))
    kind: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    window_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    window_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rows: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    checks: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    rollups: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    # Feature 060: the origin's slot refusal — `{sqlstate, attempts, waited_s, detail}`; `{}` when
    # the run never saw one.
    busy: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    message: Mapped[str | None] = mapped_column(Text)
    message_key: Mapped[str | None] = mapped_column(Text)
    message_params: Mapped[dict | None] = mapped_column(JSONB)
    requested_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    stop_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    stop_requested_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class IntegrationRunRequest(Base):
    __tablename__ = "integration_run_request"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    integration_id: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    requested_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    run_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("integration_run.id"))


class IntegrationControl(Base):
    """Operational overrides of a workspace integration (feature 013).

    Keyed by integration id; kept when the integration disappears from the active version.
    """
    __tablename__ = "integration_control"
    __table_args__ = (
        CheckConstraint("(window_start IS NULL) = (window_end IS NULL)", name="window_pair"),
        CheckConstraint(
            "schedule IS NULL OR char_length(schedule) BETWEEN 9 AND 100",
            name="schedule_len",
        ),
        CheckConstraint(
            "full_rebuild_cron IS NULL OR char_length(full_rebuild_cron) BETWEEN 9 AND 100",
            name="full_rebuild_cron_len",
        ),
    )

    integration_id: Mapped[str] = mapped_column(Text, primary_key=True)
    paused: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    schedule: Mapped[str | None] = mapped_column(Text)
    full_rebuild_cron: Mapped[str | None] = mapped_column(Text)
    window_start: Mapped[time | None] = mapped_column(Time)
    window_end: Mapped[time | None] = mapped_column(Time)
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReportCache(Base):
    __tablename__ = "report_cache"

    report_id: Mapped[str] = mapped_column(Text, primary_key=True)
    selection_hash: Mapped[str] = mapped_column(Text, primary_key=True)
    data_version: Mapped[str] = mapped_column(Text, primary_key=True)
    kind: Mapped[str] = mapped_column(Text, primary_key=True, server_default=text("'data'"))
    payload: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DirectSnapshot(Base):
    """The figures a `materialize: daily` direct report stored for one day (feature 048).

    `payload` is what the engine returned — the JSON a tile receives — never rows: this is a
    cheaper query cadence, not an ETL, so no `ds_` schema and no typing of its own."""

    __tablename__ = "direct_snapshot"
    __table_args__ = (
        UniqueConstraint("report_id", "day", "selection_hash", name="uq_direct_snapshot"),
        Index("ix_direct_snapshot_report_day", "report_id", text("day DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    report_id: Mapped[str] = mapped_column(Text)
    day: Mapped[date] = mapped_column(Date)
    selection_hash: Mapped[str] = mapped_column(Text)
    selection: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    payload: Mapped[dict] = mapped_column(JSONB)
    source: Mapped[str] = mapped_column(Text, server_default=text("''"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())


class ReportRollup(Base):
    """State of a report's daily rollup table (feature 005 amendment, FR-A06/FR-A07)."""
    __tablename__ = "report_rollup"
    __table_args__ = (
        CheckConstraint(_in("status", ("ready", "stale", "failed")), name="status"),
        CheckConstraint("rows IS NULL OR rows >= 0", name="rows"),
        CheckConstraint("refresh_ms IS NULL OR refresh_ms >= 0", name="refresh_ms"),
    )

    report_id: Mapped[str] = mapped_column(Text, primary_key=True)
    schema_name: Mapped[str] = mapped_column(Text)
    table_name: Mapped[str] = mapped_column(Text)
    definition_hash: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    source_runs: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    columns: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    rows: Mapped[int | None] = mapped_column(BigInteger)
    built_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refreshed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refresh_ms: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DirectReadLog(Base):
    """One direct read session of a direct report (feature 019): no values, only the outcome."""
    __tablename__ = "direct_read_log"
    __table_args__ = (
        CheckConstraint(_in("outcome", DIRECT_OUTCOMES), name="outcome"),
        CheckConstraint("duration_ms >= 0", name="duration_ms"),
        CheckConstraint("rows >= 0", name="rows"),
        Index("ix_direct_read_log_occurred_at", text("occurred_at DESC")),
        Index("ix_direct_read_log_report_occurred_at", "report_id", text("occurred_at DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  server_default=func.now())
    report_id: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text)
    duration_ms: Mapped[int] = mapped_column(Integer)
    rows: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    outcome: Mapped[str] = mapped_column(Text)
    stale_served: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class ApiToken(Base):
    """Personal access token (feature 005): hashed, scoped, revocable."""
    __tablename__ = "api_token"
    __table_args__ = (
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 60", name="name_len"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(Text)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    scopes: Mapped[list[str]] = mapped_column(ARRAY(Text))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TelegramSettings(Base):
    """Telegram bot settings (feature 007): singleton row, token encrypted and write-only."""
    __tablename__ = "telegram_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint("bot_username ~ '^[A-Za-z][A-Za-z0-9_]{1,28}[Bb][Oo][Tt]$'",
                        name="bot_username_format"),
        CheckConstraint("(token_ct IS NULL) = (token_key_id IS NULL)", name="token_pair"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    bot_username: Mapped[str | None] = mapped_column(Text)
    token_ct: Mapped[bytes | None] = mapped_column(LargeBinary)
    token_key_id: Mapped[str | None] = mapped_column(Text)
    token_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_check_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_check_ok: Mapped[bool | None] = mapped_column(Boolean)
    last_check: Mapped[dict | None] = mapped_column(JSONB)
    update_offset: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    last_poll_ok_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class AppearanceSettings(Base):
    """Installation appearance (feature 030, widened by 047): the theme the whole install uses.

    `theme_id` is the choice; `palette_preset` is kept and read as the fallback so an installation
    that chose before themes were data keeps the look it chose (the ids are the same)."""
    __tablename__ = "appearance_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint(_in("palette_preset", PALETTE_PRESET_IDS), name="appearance_palette"),
        CheckConstraint(_in("text_size", TEXT_SIZES), name="appearance_text_size"),
        CheckConstraint(_in("logo_text_mode", BRANDING_TEXT_MODES), name="appearance_logo_text"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    palette_preset: Mapped[str] = mapped_column(
        String(32), server_default=text(f"'{DEFAULT_PALETTE_PRESET}'"))
    theme_id: Mapped[str | None] = mapped_column(Text, ForeignKey("theme.id"))
    text_size: Mapped[str] = mapped_column(Text, server_default=text("'grande'"))
    # 066: organisation name (default), product name, or the logo alone.
    logo_text_mode: Mapped[str] = mapped_column(Text, server_default=text("'organization'"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class BrandingLogo(Base):
    """The installation's logo (066): one active logo, plus an optional dark variant.

    The row says what the super user chose; the bytes each surface is served live in
    `BrandingLogoAsset`. A raster is re-encoded and stored at two sizes; a vector keeps its
    sanitised file (feature 044's allow-list) and may bring a raster companion for the PDF.
    """

    __tablename__ = "branding_logo"
    __table_args__ = (
        CheckConstraint(_in("slot", BRANDING_SLOTS), name="branding_logo_slot"),
        CheckConstraint(_in("kind", BRANDING_KINDS), name="branding_logo_kind"),
        CheckConstraint("uploaded_bytes >= 1", name="branding_logo_bytes"),
        CheckConstraint("width >= 0 AND height >= 0", name="branding_logo_size"),
    )

    slot: Mapped[str] = mapped_column(Text, primary_key=True)
    kind: Mapped[str] = mapped_column(Text)
    content_type: Mapped[str] = mapped_column(Text)
    width: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    height: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    uploaded_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BrandingLogoAsset(Base):
    """One served rendition of an installation logo (066): a size, the vector, or a favicon."""

    __tablename__ = "branding_logo_asset"
    __table_args__ = (
        CheckConstraint(_in("variant", BRANDING_VARIANTS), name="branding_asset_variant"),
    )

    slot: Mapped[str] = mapped_column(
        Text, ForeignKey("branding_logo.slot", ondelete="CASCADE"), primary_key=True)
    variant: Mapped[str] = mapped_column(Text, primary_key=True)
    content_type: Mapped[str] = mapped_column(Text)
    width: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    height: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    bytes: Mapped[bytes] = mapped_column(LargeBinary)
    sha256: Mapped[str] = mapped_column(Text)


class GoogleSettings(Base):
    """The installation's Google sign-in policy (feature 054): who may come in and as what.

    One row. With no row every answer is the deployment default: the domains of
    `GOOGLE_ALLOWED_DOMAINS`, no provisioning, `user` and no dashboards — an installation that never
    opened the card keeps exactly feature 027's behaviour."""
    __tablename__ = "google_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint(_in("default_role", ROLES), name="google_default_role"),
        CheckConstraint("jsonb_typeof(allowed_domains) = 'array'", name="google_domains_array"),
        CheckConstraint("jsonb_typeof(default_access) = 'object'", name="google_access_object"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    allowed_domains: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    auto_provision: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    default_role: Mapped[str] = mapped_column(Text, server_default=text("'user'"))
    default_access: Mapped[dict] = mapped_column(
        JSONB, server_default=text("'{\"mode\": \"none\"}'::jsonb"))
    # Existing accounts are never rewritten unless an admin asks for it (feature 054, FR-013).
    apply_rules_to_existing: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class GoogleRule(Base):
    """One ordered rule of the Google policy (feature 054): condition → role + access.

    `position` is kept contiguous by the service; the first enabled rule that matches decides. A
    rule never produces a superuser, and superusers are never modified by one."""
    __tablename__ = "google_rule"
    __table_args__ = (
        CheckConstraint(_in("condition", GOOGLE_CONDITIONS), name="google_condition"),
        CheckConstraint(_in("role", ROLES), name="google_rule_role"),
        CheckConstraint("jsonb_typeof(value) = 'array'", name="google_rule_value_array"),
        CheckConstraint("jsonb_typeof(access) = 'object'", name="google_rule_access_object"),
        CheckConstraint("position >= 0", name="google_rule_position"),
        Index("ix_google_rule_position", "position"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    condition: Mapped[str] = mapped_column(Text)
    # A domain is a one-element list, so one column and one validator serve both conditions.
    value: Mapped[list] = mapped_column(JSONB)
    role: Mapped[str] = mapped_column(Text)
    access: Mapped[dict] = mapped_column(
        JSONB, server_default=text("'{\"mode\": \"none\"}'::jsonb"))
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class ProjectLimits(Base):
    """The installation's import allowances (feature 049): one row, every column optional.

    A NULL means "use the deployment default" (`PROJECT_MAX_FILES` and friends), so an operator who
    set those in `.env` keeps their value until a super user writes an explicit number here. Two
    allowances, counted separately: the project's own files and its images."""
    __tablename__ = "project_limits"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint("artifact_max_files IS NULL OR artifact_max_files > 0",
                        name="ck_project_limits_artifact_max_files"),
        CheckConstraint("artifact_max_kb IS NULL OR artifact_max_kb > 0",
                        name="ck_project_limits_artifact_max_kb"),
        CheckConstraint("artifact_max_mb IS NULL OR artifact_max_mb > 0",
                        name="ck_project_limits_artifact_max_mb"),
        CheckConstraint("asset_max_files IS NULL OR asset_max_files > 0",
                        name="ck_project_limits_asset_max_files"),
        CheckConstraint("asset_max_kb IS NULL OR asset_max_kb > 0",
                        name="ck_project_limits_asset_max_kb"),
        CheckConstraint("asset_max_mb IS NULL OR asset_max_mb > 0",
                        name="ck_project_limits_asset_max_mb"),
        # A per-file limit above the total is a configuration mistake, not a preference.
        CheckConstraint("artifact_max_kb IS NULL OR artifact_max_mb IS NULL "
                        "OR artifact_max_kb <= artifact_max_mb * 1024",
                        name="ck_project_limits_artifact_kb_vs_mb"),
        CheckConstraint("asset_max_kb IS NULL OR asset_max_mb IS NULL "
                        "OR asset_max_kb <= asset_max_mb * 1024",
                        name="ck_project_limits_asset_kb_vs_mb"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    artifact_max_files: Mapped[int | None] = mapped_column(Integer)
    artifact_max_kb: Mapped[int | None] = mapped_column(Integer)
    artifact_max_mb: Mapped[int | None] = mapped_column(Integer)
    asset_max_files: Mapped[int | None] = mapped_column(Integer)
    asset_max_kb: Mapped[int | None] = mapped_column(Integer)
    asset_max_mb: Mapped[int | None] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class AIStatus(Base):
    """The installation's last AI outcome (feature 035): one row, never a key.

    It answers «is the AI working?» (`/api/health`, the Administración page) and lets Auto refuse a
    run — without calling the provider — while the provider is provably unusable."""
    __tablename__ = "ai_status"
    __table_args__ = (CheckConstraint("id = 1", name="singleton"),)

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    last_ok_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error_code: Mapped[str | None] = mapped_column(Text)
    last_error_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The provider's own words, redacted and capped: shown to the super user, never in /api/health.
    last_error_detail: Mapped[str | None] = mapped_column(Text)
    last_model: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TelegramLink(Base):
    """A user's own Telegram account (feature 007), by its permanent id."""
    __tablename__ = "telegram_link"
    __table_args__ = (
        CheckConstraint("username IS NULL OR char_length(username) <= 64", name="username_len"),
        CheckConstraint("char_length(display_name) BETWEEN 1 AND 128", name="display_name_len"),
    )

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True)
    telegram_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    username: Mapped[str | None] = mapped_column(Text)
    display_name: Mapped[str] = mapped_column(Text)
    linked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    linked_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class GoogleLink(Base):
    """A user's linked Google identity (feature 027), by its immutable subject id."""
    __tablename__ = "google_link"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_google_link_user"),
        CheckConstraint("char_length(google_sub) BETWEEN 1 AND 255", name="google_sub_len"),
        CheckConstraint("char_length(email) BETWEEN 3 AND 254", name="email_len"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False)
    google_sub: Mapped[str] = mapped_column(Text, unique=True)
    email: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TelegramRequest(Base):
    """Single-use, short-lived approval for a Telegram sign-in or link (feature 007)."""
    __tablename__ = "telegram_request"
    __table_args__ = (
        CheckConstraint("char_length(id) = 16", name="id_len"),
        CheckConstraint(_in("purpose", TELEGRAM_PURPOSES), name="purpose"),
        CheckConstraint("match_code IS NULL OR match_code BETWEEN 10 AND 99", name="match_code"),
        CheckConstraint(_in("status", TELEGRAM_STATUSES), name="status"),
        CheckConstraint("purpose <> 'link' OR user_id IS NOT NULL", name="link_has_user"),
        CheckConstraint(
            "purpose <> 'sign_in' OR (browser_hash IS NOT NULL AND match_code IS NOT NULL)",
            name="sign_in_has_browser"),
        Index("ix_telegram_request_status_expires", "status", "expires_at"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    purpose: Mapped[str] = mapped_column(Text)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    browser_hash: Mapped[bytes | None] = mapped_column(LargeBinary, unique=True)
    user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    telegram_id: Mapped[int | None] = mapped_column(BigInteger)
    match_code: Mapped[int | None] = mapped_column(SmallInteger)
    status: Mapped[str] = mapped_column(Text, server_default=text("'pending'"))
    reason: Mapped[str | None] = mapped_column(Text)
    chat_id: Mapped[int | None] = mapped_column(BigInteger)
    message_id: Mapped[int | None] = mapped_column(BigInteger)
    ip: Mapped[str | None] = mapped_column(INET)
    user_agent: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


PROJECT_ORIGINS = ("app", "git")
REVISION_OPS = ("create", "update", "delete", "rename", "restore", "import", "external", "git")
REVISION_ACTORS = ("user", "agent", "system", "external", "git")
#: Feature 055: a project's own revision — a numbered snapshot of its folder, not a workspace
#: version. `anterior` is the applied revision before the current one and is what a revert restores.
PROJECT_REVISION_STATUSES = ("draft", "applied", "previous", "replaced")
PROJECT_REVISION_SOURCES = ("import", "editor")
SLUG_PATTERN = "^[a-z][a-z0-9-]{1,49}$"
SPEC_FOLDER_PATTERN = "^[0-9]{3}-[a-z0-9][a-z0-9-]{0,59}$"


class Theme(Base):
    """An authored theme (feature 047): tokens a person or any AI wrote outside Bizview.

    `tokens` is the authored file verbatim, so a downloaded theme is the one that was uploaded;
    `light`/`dark` are read out of it by `app.services.themes.derived()`, never stored twice."""

    __tablename__ = "theme"
    __table_args__ = (
        CheckConstraint(_in("origin", THEME_ORIGINS), name="theme_origin"),
        CheckConstraint("version >= 1", name="theme_version"),
        Index("ix_theme_project", "project_id"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    name_en: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    tokens: Mapped[dict] = mapped_column(JSONB)
    origin: Mapped[str] = mapped_column(Text, server_default=text("'upload'"))
    project_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("project.id", ondelete="CASCADE"))
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Project(Base):
    """A BI project: a folder under PROJECTS_DIR with numbered specs and artifacts (feature 020)."""

    __tablename__ = "project"
    __table_args__ = (
        CheckConstraint(f"slug ~ '{SLUG_PATTERN}'", name="slug"),
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 80", name="name_len"),
        CheckConstraint("char_length(description) <= 500", name="description_len"),
        CheckConstraint(_in("origin", PROJECT_ORIGINS), name="origin"),
        CheckConstraint("spec_seq >= 0", name="spec_seq"),
        Index("uq_project_slug_live", "slug", unique=True,
              postgresql_where=text("deleted_at IS NULL")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    slug: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, server_default=text("''"))
    origin: Mapped[str] = mapped_column(Text, server_default=text("'app'"))
    spec_seq: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    #: Feature 055: the highest revision number handed out, so two imports cannot share one.
    revision_seq: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    validation: Mapped[dict | None] = mapped_column(JSONB)
    query_checks: Mapped[dict | None] = mapped_column(JSONB)
    first_applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    imported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                       server_default=func.now())


class ProjectFileRevision(Base):
    """One recorded change of a project file (feature 020, plan section 3)."""

    __tablename__ = "project_file_revision"
    __table_args__ = (
        CheckConstraint(_in("op", REVISION_OPS), name="op"),
        CheckConstraint(_in("actor_kind", REVISION_ACTORS), name="actor_kind"),
        CheckConstraint("char_length(command) BETWEEN 1 AND 60", name="command_len"),
        CheckConstraint("size >= 0", name="size"),
        CheckConstraint("(op = 'delete') = (sha256 IS NULL)", name="sha_on_delete"),
        Index("ix_project_file_revision_path", "project_id", "path", text("id DESC")),
        Index("ix_project_file_revision_project", "project_id", text("id DESC")),
        Index("ix_project_file_revision_group", "project_id", "group_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    project_id: Mapped[int] = mapped_column(BigInteger,
                                            ForeignKey("project.id", ondelete="CASCADE"))
    path: Mapped[str] = mapped_column(Text)
    op: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str | None] = mapped_column(Text)
    content: Mapped[str | None] = mapped_column(Text)
    size: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    renamed_from: Mapped[str | None] = mapped_column(Text)
    restored_from: Mapped[int | None] = mapped_column(BigInteger)
    actor_kind: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    command: Mapped[str] = mapped_column(Text)
    group_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProjectRevision(Base):
    """One numbered snapshot of a project's folder (feature 055).

    A re-import writes the zip as a new revision of the same project instead of creating a second
    one. The row keeps a *map of hashes* (`path → sha256`), never the contents: those already live
    per file in `project_file_revision` (020), and 20 snapshots of a 45 MB project would be the
    wrong price for a list. Images are stored by hash only (044), so a download resolves text from
    the history and takes an image from disk while the file still has that hash."""

    __tablename__ = "project_revision"
    __table_args__ = (
        CheckConstraint("number >= 1", name="revision_number"),
        CheckConstraint(_in("status", PROJECT_REVISION_STATUSES), name="revision_status"),
        CheckConstraint(_in("source", PROJECT_REVISION_SOURCES), name="revision_source"),
        CheckConstraint("jsonb_typeof(files) = 'object'", name="revision_files_object"),
        CheckConstraint("jsonb_typeof(summary) = 'object'", name="revision_summary_object"),
        UniqueConstraint("project_id", "number", name="uq_project_revision_number"),
        # The unique constraint above already walks a project's numbers; this one reads them
        # newest first.
        Index("ix_project_revision_number_desc", "project_id", text("number DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    project_id: Mapped[int] = mapped_column(BigInteger,
                                            ForeignKey("project.id", ondelete="CASCADE"))
    number: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(Text, server_default=text("'draft'"))
    source: Mapped[str] = mapped_column(Text, server_default=text("'import'"))
    files: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    summary: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    created_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ShareLink(Base):
    """An expiring read-only link to one dashboard; only the token's SHA-256 is stored."""

    __tablename__ = "share_link"
    __table_args__ = (
        CheckConstraint("note IS NULL OR char_length(note) <= 200", name="note_len"),
        CheckConstraint("expires_at > created_at", name="expiry"),
        CheckConstraint("visits >= 0", name="visits"),
        CheckConstraint(_in("theme", SHARE_THEMES), name="theme"),
        Index(
            "ix_share_link_active",
            "dashboard_id",
            "expires_at",
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    dashboard_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("dashboard.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id")
    )
    visits: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    last_visit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Feature 030 (T047): the theme the shared view applies on its first load; NULL follows the
    # viewer's own choice (today's behaviour).
    theme: Mapped[str | None] = mapped_column(String(5))


WIDGET_THEMES = ("light", "dark")
WIDGET_LANGUAGES = ("es", "en")


class DashboardWidget(Base):
    """A dashboard embedded in other sites (feature 065).

    A standing permission: it does not expire unless an admin sets a date, and it is revoked, never
    restored. Only the SHA-256 of its key is stored. `rate_window_start`/`rate_count` are the
    per-widget request ceiling (FR-015), bumped with one atomic statement per request.
    """

    __tablename__ = "dashboard_widget"
    __table_args__ = (
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 80", name="name_len"),
        CheckConstraint("expires_at IS NULL OR expires_at > created_at", name="expiry"),
        CheckConstraint("visits >= 0", name="visits"),
        CheckConstraint("rate_count >= 0", name="rate"),
        CheckConstraint(_in("theme", WIDGET_THEMES), name="theme"),
        CheckConstraint(_in("language", WIDGET_LANGUAGES), name="language"),
        Index(
            "ix_dashboard_widget_active",
            "dashboard_id",
            "expires_at",
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    dashboard_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("dashboard.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(Text)
    key_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    theme: Mapped[str | None] = mapped_column(Text)
    language: Mapped[str | None] = mapped_column(Text)
    show_title: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    show_filters: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # FR-024: PDF is off unless the admin asks for it.
    pdf_enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # FR-005: NULL = never expires.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    visits: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    last_visit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rate_window_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rate_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class DashboardWidgetSite(Base):
    """One site a widget may be shown in: a canonical origin, and whether it is a local one."""

    __tablename__ = "dashboard_widget_site"
    __table_args__ = (
        UniqueConstraint("widget_id", "origin", name="uq_dashboard_widget_site_widget_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    widget_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("dashboard_widget.id", ondelete="CASCADE"),
        index=True,
    )
    origin: Mapped[str] = mapped_column(Text)
    development: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


MAIL_LIST_VISIBILITIES = ("personal", "compartida")
MAIL_LIST_KINDS = ("members", "role")
#: Roles a dynamic list may resolve to. `superuser` is never a recipient of a mailing list.
MAIL_LIST_ROLES = ("user", "admin")
MAIL_LIST_MAX_MEMBERS = 1000


class MailList(Base):
    """A reusable list of recipients (feature 058).

    Two kinds share one entity: `members` holds rows in `mail_list_member`; `role` resolves at send
    time to the installation's users of that role — which is what a project's
    `distributions/<id>.yaml` meant by `recipients: {roles: […]}` before this feature, so no
    authored file changes. The addresses live here and never in a project folder (constitution
    II)."""

    __tablename__ = "mail_list"
    __table_args__ = (
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 80", name="name_len"),
        CheckConstraint("description IS NULL OR char_length(description) <= 200",
                        name="description_len"),
        CheckConstraint(_in("visibility", MAIL_LIST_VISIBILITIES), name="visibility"),
        CheckConstraint(_in("kind", MAIL_LIST_KINDS), name="kind"),
        CheckConstraint("(kind = 'role') = (role IS NOT NULL)", name="role_kind"),
        CheckConstraint("role IS NULL OR role IN ('user', 'admin')", name="role_value"),
        Index("uq_mail_list_owner_name", "owner_id", text("lower(name)"), unique=True,
              postgresql_where=text("deleted_at IS NULL")),
        Index("ix_mail_list_owner", "owner_id", postgresql_where=text("deleted_at IS NULL")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(Text, server_default=text("'personal'"))
    kind: Mapped[str] = mapped_column(Text, server_default=text("'members'"))
    role: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MailListMember(Base):
    """One address of a list: the only personal data this feature stores."""

    __tablename__ = "mail_list_member"
    __table_args__ = (
        CheckConstraint("char_length(address) BETWEEN 3 AND 254", name="address_len"),
        CheckConstraint("name IS NULL OR char_length(name) <= 120", name="name_len"),
        UniqueConstraint("list_id", "address", name="uq_mail_list_member"),
        Index("ix_mail_list_member_list", "list_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    list_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("mail_list.id", ondelete="CASCADE"))
    address: Mapped[str] = mapped_column(Text)
    name: Mapped[str | None] = mapped_column(Text)
    paused: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class EmailSubscription(Base):
    """Scheduled delivery of a dashboard."""

    __tablename__ = "email_subscription"
    __table_args__ = (
        CheckConstraint(_in("frequency", SUBSCRIPTION_FREQUENCIES), name="frequency"),
        CheckConstraint("hour BETWEEN 0 AND 23", name="hour"),
        CheckConstraint(
            "(frequency = 'weekly') = (weekday IS NOT NULL) AND "
            "(weekday IS NULL OR weekday BETWEEN 0 AND 6)",
            name="weekday",
        ),
        CheckConstraint(
            "(frequency = 'monthly') = (monthday IS NOT NULL) AND "
            "(monthday IS NULL OR monthday BETWEEN 1 AND 28)",
            name="monthday",
        ),
        CheckConstraint("char_length(period) BETWEEN 1 AND 40", name="period_len"),
        CheckConstraint(
            "link_days IS NULL OR link_days BETWEEN 1 AND 90", name="link_days"
        ),
        Index(
            "ix_email_subscription_due",
            "next_due_at",
            postgresql_where=text("NOT paused"),
        ),
        CheckConstraint("(project_id IS NULL) = (distribution_id IS NULL) "
                        "AND (distribution_id IS NULL) = (distribution_index IS NULL)",
                        name="distribution"),
        UniqueConstraint("project_id", "distribution_id", "distribution_index",
                         name="uq_email_subscription_distribution"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    dashboard_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("dashboard.id", ondelete="CASCADE"), index=True
    )
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey("app_user.id"))
    recipients: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    frequency: Mapped[str] = mapped_column(Text)
    hour: Mapped[int] = mapped_column(SmallInteger)
    weekday: Mapped[int | None] = mapped_column(SmallInteger)
    monthday: Mapped[int | None] = mapped_column(SmallInteger)
    period: Mapped[str] = mapped_column(Text)
    attach_pdf: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    link_days: Mapped[int | None] = mapped_column(Integer)
    paused: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    last_due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    next_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Feature 020: subscriptions owned by a project distribution (distributions/<id>.yaml).
    project_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("project.id", ondelete="SET NULL"))
    distribution_id: Mapped[str | None] = mapped_column(Text)
    distribution_index: Mapped[int | None] = mapped_column(SmallInteger)
    # 058: a delivery paused by the product (its list was deleted), not by its owner.
    paused_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class EmailSend(Base):
    """One requested or scheduled send of a dashboard."""

    __tablename__ = "email_send"
    __table_args__ = (
        CheckConstraint(
            "char_length(btrim(subject)) BETWEEN 1 AND 200", name="subject_len"
        ),
        CheckConstraint(
            "message IS NULL OR char_length(message) <= 2000", name="message_len"
        ),
        CheckConstraint(
            "link_days IS NULL OR link_days BETWEEN 1 AND 90", name="link_days"
        ),
        CheckConstraint(_in("status", EMAIL_SEND_STATUSES), name="status"),
        Index("ix_email_send_requested_by_created", "requested_by", "created_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    dashboard_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("dashboard.id", ondelete="CASCADE"), index=True
    )
    requested_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id")
    )
    subscription_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("email_subscription.id", ondelete="SET NULL")
    )
    subject: Mapped[str] = mapped_column(Text)
    message: Mapped[str | None] = mapped_column(Text)
    selection: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    attach_pdf: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    link_days: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(Text, server_default=text("'queued'"))
    # 058: {"users": n, "lists": [names], "emails": n} — counts and names, never an address.
    kinds: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EmailDelivery(Base):
    """One recipient of a send."""

    __tablename__ = "email_delivery"
    __table_args__ = (
        CheckConstraint(
            "char_length(recipient) BETWEEN 3 AND 254", name="recipient_len"
        ),
        CheckConstraint(_in("status", EMAIL_DELIVERY_STATUSES), name="status"),
        CheckConstraint("attempts >= 0", name="attempts"),
        CheckConstraint(
            "error IS NULL OR char_length(error) <= 500", name="error_len"
        ),
        Index(
            "ix_email_delivery_due",
            "next_attempt_at",
            postgresql_where=text("status = 'queued'"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    send_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("email_send.id", ondelete="CASCADE"), index=True
    )
    recipient: Mapped[str] = mapped_column(Text)
    user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="SET NULL")
    )
    # 058: the list this address came from, when it came from one (informative only).
    list_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("mail_list.id", ondelete="SET NULL")
    )
    status: Mapped[str] = mapped_column(Text, server_default=text("'queued'"))
    attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    error: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


IMAGE_CACHE_STATUSES = ("ok", "failed")


class ImageCache(Base):
    """One URL a report asked a picture from, and what came back (feature 044, US3).

    Content-addressed on disk: two URLs whose bytes are identical share one file, so the row keeps
    the URL and the hash separately. A row is never deleted when a project goes away — the image
    belongs to the installation — and the sweep is what removes old ones.
    """

    __tablename__ = "image_cache"
    __table_args__ = (
        UniqueConstraint("url", name="ux_image_cache_url"),
        CheckConstraint(_in("status", IMAGE_CACHE_STATUSES), name="status"),
        CheckConstraint("bytes IS NULL OR bytes >= 0", name="bytes"),
        CheckConstraint("(status = 'ok') = (sha256 IS NOT NULL)", name="sha_on_ok"),
        Index("ix_image_cache_sha256", "sha256"),
        Index("ix_image_cache_fetched", "fetched_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    url: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str | None] = mapped_column(Text)
    ext: Mapped[str | None] = mapped_column(Text)
    bytes: Mapped[int | None] = mapped_column(Integer)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    status: Mapped[str] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)


class VoiceSettings(Base):
    """The installation's voice-command configuration (feature 069). One row; absent = off.

    The provider key is not here: like 052's AI key it lives in the environment
    (`VOICE_API_KEY`, falling back to `AI_API_KEY`) and is never returned. Everything an
    administrator can change from the card is a column, so no restart is needed."""

    __tablename__ = "voice_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint("provider IN ('deepseek')", name="voice_provider"),
        CheckConstraint(_in("language", VOICE_LANGUAGES), name="voice_language"),
        CheckConstraint("monthly_minutes BETWEEN 1 AND 100000", name="voice_monthly_minutes"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    provider: Mapped[str] = mapped_column(Text, server_default=text("'deepseek'"))
    language: Mapped[str] = mapped_column(Text, server_default=text("'auto'"))
    spoken_replies: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    monthly_minutes: Mapped[int] = mapped_column(Integer, server_default=text("300"))
    desktop_visible: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    store_transcripts: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class VoiceUsage(Base):
    """One user's voice use in one installation month (feature 069): minutes, commands, cool-down.

    `month_start` is the first day of the month in the installation time zone, the same `today`
    the report engine uses, so a quota resets on the local calendar month."""

    __tablename__ = "voice_usage"
    __table_args__ = (
        CheckConstraint("minutes >= 0", name="voice_minutes"),
        CheckConstraint("commands >= 0", name="voice_commands"),
        Index("ix_voice_usage_month", "month_start"),
    )

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True)
    month_start: Mapped[date] = mapped_column(Date, primary_key=True)
    minutes: Mapped[Decimal] = mapped_column(Numeric(10, 3), server_default=text("0"))
    commands: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class VoiceCommand(Base):
    """One voice attempt (feature 069): audit, rate limit, concurrency and transcript store.

    `finished_at IS NULL` marks a request in flight; a row older than the provider's 120 s ceiling
    is stale (a crashed request) and ignored. Retention deletes rows older than 30 days; the audit
    event written for the same attempt does not carry the transcript."""

    __tablename__ = "voice_command"
    __table_args__ = (
        CheckConstraint(_in("engine", VOICE_ENGINES), name="voice_engine"),
        CheckConstraint(_in("outcome", VOICE_OUTCOMES), name="voice_outcome"),
        CheckConstraint("duration_ms >= 0", name="voice_duration"),
        Index("ix_voice_command_user", "user_id", "occurred_at"),
        Index("ix_voice_command_occurred", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  server_default=func.now())
    report_id: Mapped[str | None] = mapped_column(Text)
    duration_ms: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    engine: Mapped[str] = mapped_column(Text, server_default=text("'none'"))
    intent: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    outcome: Mapped[str] = mapped_column(Text, server_default=text("'error'"))
    transcript: Mapped[str | None] = mapped_column(Text)
    choices: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    error: Mapped[str | None] = mapped_column(Text)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AnalyticsSettings(Base):
    """The installation's analytics-question configuration (feature 076). One row; absent = off."""

    __tablename__ = "analytics_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="singleton"),
        CheckConstraint("monthly_questions BETWEEN 1 AND 100000", name="monthly_questions"),
        CheckConstraint("retention_days BETWEEN 1 AND 365", name="retention_days"),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    spoken_replies: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    monthly_questions: Mapped[int] = mapped_column(Integer, server_default=text("300"))
    store_questions: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    retention_days: Mapped[int] = mapped_column(Integer, server_default=text("30"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    updated_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("app_user.id"))


class AnalyticsUsage(Base):
    """One user's analytics use in one installation month (feature 076)."""

    __tablename__ = "analytics_usage"
    __table_args__ = (
        CheckConstraint("questions >= 0", name="questions"),
        CheckConstraint("prompt_tokens >= 0", name="prompt_tokens"),
        CheckConstraint("completion_tokens >= 0", name="completion_tokens"),
        Index("ix_analytics_usage_month", "month_start"),
    )

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True)
    month_start: Mapped[date] = mapped_column(Date, primary_key=True)
    questions: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    prompt_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    completion_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AnalyticsAttempt(Base):
    """One analytics question attempt (feature 076): audit, rate limit and retention store."""

    __tablename__ = "analytics_attempt"
    __table_args__ = (
        CheckConstraint(_in("engine", ANALYTICS_ENGINES), name="analytics_engine"),
        CheckConstraint(_in("outcome", ANALYTICS_OUTCOMES), name="analytics_outcome"),
        CheckConstraint("duration_ms >= 0", name="analytics_duration"),
        Index("ix_analytics_attempt_user", "user_id", "occurred_at"),
        Index("ix_analytics_attempt_occurred", "occurred_at"),
        Index("ix_analytics_attempt_report", "report_id", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("app_user.id", ondelete="CASCADE"))
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    report_id: Mapped[str | None] = mapped_column(Text)
    question: Mapped[str | None] = mapped_column(Text)
    scope: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    query: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    answer: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    outcome: Mapped[str] = mapped_column(Text, server_default=text("'error'"))
    engine: Mapped[str] = mapped_column(Text, server_default=text("'none'"))
    duration_ms: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    error: Mapped[str | None] = mapped_column(Text)
    choices: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
