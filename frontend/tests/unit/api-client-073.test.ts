import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../src/api/client";

// Feature 073: the data door's ETag contract is what lets a refresh be a no-op.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("073 conditional GET", () => {
  it("sends If-None-Match and reports a 304 without a payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, { status: 304, headers: { ETag: '"v1"' } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.getConditional("/api/reports/x/data", '"v1"');

    expect(result).toEqual({ data: null, etag: '"v1"', notModified: true });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["If-None-Match"]).toBe('"v1"');
  });

  it("returns the body and its ETag on a full response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ freshness: { data_version: "v2" } }), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"v2"' },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.getConditional<{ freshness: { data_version: string } }>(
      "/api/reports/x/data",
      null,
    );

    expect(result.notModified).toBe(false);
    expect(result.etag).toBe('"v2"');
    expect(result.data?.freshness.data_version).toBe("v2");
  });
});
