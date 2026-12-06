# GPM administrator test report

Local synthetic administrator `admin@example.test` uses the normal official Auth client against a loopback simulator. No production auth bypass was added. Every administrator API independently verifies the server user and trusted profile role. This does not prove that the real owner's verified email and hosted session are correctly configured.

| Area | Executed checks | Evidence / scope |
|---|---|---|
| Access | Anonymous and ordinary customer denied every discovered admin mutation; mobile customer denied admin page; revoked session denied. | API-03, UI-11, CROSS-01. |
| Navigation | All ten sections open: Overview, Products, Orders, Customers, Customer care, Discounts, Homepage, Inventory, Categories, Legal. | UI-14. |
| Overview | Revenue by currency, counts, order stages compared against database aggregates. | API-11 and Overview render; no date-filter control exists. |
| Products | Create, decimal price/original price, descriptions/material/dimensions, save, edit, close/cancel, upload image, verify storefront, archive. | UI-14 plus API-12; initial colour/size persistence regression REG-003. |
| Upload | Valid local image forwarded to simulator; forged/truncated/wrong MIME/SVG/oversized data denied on server. | API-17, REG-007, UI-14. Actual Cloudinary upload blocked pending provider sandbox verification. |
| Variants | Create colour/hex/size/image/stock; select variant and size on storefront; correct variant image in cart. | UI-17 and API-12. |
| Inventory | Edit quantity and verify persisted database state; negative inventory denied by database. | UI-17, REG-008, API-09 concurrent last-unit protection. |
| Orders | Open details; validate status/tracking; processing/shipped/delivered transitions; cancel; server financial and inventory consistency. | UI-18, API-11/12/15. |
| Refunds | Pending provider response not settled; matching callback succeeds; duplicate/mismatched callbacks ignored or rejected; manual cash settlement requires confirmation. | REG-009, API-16, UI-18. No real funds moved. |
| Customers | Customer section renders; returned information checked through overview API. | UI-14, API-11. No role/status editor, search or customer-detail workflow exists. |
| Categories | Create collection, edit supplied category fields at API level; assign product category. | UI-15, API-12. Category delete/visibility controls are absent. |
| Discounts | Create percent discount with minimum and redemption limit; disable/enable; expired/exhausted/minimum validation at checkout. | UI-15, API-07/12. Fixed-amount coupon and complete edit/delete UI are absent. |
| Homepage | Save editorial heading/supporting text/destination/visibility through API; UI form submission and persistence. | UI-15, API-12. Additional banner-image CMS is absent. |
| Support | Resolve/reopen synthetic messages and verify persisted API state. | API-12; UI-15 clicks when a fixture is present. External mailto deliberately not opened. |
| Policies | Edit three policies, approve publication, verify public text and cookie preferences remain available. | UI-15/19; axe legal labels. |
| Layout/accessibility | Principal studio tabs scanned with axe; studio page checked at 375/768/1024/1440 with overflow assertions. | A11Y and LAYOUT tests; screenshots in qa/evidence. Not a keyboard/screen-reader audit of every generated table row. |

Final aggregate statuses and raw logs are in [FULL_QA_AUDIT.md](FULL_QA_AUDIT.md). Every source control, including conditional/unexercised ones, is listed separately in [TEST_COVERAGE.md](TEST_COVERAGE.md). Do not interpret a section-level PASS as evidence that an unavailable feature exists or that every conditional control was clicked.

Missing broader back-office capabilities: date filters, order search/status filters/export, product search/filter/pagination, customer role/status management, category deletion, fixed discounts, full coupon editing/deletion and store/payment/delivery/email settings UI. Current configuration for those services is server environment based. These are feature gaps, not hidden successful test outcomes.
