# Rent Eazyy V18

Changes from V17: server-generated PDF agreement (customer owner or admin only), admin order details and search/status filters, native browser pointer events for map selection, duplicate-registration message and conflict handling. Existing business quote and payment behavior is retained. PDF uses standard fonts and English text; unsupported characters appear as Unicode code-point notation. It is an unsigned demo draft, not an executed agreement. Older orders without an agreement snapshot cannot download one.

## Local testing (PowerShell)
Extract into a fresh folder, open the directory containing package.json, then:

```powershell
npm.cmd pkg get version
$env:PORT="3018"
$env:HOST="127.0.0.1"
$env:PUBLIC_DEMO="0"
$env:PAYMENT_PROVIDER="mock"
$env:DATABASE_URL=""
npm.cmd run preview:offline
```

Open http://localhost:3018 and /staff for staff. Demo credentials remain customer@rentedunga.demo / CustomerDemo123!, admin@rentedunga.demo / AdminDemo123!, agent@renteazyy.demo / AgentDemo123!. Use test PIN 600001 and fictional data only. On checkout, enter a demo address and PIN, wait for tiles to load, click or tap a location within Chennai, confirm the selected map point, then confirm delivery. Map selection requires loaded street tiles; optional address lookup requires a geocoding provider. Confirm order using mock payment, download the PDF from confirmation and My Rentals, then verify admin Orders filters, payment summary, map link and agreement download. Register a fictional new email; retry signup with the same email, then sign in.

## PostgreSQL and remote
See V17-SETUP.md for experimental PostgreSQL setup. Keep local development and remote databases separate. Set DATABASE_URL once per environment; existing SQLite records do not automatically migrate. Test connectivity, signup/login, order, restart persistence before relying on it. Existing Render variables persist; DEMO_CUSTOMER_PASSWORD is optional and only for the reserved demo account, not regular registrations. No real credentials, payment information or customer data in public demo. Public geocoding is disabled by design.

Stop local server, back up data, copy V18 source into the existing Git checkout without replacing .git, .env or data. Run npm.cmd install, npm.cmd test, npm.cmd run build and npm.cmd start locally. Check git status and git diff --cached --name-only before committing; never commit DB files or secrets. Push to existing main branch; Render auto deploy (or manual deploy latest commit). Verify /api/health version 18.0.0 and database field. Free Render SQLite is ephemeral. Suspend the web service in Render dashboard if not testing; resume later without deleting. Review billing quotas.

## Validation
49 automated tests pass on SQLite, including API auth, PDF snapshots and access, native map handler logic and admin filters. Sample PDF visually rendered and inspected. Live browser/tile interaction, production build, live PostgreSQL and Render deployment remain unverified. Map coordinate selection is not independent address/PIN proof. No production readiness claim.
