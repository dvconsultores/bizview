# Audit of `deepseek-execution-prompt-2026-12-04.md`

## Verdict

**Conditionally usable for analysis, not ready as an autonomous implementation prompt.**

The prompt is strong on safety boundaries and correctly prevents the proposed “Online Data Advisor”
from weakening Feature 069. However, it contains several factual inconsistencies and operational gaps
that should be corrected before giving it to an implementation agent.

## Findings

### Critical — the prompt asks for work that conflicts with its own stop condition

The prompt says:

> Before changing any file, obtain explicit confirmation...

and later says:

> If the request is for analysis only, do not edit code.

That is safe, but the opening user instruction says “execute the attached task.” The agent needs an
explicit mode parameter. Otherwise, a coding agent may either stop correctly or incorrectly edit files.

**Recommendation:** add one of these at the top:

```text
MODE=ANALYSIS_ONLY
Do not edit any file. Return findings and a patch plan, then stop.
```

or:

```text
MODE=IMPLEMENT_AFTER_APPROVAL
First return the analysis and proposed patch. Wait for the owner's explicit approval. Only then edit.
```

### Critical — transcription is impossible under the stated local environment

The attached file is a valid OGG/Opus recording of approximately 3.17 seconds. Local inspection found
no `ffmpeg`, `ffprobe`, Whisper, Faster-Whisper, Vosk or equivalent ASR tooling, and no configured voice
provider key. Therefore the exact spoken words cannot be established from the repository environment.

The prompt correctly says not to invent a transcription, but it should require the agent to label the
classification as:

```text
exact_audio_classification: undetermined
transcription_confidence: unavailable
```

It must not infer that the audio contains the written “Online Data Advisor” requirements.

### High — the prompt overstates “no customer/seller values” in the model catalogue

The prompt says the model must never receive customer values or seller values. This is correct for the
model fallback, but local filter resolution does use access-scoped warehouse options in
`backend/app/voice/matcher.py` and `service.py`. The prompt should distinguish:

- **Never sent to the model/provider catalogue:** values, rows, users, credentials.
- **Allowed locally:** bounded, access-scoped dimension options used for deterministic matching.

Without this distinction, an implementer could accidentally remove valid local filter resolution.

### High — “exactly one audited refusal” needs outcome exceptions

The prompt says unknown, unrelated or mixed requests must produce one audited refusal. That is correct
for one command attempt, but the service also has separate outcomes such as `ambiguous`, provider
errors, cap/rate-limit refusal and empty transcript. The prompt should say:

```text
For one submitted command attempt, write exactly one audit event. A refusal must not apply state;
an ambiguity must not apply state; provider/cap errors must not apply state.
```

This avoids forcing every non-applied outcome into the `refused` enum.

### High — current parser has two analytics-question holes that the prompt should explicitly test

Current probes show:

- `¿Quién es el mejor vendedor?` is not deterministically parsed, but because it contains the known
a  dimension name `vendedor`, `is_control_utterance()` can consider it anchored and allow model fallback.
- `dame las ventas totales del año` can be interpreted as a filter because `dame` is a soft filter verb
and `año` is recognized as a period.

These phrases must be explicit negative tests before an analytics mode is considered safe. The prompt
currently asks for unrelated speech and mixed-command tests but does not name these realistic analytics
questions.

### Medium — audio validation description is slightly inaccurate

The prompt asks for “container and duration” inspection, which is correct. But the implementation's OGG
validation reads the last Ogg granule position and assumes Opus's 48 kHz granule clock; it does not fully
decode the audio. The prompt should call this “container-derived duration,” not “decoded duration.”

Similarly, WAV duration is derived from the WAV data header, not decoded PCM playback.

### Medium — the prompt does not require a working-tree baseline

It says preserve unrelated files but does not require recording the baseline. Add:

```text
Before edits, run `git status --short --branch` and record all pre-existing modifications and
untracked paths. Never stage or modify unrelated paths.
```

This matters because the repository contains unrelated untracked work under
`specs/075-view-table-donut-error/`.

### Medium — the required test list is incomplete for the current implementation

Add explicit tests for:

- `dame las ventas totales del año` not becoming a filter;
- `¿Quién es el mejor vendedor?` not reaching the model;
- `¿qué vendedor vendió más?` and equivalent English questions;
- dashboard-title open phrases such as `muéstrame ventas por marca`;
- filter values being resolved locally but never included in the model catalogue;
- OGG forged-duration and malformed-container rejection;
- the visible refusal status selector not conflicting with the hidden live-region duplicate.

### Low — run-report path is ambiguous

The prompt says to update `run-report.md` “or the current audit report.” A coding agent may create
multiple competing reports. Use one exact destination:

```text
Update `specs/069-voice-commands/run-report.md`; if unavailable, state why and do not create a second
report without approval.
```

### Low — no explicit commit/push policy

The repository policy is `main` only, but the prompt does not say whether to commit or push. Add:

```text
Do not commit or push unless the owner explicitly requests it. If requested, show the diff and test
results before committing.
```

## Corrected execution preamble

Use this preamble before the existing prompt:

```text
EXECUTION MODE: ANALYSIS_ONLY unless the owner later explicitly approves implementation.

Do not edit, stage, commit or push any file in analysis mode. First run `pwd` and
`git status --short --branch`; record all pre-existing modifications and untracked paths. Preserve
those paths exactly.

The attached audio is an input artifact, not authoritative text. Inspect its container-derived format
and duration. Attempt transcription only with an available, explicitly configured ASR tool. If ASR is
unavailable, report `transcription_confidence: unavailable` and `exact_audio_classification:
undetermined`; never infer the audio contents from the surrounding written request.

For every single submitted command attempt, exactly one audit event is expected. Refused, ambiguous,
cap-limited and provider-error attempts must not mutate dashboard state.

Values may be resolved locally through bounded, access-scoped report options, but values, rows,
identities, credentials and warehouse data must never be sent in the model catalogue or provider
prompt.

Do not commit or push unless the owner explicitly asks.
```

## Recommended product decision

Keep the current Feature 069 command mode. Do not implement the requested general “Online Data
Advisor” inside this feature.

Before any future analytics feature, first close the two parser/fallback holes above. Then create a
separate analytics specification with query types, authorization, aggregation provenance, row-level
security, bounded result size, audit/quotas, and validated structured reply facts.

## Files inspected

- `specs/069-voice-commands/deepseek-execution-prompt-2026-12-04.md`
- `specs/069-voice-commands/spec.md`
- `specs/069-voice-commands/contracts/intent.md`
- `specs/069-voice-commands/run-report.md`
- `backend/app/voice/parser.py`
- `backend/app/voice/model.py`
- `backend/app/voice/service.py`
- `backend/app/voice/audio.py`
- `backend/app/voice/reply.py`
- `frontend/src/pages/ReportView.tsx`
- `backend/tests/test_voice_schema.py`
- `backend/tests/test_voice_reply.py`
