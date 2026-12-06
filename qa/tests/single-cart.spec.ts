import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1440]) {
  test(`single cart: direct navigation and purchase flow at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([
      {
        name: "gpm_locale",
        value: "en",
        url: test.info().project.use.baseURL as string,
      },
    ]);
    await page.addInitScript(() => {
      localStorage.setItem("gpm-locale", "en");
      localStorage.setItem(
        "gpm-consent-v1",
        JSON.stringify({
          version: "2026-11-10.1",
          at: Date.now(),
          choices: { preferences: false, analytics: false, marketing: false },
        }),
      );
    });
    await page.goto("/shop", { waitUntil: "domcontentloaded" });
    const response = await page.request.get("/api/store/products");
    const { products } = await response.json();
    const available = products.find(
      (product: {
        variants: { sku: string; inventory?: { quantity: number } }[];
      }) => {
        const variant =
          product.variants.find(
            (v) => v.sku.endsWith("-01") && (v.inventory?.quantity || 0) > 0,
          ) || product.variants.find((v) => (v.inventory?.quantity || 0) > 0);
        return (variant?.inventory?.quantity || 0) >= 3;
      },
    );
    expect(available).toBeTruthy();
    const add = page.locator(
      `.product-card:has(a[href="/product/${available.slug}"]) .quick-add`,
    );
    await expect(add).toBeVisible();
    await add.click();
    await expect(page.locator(".cart-count")).toHaveText("1");
    await expect(page.locator(".toast.visible")).toHaveText(
      "Added to your bag.",
    );
    await expect(page).toHaveURL(/\/shop$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await add.click();
    await expect(page.locator(".cart-count")).toHaveText("2");
    const bag = page.locator(".bag-icon");
    await expect(bag).toHaveAttribute("href", "/cart");
    await bag.click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.locator("main .cart-layout")).toHaveCount(1);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "View shopping bag", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("main .quantity span")).toHaveText("2");
    await page.getByRole("button", { name: /^Increase / }).click();
    await expect(page.locator("main .quantity span")).toHaveText("3");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main .quantity span")).toHaveText("3");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({ path: `.dev/single-cart/cart-${width}.png` });
    await page.locator(".cart-bottom a[href='/checkout']").click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.locator(".checkout-form")).toBeVisible();
    await page.locator(".back-link[href='/cart']").click();
    await expect(page).toHaveURL(/\/cart$/);
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(
      page.getByRole("heading", {
        name: "Your next journey starts here.",
        exact: true,
      }),
    ).toBeVisible();
    await bag.click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}
