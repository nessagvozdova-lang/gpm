# Administrator compliance tests

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing issue | Change | Test / actual result | Status | Remaining action |
|---|---|---|---|---|---|
| Role authorization | Existing admin-only routes | Dedicated server-verified compliance endpoint, origin/body validation | CMP-03 unauthorized 401/403, cross-origin 403 | PASS | Production penetration test not performed |
| Documents | One mutable legal object | Partial drafts, EN/RO/RU preview, immutable history, reviewed publication gate | CMP-04/14 | PASS functional | Company details/counsel approval pending |
| Company | No verified identity settings | Configurable details, evidence checkbox, setup checklist | CMP-04/14 persist after refresh | PASS functional | Missing real company data is BLOCKED |
| Requests | No queue | Rights/return queues, reasons/history, identity checks, notification attempts, audit export | CMP-05/06/09/16 | PASS functional | Vendor deletion/retention proof pending |
| Content and reviews | No queue/evidence journal | Moderation/reporting and asset/claim/licence flags | CMP-10/14/16 | PASS functional | Real asset/supplier evidence pending |
| Cookies | Legacy preference UI | Anonymous receipt count and disabled integration status | CMP-02/14/17 | PASS functional | No unreviewed provider can be enabled through a decorative control |

All newly exposed action families have real APIs and representative browser controls exercised (customer request/export/withdrawal/return; admin company/draft/preview/load/publish rejection/flags/audit/request/return/moderation; cookie choices). This does not mean every combination of state, locale and user input has been tested. Sensitive admin audit records carry actor/action/target/time; decisions include notes. Local deletion evidence is persisted with erasure effects in the same transaction.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.
