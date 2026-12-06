import {
  test,
  expect,
  product,
  add,
  checkout,
  db,
  login,
  address,
} from "../helpers";
import { translate } from "../../src/lib/localization";
const email = () => `first-${crypto.randomUUID()}@example.test`;
const preview = (request: any, customerEmail?: string, code = "GPM21") =>
  request.post("/api/store/coupon", {
    data: { code, ...(customerEmail ? { email: customerEmail } : {}) },
  });

test("PROMO-01 GPM21 is 5% without minimum; old code is disabled; email is required for guest preview", async ({
  request,
}) => {
  const p = await product(request, "the-passport-companion");
  await add(request, p.variants[0].id);
  expect((await preview(request)).status()).toBe(400);
  expect((await preview(request, email(), "FIRSTJOURNEY")).status()).toBe(400);
  const r = await preview(request, email(), "gpm21");
  expect(r.status()).toBe(200);
  expect(await r.json()).toEqual({ percent: 5, code: "GPM21" });
});
test("PROMO-02 first order receives exact 5%; repeat preview/checkout are denied and idempotent retry is allowed", async ({
  request,
}) => {
  const p = await product(request, "the-passport-companion");
  await add(request, p.variants[0].id);
  const buyer = email(),
    key = crypto.randomUUID();
  const r = await checkout(request, {
    email: buyer,
    coupon: "GPM21",
    idempotencyKey: key,
  });
  expect(r.status()).toBe(201);
  const order = (await r.json()).order;
  expect(order.discount).toBe(Math.round(order.subtotal * 0.05));
  expect(order.total).toBe(order.subtotal + order.shipping - order.discount);
  expect(order.coupon).toBe("GPM21");
  expect(
    (
      await (
        await checkout(request, {
          email: buyer,
          coupon: "GPM21",
          idempotencyKey: key,
        })
      ).json()
    ).order.id,
  ).toBe(order.id);
  await add(request, p.variants[0].id);
  expect((await preview(request, buyer.toUpperCase())).status()).toBe(400);
  expect(
    (await checkout(request, { email: buyer, coupon: "GPM21" })).status(),
  ).toBe(400);
});
test("PROMO-03 any previous purchase blocks the welcome offer; account ownership cannot be bypassed by another email", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  const buyer = email();
  expect((await checkout(request, { email: buyer })).status()).toBe(201);
  await add(request, p.variants[0].id);
  expect((await preview(request, buyer)).status()).toBe(400);
  await login(request);
  expect((await preview(request, email())).status()).toBe(400); // delivered fixture belongs to this account
});
test("PROMO-04 canceled unpaid order does not consume a first purchase", async ({
  request,
}) => {
  const p = await product(request);
  await add(request, p.variants[0].id);
  const buyer = email();
  const r = await checkout(request, { email: buyer, coupon: "GPM21" });
  expect(r.status()).toBe(201);
  const order = (await r.json()).order;
  expect((await request.delete("/api/store/orders/" + order.id)).status()).toBe(
    200,
  );
  await add(request, p.variants[0].id);
  expect((await preview(request, buyer)).status()).toBe(200);
  expect(
    (await checkout(request, { email: buyer, coupon: "GPM21" })).status(),
  ).toBe(201);
});
test("PROMO-05 two guest carts with the same email cannot redeem two first purchases concurrently", async ({
  playwright,
}) => {
  const a = await playwright.request.newContext({
      baseURL: "http://127.0.0.1:3100",
    }),
    b = await playwright.request.newContext({
      baseURL: "http://127.0.0.1:3100",
    });
  try {
    const p = await product(a);
    await add(a, p.variants[0].id);
    await add(b, p.variants[0].id);
    const buyer = email();
    const r = await Promise.all([
      checkout(a, { email: buyer, coupon: "GPM21" }),
      checkout(b, { email: buyer, coupon: "GPM21" }),
    ]);
    expect(r.map((x) => x.status()).sort()).toEqual([201, 400]);
    expect(
      await db.order.count({
        where: { email: buyer, status: { not: "CANCELLED" } },
      }),
    ).toBe(1);
  } finally {
    await a.dispose();
    await b.dispose();
  }
});
for (const locale of ["en", "ro", "ru"] as const)
  test(`PROMO-${locale} banner, guest email check and first purchase end-to-end`, async ({
    page,
  }) => {
    await page
      .context()
      .addCookies([
        { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
      ]);
    await page.addInitScript((locale) => {
      localStorage.setItem("gpm-locale", locale);
      localStorage.setItem("gpm-cookie-choice", "essential");
    }, locale);
    const t = (s: string) => translate(locale, s);
    const p = await product(page.request, "the-passport-companion");
    await add(page.request, p.variants[0].id);
    await page.goto("/checkout");
    await expect(page.locator(".checkout-form")).toBeVisible();
    await expect(page.locator(".announcement")).toContainText(
      t("5% off your first purchase with GPM21"),
    );
    expect(await page.locator(".announcement").innerText()).not.toContain(
      "FIRSTJOURNEY",
    );
    await page.getByLabel(t("Discount code"), { exact: true }).fill("GPM21");
    await page.getByRole("button", { name: t("Apply"), exact: true }).click();
    await expect(page.locator(".toast")).toContainText(
      t("Enter your email address to check your first-purchase discount."),
    );
    const buyer = email();
    await page.locator(".checkout-form [name=email]").fill(buyer);
    await page.getByRole("button", { name: t("Apply"), exact: true }).click();
    await expect(page.locator(".coupon-success")).toContainText("5%");
    await page.locator(".checkout-form [name=email]").fill(email());
    await expect(page.locator(".coupon-success")).not.toBeVisible();
    await page.locator(".checkout-form [name=email]").fill(buyer);
    await page.getByRole("button", { name: t("Apply"), exact: true }).click();
    await expect(page.locator(".coupon-success")).toContainText("5%");
    for (const [name, value] of Object.entries(address))
      if (name !== "country")
        await page.locator(`.checkout-form [name="${name}"]`).fill(value);
    await page.locator(".checkout-form [name=country]").selectOption("MD");
    await page.locator(".terms-check input").check();
    await page.locator(".checkout-form button[type=submit]").click();
    await expect(page).toHaveURL(/\/order\//);
    const id = page.url().split("/").pop()!;
    const order = await db.order.findUniqueOrThrow({ where: { id } });
    expect(order.discount).toBe(Math.round(order.subtotal * 0.05));
    expect(order.currency).toBe("MDL");
  });
