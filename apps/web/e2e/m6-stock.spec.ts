import { expect, test } from "@playwright/test";

test("M6-T11: receive 2 batches at different prices (10@100, 10@120), issue 5 -> exact valuation rate 110 & COGS 550", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("kho@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  // Reconcile WH-HCM to 0 first so the test is 100% idempotent across repeated CI runs
  const token = await page.evaluate(() => window.localStorage.getItem("lass_auth_token"));
  const mastersRes = await page.request.get("/api/v1/stock/masters", {
    headers: { authorization: `Bearer ${token}` },
  });
  const masters = (await mastersRes.json()).data as {
    items: Array<{ id: string; itemCode: string }>;
    warehouses: Array<{ id: string; code: string }>;
  };
  const item = masters.items.find((i) => i.itemCode === "SKU-THEP-01");
  const whHcmObj = masters.warehouses.find((w) => w.code === "WH-HCM");
  if (item && whHcmObj) {
    await page.request.post("/api/v1/stock/entries", {
      headers: { authorization: `Bearer ${token}` },
      data: {
        entryType: "RECONCILIATION",
        itemId: item.id,
        targetWarehouseId: whHcmObj.id,
        qty: "0",
      },
    });
  }

  await page.goto("/stock");
  await expect(page.getByTestId("stock-item-select")).toBeVisible();

  const whSelect = page.getByTestId("stock-wh-select");
  const whHcm = await whSelect.locator("option", { hasText: "WH-HCM" }).getAttribute("value");
  expect(whHcm).toBeTruthy();
  await whSelect.selectOption(whHcm ?? "");

  // Batch 1: Receive 10 @ 100
  await page.getByTestId("stock-entry-type").selectOption("PURCHASE_RECEIPT");
  await page.getByTestId("stock-qty-input").fill("10");
  await page.getByTestId("stock-rate-input").fill("100.00");
  await page.getByTestId("stock-submit-btn").click();
  await expect(page.getByTestId("stock-bin-row").filter({ hasText: "WH-HCM" })).toContainText(
    "SL: 10.0000",
  );

  // Batch 2: Receive 10 @ 120 -> avg rate becomes 110.0000, value 2200.0000
  await page.getByTestId("stock-qty-input").fill("10");
  await page.getByTestId("stock-rate-input").fill("120.00");
  await page.getByTestId("stock-submit-btn").click();
  await expect(page.getByTestId("stock-bin-row").filter({ hasText: "WH-HCM" })).toContainText(
    "Đơn giá: 110.0000",
  );

  // Issue 5 -> COGS 550.0000, remaining qty 15.0000, value 1650.0000
  await page.getByTestId("stock-entry-type").selectOption("DELIVERY_NOTE");
  await page.getByTestId("stock-qty-input").fill("5");
  await page.getByTestId("stock-submit-btn").click();

  await expect(page.getByTestId("stock-last-cogs")).toContainText("550.0000");
  await expect(page.getByTestId("stock-bin-row").filter({ hasText: "WH-HCM" })).toContainText(
    "SL: 15.0000",
  );
  await expect(page.getByTestId("stock-bin-row").filter({ hasText: "WH-HCM" })).toContainText(
    "Giá trị: 1650.0000",
  );
});
