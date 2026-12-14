# Rent Eazyy V20 — photo-preserving motion and checkout

## Changes
- Only the full card rotates. The older nested photo-flip and hover effects on the front are disabled. The original image source stays unchanged, the back plays the cooling or hydration scene, and the card shakes before returning to the front (about 2.85 seconds total).
- Small appliance icon appears on homepage category cards only; catalogue cards show the normal Quick view, Rent now and compare actions instead. Touch and reduced-motion visitors retain direct access.
- The current checkout stage displays two repeating concentric outward ripples. Completed stages and future stages remain distinct. Reduced-motion preference disables animation.
- Mobile payment: drag the arrow from its starting position to at least 96% of its travel, then release. Tapping the track, releasing early, cancellation, unchecked required boxes or a busy checkout do not submit. A standard accessible submit button remains available. A short optional haptic pulse is requested at the threshold and on release on supported touch devices. It is gesture feedback, not proof of payment. Browser/device settings may prevent vibration (including iOS Safari). All payment verification still uses the existing server endpoints.
- Mobile layout shows delivery, summary/coupon and then payment. Desktop uses a two-column layout.
- No database schema or environment variable changes from V19.

## Local testing (PowerShell)
Open the inner rent-eazyy folder in VS Code. Use a separate development database and fictional records only. Stop older local previews as appropriate.

```powershell
npm.cmd pkg get version
$env:PORT="3020"
$env:HOST="127.0.0.1"
$env:PUBLIC_DEMO="0"
$env:PAYMENT_PROVIDER="mock"
$env:DATABASE_URL=""
npm.cmd run preview:offline
```

Version 20.0.0. Open http://localhost:3020 and http://localhost:3020/api/health. Staff portal: http://localhost:3020/staff. Default local-only demo accounts are listed in the README (not public credentials). Test PIN 600001, coupon WELCOME10. Use fictional addresses. A map needs network access.

Test hover on both categories and catalogue models. At completion, compare the image with its starting image. Check that only homepage category cards show appliance icons. On a narrow viewport or phone, review the rental summary and coupon before payment. Confirm the required demo checkboxes. Test a track tap, partial swipe, completed swipe, failure/cancel and success. The last should create exactly one test order; payment must not occur before release. Verify confirmation, agreement PDF and admin order. Try system reduced motion. Chrome device emulation does not prove physical vibration.

## Production build before pushing
Stop preview (Ctrl+C), then run:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd start
```

The PowerShell environment above remains set in the same terminal; confirm the health response is version 20.0.0. Automated suite: 59 tests passed in the release environment (SQLite and frontend/fixture tests).

## Existing Git repository and Render
Back up local data and preserve .git and .env. Copy updated source into your existing repository, excluding local data and dependencies. Run the tests/build there as well. Use `git status --short`, stage intended source files only and inspect `git diff --cached --name-only` and `git diff --cached` for secrets or unwanted changes before committing. Push to your Render-linked branch (usually main). Render automatically deploys if enabled; otherwise deploy latest commit. Keep existing environment variables, including DATABASE_URL if already configured and PAYMENT_PROVIDER=mock for public demonstration. Do not set PUBLIC_DEMO=0 on Render. Verify https://rent-eazyy.onrender.com/api/health and the customer website from another device. Use the same URL. If a service is suspended, resume it before deployment.

## Verification scope
59 automated tests passed; isolated Chromium with the bundled offline React runtime and fixture API responses checked the actual card transform, unchanged photo sources, homepage-only icons, live pulse, reduced-motion, mobile layout, native mouse and emulated touch swipe, haptic function calls and incomplete gesture rejection. No real-device vibration, production React build, live PostgreSQL connection, Razorpay service, or remote deploy was verified for V20. This remains a demo, not a production release for actual customer data or real payments.
