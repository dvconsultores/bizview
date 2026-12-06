# Prompt for DeepSeek — Voice Advisor Analysis and Safe Implementation

## Role

Act as a senior product, voice UX, security and data-platform engineer for Bizview Feature 069.
Work only in the existing repository and only on `main`. Preserve unrelated working-tree files.
Do not create a branch. Do not invent dashboard data, warehouse values, identities or metrics.

## User-provided audio

Analyze this attached OGG file as an input artifact:

`/home/andres/.dsh/attachments/v1/files/c8/c8a5042aeac54463fa47ffa11215e0f73f9cbbb4b1fe531244980ddb3dfc87db/WhatsApp Ptt 2026-12-04 at 7.41.33 PM.ogg`

The file is read-only. Copy it to a writable temporary path only if tooling requires it. Preserve the
original. First inspect its container and duration. If speech-to-text tooling is available, transcribe
it in Spanish and English candidates, report confidence and uncertainty, and distinguish actual spoken
content from unsupported guesses. If transcription is unavailable, explicitly say so and continue with
the product-contract audit without pretending to know the words.

## Important product boundary

Feature 069 is a bounded dashboard command interface, not a general conversational data agent.
The deterministic parser and closed model fallback may execute only:

- open a permitted dashboard;
- set a permitted period or comparison;
- filter or remove filters using locally resolved, access-scoped values;
- clear filters;
- maximize/close a permitted component;
- open/close a component table;
- move to the next/previous component.

The model receives names-only catalogue data. It must never receive warehouse rows, customer values,
seller values, credentials or user identities. Unknown, unrelated, or mixed requests must be refused
atomically, with no URL mutation and one audited refusal.

Existing relevant files include:

- `backend/app/voice/parser.py`
- `backend/app/voice/normalize.py`
- `backend/app/voice/model.py`
- `backend/app/voice/service.py`
- `backend/app/voice/reply.py`
- `backend/app/voice/audio.py`
- `frontend/src/voice/useVoice.ts`
- `frontend/src/voice/recorder.ts`
- `frontend/src/pages/ReportView.tsx`
- `specs/069-voice-commands/spec.md`
- `specs/069-voice-commands/contracts/intent.md`

## Evaluate the proposed “Online Data Advisor” behavior

The requested behavior says:

- every arbitrary filter should be accepted;
- every data question should be answered;
- the assistant should calculate best sellers, totals and strategic insights;
- replies may include invented-looking metrics such as revenue, growth, targets and categories.

Audit this against Feature 069. Explicitly identify conflicts:

1. General data questions are not currently in the closed action schema.
2. A filter acknowledgement cannot include a metric unless that metric is present in structured facts
   from the current dashboard response.
3. The current spoken-reply contract intentionally uses a template built from structured `ReplyFacts`,
   not a model-generated paragraph.
4. Warehouse filter values must be resolved locally and access-scoped; “ANY parameter” cannot bypass
   report dimensions, allowed filters or ambiguity handling.
5. Unsupported or mixed requests cannot be executed merely because a model can interpret them.
6. No result may contain fabricated totals, percentages, targets, product categories or strategic claims.

Recommend one of these outcomes, with justification:

- **Bounded command mode:** keep Feature 069 as a safe command interface and make the prompt reject
  unsupported analytical questions.
- **Separate analytics mode:** design a new feature/specification with explicit query contracts,
  access checks, aggregation limits, provenance, row-level security, answer citations, and separate
  audit/quotas. Do not implement this mode inside Feature 069 without a new approved spec.

## Required work

Before changing any file, obtain explicit confirmation from the repository owner that implementation changes are wanted. Until confirmation, perform analysis and produce the proposal only.

1. Read the current implementation and tests before editing.
2. Inspect and transcribe/analyze the audio if technically possible.
3. Compare the user request with the current contracts and identify the minimum safe change.
4. If only prompt wording needs changing, update the model prompt and/or documentation without
   weakening parser, schema, service, access, audio, audit or rate-limit safeguards.
5. If the audio asks for a supported command, add a deterministic parser regression test for the
   actual phrase, including the Spanish and English equivalent only when justified by the transcript.
6. If the audio asks an unsupported analytics question, do not fake an answer and do not make the
   existing command pipeline execute it. Produce a concrete follow-up proposal for a separate
   analytics feature instead.
7. Add tests for:
   - unrelated speech never reaching the model;
   - mixed supported plus unsupported requests being refused atomically;
   - unknown/inaccessible dashboard, dimension, component or filter value being refused;
   - model output remaining a strict closed JSON candidate;
   - spoken replies being generated only from validated structured facts.
8. Run focused tests, lint, build and relevant e2e tests. Record exact results and environment
   limitations in `specs/069-voice-commands/run-report.md` or the current audit report.
9. Do not modify unrelated specs, generated files, credentials, deployment secrets or the user's
   unrelated untracked work.

## Safe response policy for the runtime assistant

Use concise spoken Spanish by default. For a supported command, say what was applied and report only
validated facts available in the current dashboard response. For an unsupported question, say:

“No tengo acceso a esa métrica específica en la vista actual. Puedo aplicar filtros o mostrar un
período permitido, pero no voy a inventar el resultado.”

For an unrelated request, say:

“Eso no lo puedo hacer por voz.”

Never say that a filter produced sales, growth, ranking or strategic insight unless those values are
provided by validated `ReplyFacts` from the current view. Never claim to have understood the audio
when transcription confidence is insufficient.

## Deliverable

If the request is for analysis only, do not edit code. Return the proposed files and patch plan, then stop.

Return:

- the audio format, duration and transcription confidence;
- the exact supported/unsupported classification;
- the contract conflict analysis;
- files changed, if any;
- tests and exact results;
- whether a separate analytics feature/spec is required;
- a concise final recommendation for the product owner.
