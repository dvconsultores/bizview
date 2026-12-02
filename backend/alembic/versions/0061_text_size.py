"""Report text size (feature 065): an installation default, and each viewer's own choice.

`appearance_settings.text_size` is the installation's «Tamaño de texto de los tableros»
(default `grande`). `app_user.text_size` is the viewer's override across dashboards; NULL means
"follow the report, then the installation". A report may pin its own step with
`appearance.text_size` in `report.yaml`, which is validated by the shared schema and never stored
here.

Revision ID: 0061_text_size
Revises: 0060_widget_deletion
Create Date: 2026-12-01
"""
import sqlalchemy as sa

from alembic import op

revision = "0061_text_size"
down_revision = "0060_widget_deletion"
branch_labels = None
depends_on = None

VALUES = ("normal", "grande", "muy_grande")


def _in() -> str:
    return "(" + ", ".join(f"'{value}'" for value in VALUES) + ")"


def upgrade() -> None:
    op.add_column("appearance_settings",
                  sa.Column("text_size", sa.Text(), nullable=False,
                            server_default=sa.text("'grande'")))
    op.create_check_constraint(op.f("ck_appearance_settings_appearance_text_size"),
                               "appearance_settings", f"text_size IN {_in()}")
    op.add_column("app_user", sa.Column("text_size", sa.Text(), nullable=True))
    op.create_check_constraint(op.f("ck_app_user_text_size"), "app_user",
                               f"text_size IS NULL OR text_size IN {_in()}")


def downgrade() -> None:
    op.drop_constraint(op.f("ck_app_user_text_size"), "app_user", type_="check")
    op.drop_column("app_user", "text_size")
    op.drop_constraint(op.f("ck_appearance_settings_appearance_text_size"), "appearance_settings",
                       type_="check")
    op.drop_column("appearance_settings", "text_size")
