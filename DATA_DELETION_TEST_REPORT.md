# Data deletion and other privacy requests

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing issue | Change | Test / actual result | Status | Remaining action |
|---|---|---|---|---|---|
| Submit and view | Contact only | Account privacy requests, status/history, accessible contact alternative | CMP-03/05/13; independent UX submission | PASS | Guest channel uses existing support inbox and proportional manual identity review |
| Identity and authorization | No dedicated workflow | Server user ownership and admin role; identity-confirmed completion required | CMP-03/05/09 | PASS functional | Operator must define adequate real-world verification, not just tick blindly |
| Local deletion | No safe executor | Delete addresses/wishlist/reviews/messages/subscription; anonymize profile; disable Supabase identity locally | CMP-09 actual synthetic erasure; account API becomes 401 | PASS local | Admin accounts intentionally require separate removal procedure |
| Retained records | No schedule provided | Orders/payment records not erased automatically; retention reason recorded | CMP-09 order count unchanged | BLOCKED | Approved accounting/legal retention schedule |
| Third parties | No orchestration | Supabase/Auth and provider/backup tasks tracked; completion blocked without outcome confirmation | CMP-09 premature completion rejected | BLOCKED | Actual session revocation/profile/Auth removal, email/backup outcomes; no live deletion attempted |
| Result notification | No workflow | Inbox status/decision and transactional email attempt records | CMP-05/13/16 plus synthetic outbox | PASS functional | Real email provider deliverability not verified |
| Related rights | Profile edits only | Immediate JSON export, correction/restriction/objection/withdrawal requests, account marketing withdrawal | CMP-05/07/13 | PASS functional | Legal timelines/retention review |

Execution is intentionally split into local and vendor outcomes. Existing financial orders retain personal details where retention has not yet been legally determined; the feature does not claim full erasure while those details or provider tasks remain. A local disabled-account tombstone is checked before profile creation or synchronization, preventing valid stale provider tokens from recreating a locally erased shopping account. This is not a substitute for revoking Supabase sessions or deleting the provider account. Provider outcomes manually confirmed by an authorized admin are labeled as admin-confirmed evidence, not automatically verified provider deletion.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.
