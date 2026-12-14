import { test, expect } from "@playwright/test";

const workspaces = [
  ["/", "customer"],
  ["/stores", "customer"],
  ["/merchant", "merchant"],
  ["/courier", "courier"],
  ["/manager", "manager"]
];

for (const [path, role] of workspaces) {
  test(`route ${path} loads its JIB role shell without horizontal overflow`, async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.goto(path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await expect(page.locator(".topbar")).toHaveClass(new RegExp("topbar-" + role));
    await expect(page.locator(".brand-name b")).toHaveText("JIB");
    await expect(page.locator("main")).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
    expect(pageErrors).toEqual([]);
  });
}

test("customer route does not invent a storefront while database access is disabled in this isolated test", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".topbar-customer")).toBeVisible();
  await expect(page.locator(".brand-name b")).toHaveText("JIB");
  await expect(page.locator(".empty-state h3")).toHaveText("تعذر الاتصال بقاعدة البيانات");
  await expect(page.getByText(/لا نعرض بيانات تجريبية أو متاجر وهمية/)).toBeVisible();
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

test("all photo crops taken from the supplied JIB references are served locally", async ({ request }) => {
  for (const path of [
    "/jib-customer-reference-banner.webp",
    "/jib-courier-reference-banner.webp",
    "/jib-manager-store-reference.webp",
    "/jib-courier-avatar-reference.webp"
  ]) {
    const response = await request.get(path);
    expect(response.ok(), path).toBeTruthy();
    expect(response.headers()["content-type"], path).toContain("image/webp");
  }
});

test("manager entry keeps the manager shell private without inventing an admin account", async ({ page }) => {
  await page.goto("/manager");
  await expect(page.locator(".topbar-manager")).toBeVisible();
  await expect(page.locator(".manager-page-title")).toHaveCount(0);
  await expect(page.locator(".empty-state h3")).toHaveText("تعذر الاتصال بقاعدة البيانات");
});

test("signup form opens from the customer account navigation without a client-selected role", async ({ page }) => {
  await page.goto("/");
  await page.locator(".customer-bottom-nav").getByRole("button", { name: /حسابي/ }).click();
  await expect(page.locator(".empty-state h3")).toHaveText("حسابك في JIB");
  await expect(page.getByText("سجّل الدخول أو أنشئ حساباً لمتابعة طلباتك وبياناتك.")).toBeVisible();
  await page.locator(".empty-state").getByRole("button", { name: "تسجيل الدخول أو إنشاء حساب" }).click();
  await expect(page.locator(".modal h2")).toHaveText("تسجيل الدخول");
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
