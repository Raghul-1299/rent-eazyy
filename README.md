# Rent Eazyy V22.2 — current release

Read [V22.2 local startup, order numbering and deployment guide](docs/V22.2-UPDATE.md). Double-click START-LOCAL.cmd or run npm.cmd run local in the extracted folder; the ZIP includes the prebuilt React frontend and uses a separate SQLite demo database. Older release notes below are historical.

# Rent Eazyy V22.1 — current release

Read [V22.1 local and deployment guide](docs/V22.1-UPDATE.md) first. Default local port 3027. New signup contact fields, existing desktop animation reused on touch, consistent relative navigation and appliance loaders. All older notes below are historical. This is still a demo.

# Rent Eazyy V22 — current release

Start with [V22 update and acceptance guide](docs/V22-UPDATE.md). Earlier version notes below are historical. Existing V21.5 database is preserved through additive schema updates. Local testing should use a separate database. This remains a fictional-data demo.

# Rent Eazyy V21.3 — current release

Start with [V21.5 layout update](docs/V21.5-UPDATE.md) and [database, email and SMS configuration](docs/V21.1-SETUP.md). Earlier release notes are historical. Default local port: 3025. Fictional-data demonstration only, not production-ready.

# Rent Eazyy V15 — start here

V15 supersedes previous release notes below. It adds touch-first 2.4-second appliance motion, a three-second carousel interval, a compact responsive layout, confirmed customer map coordinates and administrator customer access controls. Existing test payments only. Use fictional data. This is a local/demo application, not production-ready.

## Start locally (Windows PowerShell)

Extract the ZIP, open the inner folder with package.json in VS Code. Node 22.16+ is required for the bundled offline preview. Modern Vite builds should use a supported Node 24 release (see deployment guide).

```powershell
npm.cmd pkg get version
$env:PORT="3015"
npm.cmd run preview:offline
```

Open http://localhost:3015 and staff at http://localhost:3015/staff. Local demo logins: customer@renteazyy.demo / CustomerDemo123!, admin@renteazyy.demo / AdminDemo123!, agent@renteazyy.demo / AgentDemo123!. Valid test PIN 600001; coupon WELCOME10. On mobile tap the photograph once to reveal actions after motion, then tap Rent now or the icon. Reduced-motion users can skip the animation. Desktop hover starts it. The animation is a photo tilt, SVG/CSS effects and shake, not a physical simulation or full opaque 180-degree flip.

## Database and accounts

Default `data/rent-edunga.sqlite`, or DB_PATH if configured. Stop the server and make a SQLite backup before migration; do not copy an active WAL file alone. On restart V15 adds `users.blocked` to an existing database. New ZIP does not contain a database. Use DB Browser for SQLite from https://sqlitebrowser.org/dl/ and Browse Data > users; password column contains salted scrypt hashes, not recoverable passwords. Prefer Admin > Customers to block/unblock; blocking revokes sessions and prevents password/OTP login, while preserving orders. Admin-only view excludes hashes. SQL for inspection: `SELECT id,name,email,mobile,role,blocked FROM users;`. If necessary, with server stopped and backup made, run `BEGIN; UPDATE users SET blocked=1 WHERE id=123 AND role='customer'; DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE id=123 AND role='customer'); COMMIT;` substituting the correct customer ID. Unblock with `UPDATE users SET blocked=0 WHERE id=123 AND role='customer';`. Avoid deleting user records.

## Customer map

Enter fictional address and PIN, select a point on the street map, confirm it, then proceed to login/payment. Server requires valid numeric coordinates in demo Chennai bounds and a serviceable PIN. This is a customer-selected destination, not independent verification of address or postal code accuracy. Actual street tiles need internet. For automatic local address search, create a free Geoapify key at https://myprojects.geoapify.com/ and add `GEOAPIFY_API_KEY=...` inside `.env` (not a terminal command). Restart. Choose a result and confirm manually. Do not send private customer data to the demo. Public hosting deliberately disables geocoding and simulated OTP; manual map selection remains available. Exact results depend on geocoder coverage.

## Featured only

Shows products whose editorial badge is Recommended or Popular. Admin > Inventory > Edit > Editorial badge. Remove the filter to see all products. Not a sales ranking.

## Public demo

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Render free hosting uses a separate disposable SQLite database that can reset on idle/restart/deployment. Do not upload your local database or real data. Use a private personal GitHub repo, a strong unique ADMIN_PASSWORD, PUBLIC_DEMO=1, HOST=0.0.0.0 and PAYMENT_PROVIDER=mock. Local default passwords are not for public use. Use only authorized personal machines. No real payment, OTP or email delivery is configured. Do not share admin credentials. Never expose an offline server to the public Internet.

## V15 verification

`npm test`: 41/41 automated groups passed using Node 22.16.0; browser navigation was blocked by environment policy, so desktop/mobile visual checks remain pending. Actual Geoapify and public deployment not tested. See docs/V15-VALIDATION.md.

---

## Historical release notes (previous versions)

# Rent Eazyy V15 — local acceptance-testing release
Formerly Rent Edunga. AC and water purifier rental commerce for Chennai. This is a **demo only**. No real orders, delivery, identity verification, customer payment settlement or promised commercial service terms. Product photos remain illustrative. Use invented customer addresses, contacts and payment details.

## Windows quick start
Extract into a fresh folder and open the folder containing `package.json` in VS Code. Node 22.16+ is required (Node 24 LTS recommended). Run:

```powershell
npm.cmd pkg get version
$env:PORT='3015'
npm.cmd run preview:offline
```

Open `http://localhost:3015`. The offline runtime does not require npm install. Browser map tiles and optional address lookup require internet. Modern React build: `npm.cmd install`, `npm.cmd run build`, `npm.cmd start`. Modern build and real browser click-through remain unverified in the creation environment (Chromium blocked localhost with ERR_BLOCKED_BY_ADMINISTRATOR).

### Local credentials
- Customer: `customer@renteazyy.demo` / `CustomerDemo123!`
- Admin: `admin@renteazyy.demo` / `AdminDemo123!`
- Agent: `agent@renteazyy.demo` / `AgentDemo123!`
- Legacy customer/admin emails at `@rentedunga.demo` still work as login aliases. The database intentionally retains the original seeded emails and database filename for compatibility. Demo OTP mobile: `0000000001`. New alias emails are password-login aliases; use the legacy email for the existing seeded email OTP flow.
- PIN `600001`, coupon `WELCOME10`. Public demo does not seed the demo customer or agent; create a fictional customer and a unique agent via admin. Public admin password must be configured.

## V11 changes and acceptance walkthrough
1. Open AC or purifier catalogue. On desktop, rental controls are fully hidden until hover, then a short cooling or water animation reveals them. Keyboard focus and touch users get visible controls, and reduced-motion users skip the animation. The homepage has a five-card curved collection strip, compact carousel controls, and a looping benefits strip that pauses on hover/focus. Main carousel advances every five seconds while the page is visible and not hovered/focused. Reduced-motion preference disables autoplay.
2. Search for `Voltas` using the header; matching model suggestions appear before search submission. Select a suggestion or submit the search. The Why Rent Eazyy carousel button scrolls to the homepage benefits section.
3. Open a product, enter `110001`, click Check availability; Add to bag stays disabled. Enter `600001` and check again; then select tenure and installation and add. The server also validates PIN, stock and cart contents before the UI adds or increases quantity. If the PIN changes, it must be rechecked. Cart is browser-local, not an inventory reservation.
4. Open the bag, continue to delivery. Guest users can enter and confirm PIN and fictional address before login; a successful check opens the login dialog, then authenticated delivery is revalidated and payment opens. Invalid PIN blocks the transition. Coupon field appears at payment, not before login. Invalid/inactive coupons show an inline error; expiry dates are not implemented. Try `WELCOME10`. Mock failure/cancel creates no order; success opens a separate confirmation page with order reference, address, items and payment breakdown. Payment and order APIs still require a customer session and revalidate the total.
5. Admin/agent cannot book using staff accounts: bag is hidden for staff, and both UI and backend reject checkout. To rent personally, sign out and use a customer account. Admin-assisted ordering on behalf of customers is not included. Staff login/logout clears the local bag, avoiding cross-account cart leakage.
6. Customer → My account → My rentals → Track rental. Shows stored address, current status and assigned destination map if available. Status updates poll approximately every 15 seconds while tracking is open, or click Refresh tracking. This is a delivery destination, not live agent GPS. Customer sees order history, not raw internal payment-attempt or email-preview panels.
7. To write a product review: After a successful order (Confirmed or later, excluding Cancelled), Customer → My rentals → Review [product]. Submit rating and comment. Admin → Reviews → Publish. Published reviews appear on the product details and homepage. Private feedback is a separate feature. Review is limited to a verified rental.
8. Admin → Locations → Set location. Single address field. Select a street-map point manually, or configure Geoapify (below) to search the fictional address and choose a matching candidate. Save the confirmed pin. Map view and agent/customer tracking use that saved destination. No manual coordinate typing. Existing agent, business, stock, maintenance, payment and OTP workflows are retained.
9. Admin → Inventory, set stock to 0, check storefront. Admin → Settings, enable maintenance, save, check customer maintenance screen; staff URL `http://localhost:3015/staff` permits sign-in subject to server authorization. Restore settings before testing further.

## Optional address lookup (not needed for manual map selection)
1. Create a Geoapify account at https://myprojects.geoapify.com/ and create a project/API key for geocoding. Review plan limits and terms at https://www.geoapify.com/pricing/.
2. In your local `.env` file, set `GEOAPIFY_API_KEY=your_actual_key`. Never commit this file. Restart Node.
3. Admin → Locations → Set location → enter a fictional address → Find on map. Search sends the entered address to Geoapify. Pick a candidate and confirm the map position before saving. Building-level matches may still be wrong; approximate results are labeled. Never use private customer addresses in this demo. If no key or no match is available, use the map picker or the external Google Maps address link. Public demo does not enable the geocoding endpoint.
4. The previous public Nominatim lookup was removed; no private address is sent there. Real maps need internet. Production location handling requires approved provider, privacy disclosure and suitable storage/usage rights. Geoapify attribution appears beside lookup results. The included geocoder is not tested against the live provider.

## Data and upgrades
Default DB: `data/rent-edunga.sqlite`. New tables: `business_requests`, `operation_events`; `orders.agent_id` column. Preserve existing V12 data only after backing it up: stop both servers, make a copy of the old DB using DB Browser SQLite backup or SQLite backup tool, put copied database into the V14 data folder, then start V14. Schema adds fields without renaming existing tables. Test migration on the copy. Never copy an active WAL database file alone. No DB included in the ZIP.

## Payments, OTP, email and hosting
See `docs/PAYMENTS.md`, `docs/DEPLOYMENT.md` and `docs/V9-BUSINESS-TEST.md` for retained prior flows. References to V9/port 3009 in historical docs refer to prior version: use V14/3015. Mock is default. Test Razorpay only, requires your own test keys. Local OTP is simulated; public mock OTP disabled. Resend test emails require your own API key and verified test inbox. `.env.example` shows settings, create `.env` (never commit it). Never expose secrets in screenshots.

Hosting: build modern React, use GitHub private repo and Render free web service as described in deployment docs. `render.yaml` uses `rent-eazyy-demo`. Free storage is ephemeral; SQLite, uploaded images and settings may be lost at restart. Do not handle real customer information. Production requires managed identity/MFA, persistent database and image storage, privacy review, contracted geocoding, real email/SMS and live gateway integration, load/security tests, backup/recovery and a signed rental policy.

## Validation
`npm.cmd test` — 35 automated test groups, including existing payment/OTP/inventory and agent flows, and V11 guest cart/delivery validation, coupon error, role checks, search and confirmation rendering. Browser visual and interactive tests not verified because Chromium in the creation environment blocks localhost navigation (ERR_BLOCKED_BY_ADMINISTRATOR). Geocoding and maps need external network checks on your laptop. Actual provider payments and email delivery are not verified. See `docs/V11-ACCEPTANCE.md` for details. 

## V14 focused acceptance checks
- Open `/staff` (also accepts the legacy `/?staff=1`). Sign in using the admin or agent account, including when maintenance is active. Customer credentials are rejected by the staff login. Enable maintenance, sign out, check the public screen in a separate window, then sign in at `/staff` and restore service. Public maintenance screen does not link to the staff portal.
- Click the header search box. When empty it shows curated popular searches, recent local browser searches, a feedback link and featured in-stock products. Type `1.5 ton AC`, `Voltas`, or `RO + UV`. Results update while typing, and submitting opens the catalogue using the same matching logic. Recent searches can be cleared. Featured items are not claimed to be best sellers.
- The new tests cover the staff route, fresh-session recovery, rejection of customer credentials, private maintenance screen and search matching/history. Browser click-through attempted but blocked by Chromium policy.

## V14 changes
- Compact desktop product cards have a hover-only action panel that does not reserve space. The one-shot CSS frost/shard and glass/splash effects finish before the controls appear. These are stylized CSS effects, not physical fluid simulation. Mobile and reduced-motion controls remain visible.
- The benefits ticker contains one instance of each benefit; a short gap can appear as a card loops off-screen.
- Admin → Coupons → Choose active coupons: select active codes, set maximum active coupons (0 = unlimited), and save. The server applies this selection atomically. One code per checkout, not stackable; existing coupon expiry/redemption limits are not implemented.
- Admin → Inventory: search by product/brand/model, filter category and stock, sort by quantity, name, or rent. To create a new category, add a product, type the new category (e.g. Refrigerators), enter its capacity/type (e.g. 250 L), upload an authorized image, enter prices/stock/install fees, and mark visible. The category appears in navigation, catalogue, and the homepage's More ways to rent section after refresh. Category-specific promotions, custom specification schemas and dedicated animations require development.
- Admin → Locations → Map view: drag to pan (updates on release), mouse wheel or pinch to zoom, plus/minus buttons and keyboard navigation. Fit rental locations, focus individual markers or search an address using configured local Geoapify. Results are candidates, not proof of exact location.
- Banner message in Store settings is a public announcement above the content (e.g. holiday delivery delay). Leave blank to hide. It is not the maintenance screen message.
- SQLite default data/rent-edunga.sqlite, users table stores email, name, role, optional demo mobile and salted scrypt password hashes, not plain passwords. Sign-up checks syntax and duplicate email, not ownership. Use fictional unique emails only; public production sign-up needs actual email/mobile ownership verification and hardened authentication.
- Stop V12 and V14 before migrating a database. Back up the V12 DB using a SQLite backup tool; copy the backup into V14 data folder. The new coupon_limit column is added on startup. Keep the original unchanged.

## V14 visual update
- Replaces the old banner and duplicate collection strip with a single five-slide curved photographic slider. Advances every five seconds, pauses on hover/focus, supports arrows, dots, swipe and keyboard, and respects reduced motion. A compact pause control remains for accessibility.
- Adds layered card shadows and local image effects: visible original photographs, edge glint, short airflow/water stream where bundled image geometry is known, a brief card shake and a particle burst before actions appear. Uploaded/custom images receive generic edge/particle effects rather than a guessed vent or tap location.
- Existing backend and schema are unchanged from V13. Stop servers and copy a safe SQLite backup if you need to retain data; a fresh ZIP contains no database or secrets.

### V19 public contact settings
Admin > Settings > Public business contact details: enter your publicly shareable business phone, email and office address and click Save settings. Blank fields are hidden. These values are stored in the database settings table and appear on the public footer and maintenance page; the business banner uses the phone and email. The application does not send messages or make calls by itself. See [V19 update guide](docs/V19-UPDATE.md).


## V21.4 notes
- Carousel footer uses smaller dots.
- Homepage hero and collection banners are slightly smaller with more breathing space.
- Automatic Resend demo order emails now always deliver to EMAIL_TEST_TO, even if the customer signed up with another demo email.
