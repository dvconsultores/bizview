"""Google Sheets origin (feature 061).

One worksheet is one table; the first row is the header; types are inferred from the first N rows at
describe time and **declared** in the integration, which is what every run enforces (research R4).
A sheet has no SQL, so an integration over it carries a request-like extraction: the kind is `api`
in the registry, and `values.get` is the only call it makes.
"""
import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime

from app.config import Settings
from app.i18n import t
from app.sources.connectors import sql as sqlbase
from app.sources.connectors.base import TestResult, fail

kind = "sheets"
label = "sources.kind.sheets"
SCOPES = ("https://www.googleapis.com/auth/spreadsheets.readonly",
          "https://www.googleapis.com/auth/drive.metadata.readonly")
RANGE_ROWS = 10_000
SHEET_ID = re.compile(r"/spreadsheets/d/([A-Za-z0-9_-]{20,})")
TYPES = ("string", "text", "integer", "number", "date", "datetime", "bool")
#: 071: a column whose samples are all currency text is `text` + this hint, never a value.
AMOUNT_HINT = "parece_monto"
#: 071: a tab whose header row is empty/repeated gets this note, with the configured row number.
HEADER_NOTE = "Encabezados vacíos o repetidos en la fila {row}"


def _sdk():
    from google.oauth2 import service_account
    from googleapiclient.discovery import build

    return service_account, build


def service_account_info(secrets: dict) -> dict:
    raw = (secrets or {}).get("service_account") or ""
    try:
        info = json.loads(raw) if isinstance(raw, str) else dict(raw)
    except ValueError:
        raise ValueError("sources.sheets.bad_json") from None
    if not info.get("client_email") or not info.get("private_key"):
        raise ValueError("sources.sheets.missing_keys")
    return info


def credentials(secrets: dict):
    info = service_account_info(secrets)
    service_account, _ = _sdk()
    return service_account.Credentials.from_service_account_info(info, scopes=SCOPES), info


def service_account_email(secrets: dict) -> str | None:
    """The address the sheet has to be shared with, read without the SDK."""
    try:
        return service_account_info(secrets).get("client_email")
    except ValueError:
        return None


def spreadsheet_id(url: str) -> str:
    """The id inside a Sheets URL (or the id itself)."""
    value = str(url or "").strip()
    match = SHEET_ID.search(value)
    if match:
        return match.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{20,}", value):
        return value
    raise ValueError("sources.sheets.bad_url")


def client(secrets: dict, timeout: float | None = None):
    """A Sheets service; `timeout` bounds each HTTP request of the tab scan (071).

    The SDK builds an `AuthorizedHttp` around `httplib2.Http`; setting its `timeout` is the
    supported per-request bound without adding a direct dependency on the transport packages.
    """
    creds, _info = credentials(secrets)
    _, build = _sdk()
    service = build("sheets", "v4", credentials=creds, cache_discovery=False)
    if timeout:
        try:
            service._http.http.timeout = float(timeout)
        except AttributeError:          # a test double or a future SDK without that wrapper
            pass
    return service


def classify(error: BaseException) -> str:
    text = str(error).lower()
    if "403" in text and ("permission" in text or "forbidden" in text or "not been used" in text):
        return "auth_failed"
    if "404" in text:
        return "not_found"
    if "quota" in text or "rate limit" in text or "429" in text or "too many" in text:
        return "busy"
    if "timeout" in text or "timed out" in text:
        return "timeout"
    if "401" in text or "invalid_grant" in text or "pem file" in text:
        return "auth_failed"
    return "unreachable"


def is_busy(error: BaseException) -> bool:
    return classify(error) == "busy"


def _worksheets(service, sheet_id: str) -> list[dict]:
    meta = service.spreadsheets().get(spreadsheetId=sheet_id, includeGridData=False).execute()
    return [{"title": sheet.get("properties", {}).get("title", ""),
             "rows": sheet.get("properties", {}).get("gridProperties", {}).get("rowCount", 0),
             "columns": sheet.get("properties", {}).get("gridProperties", {}).get("columnCount", 0)}
            for sheet in meta.get("sheets", [])]


def test(settings: dict, secrets: dict, app: Settings) -> TestResult:
    try:
        info = service_account_info(secrets)
    except ValueError as e:          # the JSON itself: a key a person can act on
        return TestResult(False, "auth_failed", message=t(e.args[0]))
    try:
        sheet_id = spreadsheet_id(settings.get("url", ""))
    except ValueError as e:
        return TestResult(False, "not_found", message=t(e.args[0]))
    try:
        service = client(secrets)
        sheets = _worksheets(service, sheet_id)
    except Exception as e:
        code = classify(e)
        message = fail(code, sqlbase.safe(e, secrets), secrets).message
        if code == "auth_failed":
            email = info.get("client_email", "")
            return TestResult(False, code,
                              message=f"{message} ({t('sources.sheets.share_with')}: {email})")
        return TestResult(False, code, message=message)
    return TestResult(True, details={"service_account": info.get("client_email", ""),
                                     "worksheets": len(sheets)})


def _infer(values: list[str]) -> str:
    """The narrowest type every sample fits; ISO dates before numbers, booleans before text."""
    def fits(kind_name: str) -> bool:
        for value in values:
            text = str(value).strip()
            if not text:
                continue
            try:
                if kind_name == "integer" and not re.fullmatch(r"[-+]?\d+", text):
                    return False
                if kind_name == "number":
                    float(text.replace(".", "", text.count(".") - 1).replace(",", "."))
                if kind_name == "date":
                    date.fromisoformat(text)
                if kind_name == "datetime":
                    datetime.fromisoformat(text.replace("Z", "+00:00"))
                if kind_name == "bool" and text.lower() not in ("true", "false", "si", "sí", "no",
                                                                "0", "1"):
                    return False
            except ValueError:
                return False
        return True

    for candidate in ("integer", "number", "date", "datetime", "bool"):
        if fits(candidate):
            return candidate
    return "string"


def _looks_like_amount(value: str) -> bool:
    """Currency text a person typed into a cell: `$470,75`, `Bs.S5.000,00`, `1.234,56`.

    A plain number (`470.75`, `1234`) is not an amount: only a currency prefix or a thousands
    grouping makes it one. The check reads the sample to type the column; the value is never kept.
    """
    text = str(value).strip()
    if not text or not re.search(r"\d", text):
        return False
    prefix = re.match(r"[^\d]*", text).group(0)
    if re.search(r"[A-Za-z$€£¥]", prefix):
        return True
    if re.search(r"\d{1,3}(?:[.,\s]\d{3})+", text):
        return True
    # `470,75`: a decimal comma without a thousands separator. `470.75` stays a number.
    return bool(re.search(r"\d+,\d{1,2}\s*$", text))


def _infer_detail(values: list[str]) -> tuple[str, str | None]:
    clean = [str(value).strip() for value in values if str(value).strip()]
    if clean and all(_looks_like_amount(value) for value in clean):
        return "text", AMOUNT_HINT
    return _infer(values), None


def _header_names(header: list, header_row: int) -> tuple[list[str], list[str]]:
    """Deterministic column names for empty/repeated header cells, plus the tab's note (071).

    A merged header range reaches the API as one value followed by empty cells, so the empty-cell
    rule is also the merged-cells rule. `columna_1` is a name a person can find in the sheet;
    `nombre_2` is the second `nombre`, never a silent overwrite.
    """
    names: list[str] = []
    seen: dict[str, int] = {}
    empty = repeated = False
    for index, label in enumerate(header):
        text = str(label or "").strip()
        if not text:
            text = f"columna_{index + 1}"
            empty = True
        key = text.lower()
        if key in seen:
            seen[key] += 1
            text = f"{text}_{seen[key]}"
            repeated = True
        else:
            seen[key] = 1
        names.append(text)
    notes = [HEADER_NOTE.format(row=header_row)] if (empty or repeated) else []
    return names, notes


def _concurrency(settings: dict) -> int:
    try:
        value = int(settings.get("max_connections") or 2)
    except (TypeError, ValueError):
        value = 2
    return max(1, min(value, 16))


def _timeout(settings: dict) -> float:
    try:
        return max(1.0, float(settings.get("timeout_seconds") or 15))
    except (TypeError, ValueError):
        return 15.0


def _empty_table(title: str, sheet: dict, header_row: int,
                 notes: list[str] | None = None) -> dict:
    return {"schema": "sheets", "name": title, "kind": "table", "columns": [],
            "rows": max(0, int(sheet.get("rows") or 0) - header_row), "empty": True,
            "notes": notes or ["Hoja vacía: no se envía a la IA."]}


def _broken_table(title: str, error: BaseException, secrets: dict) -> dict:
    message = sqlbase.safe(error, secrets)
    return {"schema": "sheets", "name": title, "kind": "table", "columns": [], "rows": 0,
            "empty": True, "error": message,
            "notes": [f"No se pudo leer esta hoja: {message}"]}


def _describe_sheet(service, sheet_id: str, sheet: dict, header_row: int, sample: int,
                    secrets: dict) -> dict:
    title = sheet["title"]
    try:
        rows = service.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"'{title}'!A{header_row}:ZZ{header_row + sample}",
        ).execute().get("values", [])
    except Exception as e:                    # one tab never fails the whole spreadsheet
        return _broken_table(title, e, secrets)
    if not rows:
        return _empty_table(title, sheet, header_row)
    header, *samples = rows
    if not any(str(cell or "").strip() for cell in header):
        return _empty_table(title, sheet, header_row)
    names, notes = _header_names(header, header_row)
    columns = []
    for index, name in enumerate(names):
        column_samples = [row[index] for row in samples if index < len(row)]
        column_type, hint = _infer_detail(column_samples)
        column = {"name": name, "type": column_type, "nullable": True}
        if hint:
            column["hint"] = hint
        columns.append(column)
    return {"schema": "sheets", "name": title, "kind": "table", "columns": columns,
            "rows": max(0, int(sheet.get("rows") or 0) - header_row), "empty": False,
            "notes": notes}


def describe(settings: dict, secrets: dict, app: Settings, *, path: str | None = None,
             write_probe: bool = False, date_ranges: bool = False,
             name: str | None = None, cancel=None) -> dict:
    """Each worksheet as a table: header row, inferred types, row count. Never the values.

    Feature 071: the scan is bounded per tab, `Peticiones simultáneas` tab requests run at a time,
    and the per-request timeout applies to each tab. A slow or broken tab is listed with its error
    and excluded from the AI request; it never aborts the scan.
    """
    from app.engine.extract import Cancelled

    sheet_id = spreadsheet_id(settings.get("url", ""))
    header_row = int(settings.get("header_row") or 1)
    sample = int(settings.get("sample_rows") or 200)
    timeout = _timeout(settings)
    service = client(secrets, timeout=timeout)
    worksheets = _worksheets(service, sheet_id)
    tables: list[dict | None] = [None] * len(worksheets)

    def check() -> None:
        if cancel is not None and cancel():
            raise Cancelled()

    def one(index: int, sheet: dict) -> tuple[int, dict]:
        check()
        local = client(secrets, timeout=timeout)   # one service per thread: httplib2 is not shared
        return index, _describe_sheet(local, sheet_id, sheet, header_row, sample, secrets)

    check()
    workers = min(_concurrency(settings), max(1, len(worksheets)))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(one, index, sheet): index
                   for index, sheet in enumerate(worksheets)}
        for future in as_completed(futures):
            check()
            index, table = future.result()
            tables[index] = table
    return {"kind": kind, "tables": [table for table in tables if table is not None],
            "truncated": False, "dialect": dialect_notes()}


def dialect_notes() -> dict:
    return {"kind": "sheets", "quote": "", "limit": "", "identifier_case": "sensitive",
            "notes": "No SQL: one worksheet is one table. Each dataset's request names "
                     "`worksheet` and optionally `header_row`; the columns are matched by "
                     "header name (a missing header is an error naming the tab and the column). "
                     "Cells arrive as the text shown in the sheet: declare transform.input "
                     "columns as text and parse them in the transform."}


def worksheets(settings: dict, secrets: dict, *, timeout: float | None = None) -> list[dict]:
    """The spreadsheet's tabs (title and grid size), for checks and for the structure scan."""
    return _worksheets(client(secrets, timeout=timeout), spreadsheet_id(settings.get("url", "")))


def worksheet_header(settings: dict, secrets: dict, worksheet: str, header_row: int = 1, *,
                     timeout: float | None = None) -> list:
    """One header row of one worksheet exactly as the API returns it (values as text)."""
    service = client(secrets, timeout=timeout)
    row = int(header_row)
    found = service.spreadsheets().values().get(
        spreadsheetId=spreadsheet_id(settings.get("url", "")),
        range=f"'{worksheet}'!A{row}:ZZ{row}").execute().get("values", [])
    return found[0] if found else []


def map_columns(header: list, columns: list[str]) -> tuple[dict[str, int], list[str], list[str]]:
    """Match declared columns to header cells by name.

    The header is normalised exactly as `describe` presents it (empty cells become `columna_N`,
    a repeated name becomes `name_2`), so an integration written from the structure pack maps
    back. There is no positional fallback: a declared column with no header of that name is
    missing, and a header repeated among the declared names is ambiguous.
    """
    names, _notes = _header_names(header, 1)
    index = {name: position for position, name in enumerate(names)}
    raw = [str(cell or "").strip() for cell in header]
    positions: dict[str, int] = {}
    missing: list[str] = []
    duplicated: list[str] = []
    for column in columns:
        name = str(column)
        position = index.get(name)
        if position is None:
            missing.append(name)
            continue
        if raw.count(name) > 1:
            duplicated.append(name)
            continue
        positions[name] = position
    return positions, missing, duplicated


def _map_or_raise(header: list, columns: list[str], worksheet: str) -> dict[str, int]:
    positions, missing, duplicated = map_columns(header, columns)
    if missing:
        raise ValueError(t("sources.sheets.column_missing", worksheet=worksheet,
                           column=", ".join(missing)))
    if duplicated:
        raise ValueError(t("sources.sheets.column_duplicated", worksheet=worksheet,
                           column=", ".join(duplicated)))
    return positions


def read(sheet_id: str, secrets: dict, worksheet: str, *, start_row: int = 1,
         batch: int = RANGE_ROWS) -> list[list[str]]:
    """The rows of a worksheet in chunks of at most `RANGE_ROWS`: never the whole sheet at once."""
    service = client(secrets)
    out: list[list[str]] = []
    row = start_row
    while True:
        chunk = service.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"'{worksheet}'!A{row}:ZZ{row + batch - 1}").execute().get("values", [])
        out.extend(chunk)
        if len(chunk) < batch:
            return out
        row += batch


def request_rows(settings: dict, secrets: dict, app: Settings, request: dict, params: dict,
                 columns: list[str], *, time_limit_s: int, cancel=None):
    """One worksheet as rows of dicts: the header row names the columns.

    A sheet has no SQL, so its integration declares the request (`worksheet`, optional
    `header_row`); each value arrives as the text the cell holds and the staging table parses it
    for the declared type, so a cell that does not match becomes a null or a contract error —
    never a crash (spec US4).
    """
    request = request or {}
    sheet_id = spreadsheet_id(settings.get("url", ""))
    worksheet = request.get("worksheet")
    if not worksheet:
        raise ValueError(t("sources.sheets.worksheet_required"))
    header_row = int(request.get("header_row") or settings.get("header_row") or 1)
    from app.engine.extract import Cancelled

    rows = read(sheet_id, secrets, worksheet, start_row=header_row)
    if not rows:
        raise ValueError(t("sources.sheets.no_header", worksheet=worksheet))
    header, *body = rows
    positions = _map_or_raise(header, list(columns), worksheet)
    if not body:
        return
    for batch in _batches(body):
        if cancel is not None and cancel.cancelled:
            raise Cancelled()
        yield [{column: _cell(row, positions[column]) for column in columns} for row in batch]


BATCH_ROWS = 5_000


def _batches(rows: list[list[str]]):
    for start in range(0, len(rows), BATCH_ROWS):
        yield rows[start:start + BATCH_ROWS]


def _cell(row: list, position: int) -> str | None:
    value = row[position] if position < len(row) else None
    text = "" if value is None else str(value).strip()
    return text or None
