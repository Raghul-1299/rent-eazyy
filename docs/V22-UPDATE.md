# Rent Eazyy V22 — update and acceptance guide

## Scope and migration
Built from V21.5. This remains a fictional-data demo (mock payments). Existing PostgreSQL or SQLite rows, customers, orders, product data, settings and agreements are retained. Startup adds `inventory_audit`, `assets.business_quote_id`, and `coupons.customer_limit` if absent. Back up the database or use a separate Neon branch/project before upgrading. Do not run local tests against the live database. Audit records start with V22; historic changes cannot be reconstructed. Old seed/legacy stock remains available until reconciled, rather than inventing serial numbers or silently reducing it. Registered assets already linked to orders stay linked.

### Inventory workflow
1. Staff portal → Rental operations → Inventory → Add product. New models start with zero available units. Existing models can retain their existing available quantity.
2. Rental operations → Assets. Enter the asset ID, serial, acquisition cost and model. Choose **new** for newly acquired units or **existing** for an unregistered unit already counted in available stock. The latter avoids double counting.
3. Leave “Ready for business” unchecked to register a pending unit. A new pending unit does not change stock. Converting an existing unit into pending removes it from availability until ready. Mark it Ready for business / add to inventory to add one available unit. Duplicate IDs/serials are rejected.
4. Available assets can move to maintenance, removing one unit; making them available restores it. New consumer and confirmed corporate allocations link registered units when available. Returns/cancellations release assigned units once. Historic allocations of legacy stock do not gain fabricated serial IDs.
5. Inventory → status dropdown: Out of stock pauses bookings without erasing available physical quantity. In stock reopens booking if units exist. Direct quantity corrections can only reduce unregistered available balance, require a reason, and cannot reduce the count below registered available assets. To add stock, register assets. A physical zero cannot be overridden by an In stock label.
6. Inventory activity displays latest 500 audit entries (time, product, actor, reference and before/after quantity) and a reconciliation table. Audit events cover registration, asset readiness/maintenance, adjustments, pauses, consumer and business allocations/releases. Use existing order operation history for dispatch/installation events.

### Contract value
Staff → Finance → Contracts (or View breakdown on metric). Gross open consumer contract value = sum of per-unit monthly rent × quantity × duration for Confirmed, Dispatched, Active, Return requested orders. Excludes deposits, installation fees, discounts, cancelled/closed orders, and corporate quotes. This is scheduled gross rent, not revenue collected or profit. Discount, deposit, installation and monthly rent are displayed separately.

### Coupons
Staff → Sales & promotions → Coupons. Type a unique code; an identical code updates that coupon. Activate/deactivate individually or save a set of active codes. Maximum active count 0 = unlimited. Uses per customer 0 = unlimited; otherwise non-cancelled orders count against that code. One coupon per order; bundle rules remain separate. The server rechecks the usage limit and active state at confirmation.

### UI and navigation
Horizontal module navigation with secondary tabs, smaller carousel dots, no colored selected-card border, subtle feature shake when opened from carousel, empty/filled bag icon, touch-first card flip, reduced-motion support, category-specific animated route transition (~650 ms), and a small snowflake catch game on maintenance screen. Mobile has no hover: first tap previews, second tap after completion opens the category/product; desktop uses hover. iOS Safari lacks standard vibration support, so the slide uses visible completion feedback regardless of hardware. Existing Android haptics remain optional.
Relative paths are centralized in the client ROUTES constant; the server has an explicit SPA path allowlist. /products/ac, /products/water-purifiers, /bag, /checkout/delivery, /checkout/payment, /checkout/confirmation, /account, /staff. Checkout steps are protected by backend validation; refreshing a payment page without a validated delivery returns to delivery. Confirmation refresh uses account history, not an invented confirmation. Keep server + frontend files together.
Bundled local image files are served directly as well as through Vite output, with missing saved local paths repaired to category illustrations when those files exist. Real product photo permissions/model matching have not been newly verified; illustrative images are retained. If remote assets are still missing verify that public/images is actually tracked and included in GitHub. External images may fail independently.

### Local first — Windows PowerShell
Extract the inner rent-eazyy folder. Open it in VS Code. Keep existing secrets only in your own local .env and Render. For isolated tests, use a separate temporary local database and turn off external test sends:

```powershell
$env:PORT='3026'
$env:HOST='127.0.0.1'
$env:PUBLIC_DEMO='0'
$env:PAYMENT_PROVIDER='mock'
$env:DATABASE_URL=''
$env:DB_PATH=Join-Path $PWD 'data/v22-test.sqlite'
$env:ENABLE_TEST_SMS='0'
$env:ENABLE_AUTO_TEST_EMAIL='0'
$env:ENABLE_HOSTED_TEST_EMAIL='0'
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd start
```

Open http://localhost:3026 and /staff. If dependencies cannot be installed, `npm.cmd run preview:offline` uses the bundled legacy React runtime for isolated local preview, not production hosting. Use a new terminal when testing a separate Neon development connection; avoid pointing local testing at production. Never copy .env to Git. Automatic test email is now restricted to orders whose account email equals EMAIL_TEST_TO, preventing other customers' agreements being forwarded to your inbox. Real delivery to arbitrary addresses requires a verified sender/domain and production design; trial SMS/email limitations remain.

### Git and Render
Back up the existing Git-connected folder. Copy updated files from the ZIP into the repository root, preserving `.git`, `.env`, and `data/`. Inspect changes and verify `.env.example` contains placeholders only. Copy public/images, server, src, offline and tests. Do not delete database records. Check staged files and staged diff privately (do not paste credentials). Push to the branch configured in Render after local testing. Existing Render environment variables remain, unless you are rotating secrets. Render HOST=0.0.0.0, PUBLIC_DEMO=1, PAYMENT_PROVIDER=mock; do not overwrite these with local values. Verify /api/health says version 22.0.0 and database postgresql if Neon is configured. Keep the demo banner and mock payments. If Render still shows old UI, verify deployed commit and hard refresh. Rotate credentials previously exposed in screenshots/messages and use replacements in both environments; remove any tracked secrets and review repository history.

### Manual acceptance checklist
- Desktop 100% zoom: carousel rotates every 3 s; previous/next and dots work, no green border. Feature jump uses brief shake, not red outline. All images load.
- Android Chrome, iPhone Safari, iPad, Android tablet, macOS Safari and desktop Chrome/Edge: test portrait/landscape, 320/390/768/1024/1440 CSS px, header/search/modal widths, catalog cards, bag, checkout and maps. First tap animates, second tap opens after 2.85 s; desktop hover animates. Reduced motion bypasses animation. Original front photo returns. No product selection icon overlay. Slide only submits at full drag/release, iPhone visual confirmation fallback.
- Create a zero-stock model → register pending asset → mark ready → pause bookings while stock remains one → reopen → place test order → asset allocated → cancel → stock restored. Verify audit, duplicated asset rejection and legacy conversion.
- Test multiple coupons, active limit, per-customer limit, invalid coupon, one coupon per order, contract breakdown, maintenance game, /staff access while public maintenance enabled.
- Check server-side direct URL refresh and no missing images; check map provider, OTP, order email PDF, COD, customer/agent role access and agreement download in your own configured environment.

### Verification and limitations
68 Node automated tests passed (SQLite/API, mocked provider tests, component tree checks and static URL/image tests). Production Vite build was not run here because dependency cache was unavailable; browser navigation was blocked by the test environment. No live Neon migration, actual email/SMS, Render deployment, SonarQube scan or physical device test was performed. Treat device and production compatibility as pending until you execute the checklist. The V22 package includes no .env, DB, node_modules or real credentials. Old version-specific browser scripts and documentation are historical; V22 guide takes precedence.
