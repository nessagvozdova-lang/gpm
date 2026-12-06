# GPM complete QA audit

Audit date: 2026-11-07T16:50:55.469Z. **Local regression verification completed; release readiness is blocked by the documented integration, coverage and performance limitations.** No real payments, customer notifications or destructive production database tests were performed.

## Project and discovered features

Next.js 16.4.5 App Router, React 19.3.1, TypeScript 6.0.3, Prisma 6.19.3, SQLite development commerce database and production PostgreSQL migrations. Supabase SSR Auth, fresh server-validated user/role checks; Stripe Checkout/refunds/webhooks, Cloudinary images, optional Resend/analytics. White/burgundy visual identity retained.

Public routes: /, /shop, /product/[slug], /cart, /checkout, /order/[id], /about, /contact, /faq, /shipping, /returns, /privacy, /terms, /cookies. Auth routes: /login, /register, /forgot-password, /reset-password, /auth/callback, /auth/confirm. Protected account/orders/profile/addresses, wishlist and administrator routes.

The API under /api/store includes config; products/list/detail; categories; banners; auth me/register/login/logout/forgot/reset; account GET/PATCH; addresses POST/DELETE; cart GET/POST/PATCH/DELETE; coupon; wishlist GET/POST; verified reviews; contact; newsletter; checkout; owned orders/cancel/retry; signed payments/webhook; legal; admin overview, product create/edit/archive, variants, inventory, order fulfillment/refunds, discounts, banners, categories, legal, support status and validated upload. See route source and API-01 through API-17 for individual methods, validation and writes. Database models: Category, Product, ProductImage, ProductVariant, Inventory, Cart, CartItem, User, Order, OrderItem, Payment, Address, Discount, Wishlist, Review, Banner, ContactMessage, Newsletter, StoreSetting and RateLimit.

## Test environment and reproducibility

App http://127.0.0.1:3100, local provider simulator :3911, ignored .qa/store.db and separate .qa/production build. Fixtures use example.test accounts and synthetic orders; test keys explicitly replace real credentials. Managed Auth/SMTP/Stripe/Cloudinary were not exercised. Browser external requests are blocked or locally fulfilled. Embedded PGlite executes actual production PostgreSQL migrations/RLS SQL using synthetic auth.uid claims; this is not a deployed Supabase instance or a PostgreSQL concurrency benchmark. Production app concurrency is tested against isolated SQLite.

Commands from gpm-store, with Node/pnpm on PATH:

~~~sh
pnpm install --frozen-lockfile
pnpm qa:setup --fresh
pnpm qa:build
pnpm qa:serve
# second terminal
node qa/run.mjs
pnpm qa:inventory
node qa/report.mjs
~~~

Build: actual optimized Turbopack production build passed; [build log](qa/evidence/logs/production-build.log). Initial sandbox attempts failed because Turbopack needs a local IPC port and a discoverable node executable; those are environment failures, not successful builds. Final build used the bundled Node on PATH and permitted local IPC. Run suites sequentially against the same QA database.

## Execution results

| Stage | Result | Duration | Evidence |
|---|---|---|---|
| typecheck | PASS | 1.73 s | [log](qa/evidence/logs/typecheck.log) |
| eslint | PASS | 2.40 s | [log](qa/evidence/logs/eslint.log) |
| unit | PASS | 1.47 s | [log](qa/evidence/logs/unit.log) |
| existing | PASS | 0.45 s | [log](qa/evidence/logs/existing.log) |
| e2e | PASS | 42.09 s | [log](qa/evidence/logs/e2e.log) |
| cross-browser | FAIL (see limitation/failure below) | 8.18 s | [log](qa/evidence/logs/cross-browser.log) |
| performance | PASS | 17.56 s | [log](qa/evidence/logs/performance.log) |

Unit/database: **34 passed, 0 failed**. Main Playwright: **52 passed, 0 failed, 0 skipped**. Cross browser: **2 passed, 1 failed, 0 skipped**. Existing suite: five passing tests, see log. Failed/blocked browser cases: firefox: CROSS-01 purchase path, account session, responsive navigation and ordinary-user admin denial (failed). A Firefox process launch failure is an environment blocker, not an application assertion pass. No automatic retries or skipped tests hide failures.

## Interaction and journey coverage

[TEST_COVERAGE.md](TEST_COVERAGE.md) contains all 255 discovered source interaction definitions with expected behavior, scenario, result, status, severity and fix status. 172 map to executed assertions; 83 remain explicitly BLOCKED. [Machine-readable inventory](qa/evidence/interaction-inventory.json). Repeated dynamic products and rows are represented by fixture instances, not exhaustive permutations.

Customer purchase/card confirmation/history: UI-08. Administrator create/upload/publish/edit/storefront/archive: UI-14. Fulfillment/tracking/manual refund: UI-18 and API-11. Last-unit contention: API-09. Unauthorized pages/endpoints: CROSS-01 and API-03. Failed/canceled/duplicate payments and restored inventory/bag/coupon: REG-004–006, REG-009–010, API-13/15/16. EN/RO/RU and EUR/MDL hydration: UI-01; reproduced before fix, no hydration exceptions after.

## Bugs and security

[BUG_FIX_LOG.md](BUG_FIX_LOG.md) records reproductions, fixes and regression evidence. Fixed high-risk behavior includes unmatched payment sessions, late failure overriding paid state, prematurely settled refunds, unvalidated upload bytes, lost concurrent cart additions and missing database integrity checks. Server totals ignore submitted prices. Signed webhook identity/amount/currency and duplicate processing are checked. Cross-user order/address/profile access, role escalation, origin checks, quantity/input validation, injected text and upload MIME/decoding/size restrictions are tested. Passwords remain with Supabase; browser publishable key is not a server secret. Dependencies were audited after pinned security overrides: [final audit](qa/evidence/dependency-audit-final.json). Automated testing is not a complete penetration test.

## Database and administrator results

SQLite migrations applied to fresh QA database. Embedded PostgreSQL applies every production migration plus Auth policy/provisioning SQL; twelve tests cover FK/uniqueness, invalid quantities, rollback, parameter binding, server-only commerce, own-profile RLS, name-only updates and verified-owner provisioning. API tests compare persisted orders, payments, inventory, discounts and metrics; concurrent checkout does not oversell and identical submissions deduplicate. [ADMIN_TEST_REPORT.md](ADMIN_TEST_REPORT.md) distinguishes implemented controls from missing business features. Local development schema was upgraded non-destructively; audit fixture writes stayed in .qa.

## Accessibility, responsive and performance

Widths 375/768/1024/1440 visit sixteen customer/admin routes and check overflow/broken loaded images; [screenshots](qa/evidence/). axe checks six public routes and six admin sections: 0 reported violations in the final desktop scan. Additional mobile search/cookies/keyboard checks are in UI-19. Contrast and legal editor labels were repaired; no claim of manual screen-reader certification.

Lighthouse and synthetic catalog benchmark:

~~~json
[
  {
    "path": "/",
    "formFactor": "desktop",
    "scores": {
      "performance": 0.83,
      "accessibility": 1,
      "best-practices": 1,
      "seo": 1
    },
    "metrics": {
      "first-contentful-paint": "0.7 s",
      "largest-contentful-paint": "3.1 s",
      "total-blocking-time": "50 ms",
      "cumulative-layout-shift": "0",
      "speed-index": "0.7 s"
    },
    "opportunities": [
      {
        "id": "unused-javascript",
        "title": "Reduce unused JavaScript",
        "savingMs": 500
      }
    ]
  },
  {
    "path": "/shop",
    "formFactor": "mobile",
    "scores": {
      "performance": 0.81,
      "accessibility": 1,
      "best-practices": 1,
      "seo": 1
    },
    "metrics": {
      "first-contentful-paint": "0.8 s",
      "largest-contentful-paint": "5.2 s",
      "total-blocking-time": "20 ms",
      "cumulative-layout-shift": "0",
      "speed-index": "0.8 s"
    },
    "opportunities": [
      {
        "id": "unused-javascript",
        "title": "Reduce unused JavaScript",
        "savingMs": 600
      }
    ]
  },
  {
    "benchmark": "Catalog search/sort with 1,000 additional synthetic products",
    "requests": 30,
    "p50ms": 2.0883749999993597,
    "p95ms": 4.970583000000261,
    "maxMs": 5.191208000000188
  }
]
~~~

These are single local simulated-throttling measurements, not production load/uptime guarantees. Catalog client fetching still delays LCP; remaining performance findings are documented, not passed off as resolved.

## Release assessment and remaining work

See [REMAINING_ISSUES.md](REMAINING_ISSUES.md). Live verified-owner Auth, actual SMTP, provider sandbox settlement/refunds/upload, hosted PostgreSQL, deployment/HTTPS and operational policies must be validated before release. Firefox launch is blocked on this Mac, individual interaction gaps remain, and Lighthouse LCP needs improvement. **Do not declare this app production ready solely from these passing local tests.**
