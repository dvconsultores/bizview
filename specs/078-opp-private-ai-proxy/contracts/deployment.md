# Contract — deployment (compose, network, edge, env)

## Services and network

`bizview.yml` (developer) and the compose file `deploy/install.sh` generates (installation) carry
the same shape:

```yaml
networks: [default, ai_private]      # backend, worker
# caddy, watchtower: default only (no networks key)
opp:                                 # ai_private only
  image: ${OPP_IMAGE:-dvconsultores/opp:0.1.0}   # verified digest below
  expose: ["8080"]                   # never `ports:`
  networks: [ai_private]
```

- `ai_private` is a normal bridge network (not `internal: true`): only backend, worker and proxy are
  members, and the proxy still needs egress to the upstream. Caddy cannot resolve `opp`.
- Backend and worker get `OPP_BASE_URL: http://opp:8080` and `depends_on: opp: service_started`;
  AI-disabled installations are unaffected because the proxy has no required upstream and no AI call
  is made.
- `expose` publishes nothing on the host.

## The OPP container

| Setting | Value | Why |
|---|---|---|
| `OPP_BIND` | `0.0.0.0:8080` | listen inside the container's private interface |
| `OPP_UPSTREAM_BASE_URL` | `${OPP_UPSTREAM_BASE_URL:-https://api.deepseek.com}` | installation-controlled destination |
| `OPP_MAX_BODY_BYTES` | `${…:-1048576}` | same ceiling the backend measures |
| `OPP_MAX_UPSTREAM_BODY_BYTES` | `${…:-8388608}` | OPP default |
| `OPP_UPSTREAM_TIMEOUT_SECS` | `${…:-120}` | ≥ BizView's `AI_TIMEOUT_SECONDS` |
| `OPP_STRICT_FIELDS` | `${…:-true}` | undeclared data-block field fails closed |
| `OPP_LOG_LEVEL` | `${…:-info}` | OPP logs request lines, never values |
| `read_only` | `true` | the container writes nothing |
| `user` | `65532:65532` | distroless nonroot |
| `cap_drop` | `ALL` | none needed |
| `security_opt` | `no-new-privileges:true` | defense in depth |
| `restart` | `unless-stopped` | automatic startup/restart |
| volumes | none | no Docker socket, no project data |

Watchtower does **not** manage the proxy (no `com.centurylinklabs.watchtower.enable` label): a proxy
upgrade is a deliberate deployment. Pin by digest per installation:

```ini
OPP_IMAGE=dvconsultores/opp@sha256:89737108c5288880d21e83b3f272e52aa4df1ddbe3ef5e3018b0c24bb586be3d
```

`docker pull dvconsultores/opp:0.1.0` resolves to that digest on the day this feature was
verified; the container was run end-to-end against a mock upstream (see the final report).

## Edge (Caddy)

No `reverse_proxy` to `opp`, no `opp:8080`, no membership of `ai_private`. The Caddyfile answers 404
explicitly for `/health`, `/healthz`, `/v1/chat/completions`, `/chat/completions`, `/opp` and
`/opp/*`, before the SPA catch-all. Existing routes (`/api/*`, `/w/*`, `/branding/*`, SPA) are
unchanged.

## Environment

`.env` / generated `.env`:

```ini
AI_PROVIDER=none|openai_compatible
AI_BASE_URL=…                     # must match the proxy's upstream
AI_MODEL=…
AI_API_KEY=…                      # forwarded to OPP as Authorization; OPP stores nothing
OPP_UPSTREAM_BASE_URL=https://api.deepseek.com
# OPP_IMAGE=dvconsultores/opp@sha256:<digest>
```

`OPP_BASE_URL` is set by the compose file. Only a custom deployment changes it.

## Health

`GET http://opp:8080/healthz` → `{"status":"ok"}`. The admin AI page probes it with a 2 s timeout
(`service.status().opp.reachable`); a call never depends on the probe and fails closed on its own.
`/api/health` is untouched (Caddy probes it every 15 s; no proxy round-trip is added there).
