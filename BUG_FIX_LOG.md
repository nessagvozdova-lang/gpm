# GPM bug fix log

2026-11-07. Evidence is retained under `qa/evidence/logs/`; final aggregate outcomes are in `FULL_QA_AUDIT.md`. Early failed tests are reproduction evidence, not passing results. Test harness selector/timing failures are distinguished from application defects.

| ID / severity | Reproduction / cause | Implemented fix | Regression / evidence |
|---|---|---|---|
| B01 P1 | Persist RU in localStorage; reload SSR login/admin shell: server Search, client Поиск. Provider restoration could precede deferred Header hydration. | Read preference cookies on server; use stable server snapshots per consumer with useSyncExternalStore; restore local preferences after hydration. | UI-01; `hydration-before.json` contains two hydration errors, `hydration-after.json` contains none. |
| B02 P2 | Catalog `page=1.5` produced 500; max=0 was ignored by truthiness. | Validate integer page/range/sort and preserve zero ceiling. | REG-001/002, API-02, unit query boundaries; baseline reproduction log. |
| B03 P2 | Admin product colour/size edits returned success without updating first variant. | Persist colour/hex/size on first consistently sorted variant. | REG-003, UI-14, API-12. |
| B04 P1 | Signed completion event with foreign checkout session but matching metadata could settle order. | Require stored provider/session reference and matching amount/currency. | REG-004, API-13. |
| B05 P1 | Late failure event canceled already PAID order and restored stock. | Guard financial state transitions; duplicate/late events do not reverse paid/refunded state. | REG-005, API-13/15. |
| B06 P1 | Stripe session creation failure left customer with an empty bag. | Atomically release reservation/coupon and restore bag; preserve retry behavior. | REG-006, API-15. |
| B07 P1 | Two concurrent cart additions lost one update (2 expected, 1 stored). | Serializable read/modify/write with bounded transaction retries. | REG-010, refund-cart-before.log. |
| B08 P1 | Provider pending refund was reported as completed. | Track refundReference and pending/failed/succeeded states; settle only on matching success response/webhook. Require settled-offline confirmation for COD. | REG-009, API-16, UI-18; refund-cart-before.log. |
| B09 P1 | Upload endpoint trusted MIME/signature handoff without validating bytes on server. | Authenticated multipart upload, signature and Sharp decoding checks, 8 MB and 25 MP limits, JPEG/PNG/WebP only; server forwards signed media request. | REG-007, API-17, UI-14; security-before.log vs security-after.log. |
| B10 P1 | Direct database update allowed negative inventory. | SQLite integrity triggers and PostgreSQL CHECK constraints; consistent totals/positive quantities/valid roles/ratings/discount bounds. | REG-008; twelve embedded PostgreSQL tests; security-before/after logs. |
| B11 P2 | Variants could not retain individual image association through selection, cart and order. | Nullable variant imageUrl, schema migrations, editor and selection/cart/order image propagation. | UI-17, API-12. |
| B12 P1 | MDL price 9999 EUR cents ×2: subtotal 387961 but rounded stored units summed to 387962. | Convert each unit once and sum with shared integer pricing utility on server and UI. | REG-011, dedicated unit regression; currency-before.log. |
| B13 P2 | Admin native number input rejected 99.99 because default step was 1. | Explicit 0.01 step for prices. | UI-14 persists price 9999 cents. |
| B14 P2 | URL-driven in-stock checkbox lagged user selection. | Optimistic filter parameters during navigation transition. | UI-05. |
| B15 P2 | Approving legal content removed cookie preference control. | Render preference control outside policy approval branch. | UI-19 after UI-15 publishes policies; UI-04 initial state. |
| B16 P2 | Nested main landmark and unlabeled legal textareas. | Admin section landmark and explicit policy labels. | A11Y scan, UI-15. |
| B17 P2 | Low contrast small text across storefront/admin screens. | Darken affected foreground greys while retaining white/burgundy identity. | axe-before.json vs axe.json; Lighthouse separately checks below-fold elements. |
| B18 P2 | Admin order-phase percentages used latest 100 rows rather than all metrics. | Use grouped server metrics for global stage counts. | API-11 metrics/database comparisons and overview rendering. |
| B19 P1 dependency | Audit found high deepmerge-ts and moderate minimatch advisories. | Pin dependencies; scoped patched-version overrides and TS6 compatible with lint tooling. | dependency-audit-final.json: zero reported advisories; build, lint and tests. |
| B20 P2 | Cookie-initialized MDL prevented switching back to EUR. | Accept both persisted EUR and MDL explicitly; fall back only for absent/invalid preference. | New unit fails before fix (currency-switch-before.log), then passes; UI-01 changes currency and reloads. |
| B21 P2 | Mobile search lost its accessible name because text was hidden. | Explicit translated aria-label; preserve visible label. | UI-19 and mobile Lighthouse. |
| B22 P2 | Above-fold images lacked fetch-priority hints; favicon request returned 404. | Prioritize hero/first catalog images and add brand favicon. | Final production build and Lighthouse reports; performance remains a documented limitation. |
| B23 P2 | Lighthouse additionally found below-fold collection-caption contrast and visible logo text missing from its accessible name. | Darken remaining caption colour and include the visible brand/tagline in the link name. | Final Lighthouse accessibility 100 on desktop home and mobile catalog; main UI suite 52/52, axe zero violations. |

Test infrastructure corrections: await the actual inventory PATCH instead of stale "Saved" toast; do not overwrite selected EUR from an init script on every reload; use precise labels/roles for duplicate fields and Next route announcer; run suites serially against fresh QA fixtures. An interrupted run and an early concurrent-artifact ENOENT run are not claimed as valid results. Firefox launch failures occur before app navigation and remain a platform blocker.
