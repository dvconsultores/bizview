import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportDefinition, ReportTablePayload } from "../../src/api/types";
import { api } from "../../src/api/client";
import { RemoteDataTable } from "../../src/components/report/RemoteDataTable";
import { t } from "../../src/i18n/es";

// Feature 067 (D): the table dialog asks for the complete result of the view, pages it 50 at a
// time and searches/sorts on the server, so a chart `limit` never cuts what the reader can see.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const def: ReportDefinition = {
  id: "ventas", title: "Ventas", description: "", icon: null, currency: "USD",
  metrics: { net_sales: { label: "Ventas netas", format: "currency", better: "higher", additive: true } },
  dimensions: { client: { label: "Cliente" } },
  periods: { default: "custom", allowed: ["custom"] },
  compare: { default: "none", allowed: ["none"] },
  filters: [], pdf: true,
};

/** 307 customers; the first 40 bought less than they returned (negative amounts). */
const data = Array.from({ length: 307 }, (_, index) => ({
  key: `Cliente ${String(index + 1).padStart(3, "0")}`,
  value: index < 40 ? -(index + 1) : (index + 1) * 10,
}));
const grand = data.reduce((sum, row) => sum + row.value, 0);

/** A faithful little server: filters by `q`, sorts, and returns the requested page. */
function fakePayload(url: string): ReportTablePayload {
  const parsed = new URL(url, "http://localhost");
  const page = Number(parsed.searchParams.get("page") ?? 1);
  const size = Number(parsed.searchParams.get("size") ?? 50);
  const sort = parsed.searchParams.get("sort") ?? "net_sales";
  const dir = (parsed.searchParams.get("dir") ?? "desc") as "asc" | "desc";
  const q = (parsed.searchParams.get("q") ?? "").toLowerCase();
  const matched = data.filter((row) => !q || row.key.toLowerCase().includes(q));
  const ordered = [...matched].sort((a, b) => (dir === "asc" ? a.value - b.value : b.value - a.value));
  const rows = ordered.slice((page - 1) * size, page * size);
  const share = (value: number) => (grand ? (value / grand) * 100 : null);
  const subtotal = q
    ? { net_sales: matched.reduce((sum, row) => sum + row.value, 0) }
    : undefined;
  return {
    table: {
      type: "ranking", id: "clientes", metric: "net_sales", dimension: "client",
      title: "Clientes", label: "Ventas netas", dimension_label: "Cliente", format: "currency",
      rows: rows.map((row) => ({
        key: row.key, value: row.value, share: share(row.value), previous: null, change: null,
      })) as unknown as ReportTablePayload["table"]["rows"],
      total: { net_sales: grand },
      subtotal,
      row_count: matched.length,
      page, size, sort, dir, q,
    },
  };
}

let container: HTMLDivElement;
const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  navigator.clipboard = { writeText: vi.fn().mockResolvedValue(undefined) } as unknown as Clipboard;
  vi.spyOn(api, "get").mockImplementation(async (url: string) => fakePayload(url) as never);
});

afterEach(async () => {
  vi.restoreAllMocks();
  for (const entry of mounted.splice(0)) {
    await act(async () => entry.root.unmount());
    entry.node.remove();
  }
});

function mount(node: ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, node: host });
  act(() => root.render(node));
  container = host;
  return host;
}

async function settle(ms = 5) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

const remote = {
  base: "/api/reports/ventas/data",
  query: "?period=custom&from=2026-09-01&to=2026-09-30",
  view: "clientes",
  owner: "clientes",
};

function table() {
  return mount(
    <RemoteDataTable remote={remote} options={{ def }} currency="USD" />,
  );
}

function firstRow(): string {
  return container.querySelector("tbody tr")?.textContent ?? "";
}

describe("RemoteDataTable (feature 067)", () => {
  it("asks for the complete result of the view, page by page", async () => {
    table();
    await settle();
    expect(container.textContent).toContain(t.reportParams.dataTable.rows(307));
    expect(container.querySelector("[data-card-data-page]")?.textContent).toBe("1 / 7");
    expect(container.querySelectorAll("tbody tr").length).toBe(50);
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("table=1&view=clientes"));
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("component=clientes"));
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("page=1&size=50"));
    // The view's own `limit` is not part of the request: the dialog is never cut.
    expect(api.get).toHaveBeenCalledWith(expect.not.stringContaining("limit="));
  });

  it("pages on the server", async () => {
    table();
    await settle();
    const next = [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === t.layout.nextPage) as HTMLButtonElement;
    act(() => next.click());
    await settle();
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("page=2&size=50"));
    expect(container.querySelector("[data-card-data-page]")?.textContent).toBe("2 / 7");
  });

  it("finds a row that is not on the first page", async () => {
    table();
    await settle();
    const search = container.querySelector("input[type=search]") as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(search, "Cliente 306");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle(360);
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("q=Cliente+306"));
    expect(container.textContent).toContain(t.reportParams.dataTable.rows(1));
    expect(container.querySelector("[data-card-data-subtotal]")).not.toBeNull();
    expect(container.querySelector("tbody tr")?.textContent).toContain("Cliente 306");
  });

  it("sorts ascending so the returns come first, and keeps the totals row", async () => {
    table();
    await settle();
    const header = [...container.querySelectorAll("th button")]
      .find((button) => button.textContent?.includes("% Ventas netas")) as HTMLButtonElement;
    act(() => header.click());
    await settle();
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("sort=__share_net_sales&dir=asc"));
    expect(firstRow()).toContain("Cliente 040");
    expect(container.querySelector("[data-card-data-totals]")?.textContent).toContain("100 %");
    expect(container.querySelector("[data-card-data-totals]")?.textContent).toContain("Total");
  });

  it("copies every row and the totals row, not just the page", async () => {
    table();
    await settle();
    const copy = [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes(t.reportParams.dataTable.copy))!;
    await act(async () => {
      copy.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const [text] = (navigator.clipboard.writeText as unknown as { mock: { calls: string[][] } }).mock.calls[0];
    const lines = text.split("\n");
    expect(lines.length).toBe(1 + 307 + 1);
    expect(lines[0]).toContain("% Ventas netas");
    expect(lines[lines.length - 1]).toContain(t.reportParams.dataTable.total);
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("size=500"));
  });
});

describe("RemoteDataTable cross-filters (feature 067)", () => {
  it("marks selected rows and toggles them from inside the dialog", async () => {
    const toggle = vi.fn();
    mount(
      <RemoteDataTable
        remote={remote}
        options={{ def }}
        currency="USD"
        crossFilter={{ enabled: true, filters: { client: ["Cliente 306"] }, toggle }}
      />,
    );
    await settle();
    const row = [...container.querySelectorAll("tbody tr")]
      .find((entry) => entry.textContent?.includes("Cliente 306"))!;
    const cell = row.querySelector("td button") as HTMLButtonElement;
    expect(cell).not.toBeNull();
    expect(cell.getAttribute("aria-pressed")).toBe("true");
    act(() => cell.click());
    expect(toggle).toHaveBeenCalledWith("client", "Cliente 306", false);
  });

  it("refreshes in place when the active selection changes", async () => {
    table();
    await settle();
    const before = (api.get as unknown as { mock: { calls: string[][] } }).mock.calls.length;
    const narrowed = {
      ...remote,
      query: "?period=custom&from=2026-09-01&to=2026-09-30&filter.client=Cliente+306",
    };
    await act(async () => {
      mounted[0].root.render(
        <RemoteDataTable remote={narrowed} options={{ def }} currency="USD" />,
      );
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect((api.get as unknown as { mock: { calls: string[][] } }).mock.calls.length).toBe(before + 1);
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining("filter.client=Cliente+306"));
  });
});
