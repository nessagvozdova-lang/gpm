import { test, expect, login, product, add, checkout, db } from "../helpers";
import { translate } from "../../src/lib/localization";
import { mkdir, writeFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
const collected: unknown[] = [];
async function scan(page: any, locale: "ro" | "ru", label: string) {
  const strings: string[] = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest("script,style,noscript,[data-user-content]") ||
        !parent.getClientRects().length
      )
        continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const text = node.textContent?.replace(/\s+/g, " ").trim();
      if (text) out.push(text);
    }
    for (const el of document.querySelectorAll(
      "body [alt],body [aria-label],body [placeholder],body [title],body option",
    )) {
      if (el.closest("[data-user-content]")) continue;
      for (const attr of ["alt", "aria-label", "placeholder", "title"]) {
        const value = el.getAttribute(attr);
        if (value) out.push(value);
      }
      if (el.tagName === "OPTION" && el.textContent) out.push(el.textContent);
    }
    return [...new Set(out)];
  });
  const residual = strings.filter((text) => translate(locale, text) !== text);
  collected.push({ locale, label, strings: strings.length, residual });
  await mkdir("qa/evidence/localization", { recursive: true });
  await writeFile(
    "qa/evidence/localization/runtime-audit.json",
    JSON.stringify(collected, null, 2),
  );
  expect(residual, `${locale} ${label}: untranslated copy`).toEqual([]);
}
async function ready(page: any, path: string) {
  await page.goto(path);
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
  if (path === "/shop")
    await expect(page.locator(".product-card").first()).toBeVisible();
  if (path.startsWith("/account"))
    await expect(page.locator(".account-nav")).toBeVisible();
  const consent = page.locator(".cookie-note button").first();
  if (await consent.isVisible()) await consent.click();
  const summaries = page.locator("main summary:visible");
  for (let i = 0; i < (await summaries.count()); i++)
    if ((await summaries.nth(i).locator("..").getAttribute("open")) === null)
      await summaries.nth(i).click();
}
for (const locale of ["ro", "ru"] as const) {
  test(`L10N-${locale} every public/account/admin screen, dialogs, filters, validation and reload`, async ({
    page,
  }) => {
    test.setTimeout(180000);
    const exceptions: string[] = [];
    page.on("pageerror", (error) => exceptions.push(error.message));
    const t = (text: string) => translate(locale, text);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.locator(".header-actions select").selectOption(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page).toHaveTitle(
      locale === "ru" ? /Каждый день/ : /În fiecare zi/,
    );
    await scan(page, locale, "home+cookie-banner");
    const cookie = page.locator(".cookie-note button").first();
    if (await cookie.isVisible()) await cookie.click();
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
      "/login",
      "/register",
      "/forgot-password",
      "/missing-localization-page",
    ]) {
      await ready(page, path);
      await scan(page, locale, path);
    }
    await ready(page, "/contact");
    await expect(page.locator("main h1")).toHaveText(
      locale === "ru" ? "Мы рядом." : "Suntem aici pentru tine.",
    );
    const form = page.locator("main form");
    await form.locator("[name=name]").fill("Localization Customer");
    await form.locator("[name=email]").fill("invalid");
    await form.locator("[name=subject]").fill("Test subject");
    await form
      .locator("[name=message]")
      .fill("Synthetic message for validation only.");
    await form.locator("button[type=submit]").click();
    expect(
      await form
        .locator("[name=email]")
        .evaluate((el: HTMLInputElement) => el.validationMessage),
    ).toBe(
      locale === "ru"
        ? "Некорректный адрес электронной почты"
        : "Adresă de email nevalidă",
    );
    await page.locator(".header-search").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await scan(page, locale, "search-dialog");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 375, height: 900 });
    await ready(page, "/shop");
    await page
      .getByRole("button", { name: t("Open menu"), exact: true })
      .click();
    await scan(page, locale, "mobile-menu");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: t("Filters"), exact: true }).click();
    await scan(page, locale, "mobile-filters");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole("combobox", { name: t("Filter by colour"), exact: true })
      .selectOption("Burgundy");
    await expect(page).toHaveURL(/color=Burgundy/);
    await expect(page.locator(".product-card").first()).toBeVisible();
    await page
      .getByRole("combobox", { name: t("Filter by material"), exact: true })
      .selectOption("Pebbled leather");
    await expect(page).toHaveURL(/material=Pebbled/);
    await expect(page.locator(".product-card").first()).toBeVisible();
    await scan(page, locale, "filtered-catalog");
    await page.route("**/api/store/products?*", (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Something went wrong. Please try again." },
      }),
    );
    await page.goto("/shop");
    await expect(
      page.getByRole("button", { name: t("Try again"), exact: true }),
    ).toBeVisible();
    await scan(page, locale, "localized-error");
    await page.unroute("**/api/store/products?*");
    const p = await product(page.request);
    await add(page.request, p.variants[0].id);
    await ready(page, "/cart");
    await scan(page, locale, "populated-cart");
    await ready(page, "/checkout");
    await scan(page, locale, "checkout-fields+summary");
    const order = (await (await checkout(page.request)).json()).order;
    await ready(page, `/order/${order.id}`);
    await scan(page, locale, "order-confirmation");
    await login(page.request);
    for (const path of [
      "/account",
      "/account/profile",
      "/account/addresses",
      "/wishlist",
    ]) {
      await ready(page, path);
      await scan(page, locale, path);
    }
    await ready(page, "/admin");
    await expect(page.locator("main h1")).toHaveText(
      locale === "ru" ? "Это закрытый раздел." : "Această zonă este privată.",
    );
    await scan(page, locale, "admin-denied");
    await login(page.request, "admin@example.test");
    await ready(page, "/admin");
    for (const tab of [
      "Overview",
      "Products",
      "Orders",
      "Customers",
      "Customer care",
      "Discounts",
      "Homepage",
      "Inventory",
      "Categories",
      "Legal",
    ]) {
      await page
        .locator(".admin-nav")
        .getByRole("button", { name: t(tab), exact: true })
        .click();
      await expect(page.locator(".admin-heading h1")).toHaveText(t(tab));
      await scan(page, locale, "admin-" + tab);
    }
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: t("Products"), exact: true })
      .click();
    await page
      .getByRole("button", { name: t("Add a piece"), exact: true })
      .click();
    await scan(page, locale, "admin-product-and-variant-editor");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: t("Close"), exact: true })
      .click();
    await page
      .locator(".admin-nav")
      .getByRole("button", { name: t("Orders"), exact: true })
      .click();
    await page
      .getByRole("row")
      .filter({ hasText: order.number })
      .getByRole("button", { name: t("Details"), exact: true })
      .click();
    await scan(page, locale, "admin-order-status-options");
    const status = page.getByRole("dialog").locator("select[name=status]");
    await status.selectOption("PROCESSING");
    expect(await status.inputValue()).toBe("PROCESSING");
    await page.keyboard.press("Escape");
    await ready(page, "/contact");
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.screenshot({
      path: `qa/evidence/localization/${locale}-contact.png`,
    });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator(".header-actions select")).toHaveValue(locale);
    await scan(page, locale, "reload-persistence");
    expect(exceptions).toEqual([]);
  });
}
