import { test, expect, login, db } from "../helpers";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
const prefix = "/api/compliance/";
test("CMP-01 legal pages remain accessible with a clean footer desktop/mobile", async ({
  page,
}) => {
  for (const path of [
    "/privacy-policy",
    "/terms-and-conditions",
    "/returns-and-refunds",
    "/cookie-policy",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    if (["/returns-and-refunds", "/cookie-policy"].includes(path))
      await expect(page.locator(".policy-notice")).toHaveCount(0);
    else
      await expect(page.locator(".policy-notice")).toContainText(
        "Legal review required",
      );
    await expect(
      page.locator(".footer-bottom a, .footer-bottom button"),
    ).toHaveCount(0);
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
    }
  }
  await expect(
    page
      .locator("main")
      .getByRole("button", { name: "Cookie settings", exact: true }),
  ).toBeVisible();
});
test("CMP-02 consent before choice, reject, persist, customize, accept, withdraw and keyboard", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (/google-analytics|googletagmanager|facebook|doubleclick/.test(r.url()))
      external.push(r.url());
  });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Reject optional", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("gpm-consent-v1")),
  ).toBeNull();
  await page
    .getByRole("button", { name: "Reject optional", exact: true })
    .click();
  await expect(page.locator(".cookie-note")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".cookie-note")).toHaveCount(0);
  await page.goto("/privacy-policy");
  await page
    .locator("main")
    .getByRole("button", { name: "Cookie settings", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.locator("input:checked").count()).toBe(0);
  await dialog
    .getByRole("checkbox", { name: "Analytics", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Save preferences" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("gpm-consent-v1") || "null")?.choices
            .analytics,
      ),
    )
    .toBe(true);
  await page.goto("/privacy-policy");
  await page
    .locator("main")
    .getByRole("button", { name: "Cookie settings", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.goto("/privacy-policy");
  await page
    .locator("main")
    .getByRole("button", { name: "Cookie settings", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Reject optional" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("gpm-consent-v1") || "null")?.choices
            .analytics,
      ),
    )
    .toBe(false);
  await page.evaluate(() => {
    localStorage.removeItem("gpm-consent-v1");
  });
  await page.reload();
  await page.getByRole("button", { name: "Accept all", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("gpm-consent-v1") || "null")?.choices
            .marketing,
      ),
    )
    .toBe(true);
  expect(external).toEqual([]);
  await page.screenshot({
    path: "qa/evidence/compliance/home.png",
    fullPage: false,
  });
});
test("CMP-03 authorization, origin, payload and identity boundaries", async ({
  request,
}) => {
  expect((await request.get(prefix + "admin")).status()).toBe(401);
  expect(
    (
      await request.post(prefix + "requests", {
        data: { type: "ACCESS", details: "Please export" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post(prefix + "consent", {
        headers: { origin: "https://evil.example" },
        data: { preferences: false, analytics: false, marketing: false },
      })
    ).status(),
  ).toBe(403);
  await login(request);
  expect((await request.get(prefix + "admin")).status()).toBe(403);
  expect(
    (await request.post(prefix + "admin/documents", { data: {} })).status(),
  ).toBe(403);
  const r = await request.post(prefix + "requests", {
    data: { type: "ACCESS", details: "Please provide my information" },
  });
  expect(r.status()).toBe(201);
  expect((await r.json()).userId).toBe("qa-customer");
});
test("CMP-04 company setup, drafts, publishing gate and immutable version history", async ({
  request,
}) => {
  await login(request, "admin@example.test");
  const content = {
    en: "Reviewed English content. ".repeat(8),
    ro: "Conținut juridic pentru test. ".repeat(8),
    ru: "Проверенный текст для теста. ".repeat(8),
  };
  expect(
    (
      await request.post(prefix + "admin/documents", {
        data: { type: "privacy", content, reviewed: true, publish: true },
      })
    ).status(),
  ).toBe(400);
  const company = {
    legalName: "Synthetic QA company — not real",
    idno: "QA-NOT-REAL",
    address: "Synthetic test address",
    email: "legal@example.test",
    phone: "+000000000",
    hours: "QA only",
    tax: "QA only",
    retention: "Synthetic test rules, not a legal retention schedule.",
    verified: true,
  };
  expect(
    (await request.put(prefix + "admin/company", { data: company })).status(),
  ).toBe(200);
  const draft = await request.post(prefix + "admin/documents", {
    data: { type: "privacy", content, reviewed: false, publish: false },
  });
  expect(draft.status()).toBe(201);
  const published = await request.post(prefix + "admin/documents", {
    data: { type: "privacy", content, reviewed: true, publish: true },
  });
  expect(published.status()).toBe(201);
  const id = (await published.json()).id;
  const second = await request.post(prefix + "admin/documents", {
    data: {
      type: "privacy",
      content: { ...content, en: content.en + " Revision two." },
      reviewed: true,
      publish: true,
    },
  });
  expect(second.status()).toBe(201);
  expect(
    await db.storeSetting.findUnique({
      where: { key: "legal-revision:privacy:" + id },
    }),
  ).not.toBeNull();
  expect(
    (await (await request.get(prefix + "public")).json()).documents.privacy.id,
  ).not.toBe(id);
  await db.storeSetting.deleteMany({
    where: {
      OR: [{ key: { startsWith: "legal-published:" } }, { key: "company" }],
    },
  });
});
test("CMP-05 privacy request status, export, withdrawal and protected admin audit", async ({
  request,
  playwright,
}) => {
  await login(request);
  let r = await request.post(prefix + "requests", {
    data: {
      type: "DELETION",
      details: "Please delete nonessential account data",
    },
  });
  expect(r.status()).toBe(201);
  const item = await r.json();
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(admin, "admin@example.test");
  expect(
    (
      await admin.patch(prefix + "admin/request", {
        data: {
          id: item.id,
          status: "COMPLETED",
          notes: "Cannot complete without identity",
          identityVerified: false,
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await admin.patch(prefix + "admin/request", {
        data: {
          id: item.id,
          status: "IN_PROGRESS",
          notes: "Identity checked; retention under review",
          identityVerified: true,
        },
      })
    ).status(),
  ).toBe(200);
  const exported = await (await request.get(prefix + "export")).json();
  expect(exported.profile.email).toBe("customer@example.test");
  expect(exported).not.toHaveProperty("password");
  expect((await request.post(prefix + "withdraw", { data: {} })).status()).toBe(
    200,
  );
  expect(
    (await (await request.get(prefix + "account")).json()).requests.some(
      (r: any) => r.id === item.id && r.status === "IN_PROGRESS",
    ),
  ).toBe(true);
  expect((await request.get(prefix + "admin/audit")).status()).toBe(403);
  expect((await admin.get(prefix + "admin/audit")).status()).toBe(200);
  await admin.dispose();
});
test("CMP-06 return ownership, quantities and provider-confirmed refund guard", async ({
  request,
  playwright,
}) => {
  await db.storeSetting.deleteMany({
    where: { key: { startsWith: "return-request:" } },
  });
  await login(request);
  const account = await (await request.get(prefix + "account")).json();
  const order = account.orders[0];
  expect(order).toBeTruthy();
  const make = (quantity: number) => ({
    orderId: order.id,
    items: [{ id: order.items[0].id, quantity }],
    reason: "DAMAGED",
    details: "Synthetic damaged product test",
  });
  expect(
    (await request.post(prefix + "returns", { data: make(999) })).status(),
  ).toBe(400);
  const r = await request.post(prefix + "returns", { data: make(1) });
  expect(r.status()).toBe(201);
  const item = await r.json();
  expect(
    (await request.post(prefix + "returns", { data: make(1) })).status(),
  ).toBe(400);
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(admin, "admin@example.test");
  for (const status of ["APPROVED", "RECEIVED_BY_STORE"])
    expect(
      (
        await admin.patch(prefix + "admin/return", {
          data: { id: item.id, status, notes: "Synthetic review outcome" },
        })
      ).status(),
    ).toBe(200);
  expect(
    (
      await admin.patch(prefix + "admin/return", {
        data: {
          id: item.id,
          status: "REFUNDED",
          notes: "Must not fabricate a refund",
        },
      })
    ).status(),
  ).toBe(400);
  await admin.dispose();
});
test("CMP-07 email double opt-in, unsubscribe, suppression and no unwanted reactivation", async ({
  request,
}) => {
  const email = `compliance-newsletter-${Date.now()}@example.test`;
  expect(
    (
      await request.post("/api/store/newsletter", {
        data: { email, consent: false },
      })
    ).status(),
  ).toBe(400);
  const r = await request.post("/api/store/newsletter", {
    data: { email, consent: true },
  });
  expect(r.status()).toBe(200);
  expect(await db.newsletter.findUnique({ where: { email } })).toBeNull();
  let mail = (await readFile(".qa/mail.jsonl", "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((m) => m.to === email);
  const token = mail
    .at(-1)
    .text.match(/token=([a-f0-9]{64})&action=confirm/)[1];
  expect(
    (
      await request.post(prefix + "newsletter", {
        data: { token, action: "confirm" },
      })
    ).status(),
  ).toBe(200);
  expect(await db.newsletter.findUnique({ where: { email } })).not.toBeNull();
  mail = (await readFile(".qa/mail.jsonl", "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((m) => m.to === email);
  const unsubscribe = mail
    .at(-1)
    .text.match(/token=([a-f0-9]{64})&action=unsubscribe/)[1];
  expect(
    (
      await request.post(prefix + "newsletter", {
        data: { token: unsubscribe, action: "unsubscribe" },
      })
    ).status(),
  ).toBe(200);
  expect(await db.newsletter.findUnique({ where: { email } })).toBeNull();
  expect(
    (
      await request.post(prefix + "newsletter", {
        data: { token, action: "confirm" },
      })
    ).status(),
  ).toBe(400);
  await request.post("/api/store/newsletter", {
    data: { email, consent: true },
  });
  expect(await db.newsletter.findUnique({ where: { email } })).toBeNull();
});
test("CMP-08 accessibility legal, consent, privacy account and admin on desktop/mobile", async ({
  page,
}) => {
  await login(page.request);
  for (const path of [
    "/privacy-policy",
    "/cookie-policy",
    "/account/privacy",
  ]) {
    await page.goto(path);
    await page.locator("main h1").waitFor();
    if (path === "/account/privacy")
      await expect(
        page.getByRole("heading", { name: "Your requests", exact: true }),
      ).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(result.violations).toEqual([]);
  }
  await login(page.request, "admin@example.test");
  await page.goto("/admin");
  await page
    .getByRole("button", { name: "Legal, Privacy & Compliance", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Legal, Privacy & Compliance",
      level: 1,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "qa/evidence/compliance/admin-desktop.png",
    fullPage: true,
  });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(result.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
  }
  await page.screenshot({
    path: "qa/evidence/compliance/admin-mobile.png",
    fullPage: true,
  });
});

test("CMP-09 local deletion executes, preserves financial records and blocks login resurrection", async ({
  request,
  playwright,
}) => {
  await login(request, "other@example.test");
  const profile = await db.user.findUniqueOrThrow({
    where: { id: "qa-other" },
  });
  const before = await db.order.count();
  await db.address.create({
    data: {
      userId: profile.id,
      name: "QA Other",
      line1: "Synthetic address",
      city: "QA City",
      postalCode: "0000",
      country: "MD",
      phone: "+00000000",
    },
  });
  const r = await request.post(prefix + "requests", {
    data: {
      type: "DELETION",
      details: "Please erase my synthetic personal data",
    },
  });
  const item = await r.json();
  expect(r.status()).toBe(201);
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(admin, "admin@example.test");
  const deleted = await admin.patch(prefix + "admin/request", {
    data: {
      id: item.id,
      status: "IN_PROGRESS",
      notes: "Identity verified; local data erased; providers pending.",
      identityVerified: true,
      executeLocalDeletion: true,
    },
  });
  expect(deleted.status(), await deleted.text()).toBe(200);
  const value = await deleted.json();
  expect(value.deletion.localErasedAt).toBeTruthy();
  expect(
    value.deletion.thirdParties.every((p: any) => p.status === "PENDING"),
  ).toBe(true);
  expect(await db.address.count({ where: { userId: profile.id } })).toBe(0);
  expect(await db.order.count()).toBe(before);
  expect((await request.get(prefix + "account")).status()).toBe(401);
  expect(
    (
      await admin.patch(prefix + "admin/request", {
        data: {
          id: item.id,
          status: "COMPLETED",
          notes: "Providers are not confirmed, must not complete.",
          identityVerified: true,
          thirdPartyConfirmed: false,
        },
      })
    ).status(),
  ).toBe(400);
  // Restore only the isolated synthetic account so later independent tests can reuse fixtures.
  await db.storeSetting.deleteMany({
    where: { key: `account-disabled:${profile.supabaseId}` },
  });
  await db.user.update({
    where: { id: profile.id },
    data: { name: profile.name, email: profile.email },
  });
  await admin.dispose();
});
test("CMP-10 reviews require delivered purchase, moderation and recorded reasons; negative reviews can be approved", async ({
  request,
  playwright,
}) => {
  await db.rateLimit.deleteMany({ where: { key: "reviews:qa-customer" } });
  await login(request);
  const order = await db.order.findFirstOrThrow({
    where: { userId: "qa-customer", status: "DELIVERED" },
    include: { items: { include: { variant: true } } },
  });
  const productId = order.items[0].variant.productId;
  const r = await request.post("/api/store/reviews", {
    data: {
      productId,
      rating: 1,
      body: "A genuine synthetic critical review for moderation testing.",
    },
  });
  expect(r.status()).toBe(200);
  const review = await r.json();
  expect(review.moderation).toBe("PENDING");
  const admin = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:3100",
  });
  await login(admin, "admin@example.test");
  expect(
    (
      await admin.patch(prefix + "admin/reviews", {
        data: {
          id: review.id,
          moderation: "APPROVED",
          reason: "Real delivered purchase; negative review is allowed.",
        },
      })
    ).status(),
  ).toBe(200);
  const p = await db.product.findUniqueOrThrow({ where: { id: productId } });
  const storefront = await (
    await request.get("/api/store/products/" + p.slug)
  ).json();
  expect(
    storefront.product.reviews.some(
      (r: any) => r.body === review.body && r.rating === 1,
    ),
  ).toBe(true);
  expect(
    (
      await request.post(prefix + "review-report", {
        data: {
          reviewId: review.id,
          reason: "Synthetic review report for administrator review",
        },
      })
    ).status(),
  ).toBe(201);
  await admin.dispose();
});
test("CMP-11 image alt edits persist; licensing notices and provenance are present; no arbitrary age field", async ({
  request,
}) => {
  const [{ product }] = await Promise.all([
    (await request.get("/api/store/products/the-milano-tote")).json(),
  ]);
  await login(request, "admin@example.test");
  const r = await request.patch("/api/store/admin/products/" + product.id, {
    data: {
      name: product.name,
      slug: product.slug,
      description: product.description,
      price: product.price,
      comparePrice: product.comparePrice,
      material: product.material,
      dimensions: product.dimensions,
      categoryId: product.categoryId,
      image: product.images[0].url,
      alt: "Synthetic cognac tote, front view, contrasting handles",
      color: product.variants[0].color,
      hex: product.variants[0].hex,
      size: product.variants[0].size,
      stock: product.variants[0].inventory.quantity,
      featured: product.featured,
      active: true,
    },
  });
  expect(r.status()).toBe(200);
  const refreshed = await (
    await request.get("/api/store/products/" + product.slug)
  ).json();
  expect(refreshed.product.images[0].alt).toContain("front view");
  for (const f of [
    "public/fonts/Inter-OFL.txt",
    "public/fonts/Playfair-Display-OFL.txt",
  ])
    expect(await readFile(f, "utf8")).toContain("SIL OPEN FONT LICENSE");
  expect(await readFile("ASSETS.md", "utf8")).toContain("generated");
  expect(await readFile("src/lib/validation.ts", "utf8")).not.toMatch(
    /birthDate|dateOfBirth/,
  );
});
test("CMP-12 checkout requires terms and approved total; mismatches cannot create or charge orders", async ({
  request,
}) => {
  const p = await (
    await request.get("/api/store/products/the-milano-tote")
  ).json();
  await request.post("/api/store/cart", {
    data: { variantId: p.product.variants[0].id, quantity: 1 },
  });
  const { checkout } = await import("../helpers");
  const before = await db.order.count();
  expect((await checkout(request, { expectedTotal: 1 })).status()).toBe(409);
  expect(await db.order.count()).toBe(before);
  expect((await checkout(request, { termsAccepted: false })).status()).toBe(
    400,
  );
  const r = await checkout(request);
  expect(r.status()).toBe(201);
  const { order } = await r.json();
  const acceptance = await db.storeSetting.findUniqueOrThrow({
    where: { key: "purchase-acceptance:" + order.id },
  });
  expect((acceptance.value as any).total).toBe(order.payment.amount);
  expect((acceptance.value as any).termsVersion).toBeTruthy();
});

test("CMP-13 account hides privacy navigation and return creation while keeping access to privacy requests", async ({
  page,
}) => {
  await login(page.request);
  const fixture = await db.order.findFirstOrThrow({
    where: { userId: "qa-customer", status: "DELIVERED" },
    include: { items: true },
  });
  const order = await db.order.create({
    data: {
      number: "GPM-UI-RETURN-" + crypto.randomUUID(),
      userId: "qa-customer",
      email: "customer@example.test",
      name: "Synthetic QA",
      phone: "+00000000",
      address: fixture.address as any,
      status: "DELIVERED",
      subtotal: 10000,
      shipping: 0,
      discount: 0,
      total: 10000,
      currency: "MDL",
      delivery: "standard",
      idempotencyKey: crypto.randomUUID(),
      items: {
        create: {
          variantId: fixture.items[0].variantId,
          name: "Synthetic return item",
          image: fixture.items[0].image,
          price: 10000,
          quantity: 1,
        },
      },
      payment: { create: { provider: "cod", status: "PAID", amount: 10000 } },
    },
  });
  await page.goto("/account");
  await expect(page.locator(".account-nav")).toBeVisible();
  await expect(
    page.locator(".account-nav a[href='/account/privacy']"),
  ).toHaveCount(0);
  await page.goto("/returns-and-refunds");
  await expect(page.locator("main a[href='/account/privacy']")).toHaveCount(0);
  await page.goto("/privacy-policy");
  await page.getByRole("link", { name: "Privacy & Data", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Submit return request" }),
  ).toHaveCount(0);
  await page
    .getByRole("heading", { name: "Your requests", exact: true })
    .waitFor();
  const reject = page.getByRole("button", {
    name: "Reject optional",
    exact: true,
  });
  if (await reject.isVisible()) await reject.click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export personal data" }).click();
  expect((await download).suggestedFilename()).toBe("gpm-personal-data.json");
  await page
    .getByRole("button", { name: "Withdraw marketing consent" })
    .click();
  await expect(
    page.getByText("Newsletter status: Unsubscribed", { exact: true }),
  ).toBeVisible();
  const requests = page.locator("form").filter({
    has: page.getByRole("button", {
      name: "Submit privacy request",
      exact: true,
    }),
  });
  await requests.locator('select[name="type"]').selectOption("ACCESS");
  const detail = "Browser privacy request " + crypto.randomUUID();
  await requests.locator('input[name="details"]').fill(detail);
  await requests
    .getByRole("button", { name: "Submit privacy request" })
    .click();
  await expect(
    page.locator(".compliance-record").filter({ hasText: detail }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.locator(".compliance-record").filter({ hasText: detail }),
  ).toBeVisible();
  const response = await page.request.post(prefix + "returns", {
    data: {
      orderId: order.id,
      items: [
        {
          id: (
            await db.orderItem.findFirstOrThrow({
              where: { orderId: order.id },
            })
          ).id,
          quantity: 1,
        },
      ],
      reason: "DAMAGED",
      details: "Browser return request for synthetic item " + order.id,
    },
  });
  expect(response.status()).toBe(201);
  await page.reload();
  await expect(
    page.locator(".compliance-record").filter({
      hasText: "Browser return request for synthetic item " + order.id,
    }),
  ).toBeVisible();
});
test("CMP-14 admin company save, partial draft, preview, load, publish guard, flags and audit export", async ({
  page,
}) => {
  await login(page.request, "admin@example.test");
  await page.goto("/admin");
  await page
    .getByRole("button", { name: "Legal, Privacy & Compliance", exact: true })
    .click();
  const reject = page.getByRole("button", {
    name: "Reject optional",
    exact: true,
  });
  if (await reject.isVisible()) await reject.click();
  const company = page.locator("form").filter({
    has: page.getByRole("button", {
      name: "Save company details",
      exact: true,
    }),
  });
  await company
    .locator('input[name="legalName"]')
    .fill("QA incomplete company");
  await company.getByRole("button", { name: "Save company details" }).click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page.reload();
  await page
    .getByRole("button", { name: "Legal, Privacy & Compliance", exact: true })
    .click();
  await expect(page.locator('input[name="legalName"]')).toHaveValue(
    "QA incomplete company",
  );
  await page.getByText("Legal documents", { exact: true }).click();
  const docs = page.locator("form").filter({
    has: page.getByRole("button", { name: "Save draft", exact: true }),
  });
  await docs.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("button", { name: "Load revision" }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Load revision" }).first().click();
  await docs.getByText("Preview", { exact: true }).click();
  await expect(docs.locator(".legal-text")).toBeVisible();
  await docs.locator("textarea").nth(1).fill("Conținut de test. ".repeat(10));
  await docs.locator("textarea").nth(2).fill("Текст для теста. ".repeat(10));
  await docs.locator('input[name="reviewed"]').check();
  await docs.getByRole("button", { name: "Publish revision" }).click();
  await expect(page.locator(".toast")).toContainText(
    "Complete verified company",
  );
  await page.getByText("Content compliance", { exact: true }).click();
  const flag = page.locator("form").filter({
    has: page.getByRole("button", { name: "Record content review" }),
  });
  await flag.locator('input[name="location"]').fill("/synthetic-qa-asset");
  await flag
    .locator('input[name="evidence"]')
    .fill("No licence evidence — synthetic QA flag");
  await flag.getByRole("button", { name: "Record content review" }).click();
  await expect(
    page.getByText("/synthetic-qa-asset", { exact: false }).first(),
  ).toBeVisible();
  await page
    .getByText("Cookies, integrations & audit", { exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export audit records" }).click();
  expect((await download).suggestedFilename()).toBe(
    "gpm-compliance-audit.json",
  );
  await db.storeSetting.deleteMany({ where: { key: "company" } });
});
test("CMP-15 storefront accessibility scans, translated legal drafts and responsive layouts", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/shop",
    "/product/the-milano-tote",
    "/cart",
    "/checkout",
    "/contact",
    "/about",
  ]) {
    await page.goto(path);
    await page.locator("main").waitFor();
    if (path === "/")
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".hero-copy > div")!)
            .opacity === "1",
      );
    const reject = page.getByRole("button", {
      name: "Reject optional",
      exact: true,
    });
    if (await reject.isVisible()) await reject.click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(result.violations, path).toEqual([]);
  }
  for (const [locale, title] of [
    ["ru", "Политика конфиденциальности"],
    ["ro", "Politica de confidențialitate"],
  ]) {
    await page
      .context()
      .addCookies([
        { name: "gpm_locale", value: locale, url: "http://127.0.0.1:3100" },
      ]);
    await page.addInitScript(
      (l) => localStorage.setItem("gpm-locale", l),
      locale,
    );
    await page.goto("/privacy-policy");
    await expect(page.locator("main h1")).toHaveText(title);
    await expect(page.locator("main")).not.toContainText(
      "We process your email",
    );
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
    }
  }
});

test("CMP-16 admin request, return and review actions persist through the real controls", async ({
  page,
}) => {
  await login(page.request, "admin@example.test");
  await page.goto("/admin");
  await page
    .getByRole("button", { name: "Legal, Privacy & Compliance", exact: true })
    .click();
  const reject = page.getByRole("button", {
    name: "Reject optional",
    exact: true,
  });
  if (await reject.isVisible()) await reject.click();
  await page.getByText("Privacy requests", { exact: true }).click();
  const req = page
    .locator("form")
    .filter({
      has: page.getByRole("button", {
        name: "Update privacy request",
        exact: true,
      }),
    })
    .filter({ has: page.locator("button:not([disabled])") })
    .first();
  await req.locator('select[name="status"]').selectOption("UNDER_REVIEW");
  await req
    .locator('input[name="notes"]')
    .fill("Synthetic browser decision: under review");
  await req.getByRole("button", { name: "Update privacy request" }).click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page.getByText("Return requests", { exact: true }).click();
  const ret = page
    .locator("form")
    .filter({
      has: page.getByRole("button", {
        name: "Update return request",
        exact: true,
      }),
    })
    .filter({ has: page.locator("select option[selected]") });
  const records = page
    .locator(".compliance-record")
    .filter({
      has: page.locator(
        'select[name="status"] option:checked[value="RECEIVED"]',
      ),
    })
    .filter({
      has: page.getByRole("button", {
        name: "Update return request",
        exact: true,
      }),
    })
    .first();
  const recordId = await records.getAttribute("data-request-id");
  const stableRecord = page.locator(`[data-request-id="${recordId}"]`);
  await stableRecord.locator('select[name="status"]').selectOption("APPROVED");
  await stableRecord
    .locator('input[name="notes"]')
    .fill("Approved after synthetic eligibility review");
  await stableRecord
    .getByRole("button", { name: "Update return request" })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page.getByText("Review moderation", { exact: true }).click();
  const review = page
    .locator("form")
    .filter({
      has: page.getByRole("button", {
        name: "Save moderation decision",
        exact: true,
      }),
    })
    .first();
  await review
    .locator('input[name="reason"]')
    .fill("Synthetic browser moderation; genuine purchase checked");
  await review.locator('select[name="moderation"]').selectOption("APPROVED");
  await review
    .getByRole("button", { name: "Save moderation decision" })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
});
test("CMP-17 failed consent save stays open and never records optional approval", async ({
  page,
}) => {
  await page.route("**/api/compliance/consent", (r) =>
    r.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Synthetic unavailable" }),
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Accept all", exact: true }).click();
  await expect(page.locator('.cookie-note [role="alert"]')).toContainText(
    "Preferences could not be saved",
  );
  expect(
    await page.evaluate(() => localStorage.getItem("gpm-consent-v1")),
  ).toBeNull();
  await expect(
    page.getByRole("button", { name: "Reject optional", exact: true }),
  ).toBeVisible();
});

test("CMP-18 mail failure never activates a newsletter or claims a delivered request update", async ({
  request,
}) => {
  const { control } = await import("../helpers");
  const email = `failure-${crypto.randomUUID()}@example.test`;
  await control({ failNextEmail: true });
  const r = await request.post("/api/store/newsletter", {
    data: { email, consent: true },
  });
  expect(r.status()).toBe(503);
  expect(await db.newsletter.findUnique({ where: { email } })).toBeNull();
  await login(request);
  await control({ failNextEmail: true });
  const submitted = await request.post(prefix + "requests", {
    data: { type: "ACCESS", details: "Synthetic notification failure request" },
  });
  expect(submitted.status()).toBe(201);
  const item = await submitted.json();
  const receipts = await db.storeSetting.findMany({
    where: { key: { startsWith: "notification:" } },
  });
  expect(
    receipts.some(
      (row) =>
        (row.value as any).requestId === item.id &&
        (row.value as any).delivery === "FAILED",
    ),
  ).toBe(true);
});
