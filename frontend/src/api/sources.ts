/** Feature 052: the structure of a source, its sample requests and the generated pack. */
import { api, ApiError, askReauth, qs } from "./client";
import { currentLocale, t } from "../i18n/live";
import type {
  GenerationJob,
  GenerationState,
  SampleRequest,
  SampleRun,
  SourceKind,
  StructureState,
} from "./types";

const base = (name: string) => `/api/sources/${encodeURIComponent(name)}`;

export const sourcesApi = {
  /** The tab's read: the generated pack, the previous one and the live scan. */
  structureState: (name: string) => api.get<StructureState>(`${base(name)}/structure/pack`),
  /** The download the browser saves; the API answers an attachment (the generated pack if any). */
  downloadUrl: (name: string, format: "md" | "json", mode: "pack" | "scan" = "pack") =>
    `${base(name)}/structure${qs({ format, mode })}`,
  saveNotes: (name: string, notes: string) =>
    api.put<{ notes: string }>(`${base(name)}/structure/notes`, { notes }),
  setPersonal: (
    name: string,
    body: { schema_name: string; table: string; column: string; personal: boolean },
  ) => api.put<{ personal: boolean }>(`${base(name)}/structure/columns`, body),
  samples: (name: string) =>
    api.get<{ items: SampleRequest[] }>(`${base(name)}/samples`).then((r) => r.items),
  createSample: (
    name: string,
    body: { name: string; path: string; params: Record<string, string>; notes?: string },
  ) => api.post<SampleRequest>(`${base(name)}/samples`, body),
  deleteSample: (name: string, id: number) => api.del(`${base(name)}/samples/${id}`),
  runSample: (name: string, id: number) => api.post<SampleRun>(`${base(name)}/samples/${id}/run`),
  /** Feature 071: queue the generation; the request answers `202 {job}` at once. */
  generate: (name: string, signal?: AbortSignal) =>
    generate(`${base(name)}/structure/generate`, signal),
  /** Poll the durable job (queued | running | done | failed). */
  generationStatus: (name: string, job: number) =>
    api.get<GenerationState>(`${base(name)}/structure/generate/${job}`),
  /** Stop the run: a queued job finishes now, a running one at its next check. */
  cancelGeneration: (name: string, job: number) =>
    api.post<GenerationState>(`${base(name)}/structure/generate/${job}/cancel`),
};

/** POST that queues a job: step-up and redacted errors, with the same fallbacks as `api`. */
async function generate(path: string, signal?: AbortSignal, retried = false): Promise<GenerationJob> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Accept": "application/json", "Accept-Language": currentLocale(),
                 "X-Requested-With": "fetch" },
      signal,
    });
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    throw new ApiError(0, "network", t.errors.network);
  }
  if (res.status === 204) return undefined as unknown as GenerationJob;
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body: a proxy replaced the origin's answer */
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    // 071: Cloudflare turns an origin 502 into `error code: 502` (plain text). The shared client
    // already says "server" for 5xx; the generator also says what to do about a long sheet.
    const gateway = !e.code && (res.status === 502 || res.status === 503 || res.status === 504);
    const message = e.message
      ?? (gateway ? t.errors.gateway : res.status >= 500 ? t.errors.server : t.common.unexpected);
    const err = new ApiError(res.status, e.code ?? (gateway ? "gateway" : "error"), message,
                            e.fields ?? {}, e.retry_after_seconds, e);
    if (res.status === 403 && err.code === "reauth_required" && !retried && !signal?.aborted) {
      if (await askReauth()) return generate(path, signal, true);
    }
    throw err;
  }
  return data as GenerationJob;
}

export type { SourceKind };
