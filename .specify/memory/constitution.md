<!--
Sync Impact Report (amendment 2026-12-07, feature 077)
- Version change: 3.3.1 → 3.4.0 (MINOR: Principle VIII materially expanded to authorize a bounded,
  read-only result-analysis surface; no principle was removed or redefined incompatibly.)
- Modified principles:
  - VIII. AI Is Optional and Private: AI inside the product may also perform read-only interpretation
    of a dashboard result the reader has already fetched — one pass that explains the visible
    aggregates and metadata of an approved report, with no tools, no writes, no dashboard re-query
    and no access to hidden rows, other reports or credentials.
- Added constraints: result analysis is limited to the already-fetched visible result and remains
  optional, private, text-only and product-grounded.
- Removed constraints: none.
- Trigger: owner approval for feature 077 on 2026-12-07.
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-11-07, feature 060)
- Version change: 3.3.0 → 3.3.1 (PATCH: one bullet of principle II made complete. No principle added,
  removed or redefined.)
- Modified principles:
  - II. Backend as ETL, Direct Reads by Exception: the bullet that already says origin reads are
    read-only and must not harm the origin now also says how: BizView never holds an origin
    connection slot it does not need. One session per origin at a time, reused across the datasets of
    a run, closed when the run ends, bounded to a short connect timeout and short idle timeouts, named
    after the integration it serves, and never more simultaneous sessions on one source than that
    source declares. A source that refuses the connection because it has no free slot is a pause, not
    a failure.
- Added constraints: none.
- Removed constraints: none.
- Trigger: owner brief of 2026-11-07 (feature 060) — a production hourly run of `ventas-medicalvet`
  failed with SQLSTATE 53300 ("too many clients") because the ERP that owns the origin had taken
  every slot, and the product reported it as a defect of its own.
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-11-04, feature 054)
- Version change: 3.2.3 → 3.3.0 (MINOR: principle V materially expanded — no principle removed or
  redefined incompatibly, so not MAJOR. 054's brief assumed "no constitution change"; the amendment
  is what makes that false assumption true.)
- Modified principles:
  - V. Fixed Technology Stack, **Auth**: Google sign-in stops being bounded as invite-only. The
    bound added by the 2.1.0 amendment ("it never creates or promotes a user") is replaced by two
    installation-owned, audited decisions — opt-in automatic sign-up for accounts on the allowed
    domains (never superuser, no password), and an ordered rule list that may decide role and
    dashboard access, never for superusers and never for existing accounts unless the installation
    asks for it. Everything else the 027 amendment established still holds: off by default, the
    installation's own OAuth client, opt-in per attempt, the `internet` profile's second factor, and
    password sign-in unchanged.
- Added constraints:
  - the allowed-domain list is configuration of the installation and is audited on every change;
  - a provisioned account is `auth_provider=google` with no password hash, and gains password
    sign-in only through an administrator's reset.
- Removed constraints:
  - the invite-only clause of principle V, superseded by the opt-in automatic sign-up above.
- Trigger: owner brief of 2026-11-04 (feature 054) — sign-in with Google must be able to bring a
  customer's Workspace in without an admin creating every person by hand.
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-11-03, feature 052 convergence)
- Version change: 3.2.2 → 3.2.3 (PATCH: the name of one AI surface inside a principle's list. No
  principle added, removed or redefined.)
- Modified principles:
  - VIII. AI Is Optional and Private: the second read-only surface is now **AI-assisted structure
    generation** — internal, non-interactive, metadata only — instead of the structure chat that
    052's first pass added and the owner replaced after reading it on production. The chat was a
    conversation about a structure; the generator is one pass that produces the pack, verified
    against the scan. Neither authors a project: the pack is still what a person hands to the
    external AI.
- Added constraints: none.
- Removed constraints: none.
- Trigger: owner review of feature 052 on production, 2026-11-03 ("no chat; one button, the simpler
  the better").
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-11-03, feature 052)
- Version change: 3.2.1 → 3.2.2 (PATCH: one clause made complete and one sentence added to a
  principle's list of surfaces. No principle added, removed or redefined.)
- Modified principles:
  - VIII. AI Is Optional and Private: the read-only surfaces are named together — the help agent
    and the **structure chat** of a data source — so the list a reader takes as exhaustive stays
    true. The chat has fewer capabilities than the help agent it joins: it answers from the
    structure pack, has no tools, writes no file, runs no command and never sees a row.
  - VIII's structure-pack clause keeps its meaning and gains the product side it already allowed:
    the pack is produced by one generator the CLI and the product share, and the chat is what the
    product does with it — describe, never read.
- Added constraints: none.
- Removed constraints: none.
- Trigger: owner request 2026-11-03 (`pendind_specs/052-source-structure-chat-spec.md`, feature 052).
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-11-01, feature 049)
- Version change: 3.2.0 → 3.2.1 (PATCH: the numbers in one Constraint bullet, and one clause made
  true. No principle added, removed or redefined.)
- Modified constraints:
  - **Import**: the single budget becomes **two allowances** counted apart — artifacts (the
    project's own files: 400 files, 2 MB each, 20 MB in total) and assets (`assets/**`: 2 000 files,
    300 KB each, 25 MB in total), both editable by a super user. One budget for both made a project
    that ships a logo set impossible to import — the reported failure — because the images spent the
    room the specs needed. A refusal must name the allowance that was exceeded, never a combined
    figure.
  - The same bullet's opening sentence — "a project enters the product only through import" — was
    aspirational while the app still offered a "Nuevo proyecto" button. That button, its form and
    its endpoint are gone: import is now the only path, and the route answers 410.
  - Files that belong to no allowance (an authoring pack zipped by mistake) are listed and skipped;
    executable content anywhere still refuses the import.
- Unchanged: every principle, and every other constraint.
-->
<!--
Sync Impact Report (amendment 2026-11-01, feature 048)
- Version change: 3.1.0 → 3.2.0 (MINOR: II materially strengthened — the exception it already
  granted is now a declared, scoped, proven and observable contract. No principle removed or
  redefined incompatibly, so not MAJOR. The 048 brief calls this "2.1.0" because it was written
  against a copy of this file from before 046's amendment; renumbering downwards would contradict
  the history below, exactly as recorded for 046.)
- Modified principles:
  - II. Backend as ETL, Direct Reads by Exception: the direct-read exception stops being an
    installation-wide switch. A source the super user declares **BI-ready** is an optimized model
    *by declaration*: it names the schemas and objects reports may read, the query timeout, the
    result cache, the row cap, the concurrency and the timezone in which its dates are read; the
    credential must be proven read-only at declaration and daily; anything outside the declaration
    is refused by the validator and again by the engine. The environment variables
    (`DIRECT_REPORTS_BI`, `DIRECT_BI_ROLE`, `DIRECT_REPORT_CONCURRENCY`, `DIRECT_REPORT_WARN_ROWS`)
    become the installation defaults a source overrides, not the whole truth.
- Added constraints:
  - A BI-ready declaration MUST NOT widen itself: the deny-list (reserved schemas, `app_test_*`,
    `preview_*`, product tables) is never overridable by declaration, and an empty scope means
    "nothing", never "everything".
  - A read-only credential MUST be proven empirically (a write refused inside a rolled-back
    transaction) at declaration and once a day; reading grants is not proof.
  - Direct reads MUST leave a record (`direct_read_log`) of the report, source, duration, rows,
    outcome and whether a cached or snapshotted answer was served: the declaration is only
    trustworthy while it is observable.
- Removed constraints: none.
- Deprecated feature specs: none.
- Trigger: owner request 2026-10-31 (`pendind_specs/048-bi-ready-sources-spec.md`, feature 048).
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-10-31, release 0.2.0)
- Version change: 3.0.0 → 3.1.0 (MINOR: IV and VIII materially expanded, the preamble and the
  constraints completed; no principle removed or redefined incompatibly, so not MAJOR). The
  0.2.0 release brief calls this "constitution 2.0.0" because it was written against a copy of
  this file from before 043's own amendment; the substance it asks for is what is applied here,
  and renumbering a MAJOR amendment downwards would contradict the history recorded below.
- Modified principles:
  - Preamble: states what the product is after 043/045 — it ingests, transforms, serves, and
    takes projects authored outside it through validation and import.
  - IV. Separated Concerns by Folder: `custom_queries/` marked superseded by project folders;
    `cli/bizview_cli/workspace_template/` named as the source of the authoring pack (shipped as
    package data, not as an `examples/` folder in this repository); `backend/app/assistant/`
    absent (removed by 045).
  - VIII. AI Is Optional and Private: adds the structure-pack boundary — what an external AI
    may receive is structure, counts and shapes, never credentials, hosts or row values.
- Added constraints:
  - The validator schemas in `cli/` are the single source of the contract, read by the CLI, the
    backend and the authoring pack; a change to them changes one place and its copies are checks.
  - Import limits: file types, per-file and per-project sizes, image types and sizes, and the
    content checks (byte sniffing, SVG sanitisation) that make a project safe to import.
- Removed constraints: none.
- Deprecated feature specs (whose purpose was the in-app authoring agent): 014, 015 is NOT one
  (it is dashboard auto-refresh and TV mode) — the removed set is 014, 017, 021, 024, 028, 035,
  036, 039, 040, now under `specs/_deprecated/`.
- Trigger: owner request 2026-10-31 (feature 046, release 0.2.0).
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-10-29)
- Version change: 2.1.0 → 3.0.0 (MAJOR: principle IX is redefined incompatibly — the in-app
  authoring agent is removed from the product). Feature 043 names this amendment "2.0.0"; that
  number was written against an older copy of this file — the intent (MAJOR, IX redefined) is
  what governs, and from 2.1.0 a MAJOR bump is 3.0.0.
- Modified principles:
  - VIII. AI Is Optional and Private: adds "Bizview does not author artifacts with AI. AI inside
    the product is limited to read-only help and to connectors that consume approved reports."
  - IX. Spec-Driven Reporting → redefined: projects are authored OUTSIDE Bizview — by people or
    by any AI — against the published contract (schemas, preset, rules, structure packs) and
    enter only through validation and import. The in-app agent and its Spec Kit commands are
    removed. For imported projects only `spec.md` (kind + Status: Approved) is mandatory;
    `plan.md`/`tasks.md` and the other artifacts are optional.
  - IV. Separated Concerns by Folder: `cli/` gains offline request checking (`check-request`);
    the workspace template now carries the full authoring skeleton (PROMPT.md, REQUEST.md,
    schemas, rules, the golden example project `examples/ventas-basico/`).
  - V. Fixed Technology Stack, AI: no component added or removed; the `anthropic` /
    OpenAI-compatible client remains for the read-only help agent only; provider tool-calling
    code is removed; `AI_PROVIDER` defaults to `none`.
- Deprecated feature specs (purpose was the in-app authoring agent): 014, 015, 017, 021, 024,
  028, 029, 035, 036, 039, 040. Feature 003's provider layer survives only for help (033);
  the Claude connector (016) stays optional on the roadmap.
- Trigger: owner request 2026-10-29 (feature 043, specs/043-bizview-refactor-external-authoring/
  spec.md): "the in-app agent never worked; better to use a powerful AI dedicated to this,
  externally."
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-10-18)
- Version change: 2.0.1 → 2.1.0 (MINOR: principle V materially expanded — no principle removed or
  redefined incompatibly, so not MAJOR)
- Modified principles:
  - V. Fixed Technology Stack, **Auth**: adds an optional federated identity provider (Google
    sign-in, feature 027) as an *additional* identity for existing users. Bounded by four rules in
    the principle itself: off by default, per-installation OAuth client, invite-only (never creates
    or promotes a user), and the `internet` profile's second factor still applies. Password sign-in
    must remain available exactly where it is today.
- Added constraints: none.
- Removed constraints: none.
- Why not a new stack component: the flow uses `httpx` (already listed) against Google's token
  endpoint in the authorization-code flow for a confidential client, so no JWT library and no new
  dependency is introduced (feature 027, specs/027-google-sign-in/spec.md, Assumptions).
- Trigger: owner request 2026-10-18 ("it is possible login with google?").
- Templates: not modified.
-->
<!--
Sync Impact Report (amendment 2026-10-09)
- Version change: 2.0.0 → 2.0.1 (PATCH: wording) — principle V: "report aggregation and rollups
  stay in PostgreSQL SQL" (whole-mode Polars transforms may aggregate inside an integration;
  feature 005 amendment, clarification C9/S10).
-->
<!--
Sync Impact Report (amendment 2026-10-08)
- Version change: 1.7.0 → 2.0.0 (MAJOR: principle II redefined; principles IV, V, IX expanded)
- Modified principles:
  - II. Backend as ETL, Not Just API → "Backend as ETL, Direct Reads by Exception": a report spec
    MAY read live from a PostgreSQL source or an existing BI table when the data is already shaped
    by another process (feature 019), read-only, time-limited, cached, engine-generated SQL only.
  - IV. Separated Concerns by Folder: customer projects live in the installation's `projects/`
    folder (one folder per project, Spec Kit layout), never in the repository (feature 020).
  - V. Fixed Technology Stack, Worker: transformations run in Polars (Rust engine) as a declarative
    transform stage between extraction and load (amendment of feature 005); COPY stays the
    extraction and load path for PostgreSQL.
  - IX. Spec-Driven Reporting: work is organised in projects with numbered specs; the in-app agent
    acts only through Spec Kit commands and answers only about BizView, BI reports, integrations,
    ETL and sources (features 020, 021, 023).
- Added constraints: direct reads (read-only session, statement timeout, row cap, product tables
  never readable); every user-visible text in Spanish and English (feature 022).
- Templates: not modified.
- Trigger: owner request 2026-10-08 (prompt.md).
-->
<!--
Previous report (1.7.0, amendment 2026-10-01)
- Version change: 1.6.1 → 1.7.0 (MINOR: stack component description changed, one listed
  component removed)
- Modified principles:
  - V. Fixed Technology Stack, Worker: PostgreSQL sources stream the validated query result with
    COPY (text format) from a read-only session into typed staging tables; Polars is kept only to
    batch REST/SOAP records into the same staging COPY. ConnectorX removed: never installed, and
    it cannot open the read-only transaction that principle III requires.
- Added/removed sections: none.
- Trigger: feature 008 (specs/008-fast-pg-extraction/research.md R1, R9).
- Templates: not modified.

Previous report (1.6.1, amendment 2026-09-29, sixth)
- Version change: 1.6.0 → 1.6.1 (PATCH: wording) — the workspace template ships inside the CLI
  package (`cli/bizview_cli/workspace_template/`) instead of a root `workspace-template/` folder,
  so `bizview init` works from an installed CLI.

Previous report (1.6.0, amendment 2026-09-29, fifth)
- Version change: 1.5.0 → 1.6.0 (MINOR: principle added, folders and constraints adjusted)
- Added principle: IX. Spec-Driven Reporting ("Vibe Reporting") — no spec, no run.
- Modified principles:
  - IV. Separated Concerns by Folder: adds `cli/` and `workspace-template/`; customer origin
    queries live in customer workspaces (`integrations/*/queries/`), superseding `custom_queries/`.
  - V. Fixed Technology Stack: adds sqlglot, jsonschema, and GitHub Spec Kit presets/extensions as
    the authoring toolchain.
- Modified constraints: Alembic owns the product schema; integration dataset schemas
  (`ds_<integration>`) are generated by the engine from validated contracts.
- Feature 001 superseded by feature 005.
- Trigger: user decision (specs/005-vibe-reporting).

Previous report (1.5.0, amendment 2026-09-29, fourth)
- Version change: 1.4.0 → 1.5.0 (MINOR: principle clarified, stack components and constraints added)
- Modified principles:
  - III. Source of Truth Is External: origin connections are defined in the product's encrypted
    data-source catalogue (managed by the super user), never in an origin URL setting.
  - V. Fixed Technology Stack: adds cryptography (AES-GCM), zeep, pyotp, segno. SQL Server support
    (mssql-python) is deferred to a later version.
- Added constraints: credentials encrypted at rest and write-only; internet-facing installations
  run the `internet` security profile.
- Trigger: feature 004 (specs/004-data-sources-security/research.md).

Previous report (1.4.0, amendment 2026-09-29, third)
- Version change: 1.3.1 → 1.4.0 (MINOR: principles added, stack components added)
- Added principles:
  - VII. One Product, Many Installations
  - VIII. AI Is Optional and Private
- Modified principles:
  - V. Fixed Technology Stack: AI providers (official `anthropic` SDK; OpenAI-compatible endpoints
    over httpx), distribution as versioned images on GHCR, checks and releases on GitHub Actions.
- Added section: License (AGPL-3.0-or-later).
- Trigger: feature 003 (specs/003-distribution-ai/research.md).
- Templates: not modified.

Previous report (1.3.1, amendment 2026-09-29, second)
- Version change: 1.3.0 → 1.3.1 (PATCH: clarification)
- V. Fixed Technology Stack: databases are always external (BI database for the product, a separate
  external test database for the suites); no database container in Docker Compose.
- Trigger: user decision in feature 002.

Previous report (1.3.0, amendment 2026-09-29)
- Version change: 1.2.0 → 1.3.0 (MINOR: stack component replaced, folder added)
- Modified principles:
  - IV. Separated Concerns by Folder: adds `deploy/` (edge proxy, compose overrides, branding);
    PDF report code lives in `backend/app/reports/`.
  - V. Fixed Technology Stack: Caddy replaces nginx as the single edge (serves the built app,
    proxies `/api`, automatic HTTPS). Containers: caddy, backend, worker; PostgreSQL may be an
    external database provided by the deployment (the BI database).
- Trigger: user request in feature 002 (specs/002-auth-admin-home/research.md R1, R2).
- Templates: not modified. Feature 001 plan references to nginx are superseded.

Previous report (1.2.0, amendment 2026-09-28, second)
- Version change: 1.1.0 → 1.2.0 (MINOR: stack component added)
- Modified principles:
  - V. Fixed Technology Stack: Worker adds Polars (with ConnectorX) for extraction and
    transformation; aggregation stays in PostgreSQL SQL.
- Trigger: user request for fast extraction (specs/001-sales-dashboard/research.md R14).
- Templates: not modified.

Previous report (1.1.0):
- Version change: 1.0.0 → 1.1.0 (MINOR: deferred stack decisions filled in; guidance expanded)
- Modified principles:
  - V. Fixed Technology Stack: Worker scheduler = APScheduler; Auth = email + password with
    server-side sessions (Argon2id); frontend container = nginx serving the build and proxying
    /api; "supporting library" defined (listed in the plan, no amendment needed).
- Modified constraints:
  - "All API responses MUST be JSON" now explicitly excepts PDF export downloads, which the PDF
    constraint already required.
- Resolved TODOs: TODO(AUTH), TODO(WORKER_SCHEDULER) (decided in
  specs/001-sales-dashboard/research.md R1, R2).
- Trigger: /speckit-analyze findings C1, C2 for feature 001-sales-dashboard.
- Templates: not modified.

Previous report (1.0.0):
- Version change: (template, unversioned) → 1.0.0
- Initial ratification from constitution.md (repository root), "Sales Dashboard for Customers".
- Principles defined:
  - I. Mobile-First, Always (from §2.1)
  - II. Backend as ETL, Not Just API (from §2.2)
  - III. Source of Truth Is External (from §2.3)
  - IV. Separated Concerns by Folder (from §2.4)
  - V. Fixed Technology Stack (from §2.5)
  - VI. Data Tuning Over Raw Storage (from §2.6)
- Added sections: Purpose (preamble), Constraints (from §3), Success Criteria & Quality Gates
  (from §4), Governance.
- Removed sections: none.
- Clarifications applied (no change in intent):
  - ReportLab listed under Backend: the source listed it under Frontend while marking it
    "backend-side PDF generation", and §3 requires PDFs to be generated by the backend.
  - "should"-style wording restated as MUST/MUST NOT where the source was already absolute.
- Deferred items:
  - TODO(AUTH): authentication/authorization mechanism deferred to the plan phase (source §2.5).
  - TODO(WORKER_SCHEDULER): APScheduler vs Celery deferred to the plan phase (source §2.5).
- Templates: not modified (plan/spec/tasks templates read the constitution at runtime).
-->

# Sales Dashboard for Customers Constitution

Bizview ingests raw data from existing sources, transforms it into optimized models and serves
mobile-first dashboards and PDFs through a FastAPI backend to a React frontend. Projects
(integrations and reports) are authored **outside** Bizview — by people or by any AI — against a
published contract, and enter only through validation and import: the product describes sources,
validates, imports, runs and shares, and never authors.

## Core Principles

### I. Mobile-First, Always

- Every UI decision MUST start from the mobile viewport. Desktop is a progressive enhancement,
  never the design target.
- Tailwind CSS MUST be the styling system. No custom CSS frameworks.
- Touch targets, typography, and spacing MUST be tuned for phone screens first.
- Charts and tables MUST remain readable at 375px width.

Rationale: customers read their sales on phones; a layout designed for desktop and shrunk later
fails exactly where the product is used.

### II. Backend as ETL, Direct Reads by Exception

- By default the FastAPI backend MUST NOT query the origin database on every request: origin data
  MUST be transformed by a dedicated worker into optimized models stored in PostgreSQL, and the
  API MUST serve pre-computed, denormalized data tuned for fast response.
- Exception — direct reports over a BI-ready source: a source whose data is already shaped and
  maintained by another process (a warehouse, a reporting schema, a replica with views) MAY be
  declared **BI-ready** by the super user, and from then on it is an optimized model *by
  declaration*. The declaration MUST name the schemas and objects reports may reach, the query
  timeout, the result cache lifetime, the row cap, the concurrency and the timezone in which its
  dates are read; it MUST prove the credential read-only when it is saved and once a day; and it
  MUST be visible on the source page together with the last day's activity. Anything outside the
  declaration is refused by the validator **and** again by the engine, whichever door the request
  came through. An empty scope means nothing, never everything, and the deny-list (reserved
  schemas, ephemeral schemas, product tables) is never overridable by declaration.
- Direct reads MUST use only engine-generated aggregate SQL over the objects the declaration
  allows, in a read-only session with the declared statement timeout, row cap and result cache.
- The installation-wide direct-read variables (`DIRECT_REPORTS_BI`, `DIRECT_BI_ROLE`,
  `DIRECT_REPORT_CONCURRENCY`, `DIRECT_REPORT_WARN_ROWS`) are the defaults a source without a
  declaration inherits, not the whole truth: one warehouse needs 5 s and another 120 s.
- "Fast response" means the API answers typical queries on the optimized models in under 200ms;
  direct reports answer from cache or a snapshot in under 200ms and cold within the declared
  timeout.

Rationale: the origin schema is usually not shaped for mobile reads, so heavy work is done ahead of
time; when another process already did that work, copying it again adds delay and failure points
without value.

### III. Source of Truth Is External

- The origin database already exists and is owned by another system. The dashboard MUST NOT
  modify it, migrate it, or assume ownership of it.
- The dashboard owns its own PostgreSQL schema with transformed models.
- Custom queries against the origin MUST be isolated in a dedicated module.
- Origin connections MUST be defined in the product's data-source catalogue (PostgreSQL, SOAP,
  REST in this version), managed by the super user, with credentials encrypted — never in a
  connection-string setting.
- A connection slot at the origin is a shared resource the product does not own: BizView MUST NOT
  hold one it does not need and MUST NOT take more than the source declares. One origin session at a
  time per run, reused across the datasets of that run, closed when it ends, bounded to a short
  connect timeout and short idle timeouts, named after the integration it serves, and never more
  simultaneous sessions on one source than its `max_connections` setting says — the same ceiling for
  runs, structure scans, `describe` and direct reads. An origin that refuses the connection because
  it has no free slot is a pause to wait out, never a defect of the product.

Rationale: another system depends on the origin database; the dashboard is a read-only consumer
and must not put it at risk.

### IV. Separated Concerns by Folder

- `backend/` — FastAPI application, models, ETL orchestration, API routes.
- `integration/` — Worker process that reads origin data and writes to the optimized models.
  Runs on its own schedule.
- `frontend/` — React mobile-first application.
- `custom_queries/` — **superseded** by project folders (feature 020): queries now live with the
  project that owns them, under `integrations/<id>/queries/`. The folder stays only for a legacy
  workspace that has not been migrated.
- `deploy/` — Edge proxy (Caddy) configuration and image, compose overrides, per-deployment
  branding assets. No application logic.
- Customer projects (one folder per project with its numbered Spec Kit specs and artifacts) live
  in the installation's `projects/` folder, never in this repository.
- `cli/` — `bizview-cli` (workspace init, validation, describe, offline request checking with
  `check-request`) and the artifact schemas shared with the backend.
- `cli/bizview_cli/workspace_template/` — the source of the authoring pack: it ships as package
  data of the CLI (Spec Kit preset, extension, agent rules, `PROMPT.md`, `REQUEST.md`) and
  `bizview init` writes it into a customer workspace. Customer workspaces live in the customer's
  private repository, never here; the golden example that the product renders on every test run
  is `backend/tests/fixtures/projects/coinmarketcap/`.

PDF report code belongs to the backend (`backend/app/reports/`), since reports are rendered from
the same services as the JSON API.

Code MUST live in the folder that owns its concern; cross-folder shortcuts (for example, origin
SQL embedded in `backend/`) are not allowed.

Rationale: a new developer must be able to find the origin query, the transformation, and the
API route quickly (see Success Criteria).

### V. Fixed Technology Stack

- **Backend:** Python 3.11+, FastAPI, Uvicorn, SQLAlchemy, Alembic, ReportLab (PDF generation).
- **Database:** PostgreSQL (dashboard-owned schema).
- **Worker:** Python 3.11+, APScheduler (single scheduler process; no message broker).
  PostgreSQL sources stream the validated query result with COPY (text format) from a read-only
  session straight into typed staging tables; REST/SOAP records are batched with Polars into the
  same staging COPY; an optional declarative transform stage runs in Polars (Rust engine) between
  extraction and load; report aggregation and rollups stay in PostgreSQL SQL.
- **Frontend:** React 19, Vite, Tailwind CSS, Recharts, Lucide React, html2canvas; the built app
  is served by **Caddy**, the single edge, which also proxies `/api` to the backend (single
  origin) and provides automatic HTTPS.
- **Container:** Docker Compose (caddy, backend, worker). PostgreSQL is always external: the BI
  database for the product and a separate external test database for the suites; no database
  container.
- **Auth:** email + password, Argon2id password hashes, server-side sessions stored in
  PostgreSQL and carried by an HttpOnly cookie. An installation MAY also enable sign-in with
  Google as an **additional** identity (features 027 and 054): it is off by default, configured per
  installation with that installation's own OAuth client, opt-in per attempt by the person signing
  in, and it never substitutes for the second factor that the `internet` profile requires of
  administrators. Password sign-in MUST remain available whenever it is today, so an installation
  can never be locked out through its identity provider. Two things bound what a Google identity may
  become, and both are decisions an installation makes in its own settings, audited per change:
  - **It is invite-only unless the installation says otherwise.** By default an unknown account is
    refused. A superuser MAY turn on automatic sign-up, and even then only for accounts on the
    domains the installation lists: such an account is created as `user` or `admin`, never
    superuser, has no password, and gains a password only when an administrator gives it one.
  - **An ordered rule list MAY decide the role and the dashboard access.** The first enabled rule
    that matches an account's domain or address wins; a rule never produces a superuser, never
    modifies one, and never touches an existing account's role unless the installation explicitly
    asks for that, in which case every resulting change is audited with the rule that caused it.

- **AI:** optional provider layer in the backend — Claude through the official `anthropic` SDK,
  or any OpenAI-compatible endpoint (including local models) over `httpx` — used only by the
  read-only help agent (completion only; no tool-calling); `AI_PROVIDER` defaults to `none`.
- **Security & sources:** `cryptography` (AES-256-GCM for secrets at rest), `pyotp` + `segno`
  (two-step sign-in), origin connectors `psycopg` (PostgreSQL), `zeep` (SOAP), `httpx` (REST).
- **Vibe reporting:** GitHub Spec Kit (presets + extensions) for authoring; `sqlglot`
  (read-only SQL enforcement), `jsonschema` (artifact validation).
- **Distribution:** versioned multi-arch images on GitHub Container Registry; checks and releases
  on GitHub Actions; customers install with `deploy/install.sh`.

Adding, replacing, or removing a stack component MUST go through a constitution amendment.
Supporting libraries (routing, hashing, drivers, test and dev tools) are not stack components;
each MUST be listed with its reason in the feature plan.

Rationale: a fixed stack keeps the project small and predictable for every contributor.

### VI. Data Tuning Over Raw Storage

- The origin data is assumed to be in a shape that is not optimal for mobile reads (many joins,
  wide rows, slow aggregates).
- The worker MUST pre-aggregate by day, week, month, and per-product as needed.
- Materialized views or summary tables are the preferred tuning mechanism.
- If the origin already provides aggregates, the worker MUST still reshape them into the
  dashboard's own models.

Rationale: the dashboard's models are the contract with the API; depending on the origin's shape
would couple the two systems.

### VII. One Product, Many Installations

- The repository MUST contain only the generic product: no customer names, logos, addresses, or
  credentials.
- Every customer difference MUST be configuration (installation settings, branding folder,
  source-query profile) — never a code fork or a per-customer code folder.
- Installations MUST run published, versioned images and upgrade by changing the version.

Rationale: one codebase serves every customer and every customer receives every fix.

### VIII. AI Is Optional and Private

- AI MUST be off by default and the product MUST work fully without it.
- Only aggregates and metadata composed by product code may be sent to an AI provider — never raw
  source records, credentials, or users' personal data. Each AI feature MUST document its inputs.
- Provider keys MUST never be returned by the API, shown in the interface, or logged.
- Customers MUST be able to choose a local model so no data leaves their infrastructure.
- Bizview does not author artifacts with AI. AI inside the product is limited to read-only help,
  to **AI-assisted structure generation** — one internal pass per data source that turns a scan of
  the source into the structure pack, with no tools, no file writes, no commands and no row values,
  verified by product code before it is saved — to connectors that consume approved reports, and to
  **read-only interpretation of a dashboard result the reader has already fetched** — one pass that
  explains the visible aggregates and metadata of an approved report, with no tools, no writes, no
  dashboard re-query and no access to hidden rows, other reports or credentials.
- A **structure pack** — what a customer hands to an external AI — contains structure, counts and
  shapes only: table and column names, types, cardinalities and value distributions. It MUST NOT
  contain credentials, hosts, connection strings or row values. The CLI and the product build it
  from one generator; the product never sends one anywhere but to the chat that explains it.

Rationale: customers trust the product with their business data; AI must add value without
becoming a data leak or a hard dependency.

### IX. Spec-Driven Reporting ("Vibe Reporting")

- Every integration (ETL) and every report MUST be defined by a spec (`spec.md` with its kind and
  `Status: Approved`) and declarative artifacts in a project folder; one integration spec may
  serve many report specs.
- Projects are authored OUTSIDE Bizview — by people or by any AI — against the published contract
  (the validator schemas, the Spec Kit preset and rules, and the source structure packs) and enter
  Bizview only through validation and import. Bizview itself describes sources, publishes the
  authoring skeleton, validates, imports, runs and shares; it does not author.
- The engine MUST refuse to load, run, or show anything whose spec is missing or changed after
  validation. "No spec, no run" is enforced on `spec.md`; for imported projects `plan.md`,
  `tasks.md` and the other Spec Kit artifacts are optional. There is no free-form AI entry point
  in the product.
- Customer logic is declarative (YAML + read-only SQL / request definitions); no customer code in
  the product.
- Work is organised in projects: each project is a folder with its own numbered specs (001, 002,
  …) covering sources, integrations, reports and distribution.

Rationale: specs make every number explainable and reviewable, and a published contract lets
customers build reports with whatever intelligence they prefer — a person or any AI — while
Bizview stays the runtime that validates, runs and shares: "vibe reporting".

## Constraints

- Origin database credentials are read-only. The dashboard MUST NEVER write to the origin.
- Credentials of any kind (origin passwords, tokens, keys, two-step secrets) MUST be encrypted at
  rest with a key held outside the database, and MUST be write-only: never returned, shown, or
  logged.
- Every installation MUST declare its security profile (`SECURITY_PROFILE`). `private` allows
  plain HTTP for the product and its sources; `internet` requires HTTPS/TLS for the product and
  every source connection, two-step sign-in for administrators, sign-in throttling, and step-up
  confirmation. Installations reachable from the internet MUST run `internet`.
- The validator schemas in `cli/bizview_cli/schemas/` and the SQL rules beside them are the
  single source of the authoring contract. The CLI, the backend and the authoring pack MUST read
  them from that one place; a duplicated copy is a defect, and `scripts/gates/03-dependencies.sh`
  and the CLI's own tests are what notice.
- A project enters the product only through import — there is no interface, route or command that
  creates an empty one — and import MUST apply limits before it writes anything, counted as two
  separate allowances so images never spend what the project's own files need: **artifacts**
  (`project.yaml`, `specs/`, `integrations/`, `reports/`, `themes/`, `distributions/`) at 400 files,
  2 MB per file and 20 MB in total, and **assets** (`assets/`) at 2 000 files, 300 KB per image and
  25 MB in total; both are settings an installation may raise, and a refusal MUST name the one that
  was exceeded. Also: the layout's file types only, byte-sniffed image types, sanitised SVG, no
  path that escapes the project folder, and no executable content anywhere. Files that belong to no
  allowance (an authoring pack zipped by mistake) are listed and skipped; a rejected import MUST
  leave nothing half-imported.
- The product schema MUST be versioned with Alembic. Integration dataset schemas
  (`ds_<integration>`) are created and altered only by the engine from validated contracts.
- A BI-ready source's declaration is the whole truth for what may be read from it, and it MUST NOT
  widen itself: the deny-list is never overridable, an empty scope means nothing, and the read-only
  credential is proven by a refused write inside a rolled-back transaction, at save and once a day.
- Every direct read MUST be recorded (`direct_read_log`: report, source, duration, rows, outcome,
  whether a cached or snapshotted answer was served). A declaration nobody can observe is not a
  contract.
- The worker MUST be idempotent: re-running it does not duplicate data.
- The worker MUST be safe to restart at any time without corrupting state.
- The frontend MUST NOT call the origin database directly, only the FastAPI API.
- All API responses MUST be JSON, except PDF export downloads (`application/pdf`). No HTML
  rendering from the API.
- PDF exports MUST be generated by the backend with ReportLab, not by the frontend.
- html2canvas MUST be used only for client-side chart snapshots, never as the primary PDF path.
- Mobile-first means the first pixel rendered is the phone layout.
- Every user-visible text (screens, server messages, PDFs, emails, agent replies) MUST exist in
  Spanish and English; authored workspace content is shown as written.

## Success Criteria & Quality Gates

A feature is not complete unless it keeps these targets met:

- A customer can open the dashboard on a phone and see their sales summary within 2 seconds on a
  4G connection.
- The API returns typical queries in under 200ms on the optimized models.
- The worker completes a full refresh of the optimized models in a bounded time window (target:
  under 5 minutes for the initial scope).
- A customer can export a PDF summary of their sales from the mobile UI.
- A new developer can find the origin query, the transformation logic, and the API route in
  under one minute each.

## License

The project is open source under **AGPL-3.0-or-later**. Every page MUST offer users a link to the
source code. The license does not grant use of the product name.

## Governance

- This constitution supersedes other project practices. Specs, plans, and tasks MUST be checked
  against it (the plan template's Constitution Check gate).
- Amendments are made by editing this file through `/speckit-constitution`, with a Sync Impact
  Report describing what changed and why.
- Versioning follows semantic versioning:
  - MAJOR: a principle or constraint is removed or redefined incompatibly.
  - MINOR: a principle or section is added or materially expanded.
  - PATCH: clarifications and wording fixes with no change in meaning.
- Any deviation from a principle MUST be justified in the plan's Complexity Tracking section, or
  the constitution amended first.
- Reviews MUST verify compliance with the Constraints and Quality Gates above.

**Version**: 3.4.0 | **Ratified**: 2026-09-28 | **Last Amended**: 2026-12-07
