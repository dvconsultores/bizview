"""Feature 076 migration keeps Feature 069's voice objects untouched."""
import re

from sqlalchemy import text

from alembic import command
from app.db import get_engine
from tests.conftest import TEST_SCHEMA, alembic_cfg, drop_test_schema

ANALYTICS_TABLES = {"analytics_settings", "analytics_usage", "analytics_attempt"}
ANALYTICS_COLUMNS = {"analytics_enabled", "analytics_self_disabled",
                     "analytics_questions_limit"}
AUDIT_CHECK = "ck_audit_event_ck_audit_event_kind"
VOICE_KINDS = {"voice_settings_updated", "voice_access_changed", "voice_command",
               "voice_transcripts_purged"}
ANALYTICS_KINDS = {"analytics_settings_updated", "analytics_access_changed",
                   "analytics_question", "analytics_questions_purged"}


def _query(sql: str, **params):
    with get_engine().connect() as c:
        return c.execute(text(sql), params).all()


def _tables(prefix: str) -> set[str]:
    return {name for (name,) in _query(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = :schema AND table_name LIKE :prefix ORDER BY table_name",
        schema=TEST_SCHEMA, prefix=f"{prefix}%")}


def _columns(table: str) -> set[str]:
    return {name for (name,) in _query(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_schema = :schema AND table_name = :table",
        schema=TEST_SCHEMA, table=table)}


def _audit_kinds() -> set[str]:
    rows = _query(
        "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c "
        "WHERE c.conname = :name AND c.conrelid = to_regclass(:table)",
        name=AUDIT_CHECK, table=f'"{TEST_SCHEMA}".audit_event')
    assert rows
    return set(re.findall(r"'([a-z0-9_]+)'", rows[0][0]))


def _voice_snapshot() -> tuple:
    tables = _tables("voice_")
    assert tables, "Feature 069 voice tables are missing"
    return (tuple(sorted(tables)),
            {table: tuple(sorted(_columns(table))) for table in sorted(tables)},
            tuple(sorted(_audit_kinds() & VOICE_KINDS)))


def _restore_head() -> None:
    drop_test_schema()
    command.upgrade(alembic_cfg(), "head")


def test_0065_adds_and_removes_only_analytics_objects():
    try:
        drop_test_schema()
        command.upgrade(alembic_cfg(), "0064_structure_jobs")
        before = _voice_snapshot()
        assert not (_tables("analytics_") & ANALYTICS_TABLES)
        assert not (ANALYTICS_COLUMNS & _columns("app_user"))

        command.upgrade(alembic_cfg(), "0065_analytics_questions")
        assert ANALYTICS_TABLES <= _tables("analytics_")
        assert ANALYTICS_COLUMNS <= _columns("app_user")
        after = _voice_snapshot()
        assert after[0] == before[0] and after[1] == before[1]
        assert after[2] == before[2] == tuple(sorted(VOICE_KINDS))
        assert ANALYTICS_KINDS <= _audit_kinds(), "0065 did not add its audit kinds"

        command.downgrade(alembic_cfg(), "0064_structure_jobs")
        assert not (_tables("analytics_") & ANALYTICS_TABLES)
        assert not (ANALYTICS_COLUMNS & _columns("app_user"))
        after_down = _voice_snapshot()
        assert after_down == before, "0065 downgrade changed a Feature 069 voice object"
        assert not (ANALYTICS_KINDS & _audit_kinds()), "downgrade left analytics kinds"
    finally:
        _restore_head()
