import { expect, test } from "@playwright/test";

test("home page loads cleanly with Linear design tokens and Vietnamese copy", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Lass ERP/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");

  await expect(page.getByText("Không gian làm việc")).toBeVisible();
  await expect(page.getByText("Chưa có phân hệ nghiệp vụ nào được bật")).toBeVisible();

  const tokens = await page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    return {
      bgVar: rootStyle.getPropertyValue("--bg").trim().toLowerCase(),
      accentVar: rootStyle.getPropertyValue("--accent").trim().toLowerCase(),
      textVar: rootStyle.getPropertyValue("--text").trim().toLowerCase(),
      topbarVar: rootStyle.getPropertyValue("--topbar-height").trim().toLowerCase(),
      bodyFontSize: bodyStyle.fontSize,
      bodyBg: bodyStyle.backgroundColor,
    };
  });

  expect(tokens.bgVar).toBe("#ffffff");
  expect(tokens.accentVar).toBe("#5e6ad2");
  expect(tokens.textVar).toBe("#1b1b1f");
  expect(tokens.topbarVar).toBe("48px");
  expect(tokens.bodyFontSize).toBe("13px");
  expect(tokens.bodyBg).toBe("rgb(255, 255, 255)");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
