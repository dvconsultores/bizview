"""Durable structure-generation jobs (feature 071).

A 30-tab Google Sheets scan plus the AI pass takes 70–90 s. Keeping that inside one HTTP request
meant a proxy or a worker restart turned a handled AI failure into a blind `502`. One row per run
lets the integration worker own it; the API only creates the row, answers `202`, and serves the
status.

Revision ID: 0064_structure_jobs
Revises: 0063_voice_commands
Create Date: 2026-12-04
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0064_structure_jobs"
down_revision = "0063_voice_commands"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "source_structure_job",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("source_id", sa.BigInteger(),
                  sa.ForeignKey("data_source.id", ondelete="CASCADE"), nullable=False),
        sa.Column("requested_by", sa.BigInteger(),
                  sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'queued'")),
        sa.Column("cancel_requested", sa.Boolean(), nullable=False,
                  server_default=sa.text("false")),
        sa.Column("result", postgresql.JSONB(), nullable=True),
        sa.Column("error", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('queued', 'running', 'done', 'failed')",
                           name=op.f("ck_source_structure_job_status")),
    )
    op.create_index("ix_source_structure_job_source", "source_structure_job",
                    ["source_id", "created_at"])
    op.create_index("uq_source_structure_job_active", "source_structure_job", ["source_id"],
                    unique=True, postgresql_where=sa.text("status IN ('queued', 'running')"))


def downgrade() -> None:
    op.drop_index("uq_source_structure_job_active", table_name="source_structure_job")
    op.drop_index("ix_source_structure_job_source", table_name="source_structure_job")
    op.drop_table("source_structure_job")
