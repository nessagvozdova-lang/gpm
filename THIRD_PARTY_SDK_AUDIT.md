# Third-party SDK audit

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Provider / integration | Data and purpose | Basis / consent handling | Existing issue / change | Test / actual result | Status / remaining action |
|---|---|---|---|---|---|
| Supabase Auth / SSR | Email, identity, profile, authentication/session cookies | Account service; final basis/retention review | Existing verified-user/role flow retained; local disabled-account tombstone prevents profile resurrection | CMP-03/09; no real remote account deleted | BLOCKED: DPA, region, transfers, provider deletion/session revocation verification |
| Stripe | Order ID, email, amount/currency, payment reference; card data handled by Stripe | Payment service | Existing idempotent payment/refund verification; approved total checked before order | MDL-02 sandbox; return cannot fabricate refund | BLOCKED: live account/contracts/region review; test is a local simulator |
| Resend | Recipient address and transactional message | Service notices; optional marketing uses separate double opt-in | Working unsubscribe and suppression helper; attempts recorded truthfully | CMP-07/13; local Resend sandbox and recorded outbox only | BLOCKED: sending domain/provider verification and DPA; no live deliverability claim |
| Cloudinary | Uploaded product images, potentially uploader metadata | Product asset hosting; upload authenticated | Existing file MIME/decode/size checks preserved; editable alt | CMP-11 | BLOCKED: licence/source evidence, account/DPA/regions; avoid personal data in images |
| Google Analytics | Previously optional loader | Not enabled | Loader removed from active rendering; legacy ga-disable and cleanup supported | CMP-02/17: no GA/Meta/tracker requests | PASS disabled; enabling requires new audited implementation |
| Meta, chat, maps | None found in active implementation | Not applicable | No SDK added | Source inspection and browser request interception | PASS absent in tested scope |
| Fonts/editorial images | Local assets | Necessary page resources | No external font/CDN call for local editorial assets | CMP-11; ASSET/FONT reports | Fonts verified; inventory imagery BLOCKED |
| Lucide | Bundled SVG icons, no tracking | Page UI | ISC notice retained in installed dependency; documented | Licence inspected; axe icon names | PASS; preserve notices in distribution |

Dependency review: `pnpm audit --json` against the effective lockfile reported 0 known advisories across the returned dependency inventory (see `qa/evidence/compliance/pnpm-audit.json`). A broad disk-cache scan also found orphaned old minimatch/deepmerge-ts copies; the lockfile already overrides them to corrected versions. The broad-cache result is preserved separately as `dependency-advisories.json` and is not a claim that those orphan packages are executed. This is advisory-database evidence, not proof of absence of vulnerabilities. No arbitrary dependency upgrade was mixed into this change.

No credentials or secret values were exported to reports or client code. Real service API keys remain server-only. No remote Data API grants were expanded; existing server-only commerce policies remain in force.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.
