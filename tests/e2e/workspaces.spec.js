import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

const spaces = [
  ["/", "customer"],
  ["/merchant", "merchant"],
  ["/courier", "courier"],
  ["/manager", "manager"]
];

test("capture four real 390x844 workspace screenshots", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-390x844", "Exact viewport screenshots are captured in the mobile project only.");
  mkdirSync("test-results/jib-workspaces", { recursive: true });
  for (const [path, name] of spaces) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(path + "?gallery=1");
    await expect(page.locator(".v2-app")).toBeVisible();
    await expect(page.locator(".v2-footer")).toContainText("2.0.0-pilot");
    const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(dimensions.width).toBe(390);
    expect(dimensions.scroll).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
    if (name === "customer" || name === "merchant" || name === "courier" || name === "manager") await page.screenshot({ path: "test-results/jib-workspaces/" + name + "-390x844.png", fullPage: false });
    await context.close();
  }
});

test("preview gallery shows four workspace frames", async ({ page }) => {
  await page.goto("/__gallery");
  await expect(page.locator(".v2-gallery")).toBeVisible();
  await expect(page.locator(".v2-gallery-grid article")).toHaveCount(4);
  await expect(page.locator(".v2-gallery-grid img, .v2-gallery-grid iframe")).toHaveCount(4);
});

test("customer entry hides private workspace labels", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("JIB Manager", { exact: true })).toHaveCount(0);
  await expect(page.getByText("JIB Livreur", { exact: true })).toHaveCount(0);
});
