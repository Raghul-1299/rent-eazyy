# Rent Eazyy V19 — local test and deployment

V19 is an incremental update of V18. Existing SQLite/PostgreSQL adapter, mock payments, customer accounts, admin operations, business quotations, PDF agreement and map workflows remain unchanged. Adds three backward-compatible contact fields to the settings table; the server adds them automatically on startup. Back up your database first.

## Changes
- Bundled Rent Eazyy favicon (SVG and 32 px PNG) on both the offline and production HTML entry points.
- Curved carousel advances every 3000 ms in an active homepage tab; mouse hover and pointer-click focus no longer stop rotation. A manual selection restarts the interval. Previous/next use functional state updates. Transitions take about 340 ms. Swipe and keyboard arrows remain supported. The ordinary visible pause button has been removed; a keyboard-focus-only pause/resume control and reduced-motion support are retained for accessibility. Rotation pauses while a dialog is open or the document is hidden.
- Stationary green slab behind rotating category cards is removed; the category tile is transparent and the shadow follows the rotating face. Catalogue flip uses the same transparent outer shell while running. Existing backside animations and action gating are retained.
- Connected four-stage checkout progress tracker: Rental bag, Delivery & address, Review & payment, Confirmation. Current and completed stages are based on the actual existing checkout flow. Sign-in is still required after delivery validation; no new email verification service is implied. Stage icons, a short active-stage halo and completed line animation are disabled for reduced-motion users.
- Admin > Settings (also Inventory > Store settings) now includes public support phone, support email and office address. Blank values hide individual fields. Public phone/email links and contact icons appear in the footer and maintenance page, with phone/email also in the home business banner. Only administrators can save them; no real support details are seeded. Existing settings updates preserve contact fields when omitted. The public settings refresh picks up changes without a code deploy.

## Local test (Windows PowerShell)
Extract the ZIP into a separate folder. Open the inner `rent-eazyy` directory containing `package.json` in VS Code. Use a personal laptop and fictional customer data.

```powershell
npm.cmd pkg get version
$env:PORT="3019"
$env:HOST="127.0.0.1"
$env:PUBLIC_DEMO="0"
$env:PAYMENT_PROVIDER="mock"
$env:DATABASE_URL=""
npm.cmd run preview:offline
```

Expected version `19.0.0`. Browse http://localhost:3019, http://localhost:3019/staff and http://localhost:3019/api/health. Test PIN 600001, coupon WELCOME10. Local demo credentials are unchanged. Do not use these public passwords on Render.

Test contact details (including clearing a field, saving, refreshing and viewing the public maintenance page), favicon, three-second rotation with the mouse over the slider and after clicking arrows, card flip and returning photograph, four checkout stages, mocked successful/failed payment, agreement PDF and admin order. Stop server with Ctrl+C. For production, install dependencies, run `npm.cmd test`, `npm.cmd run build` and `npm.cmd start`. Test again at the same local URL. Use a separate development database if testing PostgreSQL; an empty DATABASE_URL selects SQLite. Do not put a hosted connection string in local testing.

## Existing GitHub repository and Render service
Back up the local database while the server is stopped. Copy V19 source into the existing Git working tree (preserve .git, .env, data and any other local-only settings; copy hidden source configuration such as .gitignore and .env.example too). Verify the version, run tests and build, then:

```powershell
git status --short
git remote -v
git add .
git diff --cached --name-only
git commit -m "Rent Eazyy V19 - carousel, favicon, checkout and contacts"
git push origin main
```

Before commit, ensure no secrets, local database, node_modules or customer data are staged, and confirm the branch is main. Keep existing Render environment variables. Build command `npm install && npm run build`, start `npm start`, health check `/api/health`. Resume the service if suspended and use auto-deploy or Manual Deploy > Deploy latest commit. Verify `/api/health` reports version 19.0.0 and the expected database mode. Existing hosted database and local database are separate. SQLite on free Render is disposable; Neon connectivity still needs verification. Do not enable real payments or real customer data in this demo.

## Validation performed
- 55 automated tests passed with Node 22.16.0 (including V18 regression and V19 carousel/progress/favicon checks).
- Isolated Chromium test using bundled offline React and mocked API data: previous/next, repeated next, 3-second advance while hovered, transparent category flip backing, completion, desktop and 390px mobile progress bar, no browser JS errors. This is not an end-to-end live browser checkout or real mobile-device test.
- Local HTTP server returned version 19.0.0 and HTTP 200 for both favicon files.
- Production dependency installation was blocked by DNS access to registry.npmjs.org. Run the production build on your laptop. Live PostgreSQL, remote Render deployment, real gateway and physical mobile-device testing remain unverified.
