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
/** 43 % and 2 % of 10.000, plus 23 more rows so the view has 25 and the legend 11. */
const VALUES = [
  4300, 200, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150, 100, 80, 60, 50,
  40, 30, 20, 10, 5, 3, 2,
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
        ...(component.type === "donut" ? { top_n: 10, labels: "percent", span: 6 } : {}),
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
        value: VALUES[index] ?? 0,
        share: 0,
        previous: VALUES[index] ?? 0,
        change: { pct: 4.2, new: false },
      }));
      view.items = items;
      view.total = { ...(view.total ?? {}), [metric]: items.reduce((sum, item) => sum + Number(item.value), 0) };
      view.summary = `${view.dimension_label ?? "Producto"}: 25 filas; máximo 4.300 en ${PRODUCTS[0]}.`;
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

  test("slice labels contrast on their slice, fit, and never intersect", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await openFixture(page);

    const measure = () => page.evaluate(() => {
      const parse = (value: string): [number, number, number] | null => {
        const rgb = /rgba?\(([^)]+)\)/i.exec(value);
        if (rgb) {
          const parts = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
          return parts.length >= 3 ? [parts[0], parts[1], parts[2]] : null;
        }
        const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim());
        return hex ? [Number.parseInt(hex[1], 16), Number.parseInt(hex[2], 16), Number.parseInt(hex[3], 16)] : null;
      };
      const channel = (n: number) => {
        const s = n / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const luminance = (rgb: [number, number, number]) =>
        0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
      const ratio = (a: [number, number, number], b: [number, number, number]) => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (high + 0.05) / (low + 0.05);
      };
      const intersects = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

      const failures: string[] = [];
      const overlaps: string[] = [];
      let twoPercent = 0;
      let fortyThree = 0;
      for (const card of [...document.querySelectorAll<HTMLElement>("[data-layout-type='donut']")]) {
        const fills = [...card.querySelectorAll<SVGElement>("[data-fill-key]")];
        const textNodes = [...card.querySelectorAll<SVGTextElement>("[data-slice-label-text]")];
        const boxes: DOMRect[] = [];
        for (const text of textNodes) {
          const clean = (text.textContent ?? "").replace(/\s+/g, " ").trim();
          if (clean === "2 %") twoPercent += 1;
          if (clean === "43 %") fortyThree += 1;
          const group = text.closest<SVGGElement>("[data-slice-label]");
          const key = group?.getAttribute("data-slice-label") ?? "";
          const path = fills.find((element) => element.getAttribute("data-fill-key") === key);
          const pill = group?.querySelector<SVGRectElement>("[data-slice-pill]");
          const ink = parse(getComputedStyle(text).fill);
          const fill = path ? parse(getComputedStyle(path).fill) : null;
          if (!ink || !fill) {
            failures.push(`${key}: unresolved fill or ink`);
          } else if (pill) {
            if (ratio(ink, [255, 255, 255]) > 1.01) failures.push(`${key}: pill ink is not white`);
          } else if (ratio(ink, fill) < 4.5) {
            failures.push(`${key}: ${ratio(ink, fill).toFixed(2)}:1`);
          }
          const box = text.getBoundingClientRect();
          const cardBox = card.getBoundingClientRect();
          if (box.left < cardBox.left - 1 || box.right > cardBox.right + 1
              || box.top < cardBox.top - 1 || box.bottom > cardBox.bottom + 1) {
            failures.push(`${key}: label leaves the card`);
          }
          for (const other of boxes) {
            if (intersects(box, other)) overlaps.push(`${key}: label box intersects a neighbour`);
          }
          boxes.push(box);
        }
      }
      return { failures, overlaps, twoPercent, fortyThree, labels: document.querySelectorAll("[data-slice-label-text]").length };
    });

    for (const theme of THEMES) {
      await page.emulateMedia({ colorScheme: theme });
      await settled(page);
      const result = await measure();
      expect(result.failures, `${theme}: ${result.failures.join("\n")}`).toEqual([]);
      expect(result.overlaps, `${theme}: ${result.overlaps.join("\n")}`).toEqual([]);
      expect(result.twoPercent, `${theme}: a 2 % slice draws no label`).toBe(0);
      expect(result.fortyThree, `${theme}: a 43 % slice draws its label`).toBeGreaterThan(0);
      expect(result.labels, `${theme}: the fixture must actually draw labels`).toBeGreaterThan(0);
    }
  });


  test("captures the labelled donut at 393 and 1280, both themes, normal and filtered", async ({ page }, testInfo) => {
    test.slow();
    await installFixture(page);
    await signIn(page);
    for (const width of [393, 1280] as const) {
      for (const theme of THEMES) {
        for (const filtered of [false, true] as const) {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: theme });
          await page.goto(`/r/${REPORT}?${SELECTION}`);
          await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
          await settled(page);
          if (filtered) {
            await page.locator('[data-layout-id="marca_monto"] [data-part="legend"] button').first().click();
            await expect(page).toHaveURL(/filter\.marca=/);
            await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
            await settled(page);
          }
          const card = page.locator('[data-layout-id="marca_monto"]');
          const name = `label-${width}-${theme}-${filtered ? "filtered" : "normal"}.png`;
          const image = await card.screenshot();
          await testInfo.attach(name, { body: image, contentType: "image/png" });
          await expect(card).toHaveScreenshot(name, { maxDiffPixelRatio: 0.01 });
        }
      }
    }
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
