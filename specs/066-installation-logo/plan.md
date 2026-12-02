# Implementation Plan: One logo per installation, set from the app

**Branch**: `main` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/066-installation-logo/spec.md`

## Summary

Move the installation's logo from an environment variable read once at start-up to an installation
setting the super user manages in **Administración → Apariencia**: upload a PNG/WebP/JPEG/SVG (512
KB, rasters ≥ 128 × 128), preview it on light and dark, optionally upload a dark version, choose
what text travels beside it, and remove it to return to the built-in tile. The bytes live in the
product's own database next to the theme data of 047 (`branding_logo`, `branding_logo_asset`,
`appearance_settings.logo_text_mode`); a public, cacheable `GET /api/branding` publishes the
addresses (with a content hash) and `GET /api/branding/logo` serves the rendition. The same
resolution feeds the sidebar, phone top bar, sign-in, shared dashboard header/footer, PDF header,
emails and the favicon. Precedence is uploaded → `LOGO_URL` → built-in tile, and the product/AGPL
attribution of 003 is untouched.

## Technical Context

**Language/Version**: Python 3.12 (backend), TypeScript 5 / React 19 (frontend), PostgreSQL 16.

**Primary Dependencies**: existing only, plus **Pillow** declared explicitly (it already arrives as
ReportLab's dependency; `uv.lock` pins 12.3.0) — it is the re-encoder/resizer for rasters and the
favicon generator. The SVG allow-list and sanitiser are feature 044's
(`app.projects.assets.sniff` / `sanitise_svg`), reused, not copied. No new frontend dependency.

**Storage**: two new tables in the BI database (`branding_logo`, `branding_logo_asset`) and one new
column (`appearance_settings.logo_text_mode`), migration `0062_installation_logo`. No new host
folder, no new volume.

**Testing**: `pytest` (backend, real `app_test_*` schema) for the validation matrix, the API,
precedence, caching, PDF bytes, the mail message and the migration; `vitest` + Testing Library for
the card, the `Logo` component's theme/size choice, the favicon update and the precedence in the
context; Playwright for the surface sweep and the axe checks in the existing appearance/layout
specs.

**Target Platform**: the self-hosted installation (browser + PDF + email), backend in the product
container.

**Project Type**: full-stack product feature (database + API + admin UI + chrome components + PDF +
mailer + docs/help).

**Performance Goals**: the branding document is one small cached response; the logo is an immutable
asset served from the database (a few hundred KB); no measurable cost on page load, and no fetch of
the logo in the PDF beyond the bytes the caller already has.

**Constraints**: no colour literals and no user-visible literals in components (022/006 guards);
mobile-first at 360 px (constitution I); the PDF stays offline and deterministic (bytes, not URLs);
the audit constraint only ever grows; `/api/config`'s exact body is pinned by tests, so branding is
a separate document; the AGPL footer notice is not removed anywhere.

**Scale/Scope**: 1 singleton setting, 2 slots, up to 5 renditions per raster logo, 1 admin card, 5
screens, 2 renderers (PDF, mail), 1 public document + 2 asset routes + 4 admin routes, 2 help
topics' worth of text (one new topic in two languages), 2 install docs, 1 changelog entry.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Status |
|---|---|---|
| I. Mobile-first | The card, the preview and the logo boxes are built at 360 px first; the 40 px box uses `object-contain` and never overflows; 1280 px is the enhancement | PASS |
| II. Backend as ETL | Presentation-only: no origin read, no new query path; the settings are read from the product database | PASS |
| III. Source of truth external | Nothing touches an origin database; only uploaded files are stored | PASS |
| IV. Separated concerns | Bytes, validation and resolution live in `backend/app/services/branding.py`; routes in `backend/app/api/branding.py`; UI under `frontend/src/...`; no cross-folder SQL | PASS |
| V. Fixed technology stack | No stack component added; Pillow is a supporting library already in the image (declared with its reason); React/Tailwind/FastAPI unchanged | PASS |
| VI. Data tuning | No report data involved | PASS |
| VII. One product, many installations | The logo is installation configuration, never a fork, a project file or a customer folder; the repository still holds no customer logo | PASS |
| VIII. AI optional and private | No AI surface involved | PASS |
| IX. Spec-driven reporting | The logo is not a project artifact and authors do not ship it; it does not change the authoring contract | PASS |
| Constraints | Every user-visible text in ES/EN (FR-017); API JSON only; PDF still ReportLab; attribution of 003 preserved (FR-010) | PASS |
| License / attribution | The product name and the AGPL source link stay in the footer of every page, including the shared dashboard, which gains the notice it was missing | PASS |

No violation; no constitution amendment (see research R12).

## Project Structure

### Documentation (this feature)

```text
specs/066-installation-logo/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/branding-api.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── alembic/versions/0062_installation_logo.py
├── app/
│   ├── models.py                     # BrandingLogo, BrandingLogoAsset, AUDIT_KINDS, column
│   ├── services/branding.py          # validate, re-encode, store, resolve, serve, mail/pdf
│   ├── api/branding.py               # /api/branding*, /api/admin/branding*
│   ├── api/appearance.py             # text-mode reuse / admin body
│   ├── api/health.py                 # unchanged /api/config (only LOGO_URL as today)
│   ├── main.py                       # include the router
│   ├── reports/pdf.py                # render(..., logo=bytes)
│   ├── reports/pdf_layout.py         # Layout.logo, _logo()
│   ├── api/reports.py, shared.py, widgets.py, mail/sends.py, mail/settings.py, cli.py
│   ├── i18n/es.py, i18n/en.py        # messages
│   └── guide/index.yaml, guide/{es,en}/logo-de-la-empresa.md
└── tests/
    ├── test_branding.py              # no-DB: validation matrix, encoding, payload
    ├── test_branding_api.py          # DB: routes, precedence, cache, audit
    ├── test_migrations.py            # table census
    └── test_pdf_declarative_layout.py / test_mail_send.py additions

frontend/
├── src/
│   ├── api/types.ts                  # Branding types
│   ├── config/BrandingContext.tsx    # read /api/branding, favicon, merged context
│   ├── components/Logo.tsx           # upload/url/default, dark variant, chip, alt
│   ├── components/AppShell.tsx       # sidebar header (40 px box, text mode) + top bar
│   ├── pages/SignIn.tsx              # header
│   ├── pages/SharedDashboard.tsx     # header brand + footer (logo + SourceFooter)
│   ├── pages/admin/Appearance.tsx    # «Logo de la empresa» card
│   ├── pages/ChangePassword.tsx      # uses the same Logo (text mode)
│   └── i18n/es.ts, i18n/en.ts
└── tests/
    ├── unit/branding-logo.test.tsx   # Logo choice, alt, text mode
    ├── unit/appearance-page.test.tsx # card actions (existing file extended)
    └── e2e/appearance.spec.ts        # surface sweep + rejection messages (extended)

docs/
├── INSTALL.md, es/INSTALL.md         # how to set it, precedence
└── (root) .env.example               # LOGO_URL loses, app setting wins
CHANGELOG.md                          # Unreleased
```

**Structure Decision**: the repository's existing split (backend API/service + frontend screens) is
kept; the novelty is one service module that owns every answer about the installation logo, so the
API, the PDF and the mailer cannot diverge.

## Complexity Tracking

No constitution violations; no complexity exceptions.
