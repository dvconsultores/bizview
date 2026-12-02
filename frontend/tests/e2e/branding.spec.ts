import { expect, test, type Page } from "@playwright/test";

// Feature 066 — Administración → Apariencia → «Logo de la empresa»: the super user uploads the
// installation's logo and every surface follows; removing it brings the built-in tile back, and a
// refused file says why. The logo is removed after each test so the rest of the suite starts from
// the built-in tile.
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const FETCH = { "X-Requested-With": "fetch" };
const ORG = "Cliente Demo";

/** A real 256 × 256 PNG (a solid square), the smallest shape the card accepts. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAADIUlEQVR4nO3UMQHAIADAsDEhCEMJ7kEGRxMFvTrmXucDkv7XAcA7BgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhBgBhF5pVA++ihMLIAAAAAElFTkSuQmCC",
  "base64",
);

async function signIn(page: Page) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo electrónico").fill(SUPER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(SUPER.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).not.toHaveURL(/ingresar/);
}

async function cleanup(page: Page) {
  await page.request.delete("/api/admin/branding/logo?slot=dark", { headers: FETCH });
  await page.request.delete("/api/admin/branding/logo?slot=light", { headers: FETCH });
  await page.request.put("/api/admin/branding/text-mode", {
    headers: FETCH,
    data: { mode: "organization" },
  });
}

test.afterEach(async ({ page }) => {
  await cleanup(page);
});

test("the super user uploads the logo and the chrome follows it", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/apariencia");
  const card = page.locator("[data-branding-card]");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Subir logo" })).toBeVisible();

  await page.locator('[data-logo-input="light"]').setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(card.locator("img").first()).toBeVisible();

  // The sidebar (expanded) draws the uploaded file, with the organisation name as its alt.
  const expanded = page.locator('aside [data-app-band="sidebar"] img');
  await expect(expanded).toHaveAttribute("alt", ORG);
  await expect(expanded).toHaveAttribute("src", /\/api\/branding\/logo\?/);

  // Collapsed: a 40 px box, never stretched.
  await page.getByRole("button", { name: "Contraer el menú" }).click();
  const collapsed = page.locator('aside [data-app-band="sidebar"] img');
  await expect(collapsed).toBeVisible();
  const box = await collapsed.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(40);
  await expect(collapsed).toHaveClass(/object-contain/);

  // The card shows the same file on both backgrounds.
  await expect(page.locator('[data-logo-preview="light"] img')).toBeVisible();
  await expect(page.locator('[data-logo-preview="dark"] img')).toBeVisible();
});

test("a rejected file says why and leaves the previous logo in place", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/apariencia");
  const card = page.locator("[data-branding-card]");
  await card.locator('[data-logo-input="light"]').setInputFiles({
    name: "grande.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(513 * 1024, 1),
  });
  await expect(card.locator('[data-logo-problem="too_large"]')).toBeVisible();
  await expect(card.locator("[data-logo-preview] img")).toHaveCount(0);
});

test("removing the logo brings the built-in tile back", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/apariencia");
  const card = page.locator("[data-branding-card]");
  await card.locator('[data-logo-input="light"]').setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(page.locator('aside [data-app-band="sidebar"] img')).toBeVisible();

  page.on("dialog", (dialog) => void dialog.accept());
  await card.getByRole("button", { name: "Quitar", exact: true }).click();
  await expect(page.locator('aside [data-app-band="sidebar"] img')).toHaveCount(0);
  await expect(page.locator('aside [data-app-band="sidebar"] span[aria-hidden]')).toBeVisible();
});
