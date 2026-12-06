import { db, expect, login, test } from "../helpers";
import { productInclude } from "../../src/lib/commerce";
import { boxRecommendationKey } from "../../src/lib/box-recommendations";

test("selects boxes per suitcase colour, persists, opens the correct box colour and validates targets", async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const stamp = Date.now();
  const created: string[] = [];
  const categories = await db.category.findMany();
  const suitcaseCategory = categories.find((c) => c.slug === "suitcases")!;
  const hand = categories.find((c) => c.slug === "hand-luggage")!;
  const backpack = categories.find((c) => c.slug === "backpacks")!;
  const create = async (
    name: string,
    categoryId: string,
    additional?: string,
  ) => {
    const product = await db.product.create({
      data: {
        name: `${name} ${stamp}`,
        nameRu: `${name} ${stamp}`,
        nameRo: `${name} ${stamp}`,
        nameEn: `${name} ${stamp}`,
        slug: `${name.toLowerCase().replaceAll(" ", "-")}-${stamp}`,
        description: "Synthetic recommendation test product",
        price: 100000,
        material: "ABS",
        dimensions: "40 cm",
        categoryId,
        ...(additional ? { categories: { connect: { id: additional } } } : {}),
        images: { create: { url: "/images/luggage-gpm.jpg", alt: name } },
        variants: {
          create: ["Black", "Red"].map((color, i) => ({
            color,
            colorEn: color,
            colorRu: color,
            colorRo: color,
            size: "One size",
            hex: i ? "#ff0000" : "#000000",
            sku: `BOX-QA-${name}-${stamp}-${i}`,
            inventory: { create: { quantity: 3 } },
          })),
        },
      },
      include: productInclude,
    });
    created.push(product.id);
    return product;
  };
  try {
    const box = await create("QA Box", backpack.id, hand.id);
    const suitcase = await create("QA Suitcase", suitcaseCategory.id);
    const invalid = await create("QA Backpack", backpack.id);
    const payload = (targets: (string | null)[]) => ({
      name: suitcase.name,
      slug: suitcase.slug,
      description: suitcase.description,
      price: suitcase.price,
      material: suitcase.material,
      dimensions: suitcase.dimensions,
      categoryId: suitcase.categoryId,
      categoryIds: [suitcaseCategory.id],
      active: true,
      photos: suitcase.images.map((p) => ({ url: p.url, alt: p.alt })),
      variants: suitcase.variants.map((v, i) => ({
        id: v.id,
        color: v.color,
        hex: v.hex,
        size: v.size,
        stock: 3,
        previousStock: 3,
        imageUrl: null,
        recommendedBoxVariantId: targets[i],
      })),
    });
    await login(page.request, "admin@example.test");
    await page.goto("/admin");
    await page
      .getByRole("button", { name: "Reject optional", exact: true })
      .click();
    await page.getByRole("button", { name: "Products", exact: true }).click();
    await page
      .getByRole("button", { name: `Edit ${suitcase.name}`, exact: true })
      .click();
    const selects = page.getByLabel("Recommended box for this colour", {
      exact: true,
    });
    await expect(selects).toHaveCount(2);
    await selects.nth(0).selectOption(box.variants[0].id);
    await selects.nth(1).selectOption(box.variants[1].id);
    await selects.nth(0).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: ".dev/box-recommendations/admin-desktop.png",
      fullPage: true,
    });
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/admin/product-editor/${suitcase.id}`) &&
        r.request().method() === "PATCH",
    );
    await page
      .getByRole("button", { name: "Save the piece", exact: true })
      .click();
    expect((await saved).status()).toBe(200);
    expect(
      (
        await db.storeSetting.findUniqueOrThrow({
          where: { key: boxRecommendationKey(suitcase.id) },
        })
      ).value,
    ).toHaveLength(2);
    await page.reload();
    await page.getByRole("button", { name: "Products", exact: true }).click();
    await page
      .getByRole("button", { name: `Edit ${suitcase.name}`, exact: true })
      .click();
    await expect(selects.nth(0)).toHaveValue(box.variants[0].id);
    await expect(selects.nth(1)).toHaveValue(box.variants[1].id);
    await page.goto(`/product/${suitcase.slug}`);
    const recommendation = page.locator(".box-recommendation");
    await expect(recommendation).toContainText(box.name);
    await expect(recommendation.locator("a")).toHaveAttribute(
      "href",
      `/product/${box.slug}?variant=${box.variants[0].id}`,
    );
    await page
      .locator(".colour-swatches button")
      .filter({ hasText: "Red" })
      .count();
    await expect(
      page.getByRole("button", {
        name: "Share a verified review",
        exact: true,
      }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Select Red, One size", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Select Red, One size", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(recommendation.locator("a")).toHaveAttribute(
      "href",
      `/product/${box.slug}?variant=${box.variants[1].id}`,
    );
    await recommendation.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: ".dev/box-recommendations/store-desktop.png",
      fullPage: true,
    });
    await page.evaluate(() => {
      document.documentElement.style.zoom = "2";
    });
    await recommendation.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: ".dev/box-recommendations/store-200-percent.png",
    });
    await page.evaluate(() => {
      document.documentElement.style.zoom = "";
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await recommendation.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: ".dev/box-recommendations/store-mobile.png",
      fullPage: true,
    });
    await recommendation.locator("a").click();
    await expect(page.locator(".product-info")).toContainText("Red");
    await expect(page).toHaveURL(new RegExp(`variant=${box.variants[1].id}`));
    await expect(
      page.getByRole("button", { name: "Select Red, One size", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    for (const target of [
      invalid.variants[0].id,
      "missing-variant",
      suitcase.variants[0].id,
    ]) {
      const rejected = await page.request.patch(
        `/api/store/admin/product-editor/${suitcase.id}`,
        { data: payload([target, null]) },
      );
      expect(rejected.status(), await rejected.text()).toBe(400);
      expect(
        (
          await db.storeSetting.findUniqueOrThrow({
            where: { key: boxRecommendationKey(suitcase.id) },
          })
        ).value,
      ).toHaveLength(2);
    }
    const fresh = payload([box.variants[0].id, null]);
    const newResponse = await page.request.post(
      "/api/store/admin/product-editor",
      {
        data: {
          ...fresh,
          name: `QA new suitcase ${stamp}`,
          slug: `qa-new-suitcase-${stamp}`,
          variants: [
            { ...fresh.variants[0], id: undefined, size: "S" },
            { ...fresh.variants[0], id: undefined, size: "L" },
          ],
        },
      },
    );
    expect(newResponse.status(), await newResponse.text()).toBe(201);
    const newlyCreated = await newResponse.json();
    created.push(newlyCreated.id);
    expect(
      (
        await db.storeSetting.findUniqueOrThrow({
          where: { key: boxRecommendationKey(newlyCreated.id) },
        })
      ).value,
    ).toHaveLength(1);
    const newPublic = await (
      await page.request.get(`/api/store/products/${newlyCreated.slug}`)
    ).json();
    expect(newPublic.recommendedBoxes[0].variantId).toBe(box.variants[0].id);
    await db.product.update({ where: { id: box.id }, data: { active: false } });
    const hidden = await (
      await page.request.get(`/api/store/products/${suitcase.slug}`)
    ).json();
    expect(hidden.recommendedBoxes).toHaveLength(0);
    await db.product.update({ where: { id: box.id }, data: { active: true } });
    const cleared = await page.request.patch(
      `/api/store/admin/product-editor/${suitcase.id}`,
      { data: payload([null, null]) },
    );
    expect(cleared.status(), await cleared.text()).toBe(200);
    await page.goto(`/product/${suitcase.slug}`);
    await expect(recommendation).toHaveCount(0);
    expect(
      await db.storeSetting.findUnique({
        where: { key: boxRecommendationKey(suitcase.id) },
      }),
    ).toBeNull();
  } finally {
    await db.storeSetting.deleteMany({
      where: { key: { in: created.map(boxRecommendationKey) } },
    });
    await db.product.deleteMany({ where: { id: { in: created } } });
  }
});
