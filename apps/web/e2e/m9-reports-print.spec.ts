import { expect, test } from "@playwright/test";

test("M9-T01, M9-T03, M9-T05: Real Dashboard metrics, balanced P&L/BS/CF, and Playwright PDF invoice export with company letterhead", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill("ketoan@lass.local");
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);

  // 1. Dashboard loads real DB metrics & balanced Balance Sheet
  await page.goto("/dashboard");
  await expect(page.getByTestId("dashboard-cards")).toBeVisible();
  await expect(page.getByTestId("financial-statements")).toBeVisible();
  await expect(page.getByText("Bảng cân đối: Cân")).toBeVisible();

  // 2. M9-T03: Create an invoice, fetch print HTML with letterhead, render REAL PDF via Playwright!
  const token = await page.evaluate(() => window.localStorage.getItem("lass_auth_token"));
  const createdRes = await page.request.post("/api/v1/invoicing/invoices", {
    headers: { authorization: `Bearer ${token}` },
    data: {
      invoiceType: "SALES",
      partyName: "Khách hàng PDF Print",
      postingDate: "2026-06-25",
      dueDate: "2026-07-25",
      items: [{ itemCode: "SKU-PDF", qty: "2", rate: "150.00" }],
      taxes: [],
    },
  });
  const inv = (await createdRes.json()).data as { id: string; name: string };

  const htmlRes = await page.request.get(`/api/v1/print/invoice/${inv.id}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(htmlRes.status()).toBe(200);
  const html = await htmlRes.text();
  expect(html).toContain(inv.name);
  expect(html).toContain("Công ty Cổ phần Lass Việt Nam");

  await page.setContent(html);
  const pdfBuffer = await page.pdf({ format: "A4" });
  expect(pdfBuffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  expect(pdfBuffer.byteLength).toBeGreaterThan(2000);
});
