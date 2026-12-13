import { expect, test } from "@playwright/test";

test("M7-T07 & M7-T08: Full Buy-to-Sell E2E (PO -> PR -> PI -> QTN -> SO -> DN -> SI -> Payment -> GL/TB balanced)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("admin@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  await page.goto("/orders");

  // 1. Purchase Order: 10 @ 100 -> Purchase Receipt -> Purchase Invoice
  const poParty = `NCC E2E ${Date.now()}`;
  await page.getByTestId("order-type-select").selectOption("PURCHASE_ORDER");
  await page.getByTestId("order-party-input").fill(poParty);
  await page.getByTestId("order-qty-input").fill("10");
  await page.getByTestId("order-rate-input").fill("100.00");
  await page.getByTestId("order-create-btn").click();

  const poRow = page.getByTestId("order-row").filter({ hasText: poParty });
  await expect(poRow).toBeVisible();
  await poRow.getByTestId("order-fulfill-btn").click();
  await expect(poRow).toContainText("Đã nhận: 100.00%");
  await poRow.getByTestId("order-bill-btn").click();
  await expect(poRow).toContainText("Đã xuất HĐ: 100.00%");

  // 2. Quotation -> Convert to SO (5 @ 180 = 900) -> Delivery Note -> Sales Invoice
  const soParty = `KH E2E ${Date.now()}`;
  await page.getByTestId("order-type-select").selectOption("QUOTATION");
  await page.getByTestId("order-party-input").fill(soParty);
  await page.getByTestId("order-qty-input").fill("5");
  await page.getByTestId("order-rate-input").fill("180.00");
  await page.getByTestId("order-create-btn").click();

  const qtnRow = page.getByTestId("order-row").filter({ hasText: soParty });
  await qtnRow.getByTestId("order-convert-so").click();

  const soRow = page
    .getByTestId("order-row")
    .filter({ hasText: soParty })
    .filter({ hasText: "SO-" });
  await expect(soRow).toBeVisible();
  await soRow.getByTestId("order-fulfill-btn").click();
  await expect(soRow).toContainText("Đã giao: 100.00%");
  await soRow.getByTestId("order-bill-btn").click();
  await expect(soRow).toContainText("Đã xuất HĐ: 100.00%");

  // 3. Collect payment 900 & verify Trial Balance stays balanced!
  await page.goto("/payments");
  await page.getByTestId("pay-party-input").fill(soParty);
  await page.getByTestId("pay-amount-input").fill("900.00");
  await page.getByTestId("pay-submit-btn").click();
  await expect(page.getByTestId("payment-row").filter({ hasText: soParty }).first()).toBeVisible();

  await page.goto("/accounting/reports");
  await page.getByTestId("tab-tb").click();
  await expect(page.getByText("Cân đối").first()).toBeVisible();
});
