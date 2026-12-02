# Tasks — 066 installation logo

**Input**: [spec.md](./spec.md) · [plan.md](./plan.md) · [research.md](./research.md) ·
[data-model.md](./data-model.md) · [contracts/branding-api.md](./contracts/branding-api.md) ·
[quickstart.md](./quickstart.md)

Tests are part of the brief ("## Tests"), so every phase writes them before the implementation it
covers. Paths are repository-relative.

## Phase 1: Setup

- [X] T001 Declare `Pillow>=12` in `backend/pyproject.toml` (it is already in `uv.lock` as
  ReportLab's dependency) and note the reason in the plan's dependency line
- [X] T002 Create `backend/app/services/branding.py` with the module docstring and the public
  function signatures of data-model §Where the bytes are read (`validate_upload`, `store`, `remove`,
  `resolve`, `asset`, `pdf_logo`, `mail_logo`, `etag`, `admin_body`)
- [X] T003 [P] Create `backend/app/api/branding.py` with an empty `router = APIRouter()` and register
  it in the `for module in (...)` tuple of `backend/app/main.py`
- [X] T004 [P] Add the `Branding` / `BrandingLogo` / `BrandingFavicon` interfaces and the
  `PublicConfig`-adjacent types to `frontend/src/api/types.ts`

## Phase 2: Foundational (blocking all stories)

- [X] T005 Add `BrandingLogo` and `BrandingLogoAsset` to `backend/app/models.py` with the
  constraints of data-model (`slot IN ('light','dark')`, `kind IN ('raster','svg')`,
  `uploaded_bytes >= 1`, `width >= 0 AND height >= 0`, asset PK `(slot, variant)`, FK cascade)
- [X] T006 Add `BRANDING_TEXT_MODES` and `appearance_settings.logo_text_mode` (not null, default
  `organization`, check constraint) to `backend/app/models.py`
- [X] T007 Add `branding_logo_set`, `branding_logo_removed` to `AUDIT_KINDS` in
  `backend/app/models.py`
- [X] T008 Write `backend/alembic/versions/0062_installation_logo.py`: create both tables, add the
  column, rebuild `ck_audit_event_ck_audit_event_kind` by unioning the live kinds (0060 pattern);
  `downgrade` drops the tables and the column without narrowing the audit check
- [X] T009 [P] Extend `backend/tests/test_migrations.py`'s `APP_TABLES` with `branding_logo` and
  `branding_logo_asset`; run `test_models_match_migrations`
- [X] T010 Implement `validate_upload(data, *, filename, raster=None)` in
  `backend/app/services/branding.py`: 512 KB decoded, `assets.sniff` + `assets.sanitise_svg`
  (`svg_refused`), Pillow decode and re-encode to 64/256 PNG (`raster_too_small` under 128 px,
  `corrupt`), returning the rows to store or the mapped problem list
- [X] T011 Implement `store`, `remove`, `resolve`, `asset`, `pdf_logo`, `mail_logo`, `etag` and
  `admin_body` in `backend/app/services/branding.py`: the precedence uploaded → `LOGO_URL` →
  default; the favicon crop (only when aspect ≤ 2:1); the hashed addresses; the admin/public bodies
- [X] T012 Implement the read half of `backend/app/api/branding.py`:
  `GET /api/branding` (ETag + 304), `GET /api/branding/logo?size=&theme=&v=`,
  `GET /api/branding/favicon?size=&v=` with the caching rules of contracts/branding-api.md
- [X] T013 Implement `GET /api/admin/branding` and `PUT /api/admin/branding/text-mode` in
  `backend/app/api/branding.py` (`require_superuser`, audit `appearance_updated`)
- [X] T014 Add the backend messages to `backend/app/i18n/es.py` and `backend/app/i18n/en.py` for
  every refusal, the unknown mode and the unknown slot (same keys, same placeholders)

**Checkpoint**: tables exist, the public document resolves the default/`LOGO_URL` cases, and the
admin read works.

## Phase 3: User Story 1 — the super user replaces the tile with the company icon (P1) 🎯 MVP

**Goal**: upload, preview, remove, and see the logo on every surface.
**Independent test**: upload a PNG in Apariencia; sidebar, phone top bar, sign-in, shared
dashboard, PDF and email show it; **Quitar** restores the tile.

- [X] T015 [P] [US1] Write `backend/tests/test_branding.py` (no DB): the validation matrix and the
  renditions (64/256 PNG, metadata stripped), SVG sanitisation, `raster_too_small`, `too_large`,
  `not_image`, `corrupt`, `dark_requires_light`
- [X] T016 [P] [US1] Write `backend/tests/test_branding_api.py` (DB): upload → public document →
  asset bytes; hash address; 403 for non-super users; audit rows; remove; precedence with
  `LOGO_URL`; migration census
- [X] T017 [US1] Implement `POST /api/admin/branding/logo` and
  `DELETE /api/admin/branding/logo` in `backend/app/api/branding.py` (base64 decode, `422
  branding_invalid` with `problems`, `409 dark_requires_light` when the light upload is absent,
  audit the two kinds with type/size only)
- [X] T018 [US1] Replace `Logo` in `frontend/src/components/Logo.tsx` to read the branding context:
  uploaded/`LOGO_URL`/default, `object-contain`, `alt` = organisation or product name, and a
  `size` used to pick 64 or 256
- [X] T019 [US1] Extend `frontend/src/config/BrandingContext.tsx`: fetch `/api/branding` alongside
  `/api/config`, expose the merged branding, refresh it on `refreshBranding()`, and update the
  favicon `<link>`s from `frontend/index.html`
- [X] T020 [US1] Update the sidebar header and phone top bar in
  `frontend/src/components/AppShell.tsx`: 40 px box in both states, text mode, no overflow at
  360 px and 1280 px
- [X] T021 [US1] Update the sign-in header in `frontend/src/pages/SignIn.tsx` and the
  change-password header in `frontend/src/pages/ChangePassword.tsx` to the same `Logo` + text mode
- [X] T022 [US1] Update the shared dashboard header and add the footer brand block (logo + names +
  `SourceFooter`) in `frontend/src/pages/SharedDashboard.tsx`
- [X] T023 [US1] Add the «Logo de la empresa» card to `frontend/src/pages/admin/Appearance.tsx`:
  preview on light and dark, **Subir logo**, **Subir versión para tema oscuro**, **Quitar**, file
  picker with the accepted types, client-side base64 + SVG→PNG canvas companion
- [X] T024 [US1] Add the card's strings to `frontend/src/i18n/es.ts` and
  `frontend/src/i18n/en.ts` (`branding.*`), and use them from the card
- [X] T025 [US1] Write `frontend/tests/unit/branding-logo.test.tsx`: the three sources, the alt,
  the collapsed size, the text modes, and the card's three actions with a mocked API
- [X] T026 [US1] Extend `frontend/tests/e2e/appearance.spec.ts` with the upload → sidebar →
  shared dashboard sweep and **Quitar** at 360 px and 1280 px

**Checkpoint**: the MVP works end to end; every screen shows the uploaded logo.

## Phase 4: User Story 2 — good files in, every refusal explained (P1)

**Goal**: the validation matrix and its messages, through the API and the card.
**Independent test**: each rejection case shows its message and leaves the stored logo untouched.

- [X] T027 [P] [US2] Extend `backend/tests/test_branding.py` with one case per refusal reason and
  the `problems` payload shape
- [X] T028 [US2] Surface `problems` in the card (`frontend/src/pages/admin/Appearance.tsx`) with the
  file name and the reason, and refuse oversized files before sending
- [X] T029 [US2] Add the refusal strings and the limits hint to `frontend/src/i18n/es.ts` and
  `frontend/src/i18n/en.ts`
- [X] T030 [US2] Extend `frontend/tests/unit/appearance-page.test.tsx` with the refusal rendering
  and the untouched-preview assertion

## Phase 5: User Story 3 — dark theme and the optional dark version (P2)

**Goal**: a dark version and the neutral chip fallback.
**Independent test**: a dark-ink logo only is legible in dark theme; the dark version takes over.

- [X] T031 [P] [US3] Extend `backend/tests/test_branding_api.py`: dark upload at a separate slot,
  its own hash, removal of only the dark slot, and the `resolve()` payload's `dark`
- [X] T032 [US3] Teach `frontend/src/components/Logo.tsx` the dark variant and the neutral chip
  (`bg-white` limited to `Logo.tsx`'s allow-list entry in `no-raw-colors`) using
  `useTheme().resolved` and the `inverted` prop
- [X] T033 [US3] Add the dark-preview, remove-dark action and dark strings to
  `frontend/src/pages/admin/Appearance.tsx` and the catalogues
- [X] T034 [US3] Extend `frontend/tests/unit/branding-logo.test.tsx` with the dark variant, the
  chip fallback and the preview-on-both-backgrounds cases

## Phase 6: User Story 4 — choose the text beside the logo (P2)

**Goal**: organisation / product / logo alone.
**Independent test**: the sidebar and sign-in follow the choice; no overflow with a 4:1 wordmark.

- [X] T035 [US4] Add the segmented control to the card and the `PUT /api/admin/branding/text-mode`
  wiring in `frontend/src/pages/admin/Appearance.tsx` (apply, then refresh branding)
- [X] T036 [US4] Render the text mode in `Appearance`, `AppShell`, `SignIn`, `ChangePassword` and
  `SharedDashboard` (logo alone draws no name)
- [X] T037 [P] [US4] Extend `backend/tests/test_branding_api.py` with the three modes, the audit
  detail and the 422
- [X] T038 [US4] Add the mode labels and their hints to the catalogues; extend
  `frontend/tests/unit/appearance-page.test.tsx` and the e2e layout case for the 4:1 wordmark at
  360/1280

## Phase 7: User Story 5 — caching, favicon, PDF and email (P2)

**Goal**: a changed logo shows immediately; the tab, the PDF and the mail carry it.
**Independent test**: replace the logo and watch the address change; open a PDF and an email.

- [X] T039 [P] [US5] Extend `backend/tests/test_branding_api.py`: `ETag`, immutable for the current
  `v`, `no-cache` and current bytes for an old `v`, `304` for the branding document, favicon 404
  for a wide logo
- [X] T040 [P] [US5] Extend `backend/tests/test_pdf_declarative_layout.py` and
  `backend/tests/test_mail_send.py` for the uploaded logo (PDF image present; mail `img` points at
  the absolute hashed address)
- [X] T041 [US5] Add `logo=` to `pdf.render` in `backend/app/reports/pdf.py`, carry it through
  `render_layout`'s `Layout` in `backend/app/reports/pdf_layout.py`, and read it in `_logo()` with
  `RLImage(BytesIO(...))` while keeping the `LOGO_URL` file fallback
- [X] T042 [US5] Pass `branding.pdf_logo(db)` from `backend/app/api/reports.py`,
  `backend/app/api/shared.py`, `backend/app/api/widgets.py` and `backend/app/mail/sends.py`
- [X] T043 [US5] Pass `branding.mail_logo(db, base)` from `backend/app/mail/sends.py`,
  `backend/app/mail/settings.py` and `backend/app/cli.py` (the test mail)
- [X] T044 [US5] Generate the favicon renditions in `backend/app/services/branding.py` and apply
  them in `frontend/src/config/BrandingContext.tsx`; keep `/favicon.svg` when absent
- [X] T045 [US5] Extend `frontend/tests/unit/appearance-page.test.tsx` /
  `frontend/tests/unit/branding-logo.test.tsx` for the favicon element and the hashed address

## Phase 8: User Story 6 — existing installations keep working (P3)

**Goal**: `LOGO_URL` unchanged, precedence documented.
**Independent test**: with only `LOGO_URL` set, every surface behaves as before; the card says
«definido por el servidor».

- [X] T046 [P] [US6] Extend `backend/tests/test_branding_api.py`: `source: "url"`, the served
  document marks it, upload wins, remove returns to it, `default` returns the built-in tile
- [X] T047 [US6] Implement the `source: "url"`/`default` branches and the card's «definido por el
  servidor» state in `backend/app/services/branding.py` and
  `frontend/src/pages/admin/Appearance.tsx`
- [X] T048 [US6] Update `.env.example` under `LOGO_URL`: the app setting wins, the variable is the
  fallback; note the precedence

## Phase 9: Polish & cross-cutting concerns

- [X] T049 [P] Write the help topic `backend/app/guide/es/logo-de-la-empresa.md` and
  `backend/app/guide/en/logo-de-la-empresa.md` (the six headings of 023) and add its entry to
  `backend/app/guide/index.yaml` (section `administracion`, route `/admin/apariencia`, role
  superuser, related to `apariencia` and `temas`), updating the topic count in
  `backend/tests/test_guide.py`
- [X] T050 [P] Update `docs/INSTALL.md` and `docs/es/INSTALL.md` (same headings): how to set the
  logo in the app, the limits, and the precedence over `LOGO_URL`
- [X] T051 [P] Add the CHANGELOG entry under `## [Unreleased]` → `### Added`
- [ ] T052 Run the accessibility/layout sweep (axe) at 360/1280 in both themes; fix the `alt` and
  the 40 px box if it reports anything
- [X] T053 Run `ruff`, `pytest` (backend, when the database is reachable) and `npm test` /
  `npm run build` (frontend), and update `specs/066-installation-logo` if a decision changed

## Dependencies & execution order

- T001–T004 can run in parallel; T005–T014 form the foundation and block every story.
- US1 (T015–T026) is the MVP and must land first: it creates the service, card, context and the
  surfaces the later stories extend.
- US2 (T027–T030) depends on the card and the service (US1) but no later story.
- US3 (T031–T034) and US4 (T035–T038) depend on US1; they touch different files and may run in
  parallel with each other.
- US5 (T039–T045) depends on the service (US1) and touches the PDF/mail/favicon paths; US6
  (T046–T048) depends on the resolution in T011/T012.
- T049–T053 come last; the guide's label guard needs the final catalogue strings.

## Parallel examples

```text
# Foundation, two writers:
Task: "T005–T007 models in backend/app/models.py"
Task: "T008 migration 0062 in backend/alembic/versions/"

# US3 and US4 at the same time (different files):
Task: "T032 dark variant and chip in frontend/src/components/Logo.tsx"
Task: "T035–T036 text-mode control in frontend/src/pages/admin/Appearance.tsx and surfaces"

# Surface sweep and renderer work:
Task: "T041 PDF logo= in backend/app/reports/"
Task: "T042–T043 callers in api/reports.py, shared.py, widgets.py, mail/"
```

## Implementation strategy

1. Foundation (T001–T014) — the tables, the service and the public/admin reads with the default and
   `LOGO_URL` cases.
2. MVP (US1) — upload, remove, card, context, the seven surfaces; validate and demo.
3. US2 + US3 + US4 — validation messages, dark variant, text mode.
4. US5 + US6 — caching/favicon/PDF/mail, then the compatibility guarantees and docs.
5. Polish — help, install docs, changelog, guards.
