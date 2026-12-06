import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-mock-keychain", "--password-store=basic"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
await page.addInitScript(() => {
  localStorage.setItem("gpm-locale", "ru");
  localStorage.setItem("gpm-currency", "MDL");
});
await page.goto("http://127.0.0.1:3100/login");
await page.getByRole("button", { name: "Поиск", exact: true }).waitFor();
await page.reload();
await page.getByRole("button", { name: "Поиск", exact: true }).waitFor();
await mkdir("qa/evidence/logs", { recursive: true });
await writeFile(
  "qa/evidence/logs/hydration-check.json",
  JSON.stringify(
    { errors, search: await page.locator(".header-search").textContent() },
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    {
      hydrationErrors: errors.filter((x) =>
        /hydration|hydrated|match/i.test(x),
      ),
    },
    null,
    2,
  ),
);
await browser.close();
if (errors.some((message) => /hydration|hydrated|match/i.test(message)))
  process.exitCode = 1;
