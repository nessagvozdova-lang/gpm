# GPM — Everyday. Everywhere.

A working Next.js App Router store for bags and luggage, with a white/burgundy editorial storefront, a database-backed commerce API and Supabase Auth.

## Run locally

Requirements: Node.js 22.12+ and pnpm. On this computer, `start-gpm.command` also detects Codex’s bundled Node/pnpm runtime.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
# Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
pnpm setup
pnpm dev
```

Open **http://localhost:3000**. Use this hostname consistently for Auth: PKCE verifier cookies must be present on the hostname used by the email callback. The initial machine is already configured with the connected Supabase project. Its publishable key is in the ignored `.env`; no secret/service-role key is used.

You can also run `./start-gpm.command` from this folder. Setup creates a real local SQLite database using Prisma migrations, and seeds 12 development products across six collections. Re-running the seed does not overwrite edited product descriptions or prices. No real customer reviews or sales were fabricated.

## Supabase Auth and protected routes

Project connected in this task: `rzoeuhwigyuqtqkyvxku` (EU West / London). Authentication lives in Supabase. Commerce records currently live in local SQLite; production PostgreSQL migrations are supplied separately.

- `/login`, `/register`, `/forgot-password`: public authentication pages.
- `/auth/callback`: exchanges a PKCE authorization code and preserves refresh cookies.
- `/auth/confirm`: verifies `token_hash` email links (signup/recovery).
- `/reset-password`: requires a verified recovery/authenticated session.
- `/account`, `/account/orders`, `/account/profile`, `/account/addresses`, `/wishlist`: authenticated pages.
- `/admin`: authenticated administrator page, with a fresh role lookup on the server.
- Every account/admin API checks authorization independently. Guest checkout remains available.

Next.js `src/proxy.ts` refreshes tokens and validates claims. `src/lib/auth.ts` uses server-confirmed `getUser()` and reads `public.gpm_profiles` with the user’s own Supabase token. It maps the Supabase identity to the commerce User record. Local password/session storage has been removed. No authorization decision uses `user_metadata` or a client-provided role. The browser gets only a publishable API key.

`supabase/auth-schema.sql` records the remotely applied `gpm_auth_profiles` migration. RLS permits self-read, insertion only as CUSTOMER, and updates only to the `display_name` column. Anonymous users cannot read profiles. Clients have no permission to update `role`.

### Configure email callbacks

In Supabase **Authentication → URL Configuration**:

- Site URL for local development: `http://localhost:3000`.
- Allow redirect URLs `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?next=/account` and `http://localhost:3000/auth/callback?next=/reset-password` (or an appropriate local callback wildcard).
- Add the corresponding HTTPS URLs for your production domain before deployment.

The default PKCE email flow is supported. For server-side token-hash email templates, use:

```text
{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/account
{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password
```

Configure SMTP and review Supabase Auth email limits before launch. Do not disable email confirmation just to make a test pass.

### Assign the first administrator

The owner email **nessagvozdova@gmail.com** was explicitly authorized and is already configured in the private `gpm_private.admin_emails` allowlist. The `gpm_verified_owner_admin` trigger grants this account ADMIN only after Supabase confirms its email. This role is not active until the account is registered and verified. The private allowlist has no client grants, an explicit deny policy, and a trigger function that cannot be called by application roles. Its SECURITY DEFINER scope is limited to provisioning that verified, pre-approved identity; it uses an empty search path and a current-identity guard.

For an additional administrator, register and confirm the intended store owner’s email first, then sign in once to create their GPM profile. A database owner can assign the role in the Supabase SQL editor:

```sql
update public.gpm_profiles
set role = 'ADMIN'
where user_id = (
  select id from auth.users where email = 'replace-with-the-verified-owner-email'
);
```

The role is checked against the database on every authorized request; users do not need to wait for a JWT metadata refresh. Never add a public endpoint for self-promotion. No administrator was assigned to an unverified email.

## Implemented store behavior

- Responsive home, catalog, product details, about/contact, cart/checkout, account/wishlist, order confirmation/tracking, delivery/returns/FAQ and configurable legal pages.
- Category, search, price, material, brand, colour, size and availability filters; sort and pagination.
- Persistent server-side carts identified by a random HttpOnly cookie; wishlist and addresses linked to authenticated identities.
- Authoritative integer-price calculations, coupon validation, conditional inventory updates and order creation in one transaction. Repeated checkout keys do not duplicate an order.
- Guest order access is restricted to the originating cart cookie; authenticated customers see only their own orders.
- Contact requests and newsletter consent stored in the database. Genuine reviews require a delivered order.
- Administrator product/variant/inventory management, image upload integration, orders/tracking, customers, support enquiries, discounts, homepage editorial banner, categories and legal content.
- MDL is the only catalog, administration and checkout currency. Prices are stored as integer Moldovan bani; old currency preferences are ignored. Translation dictionaries for EN/RO/RU cover navigation and key storefront content; full localization of every help/admin paragraph remains editorial work.
- Optimized local images/fonts, Next metadata, product JSON-LD, sitemap, robots, keyboard focus, mobile filters and reduced-motion support.
- Analytics script is loaded only if configured and the visitor consents.

## External services

**Stripe:** set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, then register `/api/store/payments/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`, `refund.updated` and `refund.failed`. Card details stay on Stripe Checkout. Pending card orders reserve inventory; cancellation/expiry restores it. Webhooks must match the stored payment reference, amount and currency. A pending refund remains pending until provider confirmation; it is not recorded as refunded. Without keys, card payments are not offered. Cash on delivery is controlled with `ALLOW_COD`; an administrator must confirm that an offline refund has actually been settled.

**Transactional email:** set `RESEND_API_KEY` and `EMAIL_FROM` for commerce emails. Development commerce messages are written to ignored `.dev/mail.jsonl`; production does not silently pretend that email was sent. Supabase sends Auth emails separately through its own SMTP configuration.

**Images:** In Admin → Products, upload the gallery and assign a photo to each colour and size. The authenticated upload endpoint accepts JPEG, PNG and WebP files up to 8 MB and 25 megapixels. With Cloudinary credentials it uploads to Cloudinary. Otherwise it stores resized WebP photos in `.data/product-images` and serves them through `/images/catalog/`. Use `GPM_PRODUCT_IMAGE_DIR` for a persistent, writable volume on a deployed server. Back up that directory along with the database. Generated demonstration images and provenance are described in `ASSETS.md`.

**Product languages:** Edit the Russian, Romanian and English tabs in Admin → Products, then save the product. The catalogue reads the saved text for the selected language and uses the original text when a translation is missing. The optional “Translate from Russian” button fills empty fields only. To enable it, set `OPENAI_API_KEY` on the server and restart the app. The button sends only the Russian name and description to the OpenAI Responses API. Review the drafts before saving.

**Analytics:** set `NEXT_PUBLIC_ANALYTICS_ID` to a valid GA4 ID. No analytics request is made without consent.

## Production PostgreSQL and Vercel

This app uses the requested native Next.js/Node architecture. It is not repackaged as a static storefront or a Cloudflare Worker. Deploy it to a Node-compatible Next.js host such as Vercel.

1. Configure a PostgreSQL database, optionally a Supabase database. Use the appropriate direct/pooled connection URLs from that provider. Keep database credentials server-side.
2. Set `DATABASE_URL` to the PostgreSQL URL, `APP_URL` to the production HTTPS origin and the two publishable Supabase Auth variables. Configure Auth callback allowlists for that domain.
3. Apply commerce migrations with `pnpm db:postgres:migrate` against the intended database. The build selects the PostgreSQL Prisma schema automatically when `DATABASE_URL` begins with `postgres`.
4. Run `pnpm build`, then deploy the Next.js application. `pnpm start` serves the production build locally.
5. Import actual inventory. The development seed refuses production unless `ALLOW_DEVELOPMENT_SEED=true`; do not run it on a live store by default.
6. Configure payment/email/media services, delivery/currency settings and reviewed policies in the admin Legal panel.

`prisma/schema.prisma` and `prisma/migrations` are for local SQLite. `prisma/postgresql/schema.prisma` and its migrations are for production PostgreSQL. Both use the same Prisma model interface. PostgreSQL deployment has not been exercised against a live commerce database in this task; no production database password or Vercel access was provided.

The PostgreSQL migrations enable RLS and revoke public Data API access on commerce tables, including when deployed to a Supabase exposed schema. These server-only tables require a trusted, table-owning PostgreSQL connection for Prisma. The GPM Auth profile table is separate and uses user-scoped RLS policies with restricted grants.

## Isolated QA

The comprehensive audit and evidence are in `FULL_QA_AUDIT.md`, `TEST_COVERAGE.md`, `BUG_FIX_LOG.md`, `ADMIN_TEST_REPORT.md` and `REMAINING_ISSUES.md`. This is local QA, not certification of live provider integrations or release readiness.

```sh
pnpm qa:setup --fresh
pnpm qa:build
pnpm qa:serve
# In another terminal, from this same directory:
node qa/run.mjs
pnpm qa:inventory
```

`--fresh` resets only the ignored `.qa/store.db` and refuses to run while the QA server is active. The QA app uses port 3100 and local Auth/Stripe/media simulators on 3911; real keys are explicitly replaced. It never sends real notifications or payments. Do not run concurrent test suites against the same fixture database. Full unit and database tests use Vitest/Testing Library and embedded PostgreSQL; browser/API tests use Playwright and axe. Lighthouse reports, screenshots, traces, logs and machine-readable results are in `qa/evidence/`. Firefox/WebKit must be installed for the cross-browser suite; Chromium currently uses this Mac's Chrome path from `playwright.config.ts`.

The simulator implements only the provider contract needed by the tests. Its signup/reset outbox does not prove SMTP delivery or managed Supabase configuration. Production migrations are executed in embedded PostgreSQL, with synthetic Auth claims, rather than against a hosted production database. Integration transport overrides accept only loopback origins with test credentials.

## Earlier validation

With the dev server running:

```sh
pnpm typecheck
pnpm test
pnpm build
```

Current checks include integer totals, discount/delivery boundaries, malicious redirect rejection, protected page redirects, private API denial, live Supabase anonymous profile denial, invalid sign-in rejection, catalog filters, persistent carts, idempotent checkout, stock restoration and guest order isolation. Test commerce records are removed afterwards. Auth signup/email confirmation/recovery and administrator UI operations need a confirmed Supabase account to test end to end; none existed when Auth was connected. The owner-provisioning trigger was tested inside a rolled-back transaction: an unconfirmed owner did not receive ADMIN, a confirmed owner did, and another user’s editable role metadata did not grant ADMIN. No temporary Auth users remained. Earlier custom-auth tests passed before that implementation was replaced, and are not evidence for Supabase sign-in.

Independent visual review scored the supplied storefront screenshots 8.5/10 and a separate browser walkthrough reached checkout at desktop and 390px mobile. The reported default colour, loading-label and duplicate-thumbnail issues were corrected. Screenshots and review notes live outside the application in `../.oil-ui/gpm-store/`.

## Before a commercial launch

Replace sample inventory/images and approve the operator’s contact details, legal policies, returns/delivery commitments and tax treatment. Set up the real payment/email integrations and test them with provider sandbox credentials. Configure the production commerce database, perform Auth flows using a confirmed account and test the owner’s admin role. These are deployment inputs, not simulated production integrations.

## Native MDL currency

The `202611100001_native_mdl` SQLite migration (and PostgreSQL equivalent) converts the original catalog prices, comparison prices and coupon minimums once at 19.4, preserving their previous displayed MDL value. Historical orders/payments are not rewritten. New orders accept MDL only. A guarded `store-currency` setting prevents double conversion; the development seed imports prices in bani. Current delivery is Moldova only. Standard delivery takes up to 3 days and costs 100 MDL, free from 800 MDL. Same-day express delivery in Chișinău costs 100 MDL, free from 2,000 MDL. Thresholds apply to the product subtotal before discounts.

## First-purchase offer

`GPM21` gives 5% off the product subtotal on the first purchase, with no minimum order amount. `FIRSTJOURNEY` is inactive. Eligibility is checked against non-canceled orders using the normalized checkout email and, for signed-in shoppers, their trusted account ID. Guest coupon previews require an email; checkout rechecks eligibility inside its serializable transaction. An unpaid canceled order does not consume the offer, while idempotent retries return the same order. The focused suite `qa/tests/promo.spec.ts` covers first/repeat orders, account and email ownership, cancellation, concurrent guest carts and the EN/RO/RU checkout flow.
