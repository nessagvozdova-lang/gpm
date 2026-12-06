# Visual asset provenance and licensing

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing implementation | Problem / change | Test / actual result | Status | Remaining action |
|---|---|---|---|---|---|
| Product/editorial assets | Seven local generated concepts; unused Unsplash downloads outside active app | Provenance manifest and visible admin flags; upload/alt editor retained | CMP-11/14, file inventory and hashes | BLOCKED | Replace concepts with actual inventory photos; verify commercial clearance and product accuracy |
| Icons | Lucide React SVG icons | Documented dependency licence | Installed LICENSE inspected, [Lucide licence](https://lucide.dev/license) | PASS | Retain copyright/permission notices in distribution |

Generated concepts are not evidence of actual GPM products, material, manufacturing origin or certifications. No author identity or third-party stock licence was invented. No assertion is made that a particular account's image-generation terms were reviewed. Existing operator-provided origin/1995 statements are attributed as operator assertions; obtain substantiation before commercial launch. Removing every generated concept now would destroy the expressly preserved development design; they remain explicitly unverified in the admin/report and are a launch blocker, rather than being misrepresented as licensed real catalog photography.

| Asset | Source / rights holder | Licence / restrictions | Verification | SHA-256 |
|---|---|---|---|---|
| `public/images/accessory-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `d9f455af2f16a6ded2e3e5544a6104e90a688766665002349d5057df4a02b220` |
| `public/images/backpack-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `db40d83a6488d1d429e229011f8e728e9908bddee56eda8415692e9c23851b6e` |
| `public/images/handbag-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `a774d91f264cd92ac61271c2a5850ae3d34d16316143e33d6d51010c46ebe025` |
| `public/images/hero-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `6ffd09c97c4b0c2b67d2e2e57395aa4ab1c53c1dd495b792584c62a51227c612` |
| `public/images/luggage-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `dbb169267333159817c007fbaf609a1f7de33c1c01c884abdb363f8625260eb3` |
| `public/images/tote-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `667b1fc93e3dd5034cbe2d9250c264a16b9232550a19520c4951bab927467e23` |
| `public/images/weekender-gpm.jpg` | ImageGen development concept, source ASSETS.md | No stock-photo licence asserted; commercial/product verification pending | UNVERIFIED | `46a54f71b60c3d5113fa6b18d6e58253d1129980aad6b9940b51af38567edd07` |

Original unselected Unsplash files remain in the ignored development workspace and are not used by the active app, per ASSETS.md. Newly uploaded images require operator source/rights evidence in Content compliance. The system records that evidence; it does not independently prove ownership or automatically block every product publication.


## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.

Additional asset: `src/app/favicon.ico`, SHA-256 `4185b76018e61f4d5df4d6a1e14a2587e26628e187b78c0294da95df0baa66d2`. Original authorship/licence not established in the supplied provenance: BLOCKED pending verification or a verified brand replacement.

Lucide and derived Feather notices (ISC and MIT) are redistributed at `public/licenses/lucide-LICENSE.txt`; this contains the installed package's full notices.
