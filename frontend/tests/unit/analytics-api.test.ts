import { afterEach, expect, it, vi } from "vitest";

import { analyzeResultJson, fetchRecentQuestions, saveAnalyticsQuestion } from "../../src/api/analytics";
import type { ReportData } from "../../src/api/types";

const analysis = { status: "answered", summary: "ok", result_version: "v1" };
const data = { freshness: { data_version: "v1" }, views: [] } as unknown as ReportData;

function respond(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => { vi.restoreAllMocks(); });

it("sends only the report-scoped context to the analysis endpoint", async () => {
  const fetchMock = vi.fn().mockResolvedValue(respond(analysis));
  vi.stubGlobal("fetch", fetchMock);
  await analyzeResultJson("r2box-finanzas",
    { period: "ytd", filters: { categoria: ["Nómina"] } }, "v1-r1", data,
    "¿Cuál fue la categoría con mayores egresos?");
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/analytics/analyze");
  const body = JSON.parse((init as RequestInit).body as string);
  expect(Object.keys(body).sort()).toEqual([
    "locale", "previous_analysis", "question", "report_id", "result", "result_version",
    "selection",
  ]);
  expect(body.report_id).toBe("r2box-finanzas");
  expect(body.question).toBe("¿Cuál fue la categoría con mayores egresos?");
  expect(body.result_version).toBe("v1-r1");
  expect(body.result).toEqual(data);
  expect(body).not.toHaveProperty("project_slug");
  expect(body).not.toHaveProperty("sql");
  expect((init as RequestInit).headers).toMatchObject({ "X-Requested-With": "fetch" });
});

it("saves a question scoped to the report", async () => {
  const fetchMock = vi.fn().mockResolvedValue(respond({ saved: true, already: false }));
  vi.stubGlobal("fetch", fetchMock);
  await saveAnalyticsQuestion("r2box-finanzas", "¿El margen mejoró?");
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/analytics/questions");
  expect((init as RequestInit).method).toBe("POST");
  expect(JSON.parse((init as RequestInit).body as string)).toEqual({
    report_id: "r2box-finanzas", question: "¿El margen mejoró?",
  });
});

it("reads the recent questions of the reader", async () => {
  const fetchMock = vi.fn().mockResolvedValue(respond({ store_questions: true, items: [] }));
  vi.stubGlobal("fetch", fetchMock);
  await fetchRecentQuestions();
  expect(fetchMock.mock.calls[0][0]).toBe("/api/analytics/recent");
});
