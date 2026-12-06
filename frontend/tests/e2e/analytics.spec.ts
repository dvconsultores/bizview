import { expect, test, type Page } from "@playwright/test";

/** Feature 076 — ask one analytics question and prove the report URL never changes. */
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas";
const headers = { "X-Requested-With": "fetch" };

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

test.describe("analytics questions", () => {
  test.skip(({ browserName }) => browserName !== "chromium",
            "fake audio capture is Chromium-only");

  test.beforeEach(async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium-393",
              "the phone project is the analytics target");
    await context.grantPermissions(["microphone"]);
    await signIn(page);
    await page.request.post("/api/test/analytics/enable", {
      headers, data: { email: SUPER.email },
    });
    await page.request.post("/api/test/voice/asr", {
      headers, data: { text: "total de ventas netas" },
    });
  });

  test("answers in the panel without changing the report URL", async ({ page }) => {
    await page.goto(`/r/${REPORT}?${SELECTION}`);
    await settled(page);
    const before = page.url();

    await page.getByRole("button", { name: "Preguntar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Preguntas analíticas" })).toBeVisible();
    await page.getByRole("button", { name: "Grabar pregunta", exact: true }).click();
    await expect(page.getByText("Escuchando…")).toBeVisible();
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "Detener y responder", exact: true }).click();
    const answer = page.getByTestId("analytics-answer");
    await expect(answer).toBeVisible();
    await expect(answer).toContainText("Ventas netas");
    await expect(page.getByTestId("analytics-scope")).toContainText("Ventas");
    expect(page.url()).toBe(before);
  });

  test("clarifies a ranking and applies the chosen interpretation", async ({ page }) => {
    await page.request.post("/api/test/voice/asr", {
      headers, data: { text: "top de ventas" },
    });
    await page.goto(`/r/${REPORT}?${SELECTION}`);
    await settled(page);
    const before = page.url();
    await page.getByRole("button", { name: "Preguntar", exact: true }).click();
    await page.getByRole("button", { name: "Grabar pregunta", exact: true }).click();
    await expect(page.getByText("Escuchando…")).toBeVisible();
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "Detener y responder", exact: true }).click();
    const clarify = page.getByTestId("analytics-clarify");
    await expect(clarify).toBeVisible();
    await clarify.getByRole("button").first().click();
    await expect(page.getByTestId("analytics-answer")).toBeVisible();
    expect(page.url()).toBe(before);
  });

  test("fits the report header and panel at 360 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/r/${REPORT}?${SELECTION}`);
    await settled(page);
    const trigger = page.getByRole("button", { name: "Preguntar", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(page.getByRole("heading", { name: "Preguntas analíticas" })).toBeVisible();
    const button = page.getByRole("button", { name: "Grabar pregunta", exact: true });
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(360);
  });

  test("offers copy and an opt-in spoken replay", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.request.post("/api/test/analytics/enable", {
      headers, data: { email: SUPER.email, spoken: true },
    });
    await page.goto(`/r/${REPORT}?${SELECTION}`);
    await settled(page);
    await page.getByRole("button", { name: "Preguntar", exact: true }).click();
    await page.getByRole("button", { name: "Grabar pregunta", exact: true }).click();
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "Detener y responder", exact: true }).click();
    await expect(page.getByTestId("analytics-answer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Escuchar respuesta", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Copiar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copiado", exact: true })).toBeVisible();
  });

  test("refuses an unrelated action and still leaves the report alone", async ({ page }) => {
    await page.request.post("/api/test/voice/asr", {
      headers, data: { text: "descarga el pdf" },
    });
    await page.goto(`/r/${REPORT}?${SELECTION}`);
    await settled(page);
    const before = page.url();
    await page.getByRole("button", { name: "Preguntar", exact: true }).click();
    await page.getByRole("button", { name: "Grabar pregunta", exact: true }).click();
    await expect(page.getByText("Escuchando…")).toBeVisible();
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "Detener y responder", exact: true }).click();
    await expect(page.getByText("Esa pregunta mezcla una acción con una consulta analítica. Pregunta sólo por los datos."))
      .toBeVisible();
    await expect(page.getByTestId("analytics-answer")).toHaveCount(0);
    expect(page.url()).toBe(before);
  });
});
