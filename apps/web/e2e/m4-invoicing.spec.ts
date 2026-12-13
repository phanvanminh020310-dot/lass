import { expect, test } from "@playwright/test";

test("M4-T09: create multi-line Sales Invoice, see server-computed tax preview, and submit to GL", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("ketoan@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  await page.goto("/invoicing");

  // Default 2 lines: 2x100.00 + 1x50.50 = 250.50, VAT 10% = 25.05, Grand Total = 275.55 (from SERVER!)
  await expect(page.getByTestId("inv-server-preview")).toContainText("250.50");
  await expect(page.getByTestId("inv-server-preview")).toContainText("25.05");
  await expect(page.getByTestId("inv-server-preview")).toContainText("275.55");

  const party = `Khách hàng E2E ${Date.now()}`;
  await page.getByTestId("inv-party-input").fill(party);
  await page.getByTestId("inv-create-btn").click();

  const row = page.getByTestId("inv-row").filter({ hasText: party });
  await expect(row).toBeVisible();
  await expect(row).toContainText("275.5500");

  await row.getByTestId("inv-submit-btn").click();
  await expect(row).toContainText("Đã ghi sổ");
});
