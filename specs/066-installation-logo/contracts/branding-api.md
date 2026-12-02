# Contract — branding API (066)

All bodies are JSON; errors use the product's standard shape
`{"error": {"code", "message", "fields"}}`. Unsafe methods require `X-Requested-With: fetch`
(the CSRF middleware of 004).

## `GET /api/branding` — public, cacheable

Anonymous. `Cache-Control: public, max-age=60, must-revalidate`, `ETag` from the brand state,
`304` when `If-None-Match` matches.

```json
{
  "product_name": "Bizview",
  "organization_name": "MedicalVet",
  "text_mode": "organization",
  "logo": {
    "source": "upload",
    "server_url": null,
    "light": {
      "kind": "raster",
      "width": 512, "height": 128,
      "urls": {
        "64": "/api/branding/logo?theme=light&size=64&v=1a2b3c4d5e6f",
        "256": "/api/branding/logo?theme=light&size=256&v=1a2b3c4d5e6f"
      }
    },
    "dark": null
  },
  "favicon": {
    "32": {"url": "/api/branding/favicon?size=32&v=9f8e7d6c5b4a", "type": "image/png"},
    "180": {"url": "/api/branding/favicon?size=180&v=9f8e7d6c5b4a", "type": "image/png"},
    "192": {"url": "/api/branding/favicon?size=192&v=9f8e7d6c5b4a", "type": "image/png"}
  }
}
```

- `text_mode`: `organization` (default) | `product` | `logo`.
- `logo.source`: `upload` | `url` (`LOGO_URL`) | `default` (built-in tile).
- When `source` is `url`, `logo.server_url` is the configured value and `logo.light.urls.256` is
  that same address (the browser loads it; the backend never fetches it).
- When `source` is `default`, `logo.light` and `logo.dark` are `null` and `favicon` is `null`.
- A vector logo publishes the same address for both sizes (it is scalable), and `kind` is `svg`.
- `favicon` is `null` when there is no uploaded logo, the logo is further from square than 2:1, or only the
  vector exists (then only the vector icon is published, under `logo.light.urls`, and the app keeps
  `/favicon.svg` for the raster sizes).

## `GET /api/branding/logo?size=64|256&theme=light|dark&v=<hash>` — public, immutable

- Serves the stored rendition (`Content-Type: image/svg+xml` for a vector; `image/png` otherwise).
- `ETag: "<full sha256>"`.
- `v` equal to the current hash → `Cache-Control: public, max-age=31536000, immutable`.
- `v` missing or different → `Cache-Control: public, no-cache` and the *current* bytes (never a
  stale immutable answer for an old address).
- `dark` with no dark upload falls back to the light rendition.
- `raster=1` (optional) asks for the PNG companion of a vector logo; the mailer uses it because
  some email clients do not render SVG. Without a companion the same response is the vector.
- Unknown slot/theme → `400`; no uploaded logo → `404`.

## `GET /api/branding/favicon?size=32|180|192&v=<hash>` — public, immutable

Same caching rules. `404` when no rendition exists (the app keeps `/favicon.svg`).

## `GET /api/admin/branding` — superuser

```json
{
  "product_name": "Bizview",
  "organization_name": "MedicalVet",
  "text_mode": "organization",
  "text_modes": ["organization", "product", "logo"],
  "source": "upload",
  "server_url": null,
  "light": {"kind": "raster", "width": 512, "height": 128, "bytes": 4211,
            "updated_at": "2026-12-01T18:20:00Z", "urls": {...}},
  "dark": null,
  "favicon": {...}
}
```

`source: "url"` carries `server_url` (the `LOGO_URL`); `source: "default"` has `light: null`.

## `POST /api/admin/branding/logo` — superuser

```json
{
  "slot": "light",              // light | dark
  "filename": "logo.svg",
  "data": "<base64 of the file>",
  "raster": "<base64 of a PNG rendition, optional, required in practice for an SVG>"
}
```

- `201` with the same body as `GET /api/admin/branding` on success.
- `422` with `{"error": {"code": "branding_invalid", "message": …, "extra": {"problems": [{"reason", "detail"}]}}}`
  for each refusal of `FR-003` / the data-model table. Nothing is stored.
- `403` for a non-super user; `400` for an unknown slot; `409` (`dark_requires_light`) when the
  dark slot is uploaded without a light logo.
- Audit: `branding_logo_set` with `{slot, kind, content_type, bytes, width, height}` (never the
  bytes themselves).
- A replacement of the light slot also replaces the favicon renditions; replacing the dark slot
  leaves the favicon alone.

## `DELETE /api/admin/branding/logo?slot=light|dark` — superuser

- `200` with the admin body; `404` when that slot holds no upload.
- Removing `light` also removes every rendition and the favicon; a dark upload without a light logo
  is removed with it (the setting resolves back to `LOGO_URL` / built-in).
- Audit: `branding_logo_removed` with `{slot, kind}`.

## `PUT /api/admin/branding/text-mode` — superuser

```json
{"mode": "organization"}   // organization | product | logo
```

- `200` with the admin body; `422` for an unknown mode.
- Audit: `appearance_updated` with `{"logo_text_mode": {"from": …, "to": …}}`.

## Non-goals in the contract

- No per-user, per-role, per-dashboard or per-report logo route.
- No route accepts a remote URL to fetch; `LOGO_URL` stays server-read configuration.
- No image bytes in JSON responses except the base64 the super user *sends*.
