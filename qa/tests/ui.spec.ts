import {
  test,
  expect,
  db,
  login,
  product,
  add,
  checkout,
  services,
  dismissCookies,
  address,
} from "../helpers";
import AxeBuilder from "@axe-core/playwright";
import { writeFile, mkdir } from "node:fs/promises";
const errors = new WeakMap<object, string[]>();
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page) || [], "Unexpected browser exceptions").toEqual([]);
});
async function settle(page: any) {
  await expect(page.locator(".header-search:visible").first()).toBeVisible();
  await dismissCookies(page);
}
async function customer(page: any) {
  await login(page.request);
  await page.goto("/account");
  await expect(page.locator(".account-nav")).toBeVisible();
  await dismissCookies(page);
}
async function admin(page: any) {
  await login(page.request, "admin@example.test");
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  await dismissCookies(page);
}
async function fillAddress(page: any) {
  for (const [name, value] of Object.entries(address))
    if (name !== "country")
      await page.locator(`[name="${name}"]`).fill(String(value));
  await page.locator('[name="country"]').selectOption("MD");
}
test("UI-01 persisted EN/RO/RU and EUR/MDL hydrate and reload without errors", async ({
  page,
}) => {
  await page.goto("/login");
  for (const locale of ["en", "ro", "ru"]) {
    await page.context().clearCookies();
    await page.evaluate(
      ({ locale }) => {
        localStorage.setItem("gpm-locale", locale);
        localStorage.setItem("gpm-currency", "MDL");
      },
      { locale },
    );
    await page.goto("/login");
    await expect(page.locator(".header-actions select")).toHaveValue(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await page.reload();
    await expect(page.locator(".header-actions select")).toHaveValue(locale);
    await expect(page.locator(".footer-bottom select")).toHaveValue("MDL");
  }
  await page.locator(".header-actions select").selectOption("en");
  await page.locator(".footer-bottom select").selectOption("EUR");
  await expect(page.locator(".footer-bottom select")).toHaveValue("EUR");
  await page.reload();
  await expect(page.locator(".footer-bottom select")).toHaveValue("EUR");
});
test("UI-02 header search, suggestions, keyboard escape and logo navigation", async ({
  page,
}) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Search products")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await dialog.getByLabel("Search products").fill("Milano");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=Milano/);
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.getByRole("link", { name: /GPM.*Home/i }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await dialog.getByRole("link", { name: "Your next getaway" }).click();
  await expect(page).toHaveURL(/category=travel-bags/);
});
test("UI-03 all home/header/footer/category/editorial link destinations navigate", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto("/");
  await settle(page);
  const links = await page
    .locator("a[href]")
    .evaluateAll((els: any[]) => [
      ...new Set(
        els
          .map((e) => e.getAttribute("href"))
          .filter((h) => h?.startsWith("/") && !h.startsWith("//")),
      ),
    ]);
  await mkdir("qa/evidence", { recursive: true });
  await writeFile(
    "qa/evidence/home-link-destinations.json",
    JSON.stringify(links, null, 2),
  );
  for (const href of links) {
    await page.goto("/");
    const link = page.locator(`a[href=${JSON.stringify(href)}]`).first();
    await link.click();
    await expect(page).not.toHaveURL(/^about:blank/);
    await expect(page.locator("#main-content")).toBeVisible();
    expect(
      await page.locator("#main-content").textContent(),
      href,
    ).not.toContain("That page has moved on.");
  }
});
test("UI-04 newsletter consent, validation and saved signup; currency and cookie choices", async ({
  page,
}) => {
  await page.goto("/");
  await settle(page);
  const form = page.locator(".newsletter form"),
    email = `ui-news-${crypto.randomUUID()}@example.test`;
  await form.locator('[name="email"]').fill("invalid");
  await form.getByRole("button", { name: "Join the list" }).click();
  expect(await db.newsletter.count({ where: { email } })).toBe(0);
  await form.locator('[name="email"]').fill(email);
  await form.locator('[type="checkbox"]').check();
  await form.getByRole("button", { name: "Join the list" }).click();
  await expect(page.locator(".toast")).toContainText("on the list");
  expect(await db.newsletter.findUnique({ where: { email } })).not.toBeNull();
  await page.getByLabel("Currency").selectOption("MDL");
  await page.goto("/shop");
  await expect(page.locator(".product-meta strong").first()).toContainText(
    "MDL",
  );
  await page.goto("/cookies");
  await page.getByRole("button", { name: "Change cookie preferences" }).click();
  await expect(
    page.getByRole("button", { name: "Allow analytics", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Allow analytics", exact: true })
    .click();
  expect(
    await page.evaluate(() => localStorage.getItem("gpm-cookie-choice")),
  ).toBe("analytics");
});
test("UI-05 catalog filter controls return matching products and reset correctly", async ({
  page,
}) => {
  await page.goto("/shop");
  await settle(page);
  await expect(page.locator(".product-card").first()).toBeVisible();
  await page.getByLabel("Sort products").selectOption("price-low");
  await expect(page).toHaveURL(/sort=price-low/);
  await page.getByRole("button", { name: "Suitcases", exact: true }).click();
  await expect(page.locator(".product-card")).toHaveCount(2);
  await page.getByLabel("Filter by material").selectOption("Polycarbonate");
  await page.getByLabel("Filter by size").selectOption("Cabin");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.getByLabel("In stock only").click();
  await expect(page.getByLabel("In stock only")).toBeChecked();
  await page.getByLabel("Filter by brand").selectOption("GPM");
  await page.getByLabel("Filter by colour").selectOption("Sand");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.getByLabel(/Maximum price/).fill("1");
  await expect(
    page.getByRole("heading", { name: "No pieces found." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL("/shop");
  await expect(page.locator(".product-card")).toHaveCount(12);
  await page.getByLabel("Filter by brand").selectOption("GPM");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page).toHaveURL("/shop");
});
test("UI-06 product gallery, zoom, variants, quantities, details and related pieces", async ({
  page,
}) => {
  await page.goto("/product/the-milano-tote");
  await settle(page);
  await page.getByRole("button", { name: "View image 1", exact: true }).click();
  await page.getByRole("button", { name: "Zoom product image" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Increase quantity", exact: true })
    .click();
  await expect(page.locator(".buy-row .quantity span")).toHaveText("2");
  await page
    .getByRole("button", { name: "Decrease quantity", exact: true })
    .click();
  await expect(page.locator(".buy-row .quantity span")).toHaveText("1");
  await page
    .getByRole("combobox", { name: "Size", exact: true })
    .selectOption({ index: 0 });
  const swatches = page.locator(".variant-buttons button:not([disabled])");
  await swatches.first().click();
  for (const title of [
    "The details",
    "Delivery & returns",
    "A little care goes a long way",
  ]) {
    await page.locator("summary").filter({ hasText: title }).click();
    await expect(
      page.locator("details[open]").filter({ hasText: title }),
    ).toBeVisible();
  }
  await page
    .locator(".product-info")
    .getByRole("button", { name: "Add to bag", exact: true })
    .click();
  await expect(page.locator(".toast.visible")).toHaveText("Added to your bag.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator(".product-page .product-grid a").first().click();
  await expect(page).toHaveURL(/\/product\//);
});
test("UI-07 single cart page quantity, duplicate add, remove and refresh persistence", async ({
  page,
}) => {
  await page.goto("/product/the-riviera-crossbody");
  await settle(page);
  for (let n = 0; n < 2; n++) {
    await page
      .locator(".product-info")
      .getByRole("button", { name: "Add to bag", exact: true })
      .click();
    await expect(page.locator(".cart-count")).toHaveText(String(n + 1));
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.locator(".bag-icon").click();
  await expect(page).toHaveURL("/cart");
  await page.getByRole("button", { name: /Increase The Riviera/ }).click();
  await expect(page.locator(".quantity span")).toHaveText("3");
  await page.getByRole("button", { name: /Decrease The Riviera/ }).click();
  await page.reload();
  await expect(page.locator(".quantity span")).toHaveText("2");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your next journey starts here." }),
  ).toBeVisible();
});
test("UI-08 complete authenticated sandbox purchase and order history", async ({
  page,
}) => {
  await login(page.request);
  const p = await product(page.request);
  await add(page.request, p.variants[0].id);
  await page.goto("/checkout");
  await settle(page);
  await fillAddress(page);
  await page
    .locator('.checkout-form [name="email"]')
    .fill("customer@example.test");
  await page.getByLabel("Express delivery").check();
  await page.getByLabel("Credit or debit card").check();
  await page.getByLabel("Discount code").fill("FIRSTJOURNEY");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".coupon-success")).toContainText("10%");
  await page.locator(".terms-check input").check();
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page).toHaveURL(/3911\/pay\//);
  await page
    .getByRole("button", { name: "Pay successfully", exact: true })
    .click();
  await expect(page).toHaveURL(/3100\/order\//);
  await expect(
    page.getByRole("heading", { name: "It’s coming along with you." }),
  ).toBeVisible();
  const orderId = page.url().split("/").pop()!;
  expect(
    (await db.payment.findUniqueOrThrow({ where: { orderId } })).status,
  ).toBe("PAID");
  await page.goto("/account/orders");
  await expect(page.locator(`a[href="/order/${orderId}"]`)).toBeVisible();
});
test("UI-09 guest COD checkout validates phone, coupon errors and order cancellation", async ({
  page,
}) => {
  const p = await product(page.request, "the-passport-companion");
  await add(page.request, p.variants[0].id);
  await page.goto("/checkout");
  await settle(page);
  await fillAddress(page);
  await page
    .locator('.checkout-form [name="email"]')
    .fill("guest@example.test");
  await page.locator('[name="phone"]').fill("not-a-phone");
  await page.locator(".terms-check input").check();
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.locator(".form-error")).toContainText("valid phone");
  await page.locator('[name="phone"]').fill(address.phone);
  await page.getByLabel("Discount code").fill("NOTACODE");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("unavailable");
  await page.getByLabel("Express delivery").check();
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page).toHaveURL(/\/order\//);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Until next time." }),
  ).toBeVisible();
});
test("UI-10 signup, duplicate, email confirmation, session and logout", async ({
  page,
}) => {
  const email = `new-${crypto.randomUUID()}@example.test`;
  await page.goto("/register");
  await settle(page);
  await page.getByLabel("Your name", { exact: true }).fill("QA New Customer");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Qa-password-2026!");
  await page
    .getByRole("button", { name: "Create your account", exact: true })
    .click();
  await expect(page.locator(".form-success")).toContainText("confirm");
  const state = await (await fetch(`${services}/__qa/state`)).json(),
    token = state.outbox.find(
      (m: any) => m.to === email && m.type === "signup",
    ).token;
  await page.goto(
    `/auth/confirm?token_hash=${token}&type=signup&next=/account`,
  );
  await expect(page).toHaveURL("/account");
  await expect(page.locator(".account-nav")).toBeVisible();
  await page.reload();
  await expect(page.locator(".account-nav")).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  await page.goto("/register");
  await page.getByLabel("Your name", { exact: true }).fill("Duplicate");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Qa-password-2026!");
  await page
    .getByRole("button", { name: "Create your account", exact: true })
    .click();
  await expect(page.locator(".form-error")).toContainText("already registered");
});
test("UI-11 reset password and revoked session denial", async ({ page }) => {
  await page.goto("/forgot-password");
  await settle(page);
  await page
    .getByLabel("Email address", { exact: true })
    .fill("other@example.test");
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  await expect(page.locator(".form-success")).toContainText("reset link");
  const state = await (await fetch(`${services}/__qa/state`)).json(),
    token = state.outbox
      .filter(
        (m: any) => m.to === "other@example.test" && m.type === "recovery",
      )
      .at(-1).token;
  await page.goto(`/auth/confirm?token_hash=${token}&type=recovery`);
  await expect(page).toHaveURL("/reset-password");
  await page
    .getByLabel("Password", { exact: true })
    .fill("Qa-reset-password-2026!");
  await page
    .getByRole("button", { name: "Save new password", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator(".form-success")).toContainText("changed");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("other@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("Qa-reset-password-2026!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/account");
  await fetch(`${services}/__qa/revoke`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "other@example.test" }),
  });
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login/);
});
test("UI-12 account profile, saved addresses, wishlist and verified review", async ({
  page,
}) => {
  await customer(page);
  await page.getByRole("button", { name: "Your details", exact: true }).click();
  await page.getByLabel("Full name", { exact: true }).fill("QA Profile Editor");
  await page
    .getByRole("button", { name: "Save your details", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("saved");
  await page
    .getByRole("button", { name: "Saved addresses", exact: true })
    .click();
  await fillAddress(page);
  await page.getByRole("button", { name: "Save address", exact: true }).click();
  await expect(page.locator(".saved-address")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Remove address", exact: true })
    .click();
  await expect(page.locator(".saved-address")).toHaveCount(0);
  await page.goto("/product/the-milano-tote");
  await page
    .getByRole("button", { name: "Save to wishlist", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page.goto("/wishlist");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Remove from favourites", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Something will catch your eye." }),
  ).toBeVisible();
  await page.goto("/product/the-milano-tote");
  await page.getByLabel("Your rating").selectOption("4");
  await page
    .getByLabel("Your experience")
    .fill("A synthetic customer review from the full UI audit.");
  await page.getByRole("button", { name: "Share a verified review" }).click();
  await expect(page.locator(".toast")).toContainText("saved");
});
test("UI-13 contact, informational accordions, policies and 404 recovery", async ({
  page,
}) => {
  await page.goto("/contact");
  await settle(page);
  const email = `contact-${crypto.randomUUID()}@example.test`;
  await page.getByLabel("Full name", { exact: true }).fill("QA Contact");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Subject", { exact: true }).fill("QA enquiry");
  await page
    .getByLabel("Your message", { exact: true })
    .fill("A synthetic contact message for the end-to-end test.");
  await page
    .getByRole("button", { name: "Send your message", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "A note, well delivered." }),
  ).toBeVisible();
  expect(
    await db.contactMessage.findFirst({ where: { email } }),
  ).not.toBeNull();
  await page
    .getByRole("button", { name: "Send another message", exact: true })
    .click();
  await expect(page.getByLabel("Full name", { exact: true })).toBeVisible();
  for (const path of ["/faq", "/shipping", "/returns"]) {
    await page.goto(path);
    const rows = page.locator("summary");
    for (let i = 0; i < (await rows.count()); i++) {
      await rows.nth(i).click();
      await expect(rows.nth(i).locator("..")).toHaveAttribute("open", "");
      await rows.nth(i).click();
    }
  }
  for (const path of ["/about", "/privacy", "/terms", "/cookies"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
  }
  await page.goto("/missing-qa-page");
  await expect(
    page.getByRole("heading", { name: "This way, instead." }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /Explore the collection/ })
    .first()
    .click();
  await expect(page).toHaveURL("/shop");
});
test("UI-14 every admin section, product creation/upload/save/cancel and stock/variants", async ({
  page,
}) => {
  test.setTimeout(90000);
  await admin(page);
  for (const tab of [
    "Products",
    "Orders",
    "Customers",
    "Customer care",
    "Discounts",
    "Homepage",
    "Inventory",
    "Categories",
    "Legal",
    "Overview",
  ]) {
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: new RegExp(`^${tab}`) })
      .click();
    await expect(page.locator(".admin-heading h1")).toHaveText(tab);
  }
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Products", exact: true })
    .click();
  await page.getByRole("button", { name: "Add a piece", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Add a piece", exact: true }).click();
  dialog = page.getByRole("dialog");
  const slug = `ui-qa-${crypto.randomUUID()}`;
  await dialog.getByLabel("Product name", { exact: true }).fill("UI QA Piece");
  await dialog.getByLabel("URL slug", { exact: true }).fill(slug);
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("A fully tested isolated product description for GPM QA.");
  await dialog.getByLabel("Price (€)", { exact: true }).fill("99.99");
  await dialog.getByLabel(/Original price/).fill("129.99");
  await dialog.getByLabel("Material", { exact: true }).fill("QA Canvas");
  await dialog.getByLabel("Dimensions", { exact: true }).fill("30 × 20 cm");
  await dialog
    .getByLabel("Initial stock (new products)", { exact: true })
    .fill("5");
  await dialog
    .getByRole("button", { name: "Save the piece", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect((await db.product.findUniqueOrThrow({ where: { slug } })).price).toBe(
    9999,
  );
  const row = page.getByRole("row").filter({ hasText: "UI QA Piece" });
  await row
    .getByRole("button", { name: "Edit UI QA Piece", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Product name", { exact: true })
    .fill("UI QA Edited Piece");
  await dialog
    .getByLabel("Colour", { exact: true })
    .first()
    .fill("QA Burgundy");
  await dialog
    .getByRole("button", { name: "Save the piece", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.goto(`/product/${slug}`);
  await expect(
    page.getByRole("heading", { name: "UI QA Edited Piece", exact: true }),
  ).toBeVisible();
  await page.goto("/admin");
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Products", exact: true })
    .click();
  const edited = page
    .getByRole("row")
    .filter({ hasText: "UI QA Edited Piece" });
  await edited
    .getByRole("button", { name: "Edit UI QA Edited Piece", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Upload product image", { exact: true })
    .setInputFiles({
      name: "qa.jpg",
      mimeType: "image/jpeg",
      buffer: await (
        await import("node:fs/promises")
      ).readFile("public/images/handbag-gpm.jpg"),
    });
  await expect(
    page.getByRole("dialog").getByLabel("Image path or HTTPS URL"),
  ).toHaveValue(/res.cloudinary.com/);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save the piece", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  page.once("dialog", (d) => d.accept());
  await edited.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(edited).toContainText("Archived");
});
test("UI-15 admin categories, discounts, homepage, support and approved policies persist", async ({
  page,
}) => {
  await admin(page);
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Categories", exact: true })
    .click();
  const slug = `ui-category-${crypto.randomUUID()}`;
  await page.getByLabel("Name", { exact: true }).fill("UI QA Collection");
  await page.getByLabel("URL slug", { exact: true }).fill(slug);
  await page
    .getByRole("button", { name: "Save collection", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Discounts", exact: true })
    .click();
  const code = `UI_${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  for (const [label, value] of [
    ["Code", code],
    ["Discount (%)", "15"],
    ["Minimum order (€)", "10"],
    ["Maximum redemptions", "2"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page
    .getByRole("button", { name: "Create discount", exact: true })
    .click();
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Disable", exact: true }).click();
  await expect(
    row.getByRole("button", { name: "Enable", exact: true }),
  ).toBeVisible();
  await row.getByRole("button", { name: "Enable", exact: true }).click();
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Homepage", exact: true })
    .click();
  await page
    .getByLabel("Editorial heading", { exact: true })
    .fill("UI QA editorial");
  await page
    .getByLabel("Supporting text", { exact: true })
    .fill("A tested editorial message.");
  await page
    .getByRole("button", { name: "Save homepage banner", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Customer care" })
    .click();
  const open = page
    .getByRole("button", { name: "Mark resolved", exact: true })
    .first();
  if (await open.isVisible()) {
    await open.click();
    await expect(
      page.getByRole("button", { name: "Reopen", exact: true }).first(),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Reopen", exact: true })
      .first()
      .click();
  }
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Legal", exact: true })
    .click();
  for (const type of ["Privacy", "Terms", "Cookies"])
    await page
      .getByLabel(`${type} policy`, { exact: true })
      .fill(`UI QA approved ${type} content with reviewed details.`);
  await page
    .getByLabel("Content reviewed and approved for publication")
    .check();
  await page
    .getByRole("button", { name: "Save policies", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page.goto("/privacy");
  await expect(page.locator(".legal-text")).toContainText(
    "UI QA approved Privacy",
  );
});
for (const width of [375, 768, 1024, 1440])
  test(`LAYOUT-${width} customer/admin routes, mobile navigation and accessible layouts`, async ({
    page,
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width, height: 900 });
    await login(page.request, "admin@example.test");
    for (const path of [
      "/",
      "/shop",
      "/product/the-milano-tote",
      "/cart",
      "/checkout",
      "/about",
      "/contact",
      "/faq",
      "/shipping",
      "/returns",
      "/privacy",
      "/terms",
      "/cookies",
      "/account",
      "/wishlist",
      "/admin",
    ]) {
      await page.goto(path);
      await dismissCookies(page);
      await expect(page.locator("#main-content")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
        `${width} ${path} overflow`,
      ).toBe(true);
      const broken = await page
        .locator("img")
        .evaluateAll((imgs: any[]) =>
          imgs
            .filter((i) => i.complete && i.naturalWidth === 0)
            .map((i) => i.src),
        );
      expect(broken, `${width} ${path} images`).toEqual([]);
    }
    if (width === 375) {
      await page.goto("/");
      await page
        .getByRole("button", { name: "Open menu", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page
        .getByRole("dialog")
        .getByRole("link", { name: "Shop all", exact: true })
        .click();
      await expect(page).toHaveURL("/shop");
      await page.getByRole("button", { name: "Filters", exact: true }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Suitcases", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /View .* pieces/ })
        .click();
      await expect(page.locator(".product-card")).toHaveCount(2);
    }
    await page.screenshot({ path: `qa/evidence/layout-${width}.png` });
  });
test("A11Y automated WCAG A/AA checks on principal public and administrator screens", async ({
  page,
}) => {
  test.setTimeout(150000);
  const results = [];
  for (const path of [
    "/",
    "/shop",
    "/product/the-milano-tote",
    "/login",
    "/contact",
    "/faq",
  ]) {
    await page.goto(path);
    await dismissCookies(page);
    if (path === "/shop")
      await expect(page.locator(".product-card").first()).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    results.push({ path, violations: result.violations });
  }
  await admin(page);
  for (const tab of [
    "Overview",
    "Products",
    "Orders",
    "Customers",
    "Discounts",
    "Legal",
  ]) {
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: tab, exact: true })
      .click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    results.push({ path: `/admin#${tab}`, violations: result.violations });
  }
  await writeFile("qa/evidence/axe.json", JSON.stringify(results, null, 2));
  expect(
    results.flatMap((r) =>
      r.violations.map((v) => `${r.path}: ${v.id} (${v.nodes.length})`),
    ),
  ).toEqual([]);
});
test("UI-16 catalog quick-add, guest wishlist feedback and authenticated heart toggle", async ({
  page,
}) => {
  await page.goto("/shop");
  await settle(page);
  const card = page.locator(".product-card").first();
  await card.getByRole("button", { name: /Save .* to wishlist/ }).click();
  await expect(page.locator(".toast")).toContainText("Sign in");
  await card.locator(".quick-add").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await login(page.request);
  await page.reload();
  await card.getByRole("button", { name: /Save .* to wishlist/ }).click();
  await expect(
    card.getByRole("button", { name: /Save .* to wishlist/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await card.getByRole("button", { name: /Save .* to wishlist/ }).click();
  await expect(
    card.getByRole("button", { name: /Save .* to wishlist/ }),
  ).toHaveAttribute("aria-pressed", "false");
});
test("UI-17 admin variant images, size/colour selection and inventory editor persist", async ({
  page,
}) => {
  await admin(page);
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Products", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit The Milano Tote", exact: true })
    .click();
  const editor = page.getByRole("dialog").locator(".variant-editor");
  await editor.getByLabel("Colour", { exact: true }).fill("UI Burgundy");
  await editor.getByLabel("Hex", { exact: true }).fill("#800020");
  await editor.getByLabel("Size", { exact: true }).fill("UI Compact");
  await editor.getByLabel("Stock", { exact: true }).fill("7");
  await editor.getByLabel(/Variant image URL/).fill("/images/tote-gpm.jpg");
  await editor
    .getByRole("button", { name: "Add variant", exact: true })
    .click();
  await expect(page.locator(".toast")).toContainText("Saved");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  const v = await db.productVariant.findFirstOrThrow({
    where: { color: "UI Burgundy" },
  });
  expect(v.imageUrl).toBe("/images/tote-gpm.jpg");
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Inventory", exact: true })
    .click();
  const row = page.getByRole("row").filter({ hasText: v.sku });
  await row.locator("input").fill("9");
  const inventorySaved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/store/admin/inventory") &&
      response.request().method() === "PATCH",
  );
  await row.getByRole("button", { name: "Save", exact: true }).click();
  expect((await inventorySaved).status()).toBe(200);
  await expect(page.locator(".toast")).toContainText("Saved");
  expect(
    (await db.inventory.findUniqueOrThrow({ where: { variantId: v.id } }))
      .quantity,
  ).toBe(9);
  await page.goto("/product/the-milano-tote");
  await page
    .getByRole("button", {
      name: "Select UI Burgundy, UI Compact",
      exact: true,
    })
    .click();
  await expect(page.locator(".main-product-image img")).toHaveAttribute(
    "src",
    /tote-gpm/,
  );
  await page
    .getByRole("combobox", { name: "Size", exact: true })
    .selectOption("UI Compact");
  await page
    .locator(".product-info")
    .getByRole("button", { name: "Add to bag", exact: true })
    .click();
  await page.locator(".bag-icon").click();
  await expect(page).toHaveURL("/cart");
  await expect(page.locator(".cart-items")).toContainText(
    "UI Burgundy / UI Compact",
  );
  await expect(page.locator(".cart-item img")).toHaveAttribute(
    "src",
    /tote-gpm/,
  );
});
test("UI-19 catalog pagination, failed request retry, mobile search name and skip link", async ({
  page,
}) => {
  const category = await db.category.findFirstOrThrow();
  const slug = `qa-pagination-${crypto.randomUUID()}`;
  const extra = await db.product.create({
    data: {
      slug,
      name: "QA Pagination Piece",
      description: "Synthetic pagination fixture",
      price: 12000,
      material: "Canvas",
      dimensions: "20 cm",
      categoryId: category.id,
    },
  });
  try {
    let fail = true;
    await page.route("**/api/store/products?*", async (route) => {
      if (fail) {
        fail = false;
        await route.fulfill({
          status: 503,
          json: { error: "QA temporary failure" },
        });
      } else await route.continue();
    });
    await page.goto("/shop");
    await dismissCookies(page);
    await expect(
      page.getByText("QA temporary failure", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.locator(".product-card").first()).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page).toHaveURL(/page=2/);
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(page).toHaveURL(/page=1/);
    await page.setViewportSize({ width: 375, height: 900 });
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto("/cookies");
    await page
      .getByRole("button", { name: "Change cookie preferences" })
      .click();
    await expect(
      page.getByRole("button", { name: "Essential only", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Essential only", exact: true })
      .click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
    await page.goto("/");
    await page.getByRole("link", { name: "Skip to content" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
  } finally {
    await db.product.delete({ where: { id: extra.id } });
  }
});
test("UI-18 admin order details, status validation, tracking and settled cash refund", async ({
  page,
}) => {
  const p = await product(page.request);
  await add(page.request, p.variants[0].id);
  const order = (await (await checkout(page.request)).json()).order;
  await admin(page);
  await page
    .locator(".admin-nav")
    .getByRole("button", { name: "Orders", exact: true })
    .click();
  for (const status of ["PROCESSING", "SHIPPED", "DELIVERED"]) {
    await page
      .getByRole("row")
      .filter({ hasText: order.number })
      .getByRole("button", { name: "Details", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Next status").selectOption(status);
    if (status === "SHIPPED") {
      await dialog
        .getByRole("button", { name: "Update order", exact: true })
        .click();
      await expect(page.locator(".toast")).toContainText("tracking");
      await dialog.getByLabel(/Tracking reference/).fill("UI-QA-TRACK");
    }
    await dialog
      .getByRole("button", { name: "Update order", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
  }
  expect(
    (await db.payment.findUniqueOrThrow({ where: { orderId: order.id } }))
      .status,
  ).toBe("PAID");
  await page
    .getByRole("row")
    .filter({ hasText: order.number })
    .getByRole("button", { name: "Details", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Next status")
    .selectOption("REFUNDED");
  await page
    .getByRole("dialog")
    .getByLabel("Cash refund has already been settled with the customer")
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Update order", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(
    (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
  ).toBe("REFUNDED");
});
