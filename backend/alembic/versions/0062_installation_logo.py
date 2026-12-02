"""The installation's logo (feature 066), set from the app instead of `LOGO_URL`.

Two tables in the product's own database, next to the theme data of 047: `branding_logo` (one row
per slot, `light` and the optional `dark`) and `branding_logo_asset` (the exact bytes each surface
is served — 64/256 px for a raster, the sanitised vector, and the favicon renditions). The text
that travels beside the logo is a column of the existing `appearance_settings` singleton.

The audit CHECK grows by the two kinds of 066 (the 0059/0060 rule: it is rebuilt from what this
database already accepts, so it can never narrow and historical rows stay readable).

Revision ID: 0062_installation_logo
Revises: 0061_text_size
Create Date: 2026-12-01
"""
import re

import sqlalchemy as sa

from alembic import op

revision = "0062_installation_logo"
down_revision = "0061_text_size"
branch_labels = None
depends_on = None

AUDIT_CHECK = "ck_audit_event_ck_audit_event_kind"
NEW_KINDS = ("branding_logo_set", "branding_logo_removed")
TEXT_MODES = ("organization", "product", "logo")


def _check(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{value}'" for value in values) + ")"


def upgrade() -> None:
    op.create_table(
        "branding_logo",
        sa.Column("slot", sa.Text(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("height", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("uploaded_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.Column("created_by", sa.BigInteger(), sa.ForeignKey("app_user.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.CheckConstraint("slot IN ('light', 'dark')", name="branding_logo_slot"),
        sa.CheckConstraint("kind IN ('raster', 'svg')", name="branding_logo_kind"),
        sa.CheckConstraint("uploaded_bytes >= 1", name="branding_logo_bytes"),
        sa.CheckConstraint("width >= 0 AND height >= 0", name="branding_logo_size"),
    )

    op.create_table(
        "branding_logo_asset",
        sa.Column("slot", sa.Text(), sa.ForeignKey("branding_logo.slot", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("variant", sa.Text(), primary_key=True),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("height", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("bytes", sa.LargeBinary(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "variant IN ('64', '256', 'svg', 'favicon32', 'favicon180', 'favicon192')",
            name="branding_asset_variant"),
    )
    # The primary key `(slot, variant)` already serves every lookup by slot; no second index.

    op.add_column("appearance_settings",
                  sa.Column("logo_text_mode", sa.Text(), nullable=False,
                            server_default=sa.text("'organization'")))
    op.create_check_constraint(
        op.f("ck_appearance_settings_appearance_logo_text"), "appearance_settings",
        f"logo_text_mode IN {_check(TEXT_MODES)}")

    accepted = _accepted_now()
    if not accepted:
        # 0059/0060 always leave this constraint behind; without it there is nothing safe to grow.
        raise RuntimeError(f"audit_event has no {AUDIT_CHECK} constraint to extend")
    for kind in NEW_KINDS:
        if kind not in accepted:
            accepted.append(kind)
    op.drop_constraint(op.f(AUDIT_CHECK), "audit_event", type_="check")
    op.create_check_constraint(op.f(AUDIT_CHECK), "audit_event",
                               f"kind IN {_check(tuple(accepted))}")


def _accepted_now() -> list[str]:
    """The kinds the live constraint accepts today, so the rebuild only ever grows."""
    row = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c "
                "WHERE c.conname = :name AND c.conrelid = to_regclass('audit_event')"),
        {"name": AUDIT_CHECK}).first()
    if row is None:
        return []
    # Order kept, duplicates dropped: a repeated literal would only make the CHECK longer.
    return list(dict.fromkeys(re.findall(r"'([a-z0-9_]+)'", str(row[0]))))


def downgrade() -> None:
    op.drop_constraint(op.f("ck_appearance_settings_appearance_logo_text"), "appearance_settings",
                       type_="check")
    op.drop_column("appearance_settings", "logo_text_mode")
    op.drop_table("branding_logo_asset")
    op.drop_table("branding_logo")
    # The audit CHECK is not narrowed: audit history is immutable, and a `branding_logo_*` row
    # written after this upgrade must stay readable.
