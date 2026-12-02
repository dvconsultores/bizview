# Data model — 066 installation logo

All tables live in the product's own schema (the BI database), like `theme` (047) and
`appearance_settings` (030). No project, user, dashboard or report is involved.

## `branding_logo`

One row per slot. At most one active logo per installation (`light`), plus the optional dark
variant.

| Column | Type | Rules |
|---|---|---|
| `slot` | text, PK | `light` \| `dark`; `dark` requires `light` to exist (enforced by the service, which is the only writer) |
| `kind` | text | `raster` \| `svg` — the real type of the upload, sniffed from the bytes |
| `content_type` | text | `image/png` (raster, served re-encoded) or `image/svg+xml` (vector) |
| `width`, `height` | integer | natural size of the source; `0` for a vector whose size is not declared |
| `uploaded_bytes` | integer | the size of the file the super user chose, for the audit and the card |
| `sha256` | text | SHA-256 of the *source* bytes (the vector as sanitised), for the audit and change detection |
| `created_by` | bigint → `app_user.id` | who set it |
| `created_at`, `updated_at` | timestamptz | when |

Constraints: `slot IN ('light','dark')`, `kind IN ('raster','svg')`,
`uploaded_bytes >= 1`, `width >= 0 AND height >= 0`.

Replacement is `DELETE` + `INSERT` in one transaction (a replacement keeps no history) or an
`UPDATE` that also rewrites the assets; the implementation uses the upsert (delete assets, upsert
row) so the row identity of the slot is stable.

## `branding_logo_asset`

The exact bytes each surface is served. Keyed by the logo slot and a variant name.

| Column | Type | Rules |
|---|---|---|
| `slot` | text, PK, FK → `branding_logo.slot` `ON DELETE CASCADE` | |
| `variant` | text, PK | `64`, `256`, `svg`, `favicon32`, `favicon180`, `favicon192` |
| `content_type` | text | `image/png` except `svg` (`image/svg+xml`) |
| `width`, `height` | integer | size of the rendition |
| `bytes` | bytea | the stored file (never the uploaded bytes for a raster) |
| `sha256` | text | content hash; the served address and the `ETag` use it |

Rules: `variant` is from the vocabulary above; a raster row always has `64` and `256`; a vector row
always has `svg`; `favicon*` exist only for the `light` slot and only when the aspect ratio is
≤ 2:1 either way (32 px also exists for a vector even without a companion, as the vector itself).

## `appearance_settings.logo_text_mode` (new column)

| Column | Type | Rules |
|---|---|---|
| `logo_text_mode` | text, not null, default `organization` | `organization` \| `product` \| `logo` |

Added to the existing singleton row (migration sets the default for row 1). The same
`updated_at`/`updated_by` the row already has records the change; the audit event is
`appearance_updated` with the from/to pair.

## Derived, not stored

- **Resolution**: `uploaded light logo → LOGO_URL → built-in tile`. The dark surface uses
  `uploaded dark logo` when present, else the light file on a neutral chip. The favicon is
  generated at upload time (not resolved on every read) and the built-in `/favicon.svg` is the
  fallback.
- **Brand version / ETag**: `sha256(json({light, dark, text_mode, product_name, organization_name,
  logo_url, favicon}))`, truncated for the `v` query parameter and kept whole for the `ETag`.
- **Public payload**: names, `text_mode`, `logo.source` (`upload`|`url`|`default`), `logo.light`
  and `logo.dark` (addresses by size, kind, width, height), `favicon` addresses.

## Validation rules (server, one place)

| Rule | Refusal reason | Message |
|---|---|---|
| decoded bytes > 512 KB | `too_large` | the limit and the file's size |
| magic bytes not PNG/WebP/JPEG/SVG, or extension disagrees | `not_image` | the four accepted types |
| SVG fails the 044 allow-list | `svg_refused` | the offending element/attribute/URL |
| raster width < 128 or height < 128 | `raster_too_small` | the measured size and the minimum |
| raster declares more than 40 M pixels | `raster_too_large` | the measured pixels (a decompression bomb) |
| Pillow cannot decode/re-encode | `corrupt` | the image could not be read |
| dark slot without light | `dark_requires_light` | upload the light logo first |

## Migration `0062_installation_logo`

1. Create `branding_logo` and `branding_logo_asset` with their constraints and indexes.
2. Add `appearance_settings.logo_text_mode` (not null, default `organization`).
3. Rebuild the `audit_event.kind` check by unioning the kinds the database already accepts with
   `branding_logo_set` and `branding_logo_removed` (the 0059/0060 rule: the constraint only ever
   grows).
4. `downgrade` drops the two tables and the column; it does not narrow the audit check (history is
   immutable).

## Where the bytes are read

| Surface | Reader |
|---|---|
| `GET /api/branding/logo`, `GET /api/branding/favicon` | `branding.asset(db, slot, variant)` |
| PDF header (`026` `header` block, `logo: true`) | `branding.pdf_logo(db)` → `bytes \| None` passed to `pdf.render(logo=…)` |
| emails (058 + the test mail) | `branding.mail_logo(db, base)` → absolute hashed URL |
| every screen | `GET /api/branding` addresses |
