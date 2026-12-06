import { db, expect, login, test, checkout } from "../helpers";
import { variantPricesKey } from "../../src/lib/variant-prices";
import { boxRecommendationKey } from "../../src/lib/box-recommendations";

test("creates S/M/L in one suitcase, persists prices and stocks, and charges the selected size", async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `QA three sizes ${Date.now()}`;
  let productId: string | undefined;
  let orderId: string | undefined;
  try {
    await login(page.request, "admin@example.test");
    await page.goto("/admin");
    await page
      .getByRole("button", { name: "Reject optional", exact: true })
      .click();
    await page.getByRole("button", { name: "Products", exact: true }).click();
    await page
      .getByRole("button", { name: "Add a piece", exact: true })
      .click();
    const form = page.locator(".product-editor");
    await form.getByLabel("Product name", { exact: true }).fill(name);
    await form
      .getByLabel("Description", { exact: true })
      .fill("Suitcase with three sizes and separate prices.");
    await form.getByLabel("Price (MDL)", { exact: true }).fill("1050");
    await form
      .getByRole("checkbox", { name: "Suitcases", exact: true })
      .check();
    await expect(form.getByLabel("Size", { exact: true })).toHaveCount(3);
    for (const [i, size] of ["S", "M", "L"].entries())
      await expect(form.getByLabel("Size", { exact: true }).nth(i)).toHaveValue(
        size,
      );
    await form.getByLabel("Colour", { exact: true }).first().fill("Black");
    for (let i = 0; i < 3; i++) {
      await expect(
        form.getByLabel("Colour", { exact: true }).nth(i),
      ).toHaveValue("Black");
      await form
        .getByLabel("Price for this size (MDL)", { exact: true })
        .nth(i)
        .fill(String(1050 + i * 500));
      await form
        .getByLabel("Stock", { exact: true })
        .nth(i)
        .fill(String(i + 2));
    }
    await form
      .getByLabel("Choose photos", { exact: true })
      .setInputFiles("public/images/luggage-gpm.jpg");
    await expect(form.getByText("Main photo", { exact: true })).toBeVisible();
    await form
      .getByLabel("Price for this size (MDL)", { exact: true })
      .nth(1)
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: ".dev/suitcase-sizes/admin.png" });
    await form
      .getByRole("checkbox", { name: "Active in store", exact: true })
      .check();
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/store/admin/product-editor") &&
        r.request().method() === "POST",
    );
    await form
      .getByRole("button", { name: "Save the piece", exact: true })
      .click();
    const response = await saved;
    expect(response.status(), await response.text()).toBe(201);
    const created = await response.json();
    productId = created.id;
    await db.productImage.updateMany({
      where: { productId },
      data: { url: "/images/luggage-gpm.jpg" },
    });
    const detail = await (
      await page.request.get("/api/store/products/" + created.slug)
    ).json();
    expect(detail.product.price).toBe(105000);
    for (const [size, price] of [
      ["S", 105000],
      ["M", 155000],
      ["L", 205000],
    ] as const)
      expect(
        detail.product.variants.find((v: any) => v.size === size).price,
      ).toBe(price);
    await page.reload();
    await page.getByRole("button", { name: "Products", exact: true }).click();
    await page
      .getByRole("button", { name: "Edit " + name, exact: true })
      .click();
    for (let i = 0; i < 3; i++)
      await expect(
        form.getByLabel("Price for this size (MDL)", { exact: true }).nth(i),
      ).toHaveValue(String(1050 + i * 500));
    await page.goto("/shop?q=" + encodeURIComponent(name));
    const card = page
      .locator(".product-card")
      .filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(
      card.getByRole("link", { name: "Choose size", exact: true }),
    ).toBeVisible();
    await expect(card).toContainText("From");
    await expect(card.locator(".swatches span")).toHaveCount(1);
    await card.getByRole("link", { name: "Choose size", exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/product/" + created.slug));
    await expect(
      page.getByRole("button", {
        name: "Share a verified review",
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Size M", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Size M", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".detail-price")).toContainText("1,550");
    await page.getByRole("button", { name: "Size L", exact: true }).click();
    await expect(page.locator(".detail-price")).toContainText("2,050");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".suitcase-size-picker").scrollIntoViewIfNeeded();
    await page.screenshot({ path: ".dev/suitcase-sizes/mobile.png" });
    await page.getByRole("button", { name: "Size M", exact: true }).click();
    await page
      .locator(".product-info")
      .getByRole("button", { name: "Add to bag", exact: true })
      .click();
    await expect
      .poll(async () => {
        const cart = await (await page.request.get("/api/store/cart")).json();
        return cart.items.find((i: any) => i.variant.product.id === productId)
          ?.variant.product.price;
      })
      .toBe(155000);
    const rejectedTotal = await checkout(page.request, { expectedTotal: 1 });
    expect(rejectedTotal.status()).toBe(409);
    const orderResponse = await checkout(page.request);
    expect(orderResponse.status(), await orderResponse.text()).toBe(201);
    const result = await orderResponse.json();
    orderId = result.order.id;
    const order = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true },
    });
    expect(order.items).toHaveLength(1);
    expect(order.items[0].price).toBe(155000);
    expect(order.total).toBe(155000);
    const variant = await db.productVariant.findUniqueOrThrow({
      where: { id: order.items[0].variantId },
    });
    expect(variant.size).toBe("M");
  } finally {
    if (orderId) {
      await db.payment.deleteMany({ where: { orderId } });
      await db.orderItem.deleteMany({ where: { orderId } });
      await db.order.deleteMany({ where: { id: orderId } });
    }
    if (productId) {
      await db.cartItem.deleteMany({ where: { variant: { productId } } });
      await db.storeSetting.deleteMany({
        where: {
          key: {
            in: [variantPricesKey(productId), boxRecommendationKey(productId)],
          },
        },
      });
      await db.product.deleteMany({ where: { id: productId } });
    }
  }
});
