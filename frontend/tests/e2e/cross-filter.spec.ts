import { expect, test, type Page } from "@playwright/test";

// Feature 063b — a plain click accumulates, only the clicked card keeps its own dimension and every
// other card is filtered. The fixture is the owner's `ventas-marca` shape: eight donuts over four
// dimensions (`marca`, `producto`, `cliente`, `vendedor`) plus a KPI.
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas-marca";
const CLASSIC = "ventas-marca-clasico";

async function signIn(page: Page) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo electrónico").fill(SUPER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(SUPER.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).not.toHaveURL(/ingresar/);
}

const settled = async (page: Page) => {
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
};

const card = (page: Page, id: string) => page.locator(`[data-layout-id='${id}']`);

/** A donut's legend entry: its accessible name starts with the value. */
const slice = (page: Page, id: string, value: RegExp) =>
  card(page, id).getByRole("button", { name: value });

const kpi = (page: Page, label: string) =>
  page.getByRole("region", { name: "Indicadores" }).getByRole("listitem").filter({ hasText: label });

async function open(page: Page, id: string, query: string) {
  await signIn(page);
  await page.goto(`/r/${id}?${query}`);
  await settled(page);
}

test("a brand click filters every other card and keeps the clicked one's marks", async ({ page }) => {
  await open(page, REPORT, SELECTION);
  await expect(page.locator("[data-layout-type='donut']")).toHaveCount(8);
  await expect(kpi(page, "Monto")).toContainText(/26,25\sUSD/);

  await slice(page, "marca_monto", /^REVEEX/).click();
  await expect(page).toHaveURL(/filter\.marca=REVEEX/);
  await settled(page);

  // The whole dashboard is in REVEEX.
  await expect(kpi(page, "Monto")).toContainText(/20,75\sUSD/);
  await expect(card(page, "producto_monto")).toContainText("BRAVECTO");
  await expect(card(page, "producto_monto")).toContainText("VACUNA");
  await expect(card(page, "producto_monto")).not.toContainText("COLLAR");
  await expect(card(page, "cliente_monto")).toContainText("Clínica Norte");
  await expect(card(page, "cliente_monto")).not.toContainText("Clínica Este");
  await expect(card(page, "vendedor_monto")).toContainText("Ana");
  await expect(card(page, "vendedor_monto")).not.toContainText("Carla");

  // The clicked card keeps every brand; the other card on `marca` is filtered.
  await expect(slice(page, "marca_monto", /^NOVA/)).toBeVisible();
  await expect(card(page, "marca_pedidos")).not.toContainText("NOVA");

  // The chip row states the filter.
  await expect(
    page.getByRole("button", { name: "Quitar filtro Marca: REVEEX", exact: true }),
  ).toBeVisible();
});

test("a plain click accumulates products, and clicking one again removes only it", async ({ page }) => {
  await open(page, REPORT, SELECTION);
  await slice(page, "marca_monto", /^REVEEX/).click();
  await settled(page);

  await slice(page, "producto_monto", /^BRAVECTO/).click();
  await expect(page).toHaveURL(/filter\.marca=REVEEX/);
  await expect(page).toHaveURL(/filter\.producto=BRAVECTO/);
  await settled(page);
  await expect(kpi(page, "Monto")).toContainText(/16,50\sUSD/);
  // The product card is the source now: it keeps every product of the brand.
  await expect(slice(page, "producto_monto", /^VACUNA/)).toBeVisible();

  // A second product joins the selection without Ctrl.
  await slice(page, "producto_monto", /^VACUNA/).click();
  await expect(page).toHaveURL(/filter\.producto=BRAVECTO/);
  await expect(page).toHaveURL(/filter\.producto=VACUNA/);
  await settled(page);
  await expect(kpi(page, "Monto")).toContainText(/20,75\sUSD/);
  const both = page.getByRole("button", { name: "Quitar el filtro Producto", exact: true });
  await expect(both).toContainText("Producto: 2 seleccionados");

  // Clicking a selected value takes only that value out.
  await slice(page, "producto_monto", /^BRAVECTO/).click();
  await expect(page).toHaveURL(/filter\.producto=VACUNA/);
  await expect(page).not.toHaveURL(/filter\.producto=BRAVECTO/);
  await settled(page);
  await expect(kpi(page, "Monto")).toContainText(/4,25\sUSD/);
  await expect(page.getByRole("button", { name: "Quitar filtro Producto: VACUNA" })).toBeVisible();

  // Limpiar removes everything, in one step.
  await page.getByRole("button", { name: "Limpiar", exact: true }).click();
  await expect(page).not.toHaveURL(/filter\./);
  await settled(page);
  await expect(kpi(page, "Monto")).toContainText(/26,25\sUSD/);
  await expect(page.getByRole("button", { name: "Limpiar", exact: true })).toHaveCount(0);
});

test("a multi-value chip opens its values and removes one", async ({ page }) => {
  await open(page, REPORT, SELECTION);
  await slice(page, "producto_monto", /^BRAVECTO/).click();
  await settled(page);
  await slice(page, "producto_monto", /^VACUNA/).click();
  await settled(page);

  const chip = page.getByRole("button", { name: "Quitar el filtro Producto", exact: true });
  await expect(chip).toContainText("Producto: 2 seleccionados");
  await chip.click();
  await page.getByRole("button", { name: "Quitar filtro Producto: VACUNA", exact: true }).click();
  await expect(page).toHaveURL(/filter\.producto=BRAVECTO/);
  await expect(page).not.toHaveURL(/filter\.producto=VACUNA/);
  await settled(page);
  await expect(kpi(page, "Monto")).toContainText(/16,50\sUSD/);
});

test("a reload keeps the filters and leaves every card filtered", async ({ page }) => {
  await open(page, REPORT, `${SELECTION}&filter.marca=REVEEX`);
  await expect(kpi(page, "Monto")).toContainText(/20,75\sUSD/);
  // No card is the source after a reload: the brand card is filtered like the rest.
  await expect(card(page, "marca_monto")).not.toContainText("NOVA");
  await expect(card(page, "marca_pedidos")).not.toContainText("NOVA");
  await expect(
    page.getByRole("button", { name: "Quitar filtro Marca: REVEEX", exact: true }),
  ).toBeVisible();
});

test("cross_filter_mode: replace restores the single-selection click", async ({ page }) => {
  await open(page, CLASSIC, SELECTION);
  await slice(page, "marca_monto", /^REVEEX/).click();
  await expect(page).toHaveURL(/filter\.marca=REVEEX/);
  await settled(page);
  // The classic gesture replaced the brand: the product click leaves only the product filter.
  await slice(page, "producto_monto", /^BRAVECTO/).click();
  await expect(page).not.toHaveURL(/filter\.marca=/);
  await expect(page).toHaveURL(/filter\.producto=BRAVECTO/);
  await settled(page);
  await expect(page.getByRole("button", { name: "Quitar filtro Producto: BRAVECTO" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quitar filtro Marca: REVEEX" })).toHaveCount(0);
});

test("the dashboard never prints the layout warnings", async ({ page }) => {
  // The fixture declares a `line` over an unordered dimension on purpose: the project validator
  // warns `layout_chart_unsuitable`, and that note belongs to the editor's Problemas panel.
  await open(page, CLASSIC, SELECTION);
  await expect(page.getByText("Avisos del layout")).toHaveCount(0);
  await expect(card(page, "aviso")).toBeVisible();
});
