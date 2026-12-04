import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Feature 064 — the rows behind a card, without leaving the dashboard.
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas-layout";

async function signIn(page: Page) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo electrónico").fill(SUPER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(SUPER.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).not.toHaveURL(/ingresar/);
}

async function open(page: Page) {
  await signIn(page);
  await page.goto(`/r/${REPORT}?${SELECTION}`);
  const overlay = page.locator("[aria-busy=true]");
  await expect(overlay).toHaveCount(0);
}


test.describe("view as table", () => {
  test.use({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });

  test("opens from the icon, filters rows and round-trips through ?tabla=", async ({ page }) => {
    await open(page);
    await page.locator('[data-table-action="ranking"]').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { level: 2 })).toHaveText(/^Datos: /);
    await expect(dialog.getByRole("cell", { name: "Alimento premium" })).toBeVisible();
    await expect(page).toHaveURL(/tabla=ranking/);

    await dialog.getByLabel("Buscar en la tabla").fill("vacuna");
    await expect(dialog.getByRole("cell", { name: "Alimento premium" })).toHaveCount(0);
    await expect(dialog.getByRole("cell", { name: "Vacuna triple" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).not.toHaveURL(/tabla=/);
  });

  test("double-click and T open the same table", async ({ page }) => {
    await open(page);
    const card = page.locator('[data-layout-id="ranking"]');
    await card.dblclick({ position: { x: 10, y: 10 } });
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await card.click({ position: { x: 10, y: 10 } });
    await card.press("t");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("the maximized card keeps the table across arrows", async ({ page }) => {
    await open(page);
    await page.goto(`/r/${REPORT}?${SELECTION}&ampliar=ranking&tabla=ranking`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const table = dialog.getByRole("button", { name: "Tabla", exact: true });
    await expect(table).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/tabla=/);
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("is accessible in both themes", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      await page.locator('[data-table-action="ranking"]').click();
      const results = await new AxeBuilder({ page }).include("[data-card-dialog]")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id)).toEqual([]);
    }
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("the search takes a row of its own and count + copy + download the 3 columns below", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await open(page);
    await page.locator('[data-layout-id="ranking"] button[aria-expanded]').click();
    await page.getByRole("button", { name: "Ver como tabla", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const measured = await page.evaluate(() => {
      const toolbar = document.querySelector<HTMLElement>("[data-table-toolbar]");
      if (!toolbar) return null;
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
                 width: rect.width, height: rect.height,
                 center: rect.top + rect.height / 2 };
      };
      const search = toolbar.querySelector<HTMLInputElement>('input[type="search"]');
      const count = toolbar.querySelector<HTMLElement>("[data-card-data-count]");
      const actions = [...toolbar.querySelectorAll<HTMLButtonElement>("button")];
      const toolbarBox = box(toolbar);
      return {
        toolbar: toolbarBox,
        search: search ? box(search) : null,
        count: count ? box(count) : null,
        actions: actions.map((button) => ({
          ...box(button),
          label: button.getAttribute("aria-label"),
          textVisible: [...button.querySelectorAll("span")].some((span) => getComputedStyle(span).display !== "none"),
        })),
        viewport: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      };
    });
    expect(measured).not.toBeNull();
    // Convergence of 064 (owner, 2026-12-04): the search had one row split into four squeezed
    // columns. Now it is one column on its own row, and the second row is exactly three columns.
    const secondRow = [measured!.count!.center, ...measured!.actions.map((action) => action.center)];
    expect(Math.max(...secondRow) - Math.min(...secondRow), "count + actions share one row")
      .toBeLessThanOrEqual(2);
    expect(measured!.search!.bottom, "the search keeps a row of its own")
      .toBeLessThanOrEqual(Math.min(measured!.count!.top, measured!.actions[0].top) + 1);
    expect(measured!.search!.width, "the search takes the dialog's width")
      .toBeGreaterThanOrEqual(measured!.toolbar.width - 2);
    // Three columns: the count opens the row, the download closes it, copy sits in the middle.
    expect(measured!.count!.left - measured!.toolbar.left).toBeLessThanOrEqual(2);
    expect(measured!.toolbar.right - measured!.actions[1].right).toBeLessThanOrEqual(2);
    expect(measured!.actions[0].center, "copy is the middle column")
      .toBeGreaterThan(measured!.count!.right);
    expect(measured!.actions).toHaveLength(2);
    for (const action of measured!.actions) {
      expect(action.height, "44 px touch target").toBeGreaterThanOrEqual(43);
      expect(action.width).toBeGreaterThanOrEqual(43);
      expect(action.label).toBeTruthy();
      expect(action.textVisible, "labels collapse to icons on a phone").toBe(false);
    }
    expect(measured!.scrollWidth).toBeLessThanOrEqual(measured!.viewport);
  });

  test("the table scrolls inside the dialog, never the page", async ({ page }) => {
    await open(page);
    // Phones keep the menu item, not the icon.
    await page.locator('[data-layout-id="ranking"] button[aria-expanded]').click();
    await page.getByRole("button", { name: "Ver como tabla", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(() => page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await expect(page.locator("[data-card-data-scroll]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tabla", exact: true })).toHaveCount(0);
  });
});

test.describe("shares and totals (feature 067)", () => {
  test.use({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });

  test("every table carries a share per additive metric and a pinned totals row", async ({ page }) => {
    await open(page);
    await page.locator('[data-table-action="ranking"]').click();
    const dialog = page.getByRole("dialog");
    // The ranking view draws `net_sales`: its dialog adds that metric's share right after it.
    await expect(dialog.getByRole("columnheader", { name: "Ventas netas" })).toBeVisible();
    await expect(dialog.getByRole("columnheader", { name: "% Ventas netas" })).toBeVisible();
    const totals = dialog.locator("[data-card-data-totals]");
    await expect(totals).toBeVisible();
    await expect(totals).toContainText("Total");
    await expect(totals).toContainText("100 %");
    // The layout's list is not cut, so there is no truncation caption.
    await expect(dialog.locator("[data-card-data-caption]")).toHaveCount(0);
  });

  test("the totals row stays visible after a sort and on a phone", async ({ page }) => {
    await open(page);
    await page.locator('[data-table-action="ranking"]').click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^% Ventas netas/ }).click();
    await expect(dialog.locator("[data-card-data-totals]")).toBeVisible();

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(dialog.locator("[data-card-data-totals]")).toBeInViewport();
    const results = await new AxeBuilder({ page }).include("[data-card-dialog]")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id)).toEqual([]);
  });
});
