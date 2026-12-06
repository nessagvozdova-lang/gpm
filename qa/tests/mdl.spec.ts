import {
  test,
  expect,
  login,
  product,
  add,
  checkout,
  db,
  services,
} from "../helpers";
import { writeFile, mkdir } from "node:fs/promises";
import { translate } from "../../src/lib/localization";

test("MDL-01 legacy euro requests are rejected; checkout stores exact native bani and deduplicates", async ({
  request,
}) => {
  const p = await product(request, "the-passport-companion");
  expect(p.price).toBe(95060);
  await add(request, p.variants[0].id);
  const before = await db.order.count();
  const rejected = await checkout(request, { currency: "EUR" });
  expect(rejected.status()).toBe(400);
  expect(await db.order.count()).toBe(before);
  const key = crypto.randomUUID(),
    r = await checkout(request, { currency: "MDL", idempotencyKey: key });
  expect(r.status()).toBe(201);
  const { order } = await r.json();
  expect(order.currency).toBe("MDL");
  expect(order.subtotal).toBe(95060);
  expect(order.shipping).toBe(0);
  expect(order.total).toBe(95060);
  expect(order.items[0].price).toBe(95060);
  expect(order.payment.amount).toBe(order.total);
  const repeated = await checkout(request, {
    currency: "MDL",
    idempotencyKey: key,
  });
  expect((await repeated.json()).order.id).toBe(order.id);
  expect(await db.order.count()).toBe(before + 1);
});
test("MDL-02 admin prices retain one bani precision; hosted checkout receives MDL, not a converted amount", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const p = await product(request);
  const slug = "qa-native-mdl-" + crypto.randomUUID();
  const created = await request.post("/api/store/admin/products", {
    data: {
      name: "Native MDL QA bag",
      slug,
      description: "Synthetic item for exact native MDL money verification.",
      price: 100001,
      comparePrice: 120001,
      material: "Canvas",
      dimensions: "20 cm",
      categoryId: p.categoryId,
      image: "/images/handbag-gpm.jpg",
      color: "Cognac",
      hex: "#9e6139",
      size: "One size",
      stock: 4,
    },
  });
  expect(created.status()).toBe(201);
  await request.post("/api/store/auth/logout", { data: {} });
  const item = await product(request, slug);
  expect(item.price).toBe(100001);
  expect(item.comparePrice).toBe(120001);
  await add(request, item.variants[0].id, 2);
  const r = await checkout(request, {
    payment: "card",
    currency: "MDL",
    coupon: "GPM21",
    email: `native-mdl-${crypto.randomUUID()}@example.test`,
  });
  expect(r.status()).toBe(201);
  const result = await r.json();
  expect(result.order.subtotal).toBe(200002);
  expect(result.order.discount).toBe(10000);
  expect(result.order.total).toBe(201448);
  const payment = await db.payment.findUniqueOrThrow({
    where: { orderId: result.order.id },
  });
  expect(payment.reference).toBeTruthy();
  const sessionResponse = await fetch(
    services + "/v1/checkout/sessions/" + payment.reference,
  );
  expect(sessionResponse.status).toBe(200);
  const session = await sessionResponse.json();
  expect(session.currency).toBe("mdl");
  expect(session.amount_total).toBe(201448);
  const paid = await fetch(session.url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "action=success",
    redirect: "manual",
  });
  expect(paid.status).toBe(303);
  expect(
    (
      await db.payment.findUniqueOrThrow({
        where: { orderId: result.order.id },
      })
    ).status,
  ).toBe("PAID");
});
for (const locale of ["en", "ro", "ru"] as const)
  test(`MDL-${locale} all storefront/account/admin money and footer are MDL despite saved EUR preference`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const t = (s: string) => translate(locale, s);
    await page.context().addCookies([
      { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
      { name: "gpm_currency", value: "EUR", url: "http://127.0.0.1:3100" },
    ]);
    await page.addInitScript((locale) => {
      localStorage.setItem("gpm-locale", locale);
      localStorage.setItem("gpm-currency", "EUR");
      localStorage.setItem("gpm-cookie-choice", "essential");
    }, locale);
    await login(page.request);
    const p = await product(page.request, "the-passport-companion");
    await add(page.request, p.variants[0].id);
    const cases = [];
    for (const path of [
      "/",
      "/shop",
      "/product/the-milano-tote",
      "/cart",
      "/checkout",
      "/shipping",
      "/faq",
      "/about",
      "/contact",
      "/privacy",
      "/terms",
      "/cookies",
      "/account",
    ]) {
      await page.goto(path);
      await expect(page.locator("main h1,main h2").first()).toBeVisible();
      if (path === "/shop")
        await expect(page.locator(".product-card").first()).toBeVisible();
      for (const summary of await page.locator("main summary:visible").all())
        if ((await summary.locator("..").getAttribute("open")) === null)
          await summary.click();
      const text = await page.locator("body").innerText();
      expect(text, path).not.toMatch(/€|\bEUR\b/);
      expect(await page.locator('a[href="/returns"]').count()).toBe(0);
      expect(await page.locator("footer select").count()).toBe(0);
      expect(
        await page
          .locator('footer a[href*="womens-bags"],footer a[href*="mens-bags"]')
          .count(),
      ).toBe(0);
      expect(
        await page.evaluate(() => localStorage.getItem("gpm-currency")),
      ).toBeNull();
      cases.push(path);
      if (path === "/product/the-milano-tote") {
        const json = JSON.parse(
          (await page
            .locator('script[type="application/ld+json"]')
            .textContent()) || "{}",
        );
        expect(json.offers.priceCurrency).toBe("MDL");
        expect(json.offers.price).toBe("3666.60");
      }
    }
    await page.goto("/returns");
    expect(await page.locator("main").innerText()).not.toMatch(
      /30 days|30 de zile|30 дней/,
    );
    await login(page.request, "admin@example.test");
    await page.goto("/admin");
    await expect(page.locator(".admin-nav")).toBeVisible();
    for (const tab of ["Overview", "Products", "Orders", "Discounts"]) {
      await page
        .locator(".admin-nav")
        .getByRole("button", { name: t(tab), exact: true })
        .click();
      await expect(page.locator(".admin-heading h1")).toHaveText(t(tab));
      expect(await page.locator("main").innerText()).not.toMatch(/€|\bEUR\b/);
    }
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: t("Products"), exact: true })
      .click();
    await page
      .getByRole("button", { name: t("Add a piece"), exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByLabel(t("Price (MDL)"), { exact: true }),
    ).toBeVisible();
    expect(await dialog.innerText()).not.toMatch(/€|\bEUR\b/);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto("/shop");
    await expect(page.locator(".product-card").first()).toBeVisible();
    expect(await page.locator("footer select").count()).toBe(0);
    expect(await page.locator("body").innerText()).not.toMatch(/€|\bEUR\b/);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
    ).toBe(false);
    await mkdir("qa/evidence/mdl", { recursive: true });
    await page.screenshot({ path: `qa/evidence/mdl/${locale}-mobile.png` });
    await writeFile(
      `qa/evidence/mdl/${locale}-pages.json`,
      JSON.stringify(
        {
          pages: cases,
          footer: "PASS",
          nativeMdl: "PASS",
          legacyEurIgnored: "PASS",
        },
        null,
        2,
      ),
    );
    expect(errors).toEqual([]);
  });
