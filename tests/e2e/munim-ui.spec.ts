import { expect, test } from "@playwright/test";

test.describe("Munim mobile & desktop UI smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    // Skip first-run modal in repeat flow or dismiss it cleanly
    await page.addInitScript(() => {
      window.localStorage.setItem("munim_intro_completed_v1", "1");
    });
  });

  test("loads ledger, proposes entry via text fallback, confirms with Haan, undoes, and drafts WhatsApp reminder", async ({
    page,
  }) => {
    await page.goto("/");

    // Ensure no horizontal overflow at viewport width (important for 360px phones)
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 1;
    });
    expect(overflow).toBe(false);

    await expect(page.getByTestId("mic-button")).toBeVisible();

    // 1. Type Hinglish command in fallback input -> must propose (NOT auto-save!)
    await page.getByTestId("text-fallback-input").fill("Sunita ne dedh sau ka saaman liya");
    await page.getByTestId("text-fallback-send").click();

    const card = page.getByTestId("confirmation-card");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card).toContainText("Sunita Devi");
    await expect(card).toContainText("₹150");
    await expect(card).toContainText("Udhaar");

    const viewportWidth = page.viewportSize()?.width ?? 1280;
    if (viewportWidth <= 400) {
      await page.screenshot({ path: "docs/screenshots/mobile-voice-confirm.png", fullPage: true });
    } else {
      await page.screenshot({ path: "docs/screenshots/desktop-voice-confirm.png", fullPage: false });
    }

    // 2. Confirm via explicit Haan tap
    await page.getByTestId("confirm-yes-btn").click();
    await expect(card).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTestId("undo-toast")).toBeVisible({ timeout: 10_000 });

    // 3. Undo via toast button
    await page.getByTestId("undo-toast").getByRole("button").click();
    await expect(page.getByTestId("undo-toast")).toBeHidden({ timeout: 10_000 });

    // 4. Draft polite WhatsApp reminder
    await page.getByTestId("text-fallback-input").fill("Sunita ko yaad dila do");
    await page.getByTestId("text-fallback-send").click();
    const reminder = page.getByTestId("reminder-card");
    await expect(reminder).toBeVisible({ timeout: 15_000 });
    await expect(reminder).toContainText("STOP");
    await expect(reminder.locator('a[href^="https://wa.me/"]')).toBeVisible();
  });

  test("manual entry modal saves and appears in Ledger tab", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("manual-entry-btn").click();

    await page.locator('input[placeholder="150"]').fill("175");
    await page.locator('input[placeholder="Chai, biscuit, aata..."]').fill("Playwright check");
    await page.locator('input[placeholder="Naya customer naam *"]').fill("Geeta Kirana Test");
    await page.getByRole("button", { name: "Haan, Save Karein" }).click();

    await expect(page.getByTestId("undo-toast")).toBeVisible();
    await page.getByRole("button", { name: /खाता|Ledger/i }).click();
    await expect(
      page.getByTestId("customer-row").filter({ hasText: "Geeta Kirana Test" }).first()
    ).toBeVisible();

    const viewportWidth = page.viewportSize()?.width ?? 1280;
    if (viewportWidth <= 400) {
      await page.screenshot({ path: "docs/screenshots/mobile-ledger.png", fullPage: true });
    }
  });

  test("/eval page renders real evaluation table", async ({ page }) => {
    await page.goto("/eval");
    await expect(page.getByText("Munim Hinglish Evaluation Suite")).toBeVisible();
    await expect(page.getByText("Intent Accuracy")).toBeVisible();
  });

  test.afterAll(async ({ request, baseURL }) => {
    // Restore demo shop seed state cleanly after tests
    await request.post(`${baseURL || "http://127.0.0.1:3000"}/api/demo`, {
      data: { action: "reset" },
    });
  });
});

