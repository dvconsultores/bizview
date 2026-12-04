"""Voice commands (feature 069).

Three tables in the product's own database, next to the other optional-feature settings:

- `voice_settings` the singleton the super user edits in Administración → IA;
- `voice_usage` one row per user per installation month (minutes, commands, cool-down);
- `voice_command` one row per attempt: audit input, rate limit, live-concurrency count and the
  30-day transcript store.

`app_user` gains the administrator's grant, the user's own switch and the two per-user month caps.
The provider key is never in the database (it follows 052's environment rule).

The audit CHECK grows by the four kinds of 069, rebuilt from what this database already accepts
(the 0059/0060/0062 rule: it can never narrow, and historical rows stay readable).

Revision ID: 0063_voice_commands
Revises: 0062_installation_logo
Create Date: 2026-12-03
"""
import re

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0063_voice_commands"
down_revision = "0062_installation_logo"
branch_labels = None
depends_on = None

AUDIT_CHECK = "ck_audit_event_ck_audit_event_kind"
NEW_KINDS = ("voice_settings_updated", "voice_access_changed", "voice_command",
             "voice_transcripts_purged")


def _in(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{value}'" for value in values) + ")"


def upgrade() -> None:
    op.create_table(
        "voice_settings",
        sa.Column("id", sa.SmallInteger(), primary_key=True, autoincrement=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("provider", sa.Text(), nullable=False,
                  server_default=sa.text("'deepseek'")),
        sa.Column("language", sa.Text(), nullable=False, server_default=sa.text("'auto'")),
        sa.Column("spoken_replies", sa.Boolean(), nullable=False,
                  server_default=sa.text("false")),
        sa.Column("monthly_minutes", sa.Integer(), nullable=False,
                  server_default=sa.text("300")),
        sa.Column("desktop_visible", sa.Boolean(), nullable=False,
                  server_default=sa.text("false")),
        sa.Column("store_transcripts", sa.Boolean(), nullable=False,
                  server_default=sa.text("true")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("updated_by", sa.BigInteger(), sa.ForeignKey("app_user.id"), nullable=True),
        sa.CheckConstraint("id = 1", name=op.f("ck_voice_settings_singleton")),
        sa.CheckConstraint("provider IN ('deepseek')",
                           name=op.f("ck_voice_settings_voice_provider")),
        sa.CheckConstraint("language IN ('es', 'en', 'auto')",
                           name=op.f("ck_voice_settings_voice_language")),
        sa.CheckConstraint("monthly_minutes BETWEEN 1 AND 100000",
                           name=op.f("ck_voice_settings_voice_monthly_minutes")),
    )

    op.create_table(
        "voice_usage",
        sa.Column("user_id", sa.BigInteger(),
                  sa.ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("month_start", sa.Date(), primary_key=True),
        sa.Column("minutes", sa.Numeric(10, 3), nullable=False, server_default=sa.text("0")),
        sa.Column("commands", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.CheckConstraint("minutes >= 0", name=op.f("ck_voice_usage_voice_minutes")),
        sa.CheckConstraint("commands >= 0", name=op.f("ck_voice_usage_voice_commands")),
    )
    op.create_index("ix_voice_usage_month", "voice_usage", ["month_start"])

    op.create_table(
        "voice_command",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(),
                  sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("report_id", sa.Text(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("engine", sa.Text(), nullable=False, server_default=sa.text("'none'")),
        sa.Column("intent", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("outcome", sa.Text(), nullable=False, server_default=sa.text("'error'")),
        sa.Column("transcript", sa.Text(), nullable=True),
        sa.Column("choices", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'[]'::jsonb")),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("engine IN ('parser', 'model', 'none')",
                           name=op.f("ck_voice_command_voice_engine")),
        sa.CheckConstraint("outcome IN ('applied', 'ambiguous', 'refused', 'error')",
                           name=op.f("ck_voice_command_voice_outcome")),
        sa.CheckConstraint("duration_ms >= 0",
                           name=op.f("ck_voice_command_voice_duration")),
    )
    op.create_index("ix_voice_command_user", "voice_command", ["user_id", "occurred_at"])
    op.create_index("ix_voice_command_occurred", "voice_command", ["occurred_at"])

    op.add_column("app_user", sa.Column("voice_enabled", sa.Boolean(), nullable=False,
                                        server_default=sa.text("false")))
    op.add_column("app_user", sa.Column("voice_self_disabled", sa.Boolean(), nullable=False,
                                        server_default=sa.text("false")))
    op.add_column("app_user", sa.Column("voice_minutes_limit", sa.Integer(), nullable=False,
                                        server_default=sa.text("30")))
    op.add_column("app_user", sa.Column("voice_commands_limit", sa.Integer(), nullable=False,
                                        server_default=sa.text("300")))
    op.create_check_constraint(op.f("ck_app_user_voice_minutes_limit"), "app_user",
                               "voice_minutes_limit BETWEEN 1 AND 100000")
    op.create_check_constraint(op.f("ck_app_user_voice_commands_limit"), "app_user",
                               "voice_commands_limit BETWEEN 1 AND 100000")

    accepted = _accepted_now()
    if not accepted:
        raise RuntimeError(f"audit_event has no {AUDIT_CHECK} constraint to extend")
    for kind in NEW_KINDS:
        if kind not in accepted:
            accepted.append(kind)
    op.drop_constraint(op.f(AUDIT_CHECK), "audit_event", type_="check")
    op.create_check_constraint(op.f(AUDIT_CHECK), "audit_event",
                               f"kind IN {_in(tuple(accepted))}")


def _accepted_now() -> list[str]:
    """The kinds the live constraint accepts today, so the rebuild only ever grows."""
    row = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c "
                "WHERE c.conname = :name AND c.conrelid = to_regclass('audit_event')"),
        {"name": AUDIT_CHECK}).first()
    if row is None:
        return []
    return list(dict.fromkeys(re.findall(r"'([a-z0-9_]+)'", str(row[0]))))


def downgrade() -> None:
    accepted = _accepted_now()
    for kind in NEW_KINDS:
        if kind in accepted:
            accepted.remove(kind)
    if accepted:
        op.drop_constraint(op.f(AUDIT_CHECK), "audit_event", type_="check")
        op.create_check_constraint(op.f(AUDIT_CHECK), "audit_event",
                                   f"kind IN {_in(tuple(accepted))}")

    op.drop_constraint(op.f("ck_app_user_voice_commands_limit"), "app_user", type_="check")
    op.drop_constraint(op.f("ck_app_user_voice_minutes_limit"), "app_user", type_="check")
    for column in ("voice_commands_limit", "voice_minutes_limit", "voice_self_disabled",
                   "voice_enabled"):
        op.drop_column("app_user", column)

    op.drop_index("ix_voice_command_occurred", table_name="voice_command")
    op.drop_index("ix_voice_command_user", table_name="voice_command")
    op.drop_table("voice_command")
    op.drop_index("ix_voice_usage_month", table_name="voice_usage")
    op.drop_table("voice_usage")
    op.drop_table("voice_settings")
