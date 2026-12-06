"""Voice analytics questions (feature 076).

Separate from 069's command tables: an analytics question is not a dashboard command. The
migration adds the installation settings, the per-user grant/limits, the monthly usage row and the
attempt/transcript row, and extends the audit CHECK only by appending the four analytics kinds.

Revision ID: 0065_analytics_questions
Revises: 0064_structure_jobs
Create Date: 2026-12-05
"""
import re

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0065_analytics_questions"
down_revision = "0064_structure_jobs"
branch_labels = None
depends_on = None

AUDIT_CHECK = "ck_audit_event_ck_audit_event_kind"
NEW_KINDS = ("analytics_settings_updated", "analytics_access_changed",
             "analytics_question", "analytics_questions_purged")


def _in(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{value}'" for value in values) + ")"


def upgrade() -> None:
    op.create_table(
        "analytics_settings",
        sa.Column("id", sa.SmallInteger(), primary_key=True, autoincrement=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("spoken_replies", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("monthly_questions", sa.Integer(), nullable=False,
                  server_default=sa.text("300")),
        sa.Column("store_questions", sa.Boolean(), nullable=False,
                  server_default=sa.text("true")),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default=sa.text("30")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("updated_by", sa.BigInteger(), sa.ForeignKey("app_user.id"), nullable=True),
        sa.CheckConstraint("id = 1", name=op.f("ck_analytics_settings_singleton")),
        sa.CheckConstraint("monthly_questions BETWEEN 1 AND 100000",
                           name=op.f("ck_analytics_settings_monthly_questions")),
        sa.CheckConstraint("retention_days BETWEEN 1 AND 365",
                           name=op.f("ck_analytics_settings_retention_days")),
    )

    op.create_table(
        "analytics_usage",
        sa.Column("user_id", sa.BigInteger(),
                  sa.ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("month_start", sa.Date(), primary_key=True),
        sa.Column("questions", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("completion_tokens", sa.Integer(), nullable=False,
                  server_default=sa.text("0")),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.CheckConstraint("questions >= 0", name=op.f("ck_analytics_usage_questions")),
        sa.CheckConstraint("prompt_tokens >= 0", name=op.f("ck_analytics_usage_prompt_tokens")),
        sa.CheckConstraint("completion_tokens >= 0",
                           name=op.f("ck_analytics_usage_completion_tokens")),
    )
    op.create_index("ix_analytics_usage_month", "analytics_usage", ["month_start"])

    op.create_table(
        "analytics_attempt",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(),
                  sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("report_id", sa.Text(), nullable=True),
        sa.Column("question", sa.Text(), nullable=True),
        sa.Column("scope", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("query", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("answer", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("outcome", sa.Text(), nullable=False, server_default=sa.text("'error'")),
        sa.Column("engine", sa.Text(), nullable=False, server_default=sa.text("'none'")),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("choices", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("'[]'::jsonb")),
        sa.CheckConstraint("outcome IN ('answered', 'clarification', 'refused', 'error')",
                           name=op.f("ck_analytics_attempt_outcome")),
        sa.CheckConstraint("engine IN ('parser', 'model', 'none')",
                           name=op.f("ck_analytics_attempt_engine")),
        sa.CheckConstraint("duration_ms >= 0", name=op.f("ck_analytics_attempt_duration")),
    )
    op.create_index("ix_analytics_attempt_user", "analytics_attempt",
                    ["user_id", "occurred_at"])
    op.create_index("ix_analytics_attempt_occurred", "analytics_attempt", ["occurred_at"])
    op.create_index("ix_analytics_attempt_report", "analytics_attempt",
                    ["report_id", "occurred_at"])

    op.add_column("app_user", sa.Column("analytics_enabled", sa.Boolean(), nullable=False,
                                        server_default=sa.text("false")))
    op.add_column("app_user", sa.Column("analytics_self_disabled", sa.Boolean(), nullable=False,
                                        server_default=sa.text("false")))
    op.add_column("app_user", sa.Column("analytics_questions_limit", sa.Integer(),
                                        nullable=False, server_default=sa.text("100")))
    op.create_check_constraint(op.f("ck_app_user_analytics_questions_limit"), "app_user",
                               "analytics_questions_limit BETWEEN 1 AND 100000")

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

    op.drop_constraint(op.f("ck_app_user_analytics_questions_limit"), "app_user", type_="check")
    for column in ("analytics_questions_limit", "analytics_self_disabled", "analytics_enabled"):
        op.drop_column("app_user", column)

    op.drop_index("ix_analytics_attempt_report", table_name="analytics_attempt")
    op.drop_index("ix_analytics_attempt_occurred", table_name="analytics_attempt")
    op.drop_index("ix_analytics_attempt_user", table_name="analytics_attempt")
    op.drop_table("analytics_attempt")
    op.drop_index("ix_analytics_usage_month", table_name="analytics_usage")
    op.drop_table("analytics_usage")
    op.drop_table("analytics_settings")
