import { test, expect, db, login, product } from "../helpers";
import sharp from "sharp";

test("one product can be published, edited and found in multiple categories", async ({
  page,
}) => {
  await login(page.request, "admin@example.test");
  const sports = await db.category.findUniqueOrThrow({
    where: { slug: "sports-bags" },
  });
  const cabin = await db.category.findUniqueOrThrow({
    where: { slug: "hand-luggage" },
  });
  const name = "Multi-category QA " + Date.now();
  let createdId: string | undefined;
  try {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: "Products", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Add a piece", exact: true })
      .click();
    const editor = page.locator(".product-editor");
    for (const language of ["Русский", "Română", "English"]) {
      await editor.getByRole("button", { name: language, exact: true }).click();
      await editor.getByLabel("Product name", { exact: true }).fill(name);
      await editor
        .getByLabel("Description", { exact: true })
        .fill("A sports bag that is also suitable for cabin luggage.");
    }
    await editor.getByLabel("Price (MDL)", { exact: true }).fill("500");
    await editor
      .getByRole("checkbox", { name: "Sports bags", exact: true })
      .check();
    await editor
      .getByRole("checkbox", { name: "Hand luggage", exact: true })
      .check();
    const buffer = await sharp({
      create: { width: 80, height: 80, channels: 3, background: "#252525" },
    })
      .png()
      .toBuffer();
    await editor.getByLabel("Choose photos", { exact: true }).setInputFiles({
      name: "multi-category.png",
      mimeType: "image/png",
      buffer,
    });
    await expect(editor.getByText("Main photo", { exact: true })).toBeVisible();
    const variant = editor.getByRole("group", {
      name: "Variant 1",
      exact: true,
    });
    await variant.getByLabel("Colour", { exact: true }).fill("Black");
    await variant.getByLabel("Stock", { exact: true }).fill("3");
    await editor
      .getByRole("checkbox", { name: "Active in store", exact: true })
      .check();
    await page.setViewportSize({ width: 375, height: 900 });
    await editor.locator(".editor-collections").scrollIntoViewIfNeeded();
    expect(
      await editor.evaluate((form) => form.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await page.screenshot({ path: ".dev/multi-category-editor-mobile.png" });
    await page.setViewportSize({ width: 1280, height: 900 });
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/store/admin/product-editor") &&
        r.request().method() === "POST",
    );
    await editor
      .getByRole("button", { name: "Save the piece", exact: true })
      .click();
    const response = await saved;
    expect(response.status(), await response.text()).toBe(201);
    const created = await response.json();
    createdId = created.id;
    expect(
      created.categories.map((category: { id: string }) => category.id).sort(),
    ).toEqual([sports.id, cabin.id].sort());

    const listing = async (query: string) =>
      (await (await page.request.get("/api/store/products?" + query)).json())
        .products as { id: string }[];
    for (const slug of ["sports-bags", "hand-luggage"]) {
      expect(
        (
          await listing("category=" + slug + "&q=" + encodeURIComponent(name))
        ).map((p) => p.id),
      ).toEqual([created.id]);
    }
    expect(
      (await listing("q=" + encodeURIComponent(name))).map((p) => p.id),
    ).toEqual([created.id]);
    await page
      .getByRole("button", { name: "Edit " + name, exact: true })
      .click();
    await expect(
      editor.getByRole("checkbox", { name: "Sports bags", exact: true }),
    ).toBeChecked();
    await expect(
      editor.getByRole("checkbox", { name: "Hand luggage", exact: true }),
    ).toBeChecked();
    await editor
      .getByRole("checkbox", { name: "Sports bags", exact: true })
      .uncheck();
    const updated = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/store/admin/product-editor/" + created.id) &&
        r.request().method() === "PATCH",
    );
    await editor
      .getByRole("button", { name: "Save the piece", exact: true })
      .click();
    expect((await updated).status()).toBe(200);
    expect(
      await listing("category=sports-bags&q=" + encodeURIComponent(name)),
    ).toHaveLength(0);
    expect(
      (
        await listing("category=hand-luggage&q=" + encodeURIComponent(name))
      ).map((p) => p.id),
    ).toEqual([created.id]);

    // An existing client that sends one primary category must retain additional memberships.
    const legacyData = {
      name,
      slug: created.slug,
      description: "A sports bag that is also suitable for cabin luggage.",
      price: 50000,
      material: "Nylon",
      dimensions: "30 cm",
      categoryId: cabin.id,
      categoryIds: [cabin.id, sports.id],
      image: "/images/luggage-gpm.jpg",
      color: "Black",
      hex: "#252525",
      size: "One size",
      stock: 3,
      active: true,
    };
    expect(
      (
        await page.request.patch("/api/store/admin/products/" + created.id, {
          data: legacyData,
        })
      ).status(),
    ).toBe(200);
    const { categoryIds, ...legacySingle } = legacyData;
    expect(
      (
        await page.request.patch("/api/store/admin/products/" + created.id, {
          data: legacySingle,
        })
      ).status(),
    ).toBe(200);
    const detail = await product(page.request, created.slug);
    expect(
      detail.categories.map((category: { id: string }) => category.id).sort(),
    ).toEqual([sports.id, cabin.id].sort());
    const invalid = await page.request.patch(
      "/api/store/admin/products/" + created.id,
      { data: { ...legacyData, categoryIds: [cabin.id, "missing-category"] } },
    );
    expect(invalid.status()).toBe(400);
    expect((await product(page.request, created.slug)).categories).toHaveLength(
      2,
    );
    const empty = await page.request.patch(
      "/api/store/admin/products/" + created.id,
      { data: { ...legacyData, categoryIds: [] } },
    );
    expect(empty.status()).toBe(400);
    const duplicate = await page.request.patch(
      "/api/store/admin/products/" + created.id,
      {
        data: { ...legacyData, categoryIds: [cabin.id, sports.id, sports.id] },
      },
    );
    expect(duplicate.status()).toBe(200);
    expect((await product(page.request, created.slug)).categories).toHaveLength(
      2,
    );

    await page.setViewportSize({ width: 375, height: 900 });
    for (const [locale, label] of [
      ["ru", "Ручная кладь"],
      ["ro", "Bagaj de mână"],
      ["en", "Hand luggage"],
    ]) {
      await page
        .context()
        .addCookies([
          { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
        ]);
      await page.evaluate(
        (locale) => localStorage.setItem("gpm-locale", locale),
        locale,
      );
      await page.goto(
        "/shop?category=hand-luggage&q=" + encodeURIComponent(name),
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.locator(".shop-products .product-card")).toHaveCount(1);
      await expect(page.locator(".product-meta > span")).toContainText(label);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(375);
      await page.locator(".product-meta a").click();
      await expect(
        page.locator('.product-info a[href="/shop?category=hand-luggage"]'),
      ).toHaveText(label);
    }
  } finally {
    if (createdId) await db.product.delete({ where: { id: createdId } });
    else await db.product.deleteMany({ where: { name } });
  }
});
