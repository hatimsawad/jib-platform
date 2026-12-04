import { test, expect } from "@playwright/test";

const workspaces = [
  ["/", "Jib وتكايس على jib"],
  ["/merchant", "بوابة التاجر"],
  ["/courier", "JIB Livreur"],
  ["/manager", "JIB Manager"]
];

for (const [path, heading] of workspaces) {
  test(`mobile route ${path} renders the correct JIB workspace`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.goto(path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await expect(page.locator(".top-slogan strong")).toHaveText(heading);
    await expect(page.getByText("ربط قاعدة البيانات مطلوب")).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
    expect(pageErrors).toEqual([]);
  });
}

test("customer entry does not expose private workspace labels", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".top-slogan strong")).toHaveText("Jib وتكايس على jib");
  await expect(page.getByText("JIB Manager", { exact: true })).toHaveCount(0);
  await expect(page.getByText("بوابة التاجر", { exact: true })).toHaveCount(0);
  await expect(page.getByText("JIB Livreur", { exact: true })).toHaveCount(0);
});
