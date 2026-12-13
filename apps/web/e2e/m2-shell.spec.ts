import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENS_DIR = resolve(process.cwd(), "../../docs/screens");

async function loginAs(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByTestId("login-email-input").fill(email);
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL(/\/docs\/Asset/);
}

test.describe("M2 Linear UI Shell & Dynamic Engine E2E (M2-T01..M2-T10)", () => {
  test.beforeAll(() => {
    mkdirSync(SCREENS_DIR, { recursive: true });
  });

  test("M2-T01 & M2-T02: Sidebar collapse, reduced-motion, CommandPalette ⌘K, G+A shortcut", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.screenshot({ path: resolve(SCREENS_DIR, "01-login.png") });

    await loginAs(page, "admin@lass.local");

    // Reduced motion disables animation on PageFade
    await expect(page.getByTestId("page-fade")).toHaveAttribute("data-reduced-motion", "true");

    // Collapse & expand sidebar
    const sidebar = page.getByTestId("app-sidebar");
    await expect(sidebar).toHaveAttribute("data-collapsed", "false");
    await page.getByTestId("sidebar-toggle").click();
    await expect(sidebar).toHaveAttribute("data-collapsed", "true");
    await page.getByTestId("sidebar-toggle").click();
    await expect(sidebar).toHaveAttribute("data-collapsed", "false");

    // Open CommandPalette with Ctrl+K and search "tạo"
    await page.keyboard.press("Control+k");
    const cmdkInput = page.getByTestId("cmdk-input");
    await expect(cmdkInput).toBeVisible();
    await cmdkInput.fill("tạo");
    await expect(page.getByText("Tạo mới Tài sản")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cmdkInput).not.toBeVisible();

    // Navigate with G then S -> Sales Invoice, then G then A -> Asset
    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await page.waitForURL(/\/docs\/Sales%20Invoice/);

    await page.keyboard.press("g");
    await page.keyboard.press("a");
    await page.waitForURL(/\/docs\/Asset/);
  });

  test("M2-T03, M2-T04, M2-T09: Site switcher, DataList filters/group/sort surviving F5 (nuqs), PeekPanel Space/Esc", async ({
    page,
  }) => {
    await loginAs(page, "admin@lass.local");

    // Create 2 real assets in different sites via UI + API
    const siteSelect = page.getByTestId("site-switcher");
    const options = await siteSelect.locator("option").allTextContents();
    expect(options.length).toBeGreaterThanOrEqual(4); // All + 3 seeded sites

    const siteValues = await siteSelect
      .locator("option")
      .evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
    const siteHN = siteValues[1] ?? "";
    const siteHCM = siteValues[2] ?? "";

    // Select Site HN and create Asset HN
    await siteSelect.selectOption(siteHN);
    await page.getByTestId("datalist-create-btn").click();
    await page.waitForURL(/\/docs\/Asset\/new/);
    await page.getByTestId("docform-field-asset_name").fill("Máy chủ HN-01");
    await page.getByTestId("docform-field-gross_purchase_amount").fill("25000000.00");
    await page.getByTestId("docform-field-useful_life_months").fill("36");
    await page.getByTestId("docform-field-available_for_use_date").fill("2026-01-15");
    await page.getByTestId("new-doc-save-btn").click();
    await page.waitForURL(/\/docs\/Asset\/[0-9a-f-]+$/);

    // Go back to Asset list, switch to Site HCM and create Asset HCM
    await page.goto("/docs/Asset");
    await page.getByTestId("site-switcher").selectOption(siteHCM);
    await page.getByTestId("datalist-create-btn").click();
    await page.waitForURL(/\/docs\/Asset\/new/);
    await page.getByTestId("docform-field-asset_name").fill("Máy in HCM-01");
    await page.getByTestId("docform-field-gross_purchase_amount").fill("8000000.00");
    await page.getByTestId("docform-field-useful_life_months").fill("24");
    await page.getByTestId("docform-field-available_for_use_date").fill("2026-02-01");
    await page.getByTestId("new-doc-save-btn").click();
    await page.waitForURL(/\/docs\/Asset\/[0-9a-f-]+$/);

    // Verify site switcher filters real DB records
    await page.goto("/docs/Asset");
    await page.getByTestId("site-switcher").selectOption(siteHN);
    await expect(page.getByText("Máy chủ HN-01").first()).toBeVisible();
    await expect(page.getByText("Máy in HCM-01")).toHaveCount(0);

    await page.getByTestId("site-switcher").selectOption("");
    await expect(page.getByText("Máy chủ HN-01").first()).toBeVisible();
    await expect(page.getByText("Máy in HCM-01").first()).toBeVisible();

    // Filter status=0, group by docstatus, sort asc -> verify F5 preserves nuqs URL params!
    await page.getByTestId("datalist-status-filter").selectOption("0");
    await page.getByTestId("datalist-display-btn").click();
    await page.getByTestId("datalist-group-select").selectOption("docstatus");
    await page.getByTestId("datalist-sort-select").selectOption("asc");
    await expect(page).toHaveURL(/status=0/);
    await expect(page).toHaveURL(/group=docstatus/);
    await expect(page).toHaveURL(/sort=asc/);

    await page.reload();
    await expect(page.getByTestId("datalist-status-filter")).toHaveValue("0");
    await expect(page.getByTestId("datalist-group-Nháp")).toBeVisible();

    await page.screenshot({ path: resolve(SCREENS_DIR, "02-asset-list.png") });

    // M2-T04: Open PeekPanel with Space, verify focus inside dialog, close with Escape
    await page.getByTestId("datalist-row").first().click();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("peek-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("peek-panel")).not.toBeVisible();
  });

  test("M2-T05, M2-T06, M2-T07, M2-T08: Sales Invoice DocForm, 200-row Excel paste ChildGrid, server totals, permission-gated Submit, docstatus lock, Timeline", async ({
    page,
  }) => {
    // 1. Login as Sales User (kinhdoanh@lass.local) who has create/write but NO submit on Sales Invoice
    await loginAs(page, "kinhdoanh@lass.local");
    await page.goto("/docs/Sales%20Invoice/new");

    await page.getByTestId("docform-field-customer").fill("Công ty ABC");
    await page.getByTestId("docform-field-posting_date").fill("2026-06-01");
    await page.getByTestId("docform-field-currency").selectOption("VND");
    await page.getByTestId("docform-field-remarks").fill("Đơn hàng mẫu");

    // Add 1 row then paste 200 rows TSV from Excel into ChildGrid!
    await page.getByTestId("child-grid-add-row").click();
    const firstCell = page.locator('[data-cell="0-0"]');
    const tsv200 = Array.from({ length: 200 }, (_, i) => `ITEM-${i + 1}\t2\t100.00`).join("\n");

    await firstCell.evaluate((el, text) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
    }, tsv200);

    // Virtualization activates (> 100 rows) and row count = 200
    await expect(page.getByTestId("child-grid")).toHaveAttribute("data-virtualized", "true");
    await expect(page.getByTestId("child-grid-server-totals")).toContainText("200");

    // Save draft -> server computes exact totals: 200 × 2 = 400.00 qty, 200 × 2 × 100 = 40000.00 amount
    await page.getByTestId("new-doc-save-btn").click();
    await page.waitForURL(/\/docs\/Sales%20Invoice\/[0-9a-f-]+$/);
    const invoiceUrl = page.url();

    await expect(page.getByTestId("child-grid-server-totals")).toContainText("400.00");
    await expect(page.getByTestId("child-grid-server-totals")).toContainText("40000.00");

    // M2-T07: Sales User CANNOT submit -> action-submit button MUST BE HIDDEN per API permissions!
    await expect(page.getByTestId("action-save")).toBeVisible();
    await expect(page.getByTestId("action-submit")).toHaveCount(0);

    // M2-T08: Add real comment & attachment, verify audit log entry
    await page.getByTestId("timeline-comment-input").fill("Đã kiểm tra đủ 200 dòng hàng.");
    await page.getByTestId("timeline-comment-submit").click();
    await expect(page.getByTestId("timeline-comment-item").first()).toContainText(
      "Đã kiểm tra đủ 200 dòng hàng.",
    );

    await page.getByTestId("timeline-attachment-input").fill("bao-gia-2026.pdf");
    await page.getByTestId("timeline-attachment-submit").click();
    await expect(page.getByTestId("timeline-attachment-item").first()).toContainText(
      "bao-gia-2026.pdf",
    );
    await expect(page.getByTestId("timeline-audit-item").first()).toBeVisible();

    // 2. Switch to admin@lass.local (System Manager) -> action-submit IS visible -> Submit via ConfirmDialog
    await loginAs(page, "admin@lass.local");
    await page.goto(invoiceUrl);
    await expect(page.getByTestId("action-submit")).toBeVisible();
    await page.getByTestId("action-submit").click();
    await page.getByRole("button", { name: "Ghi sổ" }).last().click();

    // M2-T05: Once docstatus=1, regular fields locked disabled, allowOnSubmit field (remarks) remains editable!
    await expect(page.getByTestId("docform-field-customer")).toBeDisabled();
    await expect(page.getByTestId("docform-field-posting_date")).toBeDisabled();
    await expect(page.getByTestId("docform-field-remarks")).toBeEnabled();

    await page.screenshot({ path: resolve(SCREENS_DIR, "03-invoice-detail.png") });
  });
});
