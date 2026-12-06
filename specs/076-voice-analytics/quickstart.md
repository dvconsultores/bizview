# Quickstart validation — 076 voice analytics

This is a validation guide, not an implementation. It proves the contract on the existing fixture
and with the fake providers, then with a real key.

## Prerequisites

- Feature 069 is installed and its fake/real ASR provider works.
- The installation has a report fixture with declared metrics and dimensions
  (`ventas-marca` / `margen`).
- The disposable PostgreSQL and test harness described in the 069 run report are available.
- For a real run: `VOICE_PROVIDER=deepseek`, `VOICE_API_KEY` (or `AI_API_KEY`), and
  `AI_PROVIDER=deepseek`/an OpenAI-compatible endpoint with a key. The keys are environment-only.

## 1. Migrate and start

```bash
cd /home/andres/vsCodeProjects/bizview/backend
.venv/bin/alembic upgrade head
cd ..
```

Expected: `analytics_settings`, `analytics_usage` and `analytics_attempt` exist; the audit CHECK
accepts the four new kinds; `voice_*` tables are unchanged.

## 2. Run the pure suites

```bash
backend/.venv/bin/python -m pytest \
  backend/tests/test_analytics_parser.py \
  backend/tests/test_analytics_schema.py \
  backend/tests/test_analytics_facts.py \
  backend/tests/test_analytics_answer.py \
  backend/tests/test_analytics_model.py \
  backend/tests/test_analytics_limits.py -q
```

Expected: the parser accepts the 60 ES / 40 EN benchmark, rejects a metric/dimension not declared,
and never emits a command action.

## 3. Run the API suite

```bash
backend/.venv/bin/python -m pytest backend/tests/test_analytics_api.py -q
```

Expected:

- status is `enabled=false` by default;
- a grant makes the action visible;
- a total question returns a fact from the fixture;
- a period mismatch returns `clarification`/`refused`, not a hidden override;
- a question about a metric outside the report is refused;
- a cap/rate/provider error writes exactly one attempt and one audit event;
- no response contains a raw row or credential.

## 4. Fake voice flow

With `BIZVIEW_TEST_HOOKS=1`, `VOICE_PROVIDER=fake`, `AI_PROVIDER=fake`:

1. grant analytics to a user and set `analytics_settings.enabled=true`;
2. open `/r/ventas-marca`;
3. press “Preguntar” and use the recorded question sample;
4. verify the panel shows the question, scope chips, headline, facts and method;
5. verify the URL is byte-for-byte unchanged;
6. choose a clarification chip and verify the answer uses the chosen metric/dimension;
7. ask a refusal phrase (`descarga el PDF`, `send an email`, `forecast next month`) and verify
   nothing changes and the audit row says `refused`/`not_supported`.

## 5. Frontend

```bash
cd frontend
npx vitest run tests/unit/analytics-panel.test.tsx tests/unit/analytics-scope.test.ts
npm run build
npx playwright test tests/e2e/analytics.spec.ts --project=chromium-393
cd ..
```

Expected:

- the panel is usable at 360 and 393 px and does not overlap the 069 mic/bottom bar;
- no analytics code imports `applyVoiceIntent` or writes the report URL;
- the 069 mic is still present/absent according to its own status;
- the answer is announced with a live region and the dialog traps focus.

## 6. Regression and gates

```bash
backend/.venv/bin/python -m pytest \
  backend/tests/test_voice_parser.py \
  backend/tests/test_voice_broad.py \
  backend/tests/test_voice_schema.py \
  backend/tests/test_voice_model_fallback.py \
  backend/tests/test_voice_limits.py \
  backend/tests/test_voice_reply.py \
  backend/tests/test_voice_api.py -q

sh scripts/gates/all.sh
python3 scripts/check_docs_parity.py
git diff --check
```

Expected: 069 voice suites unchanged, all gates passing, and docs parity at 96 pairs or more.

## 7. Real-provider smoke test (manual, not CI)

Using a real ASR/model/TTS key:

- ask “¿Cuál fue el total de ventas este mes?” and “What was the average sales by brand?”;
- verify the numbers match the report fixture for the same selection;
- verify the answer scope shows the report, period, comparison and filters;
- verify an inaccessible report/metric is refused before any provider call;
- capture the outbound model request and confirm it contains no figures, rows, dimension values,
  user identities or credentials.

## Pass criteria

- 95% of the benchmark returns the expected query/facts in ES and EN;
- 100% of out-of-scope/refusal cases apply nothing;
- 100% of attempts produce one attempt row and one audit event;
- the URL and report controls never change;
- no captured external request contains forbidden data;
- the 069 command suites still pass;
- the mobile layout and accessibility checks pass.

## Rollback

Set `analytics_settings.enabled=false`, revoke grants, and (optionally) purge stored questions.
No 069 data or behavior is affected.
