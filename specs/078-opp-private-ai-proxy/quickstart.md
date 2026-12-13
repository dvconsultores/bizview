# Quickstart — run it, see the boundary, verify the tests

## 1. Start the stack

```bash
docker compose -f bizview.yml up -d --build
docker compose -f bizview.yml ps                 # backend healthy, opp running
docker compose -f bizview.yml config | grep -A3 '  opp:'   # no host port
```

The proxy answers on the private network only:

```bash
docker compose -f bizview.yml exec backend python -c \
  "import httpx;print(httpx.get('http://opp:8080/healthz').json())"
# {'status': 'ok'}

curl -sS http://127.0.0.1:8081/healthz        # the edge: 404, never the proxy
curl -sS http://127.0.0.1:8081/v1/chat/completions   # 404
```

## 2. Configure AI (optional)

`.env` (or the installation's `.env`):

```ini
AI_PROVIDER=openai_compatible
AI_BASE_URL=https://api.deepseek.com
AI_MODEL=deepseek-chat
AI_API_KEY=sk-...
# Keep the proxy's upstream equal to AI_BASE_URL. It is read by the OPP container.
OPP_UPSTREAM_BASE_URL=https://api.deepseek.com
# Recommended: pin the proxy image by digest instead of the tag.
# OPP_IMAGE=dvconsultores/opp@sha256:89737108c5288880d21e83b3f272e52aa4df1ddbe3ef5e3018b0c24bb586be3d
```

`docker compose up -d` again. Sign in as the super user → **IA**: the page shows the configured
model and `opp.reachable` from `/healthz`. AI off (`AI_PROVIDER=none`) keeps working with no proxy
upstream.

## 3. See the skeleton in a package

Proyectos → **Descargar paquete inicial** (with a source chosen) and unzip:

```bash
unzip -p bizview-starter-<slug>.zip privacy/mapping.json | head -40
```

It carries the project's field-level skeleton and the surface slots; a project applied before 078
gets the same defaults at runtime without a migration.

## 4. Run the tests

```bash
cd backend
../.venv/bin/python -m ruff check app tests
../.venv/bin/python -m vulture app
../.venv/bin/python -m pytest tests/test_opp_client.py tests/test_opp_mapping.py \
  tests/test_opp_streaming.py tests/test_opp_security.py -q
../.venv/bin/python -m pytest -q
```

The four OPP suites are `nodatabase`; the rest needs `DATABASE_URL_BI` (see the repository `.env`).
Frontend and gates:

```bash
cd frontend && npx tsc --noEmit && npx vitest run
cd .. && sh scripts/gates/all.sh
sh deploy/tests/test_install.sh
bash deploy/tests/test_caddy_widget.sh          # needs Docker
```

`sh deploy/tests/test_install.sh` needs `bash` (the script uses arrays); run it with `bash` when
`/bin/sh` is dash.

## 5. Prove the boundary by hand

```bash
# The proxy has no published port: this fails by design.
curl -sS --max-time 2 http://127.0.0.1:8080/healthz || echo "unreachable (expected)"

# The edge refuses the proxy paths even inside the app origin.
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/opp/x        # 404
```

If OPP is stopped (`docker compose stop opp`), any AI action returns the existing controlled error
(`provider_down` / analytics `model_unavailable`) and no direct provider request is attempted.

## 6. Ask a question about a report result

Open a report (for example `/r/r2box-finanzas`), select a period and filters, then **Analizar
resultado**. The panel shows "Haz una pregunta sobre este resultado." with a textarea and
**Preguntar**. The request is `POST /api/analytics/analyze` with `report_id`, `selection`,
`result_version`, `result`, `question` and `locale`; the server loads
`projects/<project>/privacy/mapping.json`, bounds the context, drops what the policy drops, declares
the rest to OPP and calls `deepseek-flash` through the proxy.

If the project has no mapping, the answer is `422 mapping_missing`; an invalid one is
`422 mapping_invalid`; a question about SQL, credentials, another project or hidden rows is
`422 question_out_of_scope`; a question about something else entirely (a recipe, a poem, the
weather) is `422 off_topic` and the reader is told the assistant answers only questions about this
dashboard; an unreachable proxy is `503 opp_unavailable`. With questions enabled
in the installation, the question is stored and appears under **Preguntas recientes**, and
**Guardar pregunta** confirms it.
