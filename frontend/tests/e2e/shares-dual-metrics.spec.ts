import { expect, test, type Page } from "@playwright/test";

// Feature 065 — the chart and tooltip fixes, in a real Firefox, plus the type-scale evidence.
//
// The regression is Firefox-only (a percentage height inside an auto-height flex item), so the
// band test skips every other engine. The screenshots are evidence for the closure, not a pixel
// baseline: a diff would fail on a font upgrade and pass on a structural regression (the same
// rule feature 050 set).

const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const LAYOUT_REPORT = "ventas-layout";
const CUSTOM_SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const SHOTS = "../docs/assets/shares-dual-metrics";

async function signIn(page: Page) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo electrónico").fill(SUPER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(SUPER.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).not.toHaveURL(/ingresar/);
}

async function openLayout(page: Page) {
  await signIn(page);
  await page.goto(`/r/${LAYOUT_REPORT}?${CUSTOM_SELECTION}`);
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.locator('[data-layout-id="ranking"]')).toBeVisible();
}

/** The drawn height of every bar of the horizontal chart (rounded px). */
async function barHeights(page: Page): Promise<number[]> {
  return page.locator('[data-layout-id="ranking"] svg rect').evaluateAll((rects) =>
    rects
      .map((rect) => Math.round(rect.getBoundingClientRect().height))
      .filter((height) => height > 0));
}

test.describe("horizontal bars never stretch", () => {
  test("keeps a 12–28 px band and the same card after applying and clearing a filter", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "firefox", "the regression is Firefox's percentage-height handling");
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openLayout(page);
    const card = page.locator('[data-layout-id="ranking"]');
    const before = await barHeights(page);
    expect(before.length).toBeGreaterThan(0);
    for (const height of before) expect(height).toBeGreaterThanOrEqual(12);
    for (const height of before) expect(height).toBeLessThanOrEqual(28);
    const cardHeight = Math.round((await card.boundingBox())!.height);

    // Cross-filter by clicking the first bar; the data changes, the band may not.
    await card.locator("svg rect").first().click();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    const filtered = await barHeights(page);
    expect(filtered.length).toBeGreaterThan(0);
    for (const height of filtered) expect(height).toBeLessThanOrEqual(28);
    expect(Math.round((await card.boundingBox())!.height)).toBeLessThanOrEqual(cardHeight + 1);

    // And clearing it puts the rows back without growing them.
    await page.getByRole("button", { name: /Quitar/ }).first().click();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    const cleared = await barHeights(page);
    for (const height of cleared) expect(height).toBeLessThanOrEqual(28);
    expect(Math.round((await card.boundingBox())!.height)).toBeLessThanOrEqual(cardHeight + 1);
  });
});

test.describe("the value chip is above every card", () => {
  test("is fixed, portal-rendered and inside the viewport at a card edge", async ({ page }) => {
    test.skip(test.info().project.name !== "chromium-320", "one engine proves the portal");
    test.setTimeout(120_000);
    // A narrow viewport is where a chip anchored to the mark used to leave the screen.
    await page.setViewportSize({ width: 360, height: 740 });
    await openLayout(page);
    const rect = page.locator('[data-layout-id="ranking"] svg rect').first();
    await rect.hover();
    const chip = page.locator("body > [data-value-chip]");
    await expect(chip).toBeVisible();
    const box = (await chip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(740);
    const style = await chip.evaluate((el) => ({
      position: getComputedStyle(el).position,
      zIndex: Number(getComputedStyle(el).zIndex),
    }));
    expect(style.position).toBe("fixed");
    expect(style.zIndex).toBeGreaterThanOrEqual(50);
  });

  test("portals into the maximized dialog, not behind it", async ({ page }) => {
    test.skip(test.info().project.name !== "chromium-320", "one engine proves the dialog case");
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openLayout(page);
    await page.locator('[data-maximize="ranking"]').click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();
    await dialog.locator("svg rect").first().hover();
    await expect(dialog.locator("[data-value-chip]")).toHaveCount(1);
  });
});

test.describe("the type scale is a design token", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const width of [360, 1280, 1920]) {
      test(`report at ${width}px, ${scheme}`, async ({ page }) => {
        test.skip(test.info().project.name !== "chromium-320",
                  "one project captures the evidence");
        test.setTimeout(120_000);
        await page.setViewportSize({ width, height: width >= 1280 ? 900 : 740 });
        await page.emulateMedia({ colorScheme: scheme });
        await openLayout(page);
        const title = page.locator('[data-layout-id="ranking"] h2').first();
        const size = parseFloat(await title.evaluate((el) => getComputedStyle(el).fontSize));
        // 0.75rem → 1.125rem below 1024 px, 1.25rem from 1024 px.
        expect(size).toBeGreaterThanOrEqual(width >= 1024 ? 20 : 18);
        const kpi = page.locator('[data-layout-id="resumen_kpi"] [data-kpi-value]').first();
        const kpiSize = parseFloat(await kpi.evaluate((el) => getComputedStyle(el).fontSize));
        expect(kpiSize).toBeGreaterThanOrEqual(32);
        await page.screenshot({ path: `${SHOTS}/${width}-${scheme}.png`, fullPage: false });
      });
    }
  }
});

test.describe("dashboard text size", () => {
  async function openParams(page: Page) {
    await page.getByRole("button", { name: "Parámetros", exact: true }).click();
    await expect(page.getByTestId("text-size-chips")).toBeVisible();
  }

  async function choose(page: Page, label: string) {
    await page.getByTestId("text-size-chips")
      .getByRole("button", { name: label, exact: true }).click();
  }

  const kpiLabelSize = (page: Page) =>
    page.locator("[data-kpi-card] .kpi-label").first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  test("applies grande by default, muy_grande on request, persists and resets", async ({ page }) => {
    test.skip(test.info().project.name !== "chromium-320", "one engine proves the three steps");
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openLayout(page);
    // `grande` is the installation default: the KPI label is 18 px.
    await expect.poll(() => kpiLabelSize(page)).toBe(18);
    await openParams(page);
    await choose(page, "Muy grande");
    await expect.poll(() => kpiLabelSize(page)).toBe(22);
    // The chart title follows the same step (text-2xl = 24 px from 1024 px).
    const titleSize = await page.locator('[data-layout-id="ranking"] h2').first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(titleSize).toBeGreaterThanOrEqual(24);

    // The choice is an account preference: a reload keeps it, without a URL parameter.
    await page.reload();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expect.poll(() => kpiLabelSize(page)).toBe(22);
    expect(new URL(page.url()).searchParams.get("text_size")).toBeNull();

    await openParams(page);
    await choose(page, "Predeterminado");
    await expect.poll(() => kpiLabelSize(page)).toBe(18);
  });

  test("never overflows at 360 px in any step", async ({ page }) => {
    test.skip(test.info().project.name !== "chromium-320", "one engine proves the three steps");
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 360, height: 740 });
    await openLayout(page);
    await openParams(page);
    for (const label of ["Normal", "Grande", "Muy grande"]) {
      await choose(page, label);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, label).toBeLessThanOrEqual(0);
      const card = await page.locator("[data-kpi-card]").first().evaluate((el) => ({
        scroll: el.scrollWidth,
        client: el.clientWidth,
      }));
      expect(card.scroll, label).toBeLessThanOrEqual(card.client);
    }
  });
});
