import sharp from "sharp";
import { db, expect, login, test } from "../helpers";

async function picture(name: string, background: string) {
  const buffer = await sharp({
    create: { width: 120, height: 120, channels: 3, background },
  })
    .png()
    .toBuffer();
  return { name, mimeType: "image/png", buffer };
}

test("saves product photos, variants and three language versions, and displays saved translations", async ({
  page,
}) => {
  test.skip(
    process.env.QA_LOCAL_PHOTOS !== "1",
    "Start QA with QA_LOCAL_PHOTOS=1 to exercise filesystem uploads.",
  );
  const stamp = Date.now();
  const name = `Рюкзак QA ${stamp}`;
  const english = `Backpack QA ${stamp}`;
  const romanian = `Rucsac QA ${stamp}`;
  const russianDescription = "Рюкзак для города.";
  const englishDescription = "Backpack for the city.";
  const romanianDescription = "Rucsac pentru oraș.";
  await login(page.request, "admin@example.test");
  await page.goto("/admin");
  await page.getByRole("button", { name: "Products", exact: true }).click();
  await page.getByRole("button", { name: "Add a piece", exact: true }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Product name", { exact: true }).fill(name);
  await editor
    .getByLabel("Description", { exact: true })
    .fill(russianDescription);
  await editor.getByRole("button", { name: "Translate from Russian" }).click();
  await expect(editor.getByRole("alert")).toContainText(
    "Automatic translation is not configured",
  );
  await editor.getByRole("button", { name: "English", exact: true }).click();
  await editor.getByLabel("Product name", { exact: true }).fill(english);
  await editor
    .getByLabel("Description", { exact: true })
    .fill(englishDescription);
  const translationPath = "**/api/store/admin/product-translation";
  await page.route(translationPath, (route) =>
    route.fulfill({
      json: {
        ro: { name: romanian, description: romanianDescription },
        en: { name: "Unreviewed draft", description: "Unreviewed draft" },
      },
    }),
  );
  await editor.getByRole("button", { name: "Translate from Russian" }).click();
  await expect(editor.getByLabel("Product name", { exact: true })).toHaveValue(
    romanian,
  );
  await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(
    romanianDescription,
  );
  await page.unroute(translationPath);
  await editor.getByRole("button", { name: "English", exact: true }).click();
  await expect(editor.getByLabel("Product name", { exact: true })).toHaveValue(
    english,
  );
  await editor.getByLabel("Price (MDL)", { exact: true }).fill("850.50");
  await editor
    .getByRole("checkbox", { name: "Backpacks", exact: true })
    .check();
  await editor
    .getByLabel("Choose photos", { exact: true })
    .setInputFiles(await picture("black.png", "#252525"));
  await expect(editor.getByText("Main photo", { exact: true })).toBeVisible();
  await editor
    .getByLabel("Image description (alt text)", { exact: true })
    .fill("Black backpack");
  const first = editor.getByRole("group", { name: "Variant 1", exact: true });
  await first.getByLabel("Colour", { exact: true }).fill("Black");
  await first.getByLabel("Size", { exact: true }).fill("S");
  await first.getByLabel("Stock", { exact: true }).fill("3");
  await first
    .getByLabel("Add from product photos", { exact: true })
    .selectOption({ label: "Photo 1 · Black backpack" });
  await editor
    .getByRole("button", { name: "Add colour or size", exact: true })
    .click();
  const second = editor.getByRole("group", { name: "Variant 2", exact: true });
  await second.getByLabel("Colour", { exact: true }).fill("Red");
  await second.getByLabel("Size", { exact: true }).fill("M");
  await second.getByLabel("Stock", { exact: true }).fill("4");
  await second
    .getByRole("checkbox", { name: "Second shade", exact: true })
    .check();
  await second
    .getByLabel("Choose second shade", { exact: true })
    .fill("#d4b99e");
  await second
    .getByLabel("Upload colour photos", { exact: true })
    .setInputFiles([
      await picture("red-front.png", "#800020"),
      await picture("red-side.png", "#a00038"),
    ]);
  await expect(second.locator(".editor-colour-photos img")).toHaveCount(2);
  await second
    .getByRole("button", { name: "Make main photo", exact: true })
    .click();
  for (const [language, color, size, material, dimensions, alt] of [
    [
      "Русский",
      "Чёрный",
      "Малый",
      "Плотный нейлон",
      "20 см",
      "Чёрный рюкзак спереди",
    ],
    ["Română", "Negru", "Mic", "Nailon dens", "20 cm", "Rucsac negru din față"],
    [
      "English",
      "Black",
      "S",
      "Dense nylon",
      "20 centimetres",
      "Black backpack",
    ],
  ]) {
    await editor.getByRole("button", { name: language, exact: true }).click();
    await first.getByLabel("Colour", { exact: true }).fill(color);
    await first.getByLabel("Size", { exact: true }).fill(size);
    await editor.getByLabel("Material", { exact: true }).fill(material);
    await editor.getByLabel("Dimensions", { exact: true }).fill(dimensions);
    await editor
      .getByLabel("Image description (alt text)", { exact: true })
      .fill(alt);
  }
  await editor.getByLabel("Active in store", { exact: true }).check();
  if (process.env.QA_CAPTURE_EDITOR === "1") {
    const image = editor.locator(".editor-photos img").first();
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await editor
      .locator(".editor-body")
      .evaluate((body) => (body.scrollTop = 0));
    await page.screenshot({ path: ".dev/catalog-editor.png" });
    await page.setViewportSize({ width: 375, height: 900 });
    await editor
      .getByText("Colours and sizes", { exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: ".dev/catalog-editor-mobile.png" });
    expect(
      await editor.evaluate((dialog) => dialog.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await editor
    .getByRole("button", { name: "Save the piece", exact: true })
    .click();
  await expect(editor).toBeHidden();

  const product = await db.product.findFirstOrThrow({
    where: { name },
    include: {
      images: { orderBy: { position: "asc" } },
      variants: { include: { inventory: true } },
    },
  });
  try {
    expect(product.materialRo).toBe("Nailon dens");
    expect(product.dimensionsRu).toBe("20 см");
    const blackVariant = product.variants.find(
      (variant) => variant.color === "Black",
    )!;
    expect(blackVariant.colorRo).toBe("Negru");
    expect(blackVariant.sizeRu).toBe("Малый");
    expect(product.price).toBe(85050);
    expect(product.nameRu).toBe(name);
    expect(product.nameRo).toBe(romanian);
    expect(product.nameEn).toBe(english);
    const search = await page.request.get(
      `/api/store/products?q=${encodeURIComponent(romanian)}`,
    );
    expect(
      (await search.json()).products.some(
        (p: { id: string }) => p.id === product.id,
      ),
    ).toBe(true);
    expect(product.images).toHaveLength(1);
    const red = product.variants.find((v) => v.color === "Red")!;
    expect(red.gallery).toHaveLength(2);
    const redGallery = red.gallery as string[];
    expect(redGallery[0]).toBe(red.imageUrl);
    expect(redGallery).not.toContain(product.images[0].url);
    expect(red.inventory?.quantity).toBe(4);
    expect(red.secondHex).toBe("#d4b99e");
    const photo = await page.request.get(red.imageUrl!);
    expect(photo.ok()).toBe(true);
    if (red.imageUrl!.startsWith("/images/catalog/"))
      expect(photo.headers()["content-type"]).toContain("image/webp");

    await page
      .getByRole("button", { name: `Edit ${english}`, exact: true })
      .click();
    await editor.getByRole("button", { name: "Română", exact: true }).click();
    await expect(editor.getByLabel("Description", { exact: true })).toHaveValue(
      romanianDescription,
    );
    await expect(editor.getByLabel("Material", { exact: true })).toHaveValue(
      "Nailon dens",
    );
    await expect(
      editor.locator('input[aria-label="Colour"][value="Negru"]'),
    ).toHaveCount(1);
    await editor.getByRole("button", { name: "English", exact: true }).click();
    const redRow = editor
      .locator("fieldset")
      .filter({ has: page.locator("input[value=Red]") });
    await expect(
      redRow.getByLabel("Choose second shade", { exact: true }),
    ).toHaveValue("#d4b99e");
    await expect(redRow.locator(".editor-colour-photos img")).toHaveCount(2);
    await redRow.getByLabel("Stock", { exact: true }).fill("6");
    await editor
      .getByRole("button", { name: "Add colour or size", exact: true })
      .click();
    const third = editor.getByRole("group", { name: "Variant 3", exact: true });
    await third.getByLabel("Colour", { exact: true }).fill("Red");
    await expect(
      third.getByLabel("Upload colour photos", { exact: true }),
    ).toHaveCount(0);
    await third.getByLabel("Size", { exact: true }).fill("L");
    await editor
      .getByRole("button", { name: "Save the piece", exact: true })
      .click();
    await expect(editor).toBeHidden();
    expect(
      (await db.inventory.findUniqueOrThrow({ where: { variantId: red.id } }))
        .quantity,
    ).toBe(6);

    expect(
      await db.productVariant.count({ where: { productId: product.id } }),
    ).toBe(3);
    const redLarge = await db.productVariant.findFirstOrThrow({
      where: { productId: product.id, color: "Red", size: "L" },
    });
    expect(redLarge.gallery).toEqual(redGallery);
    for (const [locale, title, description] of [
      ["ru", name, russianDescription],
      ["ro", romanian, romanianDescription],
      ["en", english, englishDescription],
    ]) {
      await page
        .context()
        .addCookies([
          { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
        ]);
      await page.evaluate(
        (value) => localStorage.setItem("gpm-locale", value),
        locale,
      );
      await page.goto(`/product/${product.slug}`);
      const [color, size, material, alt] = {
        ru: ["Чёрный", "Малый", "Плотный нейлон", "Чёрный рюкзак спереди"],
        ro: ["Negru", "Mic", "Nailon dens", "Rucsac negru din față"],
        en: ["Black", "S", "Dense nylon", "Black backpack"],
      }[locale as "ru" | "ro" | "en"]!;
      await page
        .getByRole("button", { name: new RegExp(color + ", " + size) })
        .click();
      await expect(page.locator(".variant-label strong")).toHaveText(color);
      await expect(page.locator(".main-product-image img")).toHaveAttribute(
        "alt",
        alt,
      );
      await expect(
        page.locator("dd").filter({ hasText: material }),
      ).toHaveCount(1);
      await expect(page.locator("main h1")).toHaveText(title);
      await expect(page.locator(".product-description")).toHaveText(
        description,
      );
    }
    await page
      .getByRole("button", { name: "Select Black, S", exact: true })
      .click();
    await expect(page.locator(".thumbnails button")).toHaveCount(1);
    const black = product.variants.find((v) => v.color === "Black")!;
    await expect(page.locator(".main-product-image img")).toHaveAttribute(
      "src",
      new RegExp(encodeURIComponent(black.imageUrl!)),
    );
    await page
      .getByRole("button", { name: "Select Red, M", exact: true })
      .click();
    await expect(page.getByLabel("Size", { exact: true })).toHaveValue("M");
    await expect(
      page.getByLabel("Size", { exact: true }).locator("option"),
    ).toHaveCount(2);
    await expect(page.locator(".thumbnails button")).toHaveCount(2);
    await expect(
      page
        .getByRole("button", { name: "Select Red, M", exact: true })
        .locator("span"),
    ).toHaveCSS("background-image", /linear-gradient.*rgb\(212, 185, 158\)/);
    await expect(
      page
        .getByRole("button", { name: "Select Black, S", exact: true })
        .locator("span"),
    ).toHaveCSS("background-image", "none");
    const image = page.locator(".main-product-image img");
    await expect(image).toHaveAttribute(
      "src",
      new RegExp(encodeURIComponent(red.imageUrl!)),
    );
    await expect
      .poll(() =>
        image.evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
        ),
      )
      .toBe(true);
    await page
      .getByRole("button", { name: "View image 2", exact: true })
      .click();
    await expect(image).toHaveAttribute(
      "src",
      new RegExp(encodeURIComponent(redGallery[1])),
    );
    await page.getByLabel("Size", { exact: true }).selectOption("L");
    await expect(page.locator(".thumbnails button")).toHaveCount(2);
    await expect(image).toHaveAttribute(
      "src",
      new RegExp(encodeURIComponent(redGallery[0])),
    );
    await page.goto(`/shop?q=${encodeURIComponent(english)}`);
    const card = page.locator(".product-card").filter({ hasText: english });
    await expect(card.locator('.swatches span[title="Red"]')).toHaveCSS(
      "background-image",
      /linear-gradient.*rgb\(212, 185, 158\)/,
    );
  } finally {
    await db.product.delete({ where: { id: product.id } });
  }
});
