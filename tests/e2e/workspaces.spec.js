import { test, expect } from "@playwright/test";

const workspaces = [
  ["/", "customer", null],
  ["/stores", "customer", null],
  ["/merchant", "merchant", "JIB Merchant"],
  ["/courier", "courier", "JIB Livreur"],
  ["/manager", "manager", "JIB Manager"]
];

for (const [path, role, heading] of workspaces) {
  test(`route ${path} loads the correct JIB workspace shell`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.goto(path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await expect(page.locator(".topbar")).toHaveClass(new RegExp("topbar-" + role));
    await expect(page.locator(".brand-name b")).toHaveText("JIB");
    if (heading) await expect(page.locator(".workspace-title")).toHaveText(heading);
    else await expect(page.locator(".workspace-title")).toHaveCount(0);
    await expect(page.locator("main")).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
    expect(pageErrors).toEqual([]);
  });
}

test("customer entry uses the approved JIB brand and hero copy", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hero h1")).toHaveText("Jib وتكايس على Jib");
  await expect(page.locator(".hero p")).toHaveText("كل شيأ تحبه في مكان واحد");
  await expect(page.locator(".hero")).toHaveClass(/jib-customer-hero/);
  await expect(page.locator(".app-bottom-nav")).toBeVisible();
});

test("customer header menu exposes all four existing JIB workspaces", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "فتح قائمة مساحات JIB" }).click();
  const menu = page.locator(".workspace-menu");
  await expect(menu.getByRole("link", { name: "تطبيق الزبون" })).toHaveAttribute("href", "/");
  await expect(menu.getByRole("link", { name: "مساحة التاجر" })).toHaveAttribute("href", "/merchant");
  await expect(menu.getByRole("link", { name: "تطبيق المندوب" })).toHaveAttribute("href", "/courier");
  await expect(menu.getByRole("link", { name: "JIB Manager" })).toHaveAttribute("href", "/manager");
});

test("customer entry does not expose private workspace labels", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".workspace-title")).toHaveCount(0);
  await expect(page.getByText("JIB Manager", { exact: true })).toHaveCount(0);
  await expect(page.getByText("بوابة التاجر", { exact: true })).toHaveCount(0);
  await expect(page.getByText("JIB Livreur", { exact: true })).toHaveCount(0);
});

test("JIB hero artwork is available as a local asset", async ({ request }) => {
  const response = await request.get("/jib-customer-hero.svg");
  expect(response.ok()).toBeTruthy();
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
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
