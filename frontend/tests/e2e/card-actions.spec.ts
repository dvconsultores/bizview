import { expect, test, type Page } from "@playwright/test";
import { expectNoCardOverlap } from "./support/card-overlap";

/**
 * Convergence of 056/064 — the compact card action toolbar, measured.
 *
 * The owner's evidence (2026-12-04, production `/r/ventas-marca`, desktop): the three actions sat
 * ~50 px apart across the top-right corner of every card, and on KPI cards they crowded the title.
 * This spec is the geometric oracle for the fixed contract: one 88 px group of 28 px buttons with a
 * 2 px gap and 16 px icons, a 44 px tall touch target below 640 px, no overlap with the title (the
 * 068 helper), and the same toolbar on a KPI and a donut card in both themes.
 */
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas-marca";
const THEMES = ["light", "dark"] as const;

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

async function openReport(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await signIn(page);
  await page.goto(`/r/${REPORT}?${SELECTION}`);
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.locator("[data-card-actions]").first()).toBeVisible();
  await settled(page);
}

/** Every toolbar on the page, with the geometry of its buttons. */
async function toolbars(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-card-actions]")]
    .map((toolbar) => {
      const box = toolbar.getBoundingClientRect();
      const buttons = [...toolbar.querySelectorAll<HTMLElement>("button")].map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          left: Math.round(rect.left), right: Math.round(rect.right),
          top: Math.round(rect.top), bottom: Math.round(rect.bottom),
          width: Math.round(rect.width), height: Math.round(rect.height),
          table: button.hasAttribute("data-table-action"),
          maximize: button.hasAttribute("data-maximize"),
        };
      });
      return {
        width: Math.round(box.width),
        buttons,
        card: toolbar.closest<HTMLElement>("[data-card]")?.getAttribute("data-layout-id")
          ?? toolbar.closest<HTMLElement>("[data-card]")?.getAttribute("data-kpi-card")
          ?? "card",
      };
    }));
}

test.describe("the compact card action toolbar", () => {
  for (const width of [1280, 1920] as const) {
    test(`keeps the icons 8 px apart in a toolbar no wider than 96 px at ${width}`, async ({ page }) => {
      await openReport(page, width);
      const all = await toolbars(page);
      expect(all.length).toBeGreaterThan(0);

      for (const toolbar of all) {
        // One toolbar, three 28 px buttons, menu last.
        expect(toolbar.buttons.length, `${toolbar.card}: three actions`).toBe(3);
        const [table, maximize, menu] = toolbar.buttons;
        expect(table.table, `${toolbar.card}: Ver como tabla first`).toBe(true);
        expect(maximize.maximize, `${toolbar.card}: Ampliar second`).toBe(true);
        expect(menu.table || menu.maximize, `${toolbar.card}: ⋯ last`).toBe(false);

        // 3 × 28 + 2 × 2 = 88 px, inside the 96 px budget.
        expect(toolbar.width, `${toolbar.card}: toolbar width`).toBeLessThanOrEqual(96);
        for (const button of toolbar.buttons) {
          expect(button.width, `${toolbar.card}: 28 px button`).toBe(28);
          expect(button.height, `${toolbar.card}: 28 px button`).toBe(28);
        }
        // The owner's defect: ~50 px between icons. Now 2 px, never more than 8.
        for (let index = 1; index < toolbar.buttons.length; index += 1) {
          const gap = toolbar.buttons[index].left - toolbar.buttons[index - 1].right;
          expect(gap, `${toolbar.card}: gap between actions ${index - 1} and ${index}`)
            .toBeGreaterThanOrEqual(0);
          expect(gap, `${toolbar.card}: gap between actions ${index - 1} and ${index}`)
            .toBeLessThanOrEqual(8);
        }
        // And the group ends at the card's content edge, not scattered across the corner.
        for (let index = 1; index < toolbar.buttons.length; index += 1) {
          expect(toolbar.buttons[index].top, `${toolbar.card}: one row`).toBe(toolbar.buttons[0].top);
        }
      }
    });
  }

  test("keeps a 44 px touch target on every action at 393 px", async ({ page }) => {
    await openReport(page, 393);
    const measured = await page.evaluate(() => {
      /** Probe the effective hit area: the button's ::after carries it past the 28 px visual. */
      const hitHeight = (button: HTMLElement): number => {
        const rect = button.getBoundingClientRect();
        const x = Math.round(rect.left + rect.width / 2);
        const centre = Math.round(rect.top + rect.height / 2);
        const holds = (y: number) => {
          const node = document.elementFromPoint(x, y);
          return !!node && (node === button || button.contains(node));
        };
        let up = 0;
        while (up < 30 && holds(centre - up - 1)) up += 1;
        let down = 0;
        while (down < 30 && holds(centre + down + 1)) down += 1;
        return up + down + 1;
      };
      return [...document.querySelectorAll<HTMLElement>("[data-card-actions]")]
        .flatMap((toolbar) => [...toolbar.querySelectorAll<HTMLElement>("button")]
          .map((button) => ({
            width: Math.round(button.getBoundingClientRect().width),
            height: Math.round(button.getBoundingClientRect().height),
            hitHeight: hitHeight(button),
          })));
    });
    expect(measured.length).toBeGreaterThan(0);
    for (const button of measured) {
      // The visual stays 28 px so the toolbar is 88 px wide…
      expect(button.width).toBe(28);
      expect(button.height).toBe(28);
      // …while the touch target reaches the platform's 44 px vertically.
      expect(button.hitHeight, "the ::after carries a 44 px target").toBeGreaterThanOrEqual(44);
    }
  });

  test("never covers a card title, at every width and theme (feature 068 helper)", async ({ page }) => {
    for (const width of [393, 768, 1280] as const) {
      await openReport(page, width);
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await settled(page);
        await expectNoCardOverlap(page);
      }
    }
  });

  test("draws the same toolbar on a KPI and a donut card, both themes", async ({ page }) => {
    await openReport(page, 1280);
    for (const theme of THEMES) {
      await page.emulateMedia({ colorScheme: theme });
      await settled(page);
      const kpi = page.locator("[data-layout-type='kpi']").first();
      const donut = page.locator("[data-layout-type='donut']").first();
      for (const card of [kpi, donut]) {
        const toolbar = card.locator("[data-card-actions]");
        await expect(toolbar).toBeVisible();
        await expect(toolbar.locator("button")).toHaveCount(3);
      }
    }
  });

  test("captures a KPI and a donut card at 393 and 1280, both themes", async ({ page }, testInfo) => {
    test.slow();
    for (const width of [393, 1280] as const) {
      await openReport(page, width);
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await settled(page);
        for (const [kind, selector] of [["kpi", "[data-layout-type='kpi']"], ["donut", "[data-layout-type='donut']"]] as const) {
          const card = page.locator(selector).first();
          const name = `card-actions-${kind}-${width}-${theme}.png`;
          const image = await card.screenshot();
          await testInfo.attach(name, { body: image, contentType: "image/png" });
          // Committed under `card-actions.spec.ts-snapshots/`; regenerate with
          // `npx playwright test tests/e2e/card-actions.spec.ts --project=chromium-393
          // --update-snapshots` when the card's intended look changes.
          await expect(card).toHaveScreenshot(name, { maxDiffPixelRatio: 0.01 });
        }
      }
    }
  });
});
