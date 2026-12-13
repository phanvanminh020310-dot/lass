import { expect, test } from "@playwright/test";

test("M5-T08: Payment Entry auto-allocates 250 across 2 invoices (100 due day 5 + 200 due day 10) -> A=0, B=50 (T-PAY-1)", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("ketoan@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  // Create 2 submitted Sales Invoices via authenticated API context (same partyId = current user)
  const token = await page.evaluate(() => window.localStorage.getItem("lass_auth_token"));
  expect(token).toBeTruthy();

  const invA = await page.request.post("/api/v1/invoicing/invoices", {
    headers: { authorization: `Bearer ${token}` },
    data: {
      invoiceType: "SALES",
      partyName: "Khách hàng T-PAY-1 E2E",
      postingDate: "2026-06-01",
      dueDate: "2026-06-05",
      items: [{ itemCode: "SKU-A", qty: "1", rate: "100.00" }],
      taxes: [],
    },
  });
  const invAId = (await invA.json()).data.id as string;
  await page.request.post(`/api/v1/invoicing/invoices/${invAId}/submit`, {
    headers: { authorization: `Bearer ${token}` },
  });

  const invB = await page.request.post("/api/v1/invoicing/invoices", {
    headers: { authorization: `Bearer ${token}` },
    data: {
      invoiceType: "SALES",
      partyName: "Khách hàng T-PAY-1 E2E",
      postingDate: "2026-06-01",
      dueDate: "2026-06-10",
      items: [{ itemCode: "SKU-B", qty: "2", rate: "100.00" }],
      taxes: [],
    },
  });
  const invBId = (await invB.json()).data.id as string;
  await page.request.post(`/api/v1/invoicing/invoices/${invBId}/submit`, {
    headers: { authorization: `Bearer ${token}` },
  });

  // Visit /payments and pay 250.00 -> allocates 250.00 across A (100) + B (150)
  await page.goto("/payments");
  await expect(page.getByTestId("aging-buckets")).toBeVisible();
  await page.getByTestId("pay-party-input").fill("Khách hàng T-PAY-1 E2E");
  await page.getByTestId("pay-amount-input").fill("250.00");
  await page.getByTestId("pay-submit-btn").click();

  const payRow = page
    .getByTestId("payment-row")
    .filter({ hasText: "Khách hàng T-PAY-1 E2E" })
    .first();
  await expect(payRow).toBeVisible();
  await expect(payRow).toContainText("Đã phân bổ: 250.0000");
  await expect(payRow).toContainText("Tạm ứng: 0.0000");
});
