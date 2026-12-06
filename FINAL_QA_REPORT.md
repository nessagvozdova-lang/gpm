# Final engineering QA status

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

## Current disposition

Functional implementation is substantially extended, but the full legal acceptance criteria are **not complete** and the store is **not declared legally compliant or production-ready**. See the 20-row requirement matrix in LEGAL_COMPLIANCE_AUDIT.md. The operator chose to proceed without business details; those remain blocked rather than invented.

| Verification | Actual result | Status / limit |
|---|---|---|
| TypeScript and ESLint | PASS: both completed with no errors | Run status summarized in final-evidence.json |
| Actual-key translation audit | EN/RO/RU source keys rebuilt, no missing/parity/raw-JSX errors in final run | PASS for static registry, not every arbitrary administrator/customer text |
| Vitest | 45 executed tests, including embedded PostgreSQL migration checks | PASS; see vitest evidence |
| New compliance Playwright scenarios | PASS: 18/18 on the optimized production build | Do not infer unexecuted state coverage |
| Commerce regression | PASS: 6/6; MDL payment sandbox, GPM21 and fulfilled-order scenario | See final regression result; obsolete EUR expectation corrected to the actual MDL business requirement |
| Dependency advisories | Effective pnpm lockfile: 0 known advisories | PASS advisory scan, not a penetration-test guarantee |
| Visual / UX | Independent screenshot review and real isolated account request | Scope/limitations in ACCESSIBILITY_REPORT.md and .oil-ui/compliance/review.md |

Production build: PASS. The real storefront remains running at `http://localhost:3000`; the QA service uses a separate database and synthetic integrations.

## Remaining launch blockers

- Verified company identity, IDNO/address/support contacts/hours/tax status.
- Qualified review of the four policies, applicable Moldova/EU rules, terms and privacy legal bases.
- Approved retention schedule and provider DPA/regions/transfers.
- Actual catalog photographs, commercial-rights clearance and material/other factual evidence.
- Return address, cost allocation, applicable deadlines/exceptions and operating procedure.
- Live transactional email verification and end-to-end provider/session/backups deletion evidence.

Existing delivery prices, countries and timelines were kept unchanged at the operator's request. No real customer order, payment, account erasure, newsletter dispatch or deployment was performed during QA. Only the reversible schema extension and feature code were applied to the development app; main data was backed up first.

## Reproduction

Use the bundled Node runtime on PATH, then `node qa/setup.mjs --fresh` only with the isolated QA server stopped; `node qa/dev.mjs`; `node node_modules/@playwright/test/cli.js test qa/tests/compliance.spec.ts`; `node node_modules/vitest/vitest.mjs run`; `node scripts/localization/audit.mjs`; `node node_modules/typescript/bin/tsc --noEmit`; `node node_modules/eslint/bin/eslint.js src`. QA payment/auth/email services are local synthetic fixtures. Never reset `prisma/dev.db` for testing.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.
