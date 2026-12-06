import { test, expect, login, product, add, db } from "../helpers";
test("CROSS-01 purchase path, account session, responsive navigation and ordinary-user admin denial", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page.request);
  const p = await product(page.request, "the-riviera-crossbody");
  await add(page.request, p.variants[0].id);
  await page.goto("/checkout");
  await page
    .locator('.checkout-form [name="name"]')
    .fill("Cross Browser Customer");
  for (const [name, value] of Object.entries({
    email: "customer@example.test",
    line1: "Browser Street 10",
    city: "Chisinau",
    postalCode: "MD-2001",
    phone: "+37360000123",
  }))
    await page.locator(`.checkout-form [name="${name}"]`).fill(value);
  await page.locator(".terms-check input").check();
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page).toHaveURL(/\/order\//);
  await expect(
    page.getByRole("heading", { name: "It’s coming along with you." }),
  ).toBeVisible();
  await page.goto("/account");
  await expect(page.locator(".account-nav")).toBeVisible();
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "This is a private studio." }),
  ).toBeVisible();
  await page.goto("/");
  const consent = page.getByRole("button", {
    name: "Essential only",
    exact: true,
  });
  if (await consent.isVisible()) await consent.click();
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});
