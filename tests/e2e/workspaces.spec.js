import { test, expect } from "@playwright/test";

const workspaces = [
  ["/", "Jib وتكايس على jib"],
  ["/stores", "Jib وتكايس على jib"],
  ["/merchant", "بوابة التاجر"],
  ["/courier", "JIB Livreur"],
  ["/manager", "JIB Manager"]
];

for (const [path, heading] of workspaces) {
  test(`route ${path} renders the correct JIB workspace`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.goto(path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await expect(page.locator(".top-slogan strong")).toHaveText(heading);
    if (path === "/") {
      await expect(page.locator(".hero h1")).toHaveText("Jib وتكايس على jib");
      await expect(page.locator(".hero p")).toHaveText("كل شيأ تحبه في مكان واحد");
    }
    await expect(page.locator("main")).toBeVisible();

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

test("signup form collects identity and contact details without a client-selected role", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "دخول" }).click();
  await page.getByRole("button", { name: "ليس لديك حساب؟ أنشئ حساباً" }).click();
  await expect(page.locator(".modal h2")).toHaveText("إنشاء حساب جديد");
  await expect(page.locator('.modal input[autocomplete="name"]')).toBeVisible();
  await expect(page.locator('.modal input[autocomplete="tel"]')).toBeVisible();
  await expect(page.locator('.modal input[type="email"]')).toBeVisible();
  await expect(page.locator('.modal input[type="password"]')).toHaveAttribute("minlength", "8");
  await expect(page.locator(".modal select")).toHaveCount(0);
});

test("French localization is implemented before it can be selected", async ({ page }) => {
  await page.goto("/");
  const frenchControl = page.getByRole("button", { name: /français/i });
  if (await frenchControl.count() === 0) {
    test.skip(true, "M5 blocker: French locale selector and translations are not implemented yet.");
  }
  await frenchControl.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible();
});
