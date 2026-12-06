# Privacy and cookies

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing issue | Change | Test / actual result | Status | Remaining action |
|---|---|---|---|---|---|
| Consent choices | Legacy essential/analytics string | Versioned necessary receipt, accept/reject/customize and persistent footer entry | CMP-02: persisted/reopened/withdrawn; no optional tracking requests | PASS | New vendors need review before activation |
| Failed save | Could not evidence consent | Failed API save keeps UI open; no optional choice persisted | CMP-17 | See final test manifest | No SDK enabled on failure |
| Browser storage | Incomplete inventory | Cookie policy describes gpm_cart (30 days), Supabase sessions, language cookie (year), language/local preference and consent storage (180-day review) | CMP-01/15 | PASS | Verify deployed provider cookie lifetime/configuration |
| Form purposes | Inconsistent notices | Service-processing notices, separate email consent, purchase terms receipt | CMP-07/12/13 | PASS | Final lawful-basis/retention assessment |
| Withdrawal | No complete flow | Suppression, token unsubscribe and account withdrawal; future marketing helper checks confirmed active consent | CMP-07/13 | PASS | Real email delivery and provider contracts |
| Cross-border processing | Account regions/contracts unknown | No optional vendor; vendor tasks visible to admin | Source/config review; no live vendor deletion attempted | BLOCKED | DPAs, regions, transfers, retention and legal review |

Anonymous consent records store choices, policy version, timestamp and random receipt only, without email/IP/fingerprint. Local preferences expire for renewed choice after 180 days; this is an implementation review interval, not a claim of a statutory universal consent lifetime. Optional integrations remain disabled even after Accept all until provider review is implemented and approved. Existing language storage continues to keep SSR/client rendering consistent; counsel must evaluate any local classification requirement.

Request decisions and initial receipts trigger transactional email attempts. Their receipt records distinguish development outbox, local/provider acceptance and failure; provider acceptance is not inbox delivery. Missing mail configuration never becomes a simulated successful delivery.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.

Currency preference storage is no longer written. Legacy gpm-currency/gpm_currency values are cleared; MDL is fixed. Language persistence is initiated by explicit selection, rather than a first-visit write of the default locale. Consent receipts and necessary shopping/authentication storage remain separate. Regional classification of requested language storage still requires legal review.
