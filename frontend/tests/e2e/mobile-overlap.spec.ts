import { expect, test, type Page } from "@playwright/test";
import { expectNoCardOverlap } from "./support/card-overlap";

/**
 * Feature 068 — the production hotfix's geometry net.
 *
 * The owner's evidence (2026-12-03, Android phone ≈ 393 px) is a `ventas-marca`-shaped dashboard with
 * four KPIs and eight donuts. The seeded report already has the eight donuts and four dimensions
 * used by the cross-filter suite; this spec intercepts its definition and payload to give it the
 * same shape as production (four KPIs, 25-row views, long product names, 11 legend rows) without
 * changing the shared fixture or the database.
 */
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas-marca";
const WIDTHS = [360, 393, 414, 768, 1280, 1920] as const;
const THEMES = ["light", "dark"] as const;
/** Long names from the owner's production screenshot, plus a numeric tail for 25 rows. */
const PRODUCTS = [
  "BIOLOGICOS FORTE", "BIOX Y ADAMS", "BIOLOGICOS PROVIACOL FORTE", "ALIMENTO PREMIUM",
  "VACUNA TRIPLE CANINA", "COLLAR ANTIPULGAS", "DESPARASITANTE ORAL", "SHAMPOO MEDICADO",
  "VITAMINAS PARA AVES", "ANTIBIOTICO DE LARGA ACCION", "SUPLEMENTO MINERAL", "CREMA DERMATOLOGICA",
  "JERINGA DESECHABLE", "GASA ESTERIL", "ALCOHOL ETILICO", "SOLUCION SALINA",
  "GUANTES DE EXAMEN", "TERMOMETRO DIGITAL", "CAMPO QUIRURGICO", "SUTURA ABSORBIBLE",
  "ANESTESICO LOCAL", "ELECTROLITOS ORALES", "PIPETA DOSIFICADORA", "CEPILLO DENTAL CANINO",
  "ARENA SANITARIA",
];

const settled = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

async function signIn(page: Page) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo electrónico").fill(SUPER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(SUPER.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).not.toHaveURL(/ingresar/);
}

/** The definition and the payload are mutated in flight: four KPIs, eight donuts, 25 ranking rows. */
async function installFixture(page: Page) {
  await page.route(/\/api\/reports\/ventas-marca(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      layout?: { web?: { components?: Record<string, unknown>[] } };
    };
    const original = body.layout?.web?.components ?? [];
    const donuts = original.filter((component) => component.type === "donut").slice(0, 8);
    const kpis = ["monto", "pedidos", "monto", "pedidos"].map((metric, index) => ({
      id: `kpi_${index + 1}`,
      type: "kpi",
      view: "resumen",
      metric,
      span: 3,
      delta: "previous_period",
    }));
    if (body.layout?.web) {
      body.layout.web.components = [...kpis, ...donuts].map((component) => ({
        ...component,
        ...(component.type === "donut" ? { top_n: 10 } : {}),
      }));
    }
    await route.fulfill({ response, json: body });
  });

  await page.route(/\/api\/reports\/ventas-marca\/data(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      views?: {
        type?: string;
        id?: string;
        metric?: string;
        dimension_label?: string;
        items?: Record<string, unknown>[];
        total?: Record<string, number | null>;
        summary?: string;
      }[];
    };
    for (const view of body.views ?? []) {
      if (view.type !== "ranking" || !view.metric) continue;
      const metric = view.metric;
      const items = PRODUCTS.map((product, index) => ({
        key: product,
        filter: product,
        value: 3954 - index * 113,
        share: 0,
        previous: 3500 - index * 100,
        change: { pct: 4.2, new: false },
      }));
      view.items = items;
      view.total = { ...(view.total ?? {}), [metric]: items.reduce((sum, item) => sum + Number(item.value), 0) };
      view.summary = `${view.dimension_label ?? "Producto"}: 25 filas; máximo 3.954 en ${PRODUCTS[0]}.`;
    }
    await route.fulfill({ response, json: body });
  });
}

async function openFixture(page: Page) {
  await installFixture(page);
  await signIn(page);
  await page.goto(`/r/${REPORT}?${SELECTION}`);
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.locator("[data-layout-type='donut']")).toHaveCount(8);
  await expect(page.locator("[data-layout-type='kpi']")).toHaveCount(4);
  await settled(page);
}

test.describe("the card layout on a phone (feature 068)", () => {
  for (const width of WIDTHS) {
    test(`no card part overlaps its card at ${width} px, both themes`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFixture(page);

      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await settled(page);
        await expectNoCardOverlap(page);
      }
    });
  }

  test("at 360 px the ring is inside the card, below the header, and the legend is below it", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openFixture(page);

    const geometry = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('[data-layout-id="marca_monto"]');
      if (!card) return null;
      const header = card.querySelector<HTMLElement>('[data-part="header"]');
      const figure = card.querySelector<HTMLElement>('[data-part="figure"]');
      const legend = card.querySelector<HTMLElement>('[data-part="legend"]');
      const caption = card.querySelector<HTMLElement>('[data-part="caption"]');
      const cardBox = card.getBoundingClientRect();
      const content = getComputedStyle(card);
      const paddingLeft = parseFloat(content.paddingLeft);
      const paddingRight = parseFloat(content.paddingRight);
      return {
        card: { top: cardBox.top, bottom: cardBox.bottom, left: cardBox.left, right: cardBox.right },
        contentWidth: cardBox.width - paddingLeft - paddingRight,
        headerBottom: header?.getBoundingClientRect().bottom ?? null,
        figure: figure ? {
          top: figure.getBoundingClientRect().top,
          width: figure.getBoundingClientRect().width,
          height: figure.getBoundingClientRect().height,
          left: figure.getBoundingClientRect().left,
          right: figure.getBoundingClientRect().right,
        } : null,
        legendTop: legend?.getBoundingClientRect().top ?? null,
        captionTop: caption?.getBoundingClientRect().top ?? null,
      };
    });
    expect(geometry, "the fixture must declare marca_monto").not.toBeNull();
    expect(geometry!.figure, "the donut must draw a ring").not.toBeNull();
    expect(geometry!.figure!.width).toBeLessThanOrEqual(geometry!.contentWidth + 1);
    expect(Math.abs(geometry!.figure!.width - geometry!.figure!.height)).toBeLessThanOrEqual(1);
    expect(geometry!.figure!.top).toBeGreaterThanOrEqual(geometry!.headerBottom! + 11);
    expect(geometry!.legendTop).toBeGreaterThanOrEqual(geometry!.figure!.top + geometry!.figure!.height - 1);
    expect(geometry!.captionTop).toBeGreaterThanOrEqual(geometry!.legendTop!);
    expect(geometry!.figure!.left).toBeGreaterThanOrEqual(geometry!.card.left - 1);
    expect(geometry!.figure!.right).toBeLessThanOrEqual(geometry!.card.right + 1);
  });

  test("the cross-filtered dashboard keeps the same anatomy", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await openFixture(page);
    const legend = page.locator('[data-layout-id="marca_monto"] [data-part="legend"] button').first();
    await legend.click();
    await expect(page).toHaveURL(/filter\.marca=/);
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await settled(page);
    await expectNoCardOverlap(page);
  });

  test("captures the eight donut cards at 393 px in both themes", async ({ page }, testInfo) => {
    test.slow();
    await page.setViewportSize({ width: 393, height: 851 });
    await openFixture(page);
    const cards = page.locator("[data-layout-type='donut']");
    await expect(cards).toHaveCount(8);

    for (const theme of THEMES) {
      await page.emulateMedia({ colorScheme: theme });
      await settled(page);
      for (let index = 0; index < 8; index += 1) {
        const card = cards.nth(index);
        const id = (await card.getAttribute("data-layout-id")) ?? `donut-${index}`;
        const name = `${id}-${theme}.png`;
        const image = await card.screenshot();
        await testInfo.attach(name, { body: image, contentType: "image/png" });
        // The 16 baselines are committed under `mobile-overlap.spec.ts-snapshots/`; regenerate them
        // with `npx playwright test tests/e2e/mobile-overlap.spec.ts --project=chromium-393
        // --update-snapshots` only when the card's intended look changes.
        await expect(card).toHaveScreenshot(name, { maxDiffPixelRatio: 0.01 });
      }
    }
  });
});
