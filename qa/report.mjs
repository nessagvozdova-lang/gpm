import { readFile, writeFile } from "node:fs/promises";
const read = async (p) => JSON.parse(await readFile(p, "utf8"));
const stages = await read("qa/evidence/execution.json");
const unit = await read("qa/evidence/vitest.json");
const e2e = await read("qa/evidence/playwright.json");
const cross = await read("qa/evidence/cross-browser.json");
const perf = await read("qa/evidence/performance-summary.json");
const axe = await read("qa/evidence/axe.json");
const inventory = await read("qa/evidence/interaction-inventory.json");
const cases = [];
function walk(suites, project = "") {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) for (const test of spec.tests || [])
      cases.push({ title: spec.title, project: test.projectName || project, status: test.results.at(-1)?.status || "not-run", errors: test.results.at(-1)?.errors || [] });
    walk(suite.suites, project);
  }
}
walk(e2e.suites); walk(cross.suites);
function outcome(id) {
  return cases.find(t => t.title.startsWith(id))?.status === "passed";
}
// A source definition is counted once; mapped rows describe representative fixture
// interactions. Conditional controls without a specific executed assertion stay BLOCKED.
const assignments = new Map();
function cover(ids, test, behavior) {
  for (const id of ids) assignments.set(`I${String(id).padStart(3,"0")}`, {test, behavior});
}
const range = (a,b) => Array.from({length:b-a+1},(_,i)=>a+i);
cover([2], "UNIT-reset", "Error boundary retry invokes reset callback");
cover([3], "UI-19", "Keyboard skip link targets main content");
cover([4], "UI-13", "404 recovery opens collection");
cover([8], "UI-14", "Navigate all ten studio sections");
cover([11,12,13], "UI-14", "Create, edit, save, close and archive product; verify database/storefront");
cover([16,17,18], "UI-17", "Submit inventory change and verify persisted quantity");
cover(range(19,25), "UI-15", "Create percentage coupon and toggle availability; verify persistence");
cover([26,27,28,31,32,33,34,36], "UI-15", "Save collection and homepage content with persisted feedback");
cover(range(37,42), "UI-18", "Open order, validate tracking, fulfill and confirm settled COD refund");
cover([...range(43,48),50,51,52,53,54,57,60], "UI-14", "Product form create/edit/upload/save with database and storefront assertions");
cover(range(61,67), "UI-17", "Create variant with colour, size, image and stock; select and buy it");
cover(range(68,71), "UI-15", "Publish all three reviewed policies and verify public content");
cover([72,75,...range(76,85)], "UI-03", "Click discovered homepage link destination and render target page");
cover([73,74], "UI-16", "Quick-add and guest/authenticated wishlist feedback persist");
cover([86,101,102], "UI-19", "Retry a simulated 503 and navigate catalog pages forward/back");
cover([...range(88,96),100,103], "UI-05", "Change catalog filters/sort, verify matching products and reset");
cover([98,104], "LAYOUT-375", "Open mobile filters, choose category and apply");
cover(range(108,114), "UI-06", "Gallery, zoom, size/colour/quantity and add to cart with visible assertions");
cover([115,...range(120,123)], "UI-12", "Wishlist persistence and verified customer review submission");
cover([119], "UI-06", "Open product specification/care/delivery accordions");
cover([124], "UI-10", "Shared Field input exercised by registration form");
cover([127,129,...range(131,144),145,146], "UI-08", "Fill address, express/card options, coupon and checkout; assert paid database state");
cover([148], "UI-09", "Cancel guest COD order and verify cancellation state");
cover([152,153,154,155,158], "UI-10", "Register, confirm via local outbox, reload session and reject duplicate");
cover([161,164], "UI-10", "Authenticated account renders and signs out");
cover([168,169,171,172,...range(173,180),183], "UI-12", "Profile/address/wishlist changes persist and remove correctly");
cover([...range(189,192),194,195,198], "UI-13", "Submit contact message, verify database and reset form");
cover([200], "UI-19", "Reopen cookie settings after approved policy publication");
cover([201], "UI-06", "Close gallery/cart dialog using keyboard and close control");
cover([202], "LAYOUT-375", "Open mobile navigation and follow Shop all link");
cover([203,204,217,218,219,220], "UI-02", "Search modal focus, Escape, submit, suggestion and logo navigation");
cover([205], "UI-01", "Persist EN/RO/RU language and reload without hydration exceptions");
cover(range(209,216), "UI-03", "Header navigation destinations render");
cover([226,227,228,231], "UI-07", "Cart duplicate add, quantity controls, removal and reload persistence");
cover([...range(232,236),252,254,255], "UI-04", "Newsletter validation/consent, currency and cookie choices");
cover(range(237,251), "UI-03", "Footer destination links navigate to rendered pages");
// Unique-destination traversal clicks the first matching anchor. It does not
// prove that a second link to the same destination was clicked separately.
for (const id of [52,75,76,77,78,80,82,84,85,142,143,237,238,239,240,241,242,247,248,249])
  assignments.delete(`I${String(id).padStart(3,"0")}`);
cover([161], "UI-12", "Open account details and saved addresses tabs");
cover([206,207], "UI-03", "Header account and wishlist links navigate through protection");
cover([236], "UI-03", "Newsletter privacy link opens policy page");
const untested = {
  I001: "Authentication fallback link not forced; normal confirmation and recovery paths are executed.",
  I005: "Client-only administrator fallback is preempted by server route protection; unauthorized redirect tested instead.",
  I006: "Client-only administrator fallback is preempted by server route protection.",
  I014: "External mailto would open a mail client; no real messages permitted.",
  I196: "Hidden anti-bot honeypot is intentionally not a visible interactive element; API anti-bot rejection tested separately.",
};
for (const r of inventory) {
  const assignment = assignments.get(r.id);
  const pass = assignment && (assignment.test === "UNIT-reset" ? unit.numFailedTests === 0 : outcome(assignment.test));
  r.status = pass ? "PASS" : "BLOCKED";
  r.test = assignment?.test || "Related feature/API checks; no individual click evidence";
  r.expected = assignment?.behavior || `Perform ${r.handler} for ${r.component}: ${r.label}`;
  r.result = pass ? "Executed successfully on synthetic fixtures; see named test assertions." : untested[r.id] || "Individual source control/conditional branch was not directly exercised; related feature checks do not close this coverage gap.";
  r.severity = pass ? "—" : "P2 coverage gap";
  r.fixStatus = pass ? "Verified" : "Open / documented limitation";
}
await writeFile("qa/evidence/interaction-inventory.json", JSON.stringify(inventory,null,2));
const clean = s => String(s).replaceAll("|","\\|").replaceAll("\n"," ").replaceAll("`","'");
const counts = Object.fromEntries(["PASS","BLOCKED"].map(s=>[s, inventory.filter(r=>r.status===s).length]));
const failed = cases.filter(t=>t.status!=="passed");
const stageTable = stages.map(s=>`| ${s.name} | ${s.code===0?"PASS":"FAIL (see limitation/failure below)"} | ${(s.durationMs/1000).toFixed(2)} s | [log](${s.log}) |`).join("\n");
const execution = cases.map(t=>`| ${clean(t.project)} | ${clean(t.title)} | ${t.status} |`).join("\n");
await writeFile("TEST_COVERAGE.md", `# GPM test coverage\n\nGenerated from executed evidence on ${new Date().toISOString()}.\n\n${inventory.length} source JSX interaction definitions: ${counts.PASS} mapped to executed representative interactions; ${counts.BLOCKED} documented coverage gaps/blocked controls. These are definitions, not every SKU, every generated row or every possible UI state. Nested Button/Link and Field/input definitions overlap. This is not 100% source coverage. PASS refers only to the named scenario, not all ten quality dimensions for every control. Missing exact click evidence stays BLOCKED even when an associated API is tested.\n\n## Executed cases\n\n| Browser | Scenario | Actual status |\n|---|---|---|\n${execution}\n\nUnit/database: ${unit.numPassedTests} passed, ${unit.numFailedTests} failed; previous node:test suite: see execution log (five tests).\n\n## Complete interaction matrix\n\n| ID | Source / component | Control | Expected behavior / scenario | Test | Actual result | Status | Severity | Fix status |\n|---|---|---|---|---|---|---|---|---|\n${inventory.map(r=>`| ${r.id} | ${clean(r.file)}:${r.line} · ${r.component} | ${clean(r.tag+": "+r.label)} | ${clean(r.expected)} | ${r.test} | ${clean(r.result)} | ${r.status} | ${r.severity} | ${r.fixStatus} |`).join("\n")}\n`);
await writeFile("FULL_QA_AUDIT.md", `# GPM complete QA audit\n\nAudit date: ${new Date().toISOString()}. **Local regression verification completed; release readiness is blocked by the documented integration, coverage and performance limitations.** No real payments, customer notifications or destructive production database tests were performed.\n\n## Project and discovered features\n\nNext.js 16.4.5 App Router, React 19.3.1, TypeScript 6.0.3, Prisma 6.19.3, SQLite development commerce database and production PostgreSQL migrations. Supabase SSR Auth, fresh server-validated user/role checks; Stripe Checkout/refunds/webhooks, Cloudinary images, optional Resend/analytics. White/burgundy visual identity retained.\n\nPublic routes: /, /shop, /product/[slug], /cart, /checkout, /order/[id], /about, /contact, /faq, /shipping, /returns, /privacy, /terms, /cookies. Auth routes: /login, /register, /forgot-password, /reset-password, /auth/callback, /auth/confirm. Protected account/orders/profile/addresses, wishlist and administrator routes.\n\nThe API under /api/store includes config; products/list/detail; categories; banners; auth me/register/login/logout/forgot/reset; account GET/PATCH; addresses POST/DELETE; cart GET/POST/PATCH/DELETE; coupon; wishlist GET/POST; verified reviews; contact; newsletter; checkout; owned orders/cancel/retry; signed payments/webhook; legal; admin overview, product create/edit/archive, variants, inventory, order fulfillment/refunds, discounts, banners, categories, legal, support status and validated upload. See route source and API-01 through API-17 for individual methods, validation and writes. Database models: Category, Product, ProductImage, ProductVariant, Inventory, Cart, CartItem, User, Order, OrderItem, Payment, Address, Discount, Wishlist, Review, Banner, ContactMessage, Newsletter, StoreSetting and RateLimit.\n\n## Test environment and reproducibility\n\nApp http://127.0.0.1:3100, local provider simulator :3911, ignored .qa/store.db and separate .qa/production build. Fixtures use example.test accounts and synthetic orders; test keys explicitly replace real credentials. Managed Auth/SMTP/Stripe/Cloudinary were not exercised. Browser external requests are blocked or locally fulfilled. Embedded PGlite executes actual production PostgreSQL migrations/RLS SQL using synthetic auth.uid claims; this is not a deployed Supabase instance or a PostgreSQL concurrency benchmark. Production app concurrency is tested against isolated SQLite.\n\nCommands from gpm-store, with Node/pnpm on PATH:\n\n~~~sh\npnpm install --frozen-lockfile\npnpm qa:setup --fresh\npnpm qa:build\npnpm qa:serve\n# second terminal\nnode qa/run.mjs\npnpm qa:inventory\nnode qa/report.mjs\n~~~\n\nBuild: actual optimized Turbopack production build passed; [build log](qa/evidence/logs/production-build.log). Initial sandbox attempts failed because Turbopack needs a local IPC port and a discoverable node executable; those are environment failures, not successful builds. Final build used the bundled Node on PATH and permitted local IPC. Run suites sequentially against the same QA database.\n\n## Execution results\n\n| Stage | Result | Duration | Evidence |\n|---|---|---|---|\n${stageTable}\n\nUnit/database: **${unit.numPassedTests} passed, ${unit.numFailedTests} failed**. Main Playwright: **${e2e.stats.expected} passed, ${e2e.stats.unexpected} failed, ${e2e.stats.skipped} skipped**. Cross browser: **${cross.stats.expected} passed, ${cross.stats.unexpected} failed, ${cross.stats.skipped} skipped**. Existing suite: five passing tests, see log. Failed/blocked browser cases: ${failed.length ? failed.map(t=>`${t.project}: ${t.title} (${t.status})`).join("; ") : "none"}. A Firefox process launch failure is an environment blocker, not an application assertion pass. No automatic retries or skipped tests hide failures.\n\n## Interaction and journey coverage\n\n[TEST_COVERAGE.md](TEST_COVERAGE.md) contains all ${inventory.length} discovered source interaction definitions with expected behavior, scenario, result, status, severity and fix status. ${counts.PASS} map to executed assertions; ${counts.BLOCKED} remain explicitly BLOCKED. [Machine-readable inventory](qa/evidence/interaction-inventory.json). Repeated dynamic products and rows are represented by fixture instances, not exhaustive permutations.\n\nCustomer purchase/card confirmation/history: UI-08. Administrator create/upload/publish/edit/storefront/archive: UI-14. Fulfillment/tracking/manual refund: UI-18 and API-11. Last-unit contention: API-09. Unauthorized pages/endpoints: CROSS-01 and API-03. Failed/canceled/duplicate payments and restored inventory/bag/coupon: REG-004–006, REG-009–010, API-13/15/16. EN/RO/RU and EUR/MDL hydration: UI-01; reproduced before fix, no hydration exceptions after.\n\n## Bugs and security\n\n[BUG_FIX_LOG.md](BUG_FIX_LOG.md) records reproductions, fixes and regression evidence. Fixed high-risk behavior includes unmatched payment sessions, late failure overriding paid state, prematurely settled refunds, unvalidated upload bytes, lost concurrent cart additions and missing database integrity checks. Server totals ignore submitted prices. Signed webhook identity/amount/currency and duplicate processing are checked. Cross-user order/address/profile access, role escalation, origin checks, quantity/input validation, injected text and upload MIME/decoding/size restrictions are tested. Passwords remain with Supabase; browser publishable key is not a server secret. Dependencies were audited after pinned security overrides: [final audit](qa/evidence/dependency-audit-final.json). Automated testing is not a complete penetration test.\n\n## Database and administrator results\n\nSQLite migrations applied to fresh QA database. Embedded PostgreSQL applies every production migration plus Auth policy/provisioning SQL; twelve tests cover FK/uniqueness, invalid quantities, rollback, parameter binding, server-only commerce, own-profile RLS, name-only updates and verified-owner provisioning. API tests compare persisted orders, payments, inventory, discounts and metrics; concurrent checkout does not oversell and identical submissions deduplicate. [ADMIN_TEST_REPORT.md](ADMIN_TEST_REPORT.md) distinguishes implemented controls from missing business features. Local development schema was upgraded non-destructively; audit fixture writes stayed in .qa.\n\n## Accessibility, responsive and performance\n\nWidths 375/768/1024/1440 visit sixteen customer/admin routes and check overflow/broken loaded images; [screenshots](qa/evidence/). axe checks six public routes and six admin sections: ${axe.reduce((n,r)=>n+r.violations.length,0)} reported violations in the final desktop scan. Additional mobile search/cookies/keyboard checks are in UI-19. Contrast and legal editor labels were repaired; no claim of manual screen-reader certification.\n\nLighthouse and synthetic catalog benchmark:\n\n~~~json\n${JSON.stringify(perf,null,2)}\n~~~\n\nThese are single local simulated-throttling measurements, not production load/uptime guarantees. Catalog client fetching still delays LCP; remaining performance findings are documented, not passed off as resolved.\n\n## Release assessment and remaining work\n\nSee [REMAINING_ISSUES.md](REMAINING_ISSUES.md). Live verified-owner Auth, actual SMTP, provider sandbox settlement/refunds/upload, hosted PostgreSQL, deployment/HTTPS and operational policies must be validated before release. Firefox launch is blocked on this Mac, individual interaction gaps remain, and Lighthouse LCP needs improvement. **Do not declare this app production ready solely from these passing local tests.**\n`);
console.log(JSON.stringify({unitPassed:unit.numPassedTests,e2e:e2e.stats,cross:cross.stats,interactions:counts},null,2));
