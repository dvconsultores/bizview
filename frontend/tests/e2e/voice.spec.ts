import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { cardOverlapViolations } from "./support/card-overlap";
import { join } from "node:path";

/** Feature 069 — push-to-talk on a dashboard, with the recorded sample and the fake ASR.
 *
 * Chromium only: the fake audio capture flag is its own. The backend runs `VOICE_PROVIDER=fake`,
 * so no request leaves the machine and the transcript is what the test sets through the hook.
 */
const SUPER = { email: "e2e-root@example.com", password: "E2e-super-pass-1" };
const SELECTION = "period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period";
const REPORT = "ventas-marca";
const WAV = join(process.cwd(), "tests/e2e/fixtures/voice-sample.wav");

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

async function enableVoice(page: Page, options: { desktop?: boolean } = {}) {
  await page.request.patch("/api/admin/voice", {
    headers, data: { enabled: true, desktop_visible: options.desktop ?? false,
                     spoken_replies: false, monthly_minutes: 300 },
  });
  await page.request.post("/api/test/voice/enable", {
    headers, data: { email: SUPER.email },
  });
  // Each test starts with a clean month: a previous test's quota must not block this one.
  await page.request.post("/api/test/voice/usage", {
    headers, data: { email: SUPER.email, minutes: 0, commands: 0,
                     minutes_limit: 30, commands_limit: 300 },
  });
}

async function say(page: Page, text: string) {
  await page.request.post("/api/test/voice/asr", { headers, data: { text } });
}

async function openReport(page: Page) {
  await page.goto(`/r/${REPORT}?${SELECTION}`);
  await settled(page);
}

const mic = (page: Page) => page.locator("[data-voice-mic] button");

async function hold(page: Page, ms = 900) {
  const button = mic(page);
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test.describe("voice commands", () => {
  test.skip(({ browserName }) => browserName !== "chromium",
            "the fake audio capture flag is Chromium-only");

  test.beforeEach(async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium-393",
              "the phone geometry project is the voice target");
    await context.grantPermissions(["microphone"]);
    await signIn(page);
    await enableVoice(page);
  });

  test("hold the mic, see the transcript, apply the filter and undo it", async ({ page }) => {
    await say(page, "filtra por marca reveex");
    await openReport(page);
    await expect(mic(page)).toBeVisible();

    await hold(page);
    await expect(page.locator("p").filter({ hasText: "filtra por marca reveex" })).toBeVisible();
    await expect(page).toHaveURL(/filter\.marca=REVEEX/);
    await settled(page);

    const undo = page.getByRole("button", { name: "Deshacer" });
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(page).not.toHaveURL(/filter\.marca=/);
  });

  test("Space holds the mic for a keyboard reader", async ({ page }) => {
    await say(page, "filtra por marca reveex");
    await openReport(page);
    const button = page.getByRole("button", { name: /Mantén para hablar/ });
    await expect(button).toBeVisible();
    await button.focus();
    await page.keyboard.down("Space");
    await page.waitForTimeout(900);
    await page.keyboard.up("Space");
    await expect(page).toHaveURL(/filter\.marca=REVEEX/);
  });

  test("a download command is refused, audited and changes nothing", async ({ page }) => {
    await say(page, "descarga el PDF");
    await openReport(page);
    const before = page.url();
    await hold(page);
    await expect(page.getByRole("status").getByText("Eso no lo puedo hacer por voz."))
      .toBeVisible();
    expect(page.url()).toBe(before);

    const listing = await page.request.get("/api/admin/voice/transcripts");
    const items = (await listing.json()).items as { outcome: string; transcript: string }[];
    expect(items.some((item) => item.outcome === "refused"
      && item.transcript === "descarga el PDF")).toBe(true);
  });

  test("the mic is absent when the installation is off, on desktop, or over quota", async ({ page }) => {
    await openReport(page);
    await expect(mic(page)).toBeVisible();

    // Desktop is hidden unless the super user enabled it.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await settled(page);
    await expect(page.locator("[data-voice-mic]")).toHaveCount(0);

    await page.request.patch("/api/admin/voice", { headers, data: { desktop_visible: true } });
    await page.reload();
    await settled(page);
    await expect(page.locator("[data-voice-mic]")).toBeVisible();

    // The installation toggle off removes it everywhere.
    await page.request.patch("/api/admin/voice", { headers, data: { enabled: false } });
    await page.reload();
    await settled(page);
    await expect(page.locator("[data-voice-mic]")).toHaveCount(0);

    await enableVoice(page);
    await page.request.post("/api/test/voice/usage", {
      headers, data: { email: SUPER.email, minutes: 30, minutes_limit: 30 },
    });
    await page.setViewportSize({ width: 393, height: 851 });
    await page.reload();
    await settled(page);
    await expect(mic(page)).toBeDisabled();
    await expect(page.getByText("Alcanzaste tu límite de voz de este mes.")).toBeVisible();
  });

  test("the 56 px mic clears the bottom bar and cards at 360 and 393 px", async ({ page }) => {
    await openReport(page);
    for (const width of [393, 360]) {
      await page.setViewportSize({ width, height: 851 });
      await page.reload();
      await settled(page);
      const button = mic(page);
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(Math.round(box!.width)).toBe(56);
      expect(Math.round(box!.height)).toBe(56);
      const bar = await page.locator("nav[aria-label]").last().boundingBox();
      if (bar) expect(box!.y + box!.height).toBeLessThanOrEqual(bar.y + 1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      // The 068 geometry oracle still passes with the mic mounted: the floating target did not
      // push a card part over another or outside its card.
      expect(await cardOverlapViolations(page)).toEqual([]);
    }
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
