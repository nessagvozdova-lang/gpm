# Font licensing

Assessment date: 2026-11-10. Local development store; Moldova initial jurisdiction. This is an engineering audit, not a legal opinion or certification.

Evidence: `qa/tests/compliance.spec.ts`, `qa/evidence/compliance/playwright.json`, `.dev/compliance-{types,lint,audit,unit,regression}.log`. QA uses `.qa/store.db`, synthetic Auth/payment/email fixtures on ports 3100/3911; never real customer accounts or live money. Main database was backed up before the review-moderation migration. No company identity was invented. The operator explicitly asked to continue without supplying company details.

| Requirement | Existing implementation | Problem / change | Test / actual result | Status | Remaining action |
|---|---|---|---|---|---|
| Commercial web embedding and redistribution | Local Inter and Playfair Display, full bundled SIL OFL 1.1 notices | Documentation added; no replacement needed | CMP-11 verifies notices; licence texts and sources inspected | PASS | Preserve notices; reserved names apply to modifications |

Sources: [Inter OFL](https://github.com/google/fonts/blob/main/ofl/inter/OFL.txt), [Playfair Display OFL](https://github.com/google/fonts/blob/main/ofl/playfairdisplay/OFL.txt). Existing provenance is recorded in ASSETS.md. OFL permits use/embedding and redistribution subject to its conditions; do not sell a font alone or reuse reserved names for modified fonts contrary to the licence. Fonts are self-hosted; Google Fonts is not contacted by visitors for these files.

| File | SHA-256 |
|---|---|
| `public/fonts/Inter-OFL.txt` | `5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57` |
| `public/fonts/Playfair-Display-OFL.txt` | `566be814f8e96e93dfa16101331557eb6b5467e9e03f627c0910fe93ca12300e` |
| `public/fonts/inter-medium.ttf` | `8c883f63b2c4157d997319f2c8bc6995ed4357ef371940d31ca159004a4aae63` |
| `public/fonts/inter-regular.ttf` | `1b08e7fc267a5c7e1d614100f604b83e7e8a0be241f0f288faa2b3ac93a683ba` |
| `public/fonts/playfair-italic.ttf` | `6021680663c58b344d8404c289c755aadc662a02189ffe4f5ca79378f9e97840` |
| `public/fonts/playfair-regular.ttf` | `1609a54fa3ad1abc8d0037132f73700333241ea0b65672079998e352f151dea7` |

## Final executed evidence

PASS: 18/18 compliance Playwright scenarios and 6/6 commerce regression scenarios on the optimized production build with isolated services; 45/45 Vitest tests; TypeScript, ESLint and production build. Main public pages: 60 checks across EN/RO/RU at 320/375/768/1440, no horizontal overflow or page errors. Actual-key registry: 788 used keys, no missing translations/parity/raw-JSX errors. Effective lockfile advisory scan: 0 known advisories. See `qa/evidence/compliance/final-evidence.json`. These passes do not resolve the BLOCKED business/legal/vendor/asset requirements described above.

## Product name and price weight

Added on 2026-11-30: official Inter variable font used at weight 700, self-hosted as inter-bold.ttf. Source: https://github.com/google/fonts/blob/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf. SIL OFL license: public/fonts/Inter-bold-OFL.txt. Original regular and medium files are preserved.

 - public/fonts/inter-bold.ttf: 29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031
 - public/fonts/Inter-bold-OFL.txt: 5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57
