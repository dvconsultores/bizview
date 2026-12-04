/** Fetch wrapper for the same-origin JSON API (contracts/api.md). */
import { currentLocale, t } from "../i18n/live";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
    public retryAfter?: number,
    /** The whole error object of the response (extra keys such as `specs`, `commands`). */
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

type Json = Record<string, unknown> | unknown[];

async function request<T>(method: string, path: string, body?: Json, retried = false): Promise<T> {
  // Feature 022 FR-005: the backend renders `message` in this language.
  const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": currentLocale() };
  if (method !== "GET") headers["X-Requested-With"] = "fetch";
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", t.errors.network);
  }
  if (res.status === 204) return undefined as T;
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    // A proxy or a restarting server answers HTML, not the product's JSON: say what happened
    // instead of "Ocurrió un error inesperado", which reads as a Bizview bug and hides the retry.
    const message = e.message ?? (res.status >= 500 ? t.errors.server : t.common.unexpected);
    const err = new ApiError(
      res.status,
      e.code ?? "error",
      message,
      e.fields ?? {},
      e.retry_after_seconds,
      e,
    );
    if (res.status === 401 && err.code === "unauthenticated") onUnauthenticated(err);
    // Step-up (feature 004): ask for the password once, then retry the same request.
    if (res.status === 403 && err.code === "reauth_required" && !retried && reauthHandler) {
      if (await reauthHandler()) return request<T>(method, path, body, true);
    }
    throw err;
  }
  return data as T;
}

let reauthHandler: (() => Promise<boolean>) | null = null;
/** The re-authentication dialog registers this; resolves true when the password was confirmed. */
export function setReauthHandler(fn: (() => Promise<boolean>) | null) {
  reauthHandler = fn;
}

/** Step-up for requests outside `api` (e.g. raw zip uploads): false when nobody can ask. */
export function askReauth(): Promise<boolean> {
  return reauthHandler ? reauthHandler() : Promise.resolve(false);
}

let unauthenticatedHandler: ((e: ApiError) => void) | null = null;
function onUnauthenticated(e: ApiError) {
  unauthenticatedHandler?.(e);
}
/** AuthContext registers this so any expired session sends the user back to sign-in. */
export function setUnauthenticatedHandler(fn: ((e: ApiError) => void) | null) {
  unauthenticatedHandler = fn;
}

/** Feature 073: a conditional GET and the metadata the ETag contract needs. */
export interface CachedResult<T> {
  data: T | null;
  etag: string | null;
  /** The server answered 304: the payload already on screen is still current. */
  notModified: boolean;
}

async function getConditional<T>(path: string, etag: string | null): Promise<CachedResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": currentLocale(),
  };
  if (etag) headers["If-None-Match"] = etag;
  let res: Response;
  try {
    res = await fetch(path, { method: "GET", headers, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "network", t.errors.network);
  }
  if (res.status === 304) {
    return { data: null, etag: etag ?? res.headers.get("ETag"), notModified: true };
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    const message = e.message ?? (res.status >= 500 ? t.errors.server : t.common.unexpected);
    const err = new ApiError(
      res.status,
      e.code ?? "error",
      message,
      e.fields ?? {},
      e.retry_after_seconds,
      e,
    );
    if (res.status === 401 && err.code === "unauthenticated") onUnauthenticated(err);
    throw err;
  }
  return { data: data as T, etag: res.headers.get("ETag"), notModified: false };
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  /** Feature 073: a GET that can answer 304 and reports the ETag, for stale-while-revalidate. */
  getConditional: <T>(path: string, etag: string | null = null) => getConditional<T>(path, etag),
  post: <T>(path: string, body?: Json) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: Json) => request<T>("PATCH", path, body),
  put: <T>(path: string, body: Json) => request<T>("PUT", path, body),
  del: <T>(path: string) => request<T>("DELETE", path),
};

export function qs(params: Record<string, string | number | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}
