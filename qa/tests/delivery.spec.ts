import {
  add,
  address,
  checkout,
  dismissCookies,
  expect,
  product,
  test,
} from "../helpers";

test("checkout restricts delivery destinations and updates rates when the city changes", async ({
  page,
}) => {
  const item = await product(page.request, "the-passport-companion");
  expect((await add(page.request, item.variants[0].id)).ok()).toBe(true);

  const romania = await checkout(page.request, {
    address: { ...address, country: "RO", city: "Iași" },
  });
  expect(romania.status()).toBe(400);
  expect(await romania.text()).toContain(
    "Delivery is not available to this country.",
  );
  const outsideCapital = await checkout(page.request, {
    address: { ...address, city: "Bălți" },
    delivery: "express",
  });
  expect(outsideCapital.status()).toBe(400);
  expect(await outsideCapital.text()).toContain(
    "Express delivery is available only in Chișinău.",
  );

  await page.goto("/checkout", { waitUntil: "domcontentloaded" });
  await dismissCookies(page);
  const country = page.locator('select[name="country"]');
  const city = page.locator('input[name="city"]');
  const standard = page.locator('input[value="standard"]');
  const express = page.locator('input[value="express"]');
  const deliveryCost = page
    .locator(".summary-totals > div")
    .filter({ hasText: /^Delivery/ });
  await expect(country.locator("option")).toHaveText(["Moldova"]);
  await expect(standard).toBeChecked();
  await expect(standard.locator("..")).toContainText("Within 3 days");
  await expect(standard.locator("..")).toContainText("Free from");
  await expect(deliveryCost).toContainText("Complimentary");
  await city.fill("Bălți");
  await expect(express).toBeDisabled();
  await city.fill("Кишинёв");
  await expect(express).toBeEnabled();
  await express.check();
  await expect(express.locator("..")).toContainText("Same-day delivery");
  await expect(deliveryCost).toContainText(/100[.,]00/);
  await city.fill("Bălți");
  await expect(standard).toBeChecked();
  await expect(express).toBeDisabled();
  await expect(deliveryCost).toContainText("Complimentary");
});

test("new terms appear on the delivery page in all three languages", async ({
  page,
}) => {
  for (const [locale, where, region, options, help, standard, express] of [
    [
      "en",
      "Where we deliver",
      "We deliver across Moldova.",
      "Delivery options & costs",
      "A delivery that needs a little help",
      "Within 3 days",
      "Same-day delivery in Chișinău",
    ],
    [
      "ro",
      "Unde livrăm",
      "Livrăm în toată Republica Moldova.",
      "Opțiuni și costuri de livrare",
      "Ai nevoie de ajutor cu livrarea",
      "În maximum 3 zile",
      "În aceeași zi, în Chișinău",
    ],
    [
      "ru",
      "Куда мы доставляем",
      "Доставляем по всей Молдове.",
      "Способы и стоимость доставки",
      "Нужна помощь с доставкой",
      "В течение 3 дней",
      "В течение дня по Кишинёву",
    ],
  ]) {
    await page
      .context()
      .addCookies([
        { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
      ]);
    await page.goto("/shipping", { waitUntil: "domcontentloaded" });
    await dismissCookies(page);
    await page.getByText(where, { exact: true }).click();
    await expect(page.getByText(region, { exact: false })).toBeVisible();
    await page.getByText(options, { exact: true }).click();
    await expect(page.getByText(standard, { exact: false })).toBeVisible();
    await expect(page.getByText(express, { exact: false })).toBeVisible();
    await expect(page.getByText(help, { exact: false })).toHaveCount(0);
  }
});
