# Research — 066 installation logo

Phase 0 decisions. Each one names the alternative that was rejected and why.

## R1 — The logo is installation data, stored in the product database

**Decision**: two tables in the BI database — `branding_logo` (one row per slot: `light`, `dark`)
and `branding_logo_asset` (the bytes actually served, keyed by slot and variant) — plus one column
`appearance_settings.logo_text_mode` for the text choice.

**Rationale**: 047 already placed the installation's theme data in the database (`theme.tokens`),
and the logo has the same properties: one active value, replaced atomically, read by the API, the
PDF renderer and the mailer. The database is the only store both the backend and the worker already
reach; a host folder would need a new volume, a new permission and a new path setting for a file
that is at most a few hundred kilobytes. Storing bytes in the database also makes the migration and
the deletion of a logo a single transaction.

**Alternatives considered**:
- *A folder next to `PROJECTS_DIR`*: adds a third data directory (`projects/`, `attachments/`,
  `branding/`), needs the operator to back it up, and the worker and the backend would have to
  agree on its path. No benefit for files this small.
- *Keep `LOGO_URL` as the only source*: rejected by the brief — no terminal, no restart.

## R2 — The upload travels as base64 JSON, not multipart

**Decision**: `POST /api/admin/branding/logo` accepts
`{slot, filename, data, raster?}` where `data` (and `raster`) are base64 strings, decoded and
measured server-side.

**Rationale**: the product's existing upload door (the theme file of 047) is a JSON body, the CSRF
middleware already requires `X-Requested-With: fetch` for unsafe methods, and `python-multipart`
is not a dependency. A 512 KB file becomes ~683 KB of base64, which is well inside the edge's
request limit; the server measures the *decoded* bytes against the 512 KB rule.

**Alternatives considered**:
- *Multipart form-data*: needs `python-multipart` and a second client path in `api.post` (which
  serialises JSON). One more dependency for no user-visible gain.
- *Raw body with `Content-Type: image/png`*: cannot carry the slot, the filename and the optional
  raster in one request without headers for each.

## R3 — Validation and sanitisation reuse feature 044

**Decision**: the file type is sniffed from the magic bytes by `app.projects.assets.sniff`; SVG
passes through `app.projects.assets.sanitise_svg`, whose allow-list is the one 044 already
publishes. A refusal maps to a stable reason (`too_large`, `not_image`, `svg_refused`,
`raster_too_small`, `corrupt`) that the API returns with the offending detail.

**Rationale**: one sanitizer, two doors (a project's `assets/` and the installation's logo) is the
constitution's "one answer" rule; a second SVG allow-list would drift. The rules the brief lists
(no scripts, no external references, no `foreignObject`) are exactly 044's.

**Alternatives considered**:
- *A separate logo sanitizer*: two implementations of one security rule is the defect the
  constitution names.

## R4 — Rasters are re-encoded with Pillow; vectors get a browser-rendered companion

**Decision**: raster uploads are opened with Pillow, converted, resized to 64 px and 256 px on the
long side and saved as fresh PNGs (which drops EXIF/ICC/text chunks). SVG uploads are stored
sanitised and served as vectors; the app also renders the chosen SVG into a PNG at upload time and
sends it as the optional `raster`, which the server validates and re-encodes like any other raster.
That companion feeds the PDF header and the raster favicons.

**Rationale**: `Pillow` is already installed as ReportLab's dependency (`uv.lock`), so declaring it
explicitly costs no new download and gives the re-encode the brief demands. The backend has no SVG
rasteriser (044's `reports/images.py` documents the same limit for report images), so a vector
logo would otherwise be invisible in the PDF. Rendering it in the browser at upload time is the
only path that needs no new native library in the image; the server still validates and re-encodes
the result, so nothing untrusted is stored verbatim.

**Alternatives considered**:
- *Add `cairosvg` or `svglib`*: cairosvg needs the system `libcairo2` in the image; svglib adds
  `tinycss2`/`cssselect2`. Both are new stack-adjacent dependencies for one setting.
- *Refuse SVG*: the brief explicitly accepts it.
- *Use the SVG only in the browser and fall back to the name in the PDF*: fails the brief's "PDF
  header shows it" for vector uploads.

## R5 — Resolution and the public read

**Decision**: `GET /api/branding` resolves the installation's brand once:
`uploaded logo → LOGO_URL → built-in tile`, the text mode, the addresses by size and theme, and the
favicon addresses. `GET /api/branding/logo?size=64|256&theme=light|dark&v=<hash>` and
`GET /api/branding/favicon?size=32|180|192&v=<hash>` serve the bytes. `LOGO_URL` is passed through
as the light address (the browser may load it directly; the backend never fetches it), and the
payload marks it `source: "url"` so the card can say «definido por el servidor».

**Rationale**: the browser needs one small, cacheable document to draw the chrome; the product
names already travel in `GET /api/config`, and this read adds only what branding needs so the
`/api/config` contract (asserted by tests) does not change. One endpoint also keeps the precedence
in one function.

**Alternatives considered**:
- *Widen `/api/config`*: hundreds of lines of tests pin its exact body; a new document is cheaper
  and can be cached separately.
- *Return the bytes inside the JSON*: no caching by URL, no `ETag`, and the JSON would be megabytes
  for no reason.

## R6 — A content hash in the address is the cache strategy

**Decision**: the published addresses carry `v=<first 12 hex of the asset's SHA-256>`. The logo
response sends `ETag: "<full sha256>"`, `Cache-Control: public, max-age=31536000, immutable` when
the request's `v` matches the current asset, and `Cache-Control: public, no-cache` otherwise. The
`/api/branding` document itself is `public, max-age=60, must-revalidate` with an `ETag` derived from
the brand state and answers `304` to `If-None-Match`.

**Rationale**: a hashed address is the only way to make a changed installation logo appear
immediately in a browser that cached the previous one; the edge's global `no-store` default for
`/api/` is overridden by this router explicitly. Answering an old `v` with revalidation (never
`immutable`) is what the spec's "old URL is not served stale" means.

**Alternatives considered**:
- *Query-string cache-buster only*: the address changes, but an old address would still be served
  from cache; keeping both rules is what makes replacement observable.
- *`no-store` everywhere*: defeats the feature's "cacheable" requirement and re-downloads the logo
  on every page.

## R7 — The favicon is derived from the square crop, and the default stays wider than 2:1

**Decision**: for a raster logo whose aspect ratio is ≤ 2:1, the light asset generates PNG favicons
at 32, 180 and 192 px from the centre square crop, stored as assets (`favicon32`, `favicon180`,
`favicon192`). Wider logos, no logo, or `LOGO_URL` keep the built-in `/favicon.svg`. For an SVG
upload the sanitised vector is served as the 32 px icon (browsers accept SVG favicons) and the
companion raster, when present, supplies 180/192.

**Rationale**: cropping a wordmark into a square produces an unreadable mark; the brief asks for
the default icon in that case. The browser document gets the addresses and updates the `<link>`
elements after the branding read.

**Alternatives considered**:
- *Letter tile favicon from the product name*: the product's own brand, not the installation's; the
  built-in stays consistent with the shipped image.

## R8 — The PDF reads the uploaded bytes, not a URL

**Decision**: `pdf.render(..., logo=<bytes>)`; `render_layout` puts the bytes in the layout context
and `_logo()` embeds them with `RLImage(BytesIO(...))`, keeping `25 mm` wide and the source aspect
ratio. The environment path stays as the fallback (a local `LOGO_URL` file is still read as today).
Callers pass `branding.pdf_logo(db)`.

**Rationale**: the renderer is synchronous and database-free today; passing bytes keeps that. A URL
would need a network fetch inside a renderer that must stay offline and deterministic.

**Alternatives considered**:
- *Let the renderer query the database*: couples a pure renderer to a session and makes the PDF
  tests need a database for every case.

## R9 — Emails use the absolute public address

**Decision**: `branding.mail_logo(db, base)` returns the uploaded logo's absolute hashed address
(base + `/api/branding/logo?...`) when there is an upload; otherwise the existing
`mail_send.logo_src(LOGO_URL, base)` behaviour. The test-mail path receives the session the CLI
already has.

**Rationale**: an email is read outside the app, so the relative address must be absolute; the
existing `logo_src` already implements that rule and its tests stay valid.

## R10 — The frontend keeps one branding context

**Decision**: `BrandingProvider` reads `/api/branding` in parallel with `/api/config`, exposes a
`branding` object (text mode, logo by size/theme, favicon), updates the `<link rel="icon">` and
`<link rel="apple-touch-icon">` elements, and refreshes on the same triggers as before. `Logo`
chooses the dark version when the resolved theme is dark (or the surface is the chrome band) and
otherwise the light one, on a neutral chip when only one file exists on a dark surface. The `alt`
is the organisation name, falling back to the product name.

**Rationale**: one context means the change made in Apariencia reaches every mounted component with
the existing `refreshBranding()` (051's mechanism), and no component learns a second source.

**Alternatives considered**:
- *A second provider*: two re-read paths and a second ordering problem with 051's theming.

## R11 — Audit and migration

**Decision**: two new audit kinds, `branding_logo_set` and `branding_logo_removed`, added to
`AUDIT_KINDS` and to the live check constraint by a migration that unions what the database already
accepts (the 0059/0060 pattern, so the constraint only ever grows). The text-mode change records
the existing `appearance_updated` kind with a `logo_text_mode` detail.

**Rationale**: the brief names the two events; a third kind for a text preference would widen the
audit vocabulary the Audit screen labels without a customer need.

## R12 — No constitution amendment

**Decision**: none.

**Rationale**: this is the installation-level configuration principle VII already asks for
("every customer difference is configuration"), the logo is not a project artifact and does not
touch IX, and the attribution of 003 is preserved. `Pillow` is explicitly declared as a supporting
library because its already-present transitive use now becomes product code (Constitution V's
"supporting libraries are listed with their reason in the plan").
