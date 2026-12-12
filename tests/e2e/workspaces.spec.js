import { test, expect } from "@playwright/test";

const spaces = [
  ["/", "Jib وتكايس على Jib"],
  ["/merchant", "JIB Merchant"],
  ["/courier", "JIB Livreur"],
  ["/manager", "JIB Manager"]
];

for (const [path, label] of spaces) {
  test("JIB workspace " + path + " renders without horizontal overflow", async ({ page }) => {
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(path);
    await expect(page.locator(".v2-app")).toBeVisible();
    await expect(page.locator(".v2-footer")).toContainText("2.0.0-pilot");
    await expect(page.locator("main")).toBeVisible();
    const size = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(size.scroll).toBeLessThanOrEqual(size.width);
    expect(errors).toEqual([]);
  });
}

test("preview gallery is available and contains all four workspaces", async ({ page }) => {
  await page.goto("/__gallery");
  await expect(page.locator(".v2-gallery")).toBeVisible();
  await expect(page.locator(".v2-gallery-grid article")).toHaveCount(4);
  await expect(page.locator("iframe")).toHaveCount(4);
});

test("customer surface hides private role labels", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("JIB Manager", { exact: true })).toHaveCount(0);
  await expect(page.getByText("JIB Livreur", { exact: true })).toHaveCount(0);
});
