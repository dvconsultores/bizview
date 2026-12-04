"""Feature 074: a Google Sheets project from request to loaded rows, against a fake Sheets API.

The fake replaces the SDK object (`sheets.client`), never our code: the same fake is used by the
origin check and by the runner, so what an author checks is what the run reads.
"""
import json
from types import SimpleNamespace

import pytest
import yaml

from app.config import Settings, get_settings
from app.db import get_engine, get_sessionmaker
from app.engine import datasets, runner, transform
from app.engine.extract import ExtractError
from app.models import AppUser
from app.projects import origin_checks
from app.sources import service as sources
from app.sources.connectors import sheets
from tests.test_runner import NOW, ds_sql, ds_table

APP = Settings(database_url_bi="postgresql://x@localhost/x")
URL = ("https://docs.google.com/spreadsheets/d/"
       "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit")
SERVICE_ACCOUNT = json.dumps({
    "type": "service_account",
    "client_email": "bi@proyecto.iam.gserviceaccount.com",
    "private_key": "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n",
})


class _Request:
    def __init__(self, rows):
        self.rows = rows

    def execute(self):
        return {"values": self.rows}


class _Values:
    def __init__(self, owner):
        self.owner = owner

    def get(self, spreadsheetId, range):
        title = range.split("'!")[0].lstrip("'")
        start = int(range.split("!A")[1].split(":")[0])
        return _Request(self.owner.data.get(title, [])[start - 1:])


class _Meta:
    def __init__(self, owner):
        self.owner = owner

    def execute(self):
        return {"sheets": [
            {"properties": {"title": title,
                            "gridProperties": {"rowCount": len(rows)}}}
            for title, rows in self.owner.data.items()
        ]}


class _Sheets:
    """Just enough of the v4 service: metadata and values.get with a start row."""

    def __init__(self, data):
        self.data = data

    def spreadsheets(self):
        return self

    def values(self):
        return _Values(self)

    def get(self, spreadsheetId, includeGridData=False):
        return _Meta(self)


@pytest.fixture
def fake_sheets(monkeypatch):
    data = {
        "Miembros": [["codigo", "fecha_ingreso"], ["M001", "01/02/2026"]],
        "Clases": [["fecha", "hora"]],
    }
    monkeypatch.setattr(sheets, "client",
                        lambda secrets, timeout=None: _Sheets(data))
    return data


# --- the check an author runs before applying ---------------------------------------------------

def _source(settings: dict | None = None):
    return SimpleNamespace(kind="sheets", settings={"url": URL, "header_row": 1,
                                                    **(settings or {})})


def test_sheets_origin_check_accepts_the_declared_header(fake_sheets):
    result = origin_checks._run_check_sheets(
        _source(), {}, APP, "worksheet: Miembros\nheader_row: 1\n",
        ["codigo", "fecha_ingreso"])
    assert result["ok"] is True and result["error"] is None
    assert [f["column"] for f in result["fields"]] == ["codigo", "fecha_ingreso"]


def test_sheets_origin_check_names_the_tab_and_the_missing_column(fake_sheets):
    result = origin_checks._run_check_sheets(
        _source(), {}, APP, "worksheet: Miembros\n", ["codigo", "cuota_usd"])
    assert result["ok"] is False
    assert "Miembros" in result["error"] and "cuota_usd" in result["error"]
    assert result["missing"] == ["cuota_usd"]


def test_sheets_origin_check_refuses_a_missing_tab(fake_sheets):
    result = origin_checks._run_check_sheets(
        _source(), {}, APP, "worksheet: Otra\n", ["codigo"])
    assert result["ok"] is False and "Otra" in result["error"]


def test_sheets_origin_check_refuses_a_repeated_declared_header(monkeypatch):
    monkeypatch.setattr(
        sheets, "client",
        lambda secrets, timeout=None: _Sheets({"Miembros": [["codigo", "codigo"]]}))
    result = origin_checks._run_check_sheets(
        _source(), {}, APP, "worksheet: Miembros\n", ["codigo"])
    assert result["ok"] is False
    assert "Miembros" in result["error"] and "codigo" in result["error"]


def test_sheets_origin_check_requires_worksheet(fake_sheets):
    result = origin_checks._run_check_sheets(
        _source(), {}, APP, 'records: "$"\nfields: {}\n', ["codigo"])
    assert result["ok"] is False and "worksheet" in result["error"]


# --- the runner: UNION ALL + CURRENT_DATE and an empty tab --------------------------------------

@pytest.fixture
def sheets_source(superuser):
    with get_sessionmaker().begin() as db:
        actor = db.get(AppUser, superuser.id)
        sources.create(db, actor, {
            "name": "R2BOX", "kind": "sheets",
            "settings": {"url": URL, "header_row": 1, "sample_rows": 200,
                         "timeout_seconds": 15, "max_connections": 2},
            "secrets": {"service_account": SERVICE_ACCOUNT},
        }, get_settings(), None)
    yield "R2BOX"
    with get_engine().begin() as c:
        datasets.drop_integration(c.connection.driver_connection, "sheets-prueba")


def _definition() -> tuple[dict, dict]:
    definition = {
        "id": "sheets-prueba",
        "spec": "specs/integrations/003-sheets-prueba",
        "source": "R2BOX",
        "schedule": "0 * * * *",
        "timezone": "America/Caracas",
        "datasets": {
            "eventos": {
                "primary_key": ["evento_id"],
                "date_column": "fecha",
                "columns": {
                    "evento_id": {"type": "text", "nullable": False},
                    "fecha": {"type": "date", "nullable": False},
                    "evento": {"type": "text", "nullable": False},
                },
                "extract": {"request": "requests/miembros.yaml"},
                "incremental": {"mode": "full"},
                "transform": {
                    "input": {
                        "codigo": {"type": "text", "nullable": True},
                        "fecha_ingreso": {"type": "text", "nullable": True},
                    },
                    "sql": (
                        "SELECT CONCAT(codigo, '-alta') AS evento_id, "
                        "CAST(strptime(fecha_ingreso, '%d/%m/%Y') AS DATE) AS fecha, "
                        "'alta' AS evento FROM input "
                        "UNION ALL "
                        "SELECT CONCAT(codigo, '-activo') AS evento_id, "
                        "CURRENT_DATE AS fecha, 'activo' AS evento FROM input"
                    ),
                },
                "checks": [{"type": "row_count", "min": 0}],
            },
            "vacio": {
                "columns": {
                    "fecha": {"type": "date", "nullable": True},
                    "hora": {"type": "text", "nullable": True},
                },
                "extract": {"request": "requests/clases.yaml"},
                "incremental": {"mode": "full"},
                "checks": [{"type": "row_count", "min": 0}],
            },
        },
    }
    files = {
        "requests/miembros.yaml": yaml.safe_dump(
            {"worksheet": "Miembros", "header_row": 1}),
        "requests/clases.yaml": yaml.safe_dump({"worksheet": "Clases"}),
    }
    return definition, files


def test_a_sheets_run_reads_by_header_and_pins_current_date(fake_sheets, sheets_source):
    definition, files = _definition()
    result = runner.run_integration(definition, files, version_id=None, now=NOW)
    assert result.status == "succeeded", result.message
    assert result.rows["eventos"]["written"] == 2
    assert result.rows["vacio"]["written"] == 0
    rows = ds_sql(
        f"SELECT evento_id, fecha::text, evento FROM "
        f"{ds_table('sheets-prueba', 'eventos')} ORDER BY 1"
    )
    assert rows == [
        ("M001-activo", "2026-09-29", "activo"),
        ("M001-alta", "2026-02-01", "alta"),
    ]


def test_a_renamed_header_fails_the_run_naming_the_tab_and_the_column(
        fake_sheets, sheets_source):
    fake_sheets["Miembros"] = [["codigo", "ingreso"], ["M001", "01/02/2026"]]
    definition, files = _definition()
    result = runner.run_integration(definition, files, version_id=None, now=NOW)
    assert result.status == "failed"
    assert "Miembros" in result.message and "fecha_ingreso" in result.message
    assert ds_sql(f"SELECT to_regclass('{ds_table('sheets-prueba', 'eventos')}')") == [
        (None,)]


def test_the_backend_compile_refuses_current_date_on_a_windowed_dataset():
    dataset = {
        "incremental": {"window_days": 7},
        "columns": {"fecha": {"type": "date", "nullable": False}},
        "transform": {
            "input": {"fecha": {"type": "date", "nullable": False}},
            "sql": "SELECT CURRENT_DATE AS fecha FROM input",
        },
    }
    with pytest.raises(ExtractError, match=r"incremental.mode: full"):
        transform.compile(dataset, "America/Caracas", today=NOW.date())
