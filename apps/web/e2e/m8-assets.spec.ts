import { expect, test } from "@playwright/test";

test("M8-T07: Asset E2E lifecycle: create -> submit -> post depreciation (300,000) -> stocktake -> dispose -> Trial Balance balanced", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("taisan@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  await page.goto("/assets");
  const name = `Server Dell E2E ${Date.now()}`;
  await page.getByTestId("asset-name-input").fill(name);
  await page.getByTestId("asset-cost-input").fill("12000000.00");
  await page.getByTestId("asset-salvage-input").fill("1200000.00");
  await page.getByTestId("asset-months-input").fill("36");
  await page.getByTestId("asset-create-btn").click();

  const row = page.getByTestId("asset-row").filter({ hasText: name });
  await expect(row).toBeVisible();

  // Submit asset -> status becomes Đang sử dụng
  await row.getByTestId("asset-submit-btn").click();
  await expect(row).toContainText("Đang sử dụng");

  // Post due depreciation up to 2026-02-01 -> 1st month = 300,000.0000, NBV = 11,700,000.0000
  await page.getByTestId("asset-run-dep-btn").click();
  await expect(row).toContainText("Hao mòn: 300000.0000");
  await expect(row).toContainText("NBV: 11700000.0000");

  // Stocktake & Dispose -> status becomes Đã thanh lý, NBV = 0
  await row.getByTestId("asset-stocktake-btn").click();
  await row.getByTestId("asset-dispose-btn").click();
  await expect(row).toContainText("Đã thanh lý");
  await expect(row).toContainText("NBV: 0.0000");

  // Verify Trial Balance remains 100% balanced!
  await page.goto("/accounting/reports");
  await page.getByTestId("tab-tb").click();
  await expect(page.getByText("Cân đối").first()).toBeVisible();
});
