# Quickstart — validating 066 installation logo

Prerequisites: the repository's `.env` (with `DATABASE_URL_BI`), `backend/.venv` and
`frontend/node_modules` as `docs/INSTALL.md` describes for development. The backend tests create
their own `app_test_*` schema.

## 1. Unit-level (no database)

```bash
cd backend
.venv/bin/python -m pytest tests/test_branding.py -q        # validation, renditions, payload
cd ../frontend
npm test -- tests/unit/branding-logo.test.tsx tests/unit/appearance-page.test.tsx
```

Expected: a raster is re-encoded to 64/256, an SVG with `<script>` is refused with `svg_refused`,
a 64 px raster with `raster_too_small`, and the card renders the preview and the three actions.

## 2. API and surfaces (database)

```bash
cd backend
.venv/bin/python -m pytest tests/test_branding_api.py tests/test_migrations.py -q
```

Covers: the five rejection cases; upload → `GET /api/branding`; the hash address changing after a
replacement; the old address revalidating; `LOGO_URL` precedence; 403 for non-super users;
`branding_logo_set` / `branding_logo_removed` audit rows; PDF bytes and the mail message containing
the logo address.

## 3. Manual walk (the acceptance list)

1. Sign in as the super user → **Administración → Apariencia**.
2. **Subir logo** with a PNG ≥ 128 px: the card shows it on light and dark; the sidebar (expanded
   and collapsed), the phone top bar, the sign-in page, a shared dashboard, a PDF and a sent email
   show it; the browser tab changes when the logo is ≤ 2:1.
3. **Subir versión para tema oscuro**, switch the theme: dark surfaces use it; remove it and the
   same file appears on a neutral chip.
4. Choose **solo logo**: no text beside a 4:1 wordmark at 360 px and 1280 px.
5. **Quitar**: the built-in «BI» tile returns; with `LOGO_URL` set it returns to that first.
6. Upload each rejection case (> 512 KB, `.txt`, SVG with `<script>`/external `href`, 64 px raster)
   and confirm the message and that the previous logo did not move.
7. Reload the page: the logo address still uses the hash; replace the file and confirm the address
   changed while the old one is not served stale.

## 4. Performance and accessibility

- The branding document is one small request, cached; the logo is served as an immutable asset.
- `alt` is the organisation name (or the product name when it is empty).
- Run the existing layout/e2e suite (360 and 1280 px) and the axe assertions; no violation may be
  introduced by the logo.

## References

- [contracts/branding-api.md](./contracts/branding-api.md)
- [data-model.md](./data-model.md)
- [docs/DESIGN-SYSTEM.md](../../docs/DESIGN-SYSTEM.md)
