# Feature Specification: One logo per installation, set from the app

**Feature Branch**: `main` (this repository works on `main` only; no feature branches)

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "066-installation-logo — each installation shows its own company
logo. Today the left navigation shows a generic «BI» tile next to the product name and the only
lever is `LOGO_URL` in `.env`: it needs server access and a restart, it is inconsistent across the
app, and nobody without a terminal can change it. The logo is an installation setting: one logo per
installation, set by the super user from Administración → Apariencia."

## Context

The product already knows how to be *named* for an installation (`PRODUCT_NAME`,
`ORGANIZATION_NAME`) and how to point at a logo file (`LOGO_URL`), but the logo is an environment
variable read once at start-up. It is not used by every surface, it cannot be changed by anyone
without a shell on the server, and a change needs a restart and a redeploy of the settings.

A customer's company icon belongs next to the company name. It is an **installation setting** —
one logo for the whole installation, not per user, role, dashboard or report — and it must be
manageable from the app by the super user: upload, preview on light and dark, replace, remove, and
choose what text travels beside it.

The old lever is not removed: an installation that set `LOGO_URL` keeps it, shown in the card as
«definido por el servidor», and a logo uploaded in the app wins over it. The built-in «BI» tile
stays as the final fallback, so a fresh installation still opens looking finished.

Nothing about the product's attribution changes. The «Bizview» product name and the source-code
link required by the license stay in the footer of every page: the logo rebrands the installation,
it does not remove the notice.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The super user replaces the generic tile with the company icon (Priority: P1)

A super user opens **Administración → Apariencia**, finds the card «Logo de la empresa», uploads
the company's logo (PNG or SVG), sees it on both a light and a dark background, and confirms. From
then on every screen of the installation — the expanded and collapsed left navigation, the phone
top bar, the sign-in page, shared dashboards, PDFs, emails and the browser tab — shows that logo.
No restart, no redeploy, no server access.

**Why this priority**: this is the feature. Everything else (the optional dark version, the text
choice, the favicon) only makes sense once one uploaded logo reaches the product.

**Independent Test**: upload a PNG in Apariencia, then open the sidebar, the phone top bar, the
sign-in page, a shared dashboard, a PDF and the inbox of a sent email; the logo is the same in all
of them, and **Quitar** restores the built-in tile.

**Acceptance Scenarios**:

1. **Given** the Apariencia page, **When** a super user uploads a valid PNG, **Then** the card
   shows the logo on both backgrounds and every surface of the installation shows it without a
   reload of the deployment.
2. **Given** an uploaded logo, **When** the left navigation is collapsed, **Then** the logo fits a
   40 px box, `object-fit: contain`, and is never stretched or cropped.
3. **Given** a wide wordmark logo, **When** the super user chooses «solo logo», **Then** the
   sidebar shows the logo without the product or organisation name and nothing overflows at
   360 px or 1280 px.
4. **Given** an uploaded logo, **When** the super user presses **Quitar**, **Then** the built-in
   «BI» tile and the names return everywhere.
5. **Given** a non-super user, **When** they try to upload, replace or remove the logo, **Then**
   the server refuses with 403 and nothing changes.

---

### User Story 2 - The card accepts good files and explains every refusal (Priority: P1)

A super user may not know which files a logo may be. The card accepts PNG, WebP, JPEG and SVG up
to 512 KB, requires raster images of at least 128 × 128 px, and refuses anything else with the
reason — an oversized file, a wrong type, a raster smaller than 128 px, or an SVG that tries to run
a script, reach an external address or carry a `foreignObject`. A refusal changes nothing.

**Why this priority**: an upload that fails silently, or a file that is stored without being
checked, is a support ticket or a security hole. The limits are part of the setting.

**Independent Test**: upload each rejection case and confirm the message name the reason and the
stored logo is unchanged.

**Acceptance Scenarios**:

1. **Given** the card, **When** the file is larger than 512 KB, **Then** it is refused and the
   message says the limit.
2. **Given** the card, **When** the file is not PNG, WebP, JPEG or SVG, **Then** it is refused and
   the message names the accepted types.
3. **Given** an SVG with a `<script>`, an external reference or a `foreignObject`, **When** it is
   uploaded, **Then** the server refuses it with the offending detail and stores nothing.
4. **Given** a 64 × 64 raster, **When** it is uploaded, **Then** it is refused because the minimum
   is 128 × 128 px.
5. **Given** a valid raster, **When** it is stored, **Then** the file served back is the product's
   own re-encoded copy at 64 px and 256 px on the long side, without the original metadata.

---

### User Story 3 - Dark theme and the optional dark version (Priority: P2)

A logo drawn in dark ink disappears on the dark chrome band. The super user may upload an optional
second file for dark theme; without one, the app puts the same file on a neutral chip when the
surface behind it is dark, so it stays visible.

**Why this priority**: it is the difference between "the logo appears" and "the logo reads" in one
of the two themes the product ships.

**Independent Test**: upload a dark-ink logo only, switch to dark theme and confirm it is legible;
upload a dark-theme version and confirm the dark surfaces now use it.

**Acceptance Scenarios**:

1. **Given** only a light logo, **When** the viewer uses dark theme, **Then** the logo is shown on a
   neutral chip and remains legible.
2. **Given** a dark version, **When** the viewer uses dark theme, **Then** every dark surface uses
   the dark version and light surfaces keep the light one.
3. **Given** a dark version, **When** the super user removes only that version, **Then** the light
   logo keeps working and dark theme falls back to the neutral chip.

---

### User Story 4 - Choose the text beside the logo (Priority: P2)

Some logos are a symbol; others are a wordmark that already contains the company name. The super
user chooses which text travels beside the logo: the organisation name (default), the product name,
or none (logo alone, for wide wordmarks).

**Why this priority**: a wide wordmark plus a repeated name is noise, and a symbol alone is
anonymous; the choice is what makes a single setting fit every brand.

**Independent Test**: switch among the three modes and confirm the sidebar and the sign-in header
follow.

**Acceptance Scenarios**:

1. **Given** the default mode, **When** the logo is shown, **Then** the organisation name appears
   beside it (and the product name where the layout already shows both).
2. **Given** «nombre del producto», **When** the logo is shown, **Then** the product name travels
   beside it and the organisation name does not.
3. **Given** «solo logo», **When** the logo is shown, **Then** no name is drawn beside it and the
   layout never overflows at 360 px or 1280 px.

---

### User Story 5 - The logo survives caching, the browser tab and the printed page (Priority: P2)

A logo replaced in the morning must be the one people see in the afternoon, even with aggressive
browser caching; the browser tab must carry the installation's icon; the exported PDF and the sent
email must carry the logo, not the product's tile.

**Why this priority**: a correct logo that is stale in one browser, missing from the tab, or absent
from the PDF is still a wrong logo where customers look.

**Independent Test**: upload, note the address the app uses, upload a different file, confirm the
address changed and the old one is not served stale; open a PDF and an email and find the image.

**Acceptance Scenarios**:

1. **Given** an uploaded logo, **When** the super user replaces it, **Then** the address the app
   requests changes and the previously used address is not served the old bytes from cache.
2. **Given** a raster logo that is not wider than 2:1, **When** the installation opens in a
   browser, **Then** the favicon is generated from its square crop at 32, 180 and 192 px.
3. **Given** a logo wider than 2:1 (or no logo), **When** the tab is shown, **Then** the built-in
   favicon stays.
4. **Given** an uploaded logo, **When** a report is exported to PDF (`header` with `logo: true`) or
   an email is sent, **Then** the logo appears instead of the «Bizview · organisation» text.
5. **Given** any page with the logo, **When** a screen reader reads it, **Then** the image's
   alternative text is the organisation name.

---

### User Story 6 - An existing installation keeps working, and the precedence is documented (Priority: P3)

An installation that set `LOGO_URL` before this feature keeps that logo and needs no change. The
card shows it as «definido por el servidor»; uploading in the app takes over, and removing the
upload returns to the server logo, then to the built-in tile.

**Why this priority**: no installation may lose its branding on upgrade, and the precedence must be
written where the operator looks.

**Independent Test**: set `LOGO_URL`, restart without it? (not needed) open the card and confirm
the state; upload, remove, and watch the fallback chain.

**Acceptance Scenarios**:

1. **Given** `LOGO_URL` set and no uploaded logo, **When** any surface shows the logo, **Then** the
   server logo is used and the card says «definido por el servidor».
2. **Given** both, **When** any surface shows the logo, **Then** the uploaded one wins.
3. **Given** an uploaded logo, **When** it is removed, **Then** the server logo takes over; with
   neither, the built-in tile returns.

---

### Edge Cases

- A file with a `.png` name that is not a PNG is refused (the type is sniffed, not trusted).
- An SVG is sanitised: comments, scripts, event attributes, `foreignObject`, external `href`s and
  `url(...)` references are refused with the reason, not silently removed.
- A corrupt image that opens but fails re-encoding is refused and the previous logo stays.
- Removing a logo that does not exist succeeds idempotently and still records the attempt? No:
  it is refused with "there is no logo to remove" only if no uploaded logo exists; the server logo
  and the built-in tile are not removable.
- The dark version cannot be set without a light logo (it is an optional variant of it).
- The text mode can be changed with no logo uploaded (it decides what the built-in tile shows).
- Concurrent uploads: the last one wins; each change is audited.
- A request to a logo address whose hash is old returns the current bytes with revalidation, never
  a stale immutable response.
- Emails are generated while a logo is replaced: an email already queued may carry the previous
  address; the new address is used from the next send, because the old address still resolves.
- The organisation name is empty: the alternative text falls back to the product name so the image
  never has an empty `alt`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST let the super user set one active logo for the installation from
  Administración → Apariencia, and MUST refuse the same write to anyone else.
- **FR-002**: The card MUST show the current logo on a light and on a dark background, and MUST
  offer **Subir logo**, **Subir versión para tema oscuro** (optional) and **Quitar**.
- **FR-003**: Accepted files MUST be PNG, WebP, JPEG or SVG; MUST be at most 512 KB; rasters MUST
  be at least 128 × 128 px; SVG MUST pass the image-safety rules of feature 044 (no scripts, no
  external references, no `foreignObject`). Every refusal MUST name its reason and change nothing.
- **FR-004**: Rasters MUST be re-encoded by the server, stripped of metadata, and stored at 64 px
  and 256 px on the long side; the stored logo MUST never be the uploaded bytes.
- **FR-005**: The logo MUST be installation data — never a project file, never per user, never per
  report or dashboard — and one active logo per installation (`light` and an optional `dark`
  variant). Replacing it keeps no history beyond the audit entry.
- **FR-006**: The system MUST resolve what to show as: uploaded logo → `LOGO_URL` from the
  environment → the built-in «BI» tile. The card MUST show `LOGO_URL` as «definido por el
  servidor».
- **FR-007**: The super user MUST choose the text beside the logo: organisation name (default),
  product name, or the logo alone.
- **FR-008**: The logo MUST appear in the left navigation header (expanded with text, collapsed
  alone in a 40 px box, `object-fit: contain`), the phone top bar, the sign-in page header, the
  shared dashboard header and footer, the PDF header block (`header` with `logo: true`), emails,
  and the browser favicon.
- **FR-009**: Dark theme MUST use the dark version when uploaded; otherwise the light file MUST be
  shown on a neutral chip on dark surfaces so it stays visible.
- **FR-010**: The product attribution («Bizview») and the AGPL source-code link required by the
  license MUST remain in the footer of every page, unchanged; the logo MUST NOT remove them.
- **FR-011**: A public, cacheable branding read MUST return the installation's names, the text
  mode, the logo addresses by size and theme and the favicon addresses, with an entity tag; the
  logo MUST be served with a content hash in its address so a change is visible immediately.
- **FR-012**: Changing the logo MUST need no restart and no redeploy; open sessions MUST pick the
  new logo up on their next navigation (and the change MUST be visible in the card at once).
- **FR-013**: The favicon MUST be generated from the square crop at 32, 180 and 192 px for a
  raster logo, and the built-in favicon MUST stay when the logo is wider than 2:1 or when no logo
  is uploaded. For a vector logo the vector icon is served where the browser accepts it.
- **FR-014**: Every logo change and removal MUST be audited (`branding_logo_set`,
  `branding_logo_removed`) with who, when, the file type and the size.
- **FR-015**: The alternative text of the logo image MUST be the organisation name (falling back to
  the product name), so the image is never announced as decorative when it is the only brand.
- **FR-016**: `.env.example` MUST state that the app setting wins over `LOGO_URL`, and
  `docs/INSTALL.md` (both languages) MUST explain how to set the logo in the app and what
  precedence applies.
- **FR-017**: Every new user-visible text MUST exist in Spanish and English, and a help topic
  «Logo de la empresa» MUST explain the setting in both languages.
- **FR-018**: The setting MUST be limited to one logo per installation: no per-user, per-role,
  per-dashboard or per-report logos, and no remote URL fetched by the app form (the only URL path
  remains `LOGO_URL`, read by the server).

### Key Entities

- **Installation logo**: the active logo of one installation. Attributes: slot (`light` or optional
  `dark`), real file type (PNG, WebP, JPEG or SVG), natural width and height, original size in
  bytes, a content hash, the stored renditions (64 px and 256 px, or the sanitised vector), who set
  it and when.
- **Logo text mode**: the installation-wide choice of what text travels beside the logo
  (organisation name, product name, or none).
- **Favicon renditions**: the browser icon derived from the square crop of the light logo at 32,
  180 and 192 px; absent when the logo is wider than 2:1 or there is no uploaded logo.
- **Audit entry**: one per set or removal, carrying the actor, the moment, the file type and the
  size — never the image bytes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A super user sets the installation's logo in under two minutes, without a terminal,
  a restart or a redeploy, and sees it on the next page they open.
- **SC-002**: 100 % of the acceptance cases for the seven surfaces (expanded and collapsed
  navigation, phone top bar, sign-in, shared dashboard, PDF, email, favicon) show the uploaded logo
  in an automated test.
- **SC-003**: 100 % of the rejection cases of FR-003 are refused with a message naming the reason,
  and no rejected upload leaves a stored file.
- **SC-004**: After a replacement, 100 % of requests to the address the app currently publishes
  return the new bytes, and no surface keeps the previous image after one navigation.
- **SC-005**: The layout does not overflow at 360 px or 1280 px with a 4:1 logo in «solo logo»
  mode, in either theme, and the accessibility audit finds no violation introduced by the logo.
- **SC-006**: An installation with only `LOGO_URL` set behaves exactly as before this feature, and
  the documented precedence is followed in 100 % of the surfaces.

## Assumptions

- The logo belongs to the installation's own data, next to the theme data of feature 047: it is
  stored in the product's database and served by the backend, so every backend surface (PDF,
  emails, worker) can read the same bytes without a shared host folder.
- The upload travels as the file's bytes in the request body (as the theme upload does), so the
  product needs no new transport dependency; the server re-encodes and validates what it receives.
- "512 KB" is the size of the file the super user selects, checked before it is stored.
- "At least 128 × 128 px" means both sides of a raster; a 4:1 logo therefore has to be at least
  512 × 128 px, which is the brief's "up to 4:1 wide" applied to a real logo.
- The built-in tile keeps using the product name's initials, as the current `Logo` component does.
- The favicon is a progressive enhancement: a browser that has already opened the site updates on
  its next page load, and the built-in icon remains the documented floor.
- A vector logo needs a raster companion for PDF and raster favicons; the app generates it in the
  browser at upload time (the backend has no SVG rasteriser), and the server re-encodes it before
  storing it.
- The help topic, the changes log and the installation documentation are part of the feature, as
  the repository's conventions require.
