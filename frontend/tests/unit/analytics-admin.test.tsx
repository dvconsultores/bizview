import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  status: vi.fn(),
  setMy: vi.fn(),
}));
vi.mock("../../src/api/client", () => ({ api: mocks, ApiError: class ApiError extends Error {} }));
vi.mock("../../src/api/analytics", () => ({
  fetchAnalyticsStatus: mocks.status,
  setMyAnalytics: mocks.setMy,
}));

import { AnalyticsAdminCard } from "../../src/components/analytics/AnalyticsAdminCard";
import { AnalyticsProfileCard } from "../../src/components/analytics/AnalyticsProfileCard";
import { t } from "../../src/i18n/es";

const settings = { enabled: true, spoken_replies: true, monthly_questions: 300,
  store_questions: true, retention_days: 30 };
const admin = { settings, asr_configured: true, model_configured: true,
  outcomes: [{ outcome: "answered", count: 2 }] };
const status = { installed: true, granted: true, self_disabled: false, enabled: true,
  reason: null, spoken_replies: true, questions: { used: 3, limit: 100, left: 97 },
  limits: { max_seconds: 30, max_bytes: 1024, max_ranking: 10 } };

let container: HTMLDivElement;
let root: Root | null = null;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.get.mockReset();
  mocks.patch.mockReset();
  mocks.del.mockReset();
  mocks.status.mockReset();
  mocks.setMy.mockReset();
  mocks.get.mockImplementation(async (path: string) =>
    path.includes("questions") ? { items: [{ id: 1, question: "¿Total?", outcome: "answered" }] }
      : admin);
  mocks.patch.mockResolvedValue(admin);
  mocks.del.mockResolvedValue({ removed: 1 });
  mocks.status.mockResolvedValue(status);
  mocks.setMy.mockResolvedValue({ enabled: false });
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container.remove();
});

describe("analytics admin and profile controls", () => {
  it("shows settings, review rows and saves the spoken toggle", async () => {
    await act(async () => root?.render(<AnalyticsAdminCard />));
    await act(async () => {});
    expect(container.textContent).toContain(t.analytics.review.title);
    expect(container.textContent).toContain("¿Total?");
    const spoken = container.querySelector(
      `button[aria-label="${t.analytics.admin.spoken}"]`) as HTMLButtonElement;
    await act(async () => spoken.click());
    expect(mocks.patch).toHaveBeenCalledWith("/api/admin/analytics", { spoken_replies: false });
  });

  it("saves the retention window and the monthly installation limit", async () => {
    await act(async () => root?.render(<AnalyticsAdminCard />));
    await act(async () => {});
    const inputs = [...container.querySelectorAll("input[type=number]")];
    const retention = inputs.find((input) =>
      input.closest("label")?.textContent?.includes(t.analytics.admin.retention));
    const monthly = inputs.find((input) =>
      input.closest("label")?.textContent?.includes(t.analytics.admin.monthly));
    expect(retention && monthly).toBeTruthy();
    retention!.value = "45";
    await act(async () => {
      retention!.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(mocks.patch).toHaveBeenCalledWith("/api/admin/analytics", { retention_days: 45 });
    monthly!.value = "500";
    await act(async () => {
      monthly!.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(mocks.patch).toHaveBeenCalledWith("/api/admin/analytics", { monthly_questions: 500 });
  });

  it("purges reviewed questions through the dedicated action", async () => {
    await act(async () => root?.render(<AnalyticsAdminCard />));
    await act(async () => {});
    const purge = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(t.analytics.review.purge));
    expect(purge).toBeTruthy();
    await act(async () => purge!.click());
    expect(mocks.del).toHaveBeenCalledWith("/api/admin/analytics/questions");
    expect(container.textContent).toContain(t.analytics.review.empty);
  });

  it("turns analytics off for the reader without changing the admin grant", async () => {
    await act(async () => root?.render(<AnalyticsProfileCard />));
    await act(async () => {});
    expect(container.textContent).toContain("3 de 100");
    const toggle = container.querySelector(
      `button[aria-label="${t.analytics.profile.switch}"]`) as HTMLButtonElement;
    await act(async () => toggle.click());
    expect(mocks.setMy).toHaveBeenCalledWith(false);
  });
});
