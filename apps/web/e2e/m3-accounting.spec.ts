import { expect, test } from "@playwright/test";

test("M3-T09: COA tree, create Journal Entry, submit to GL, inspect GL & Trial Balance, then cancel", async ({
  page,
}) => {
  // Login as Accounts Manager
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("ketoan@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  // 1. Inspect COA tree
  await page.goto("/accounting/coa");
  await expect(page.getByTestId("coa-tree")).toBeVisible();
  await expect(page.getByText("Tiền mặt")).toBeVisible();
  await expect(page.getByText("Chi phí quản lý doanh nghiệp")).toBeVisible();

  // 2. Create balanced Journal Entry & Submit
  await page.goto("/accounting/journal-entries");
  const title = `Chi phí điện nước E2E ${Date.now()}`;
  await page.getByTestId("je-title-input").fill(title);
  await page.getByTestId("je-date-input").fill("2026-06-20");
  await page.getByTestId("je-amount-input").fill("3500000.00");

  const debitSelect = page.getByTestId("je-debit-account");
  const creditSelect = page.getByTestId("je-credit-account");
  const expOpt = await debitSelect.locator("option", { hasText: "642 —" }).getAttribute("value");
  const cashOpt = await creditSelect.locator("option", { hasText: "111 —" }).getAttribute("value");
  expect(expOpt && cashOpt).toBeTruthy();

  await debitSelect.selectOption(expOpt ?? "");
  await creditSelect.selectOption(cashOpt ?? "");
  await page.getByTestId("je-create-btn").click();

  const row = page.getByTestId("je-row").filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByTestId("je-submit-btn").click();
  await page.getByRole("button", { name: "Ghi sổ" }).last().click();
  await expect(row).toContainText("Đã ghi sổ");

  // 3. View GL & Trial Balance report
  await page.goto("/accounting/reports");
  await expect(page.getByTestId("gl-report-list")).toContainText("3500000.0000");
  await page.getByTestId("tab-tb").click();
  await expect(page.getByTestId("tb-totals")).toBeVisible();
  await expect(page.getByText("Cân đối").first()).toBeVisible();

  // 4. Cancel Journal Entry -> reverses GL
  await page.goto("/accounting/journal-entries");
  const rowAgain = page.getByTestId("je-row").filter({ hasText: title });
  await rowAgain.getByTestId("je-cancel-btn").click();
  await page.getByRole("button", { name: "Hủy bút toán" }).click();
  await expect(rowAgain).toContainText("Đã hủy");
});
