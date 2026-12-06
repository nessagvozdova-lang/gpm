# Accessibility verification

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing issue | Change | Actual test | Status | Remaining action |
|---|---|---|---|---|---|
| Contrast | Legacy adjacent cookie-button selector overrode white label | Explicit primary/outline colors, readable placeholders | CMP-08/15 axe WCAG 2/2.1/2.2 AA tags | PASS within executed scope | No certification; arbitrary uploaded content needs review |
| Alt text | Editor used product name only | Editable image description; existing gallery alt retained | CMP-11 persisted and re-read alt | PASS | Actual product photographs and detailed variant descriptions |
| Keyboard | Existing Radix focus management | Reopen/customize/escape, visible focus, skip link and banner field visibility | CMP-02/13/14/16 plus independent UX | PASS within tested flows | Screen reader/physical device testing not performed |
| Responsive | Added forms/documents | Existing fields/buttons, details groups and 375/768/1440 checks | CMP-01/08/15; screenshots | PASS within executed scope | Very large custom document/content datasets remain untested |

Automated scans cover public home/shop/product/cart/checkout/contact/about, privacy/cookies, privacy account and the compliance admin panel. Full checkout populated/error states and every existing admin tab are not all manually audited by a screen-reader user. Home hero contrast is scanned after observable completion of its opacity animation; a transient first scan during the entrance animation was not incorrectly treated as the final text color.

Independent reviews: `/root/compliance_visual` reviewed screenshots and identified duplicate title, banner/focus visibility and mobile nav discoverability; duplicate heading removed, nonfocused skip link hidden, focus above banner preserved, nav scroll made visible. `/root/compliance_ux` used the real isolated account page and submitted access requests; technical enum labels were replaced with plain labels, access is the default, and next-step guidance was added. Agent observations and limitations are recorded in `.oil-ui/compliance/review.md`.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.
