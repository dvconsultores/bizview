# MySQL, SQL Server, SQLite, BigQuery and Google Sheets

## What it is for

Besides PostgreSQL, a REST and a SOAP service, BizView reads five more kinds of source. All of them
are registered the same way —**New source**, **Test connection**, **Save**— and all of them are
read-only: the source belongs to the system that uses it, and BizView never writes to it.

## Who can use it

Only the **Superuser**.

## How to

1. Open [Open Data sources](app:/admin/fuentes) and press **New source**.
2. Choose the type and write the **Name**.
3. Fill in the connection and press **Test connection**: you will see **Connection successful** or
   the reason it failed. If the credential can write, the card says so as a warning.
4. Press **Save** and then look at the **Structure** tab.

## Options


| Kind | Read-only credential | Note |
|---|---|---|
| MySQL / MariaDB | a user with `GRANT SELECT` | port 3306 |
| SQL Server | a login with `db_datareader` | port 1433; Azure AD is not supported |
| SQLite | none: it is a file | only the files of the installation's folder are listed |
| Google BigQuery | a service account with BigQuery Data Viewer and Job User | paste its JSON; there is a bytes ceiling per query |
| Google Sheets | a service account, with the sheet shared with its address | each worksheet is a table |



- Simultaneous connections: how many connections BizView may open at once on that source.
- **Structure**: shows the tables, the columns and their types; it is saved into a pack the external
  AI reads to write the integration.
- In Sheets, each worksheet is a table and the first row is the header.
- In BigQuery the query is dry-run first: if it would scan more bytes than the ceiling it does not
  run, and the run says how much it would have read.

### Sheets with several header rows

If the sheet has titles, subtitles or merged cells above the row of names, change **Header row** in
the connection and look at **Structure** again before generating. The scan reads only the header row
and the **Rows used to infer types** of each worksheet, respects **Concurrent requests**, and applies
**Timeout** to each worksheet: a slow or broken worksheet is listed with its error and does not stop
the others.

Empty or repeated headers are not an error: they are named `columna_1`, `nombre` and `nombre_2`,
and the worksheet shows the note “Encabezados vacíos o repetidos en la fila N” so you can fix the
sheet. Empty worksheets are listed as empty and are not sent to the AI. A column whose amounts are
stored as text (“$470,75”, “Bs.S5.000,00”) is typed `text` with the hint `parece_monto`; cell values
never leave the installation.


### Google Sheets: the request and the cells

A Google Sheets source has no SQL: each worksheet is a table and each dataset declares a request
with the worksheet (and, if the sheet has titles above, the header row):

```yaml
worksheet: Movimientos
header_row: 1
```

Cells arrive **as the text shown in the sheet**, not as a number or a date. Declare every column in
`transform.input` as `text` and convert in the transform. This example reads a `dd/mm/yyyy` date and
an amount with a decimal comma (`$1.234,56`):

```yaml
transform:
  input:
    fecha: {type: text, nullable: true}
    monto: {type: text, nullable: true}
  sql: |
    SELECT
      CAST(strptime(fecha, '%d/%m/%Y') AS DATE) AS fecha,
      TRY_CAST(replace(replace(replace(monto, '$', ''), '.', ''), ',', '.') AS DECIMAL(18, 2)) AS monto
    FROM input
```

Every `transform.input` column name has to match the header of the worksheet. If it is missing,
both the check and the run fail naming the worksheet and the column; there is no positional
fallback. A dataset with `incremental.mode: full` may use `CURRENT_DATE` to stamp the day of the
run; a windowed load may not.

## Common problems

- **Not available in this installation**: that kind's driver or the files folder is missing.
  Whoever administers the server fixes it.
- **The source has no free connection slots**: the origin is full; the load ends amber and retries.
  Lower the source's simultaneous connections or move the schedule.
- Share the sheet with this address: the message carries the service account's exact address;
  share the sheet with read access.
