"""Feature 074: the Google Sheets request contract and the source-kind check."""
from pathlib import Path

from bizview_cli.validate import SCHEMAS, validate
from tests.conftest import spec_folder, write


def errors(document: dict) -> list[str]:
    return [error.message for error in SCHEMAS["request"].iter_errors(document)]


def workspace(root: Path, source: str, request_text: str) -> Path:
    write(root, "bizview.yaml", "name: hojas\n")
    spec_folder(root, "integration", "001-hoja")
    write(root, "integrations/hoja/integration.yaml", f"""
        id: hoja
        spec: specs/integrations/001-hoja
        source: {source}
        schedule: "0 * * * *"
        timezone: America/Caracas
        datasets:
          movimientos:
            columns:
              fecha: {{type: date, nullable: true}}
              monto: {{type: numeric, nullable: true}}
            extract: {{request: requests/movimientos.yaml}}
            incremental: {{mode: full}}
    """)
    write(root, "integrations/hoja/requests/movimientos.yaml", request_text)
    return root


def test_the_rest_shape_is_unchanged() -> None:
    assert not errors({
        "method": "GET",
        "path": "/pedidos",
        "records": "$.data",
        "fields": {"id": "$.id", "fecha": "$.fecha"},
        "timestamp_units": {"fecha": "iso8601"},
    })


def test_the_sheets_shape_accepts_worksheet_and_an_optional_header_row() -> None:
    assert not errors({"worksheet": "Movimientos"})
    assert not errors({"worksheet": "Movimientos", "header_row": 3})
    assert not errors({"worksheet": "x" * 100})


def test_the_sheets_shape_rejects_rest_keys_and_bad_values() -> None:
    assert errors({"worksheet": "Movimientos", "records": "$", "fields": {"a": "$.a"}})
    assert errors({"worksheet": ""})
    assert errors({"worksheet": "x" * 101})
    assert errors({"worksheet": "Movimientos", "header_row": 0})
    assert errors({"worksheet": "Movimientos", "path": "/pedidos"})


def test_the_rest_shape_rejects_a_worksheet(tmp_path: Path) -> None:
    assert errors({"records": "$", "fields": {"a": "$.a"}, "worksheet": "Movimientos"})


def test_a_sheets_request_on_a_sheets_source_validates(tmp_path: Path) -> None:
    root = workspace(tmp_path, "R2BOX", "worksheet: Movimientos\nheader_row: 1\n")
    result = validate(root, known_sources={"R2BOX"}, source_kinds={"r2box": "sheets"})
    assert result.ok, result.issues


def test_a_rest_request_on_a_sheets_source_is_a_clear_spanish_error(tmp_path: Path) -> None:
    root = workspace(tmp_path, "R2BOX", 'records: "$"\nfields:\n  fecha: "$.fecha"\n')
    result = validate(root, known_sources={"R2BOX"}, source_kinds={"r2box": "sheets"})
    errors_ = [i for i in result.issues if i.level == "error"]
    assert any("es una hoja de Google" in i.message and "worksheet" in i.message
               for i in errors_), errors_


def test_a_sheets_request_on_a_rest_source_is_a_clear_spanish_error(tmp_path: Path) -> None:
    root = workspace(tmp_path, "API", "worksheet: Movimientos\n")
    result = validate(root, known_sources={"API"}, source_kinds={"api": "rest"})
    errors_ = [i for i in result.issues if i.level == "error"]
    assert any("no es una hoja de Google" in i.message and "records" in i.message
               for i in errors_), errors_


def test_known_sources_may_carry_the_kind_itself(tmp_path: Path) -> None:
    root = workspace(tmp_path, "R2BOX", 'records: "$"\nfields:\n  fecha: "$.fecha"\n')
    result = validate(root, known_sources={"R2BOX": "sheets"})
    assert any("es una hoja de Google" in i.message
               for i in result.issues if i.level == "error")
