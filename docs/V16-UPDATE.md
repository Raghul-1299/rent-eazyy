# Rent Eazyy V16 — hover-only, true two-sided cards

- Desktop: hover on an AC or water purifier category or product card. The entire card rotates 180 degrees, displays an animated appliance illustration on its back, shakes, and rotates to its original photographic front. Actions become available after approximately 2.85 seconds. Leaving the card cancels the interaction. The icon is a small corner accent, not a replacement photo.
- Touch-only or reduced-motion: controls are available directly, without a forced tap-to-animate step. Keyboard focus also exposes controls without requiring a pointer. Unavailable products do not animate.
- Revealed catalogue actions are in the normal grid layout; they cannot cover the next row. The row can grow while actions are visible.
- Retains V15 business logic, 3-second carousel, map, admin and agent functions. Images remain representative. The back-face effects are stylized SVG/CSS illustrations, not photorealistic simulations.

## Local test

Open the extracted folder containing package.json. In PowerShell:

```
npm.cmd pkg get version
npm.cmd test
npm.cmd install
npm.cmd run build
$env:HOST="127.0.0.1"
$env:PORT="3016"
$env:PUBLIC_DEMO="0"
$env:PAYMENT_PROVIDER="mock"
npm.cmd start
```

Open http://localhost:3016 and http://localhost:3016/api/health (version 16.0.0). For the quick offline preview instead use `npm.cmd run preview:offline` in place of `npm.cmd start`; do not run both on the same port. Staff: http://localhost:3016/staff. Existing local demo passwords remain unchanged. The local demo and hosted environment must contain fictional data only.

## Update an existing Git repository

Do not initialize a second repository. Back up your database. Copy the V16 files over the existing project root, preserving .git, .env and data. Review `git status` and `git diff --stat` before staging. Never commit secrets or SQLite data. Run tests and build in that repository, then stage the reviewed files, commit and push to the existing main branch. Render can deploy the commit automatically or use Manual Deploy > Deploy latest commit. Free Render storage is ephemeral; keep real data out of this demo.

## Validation

42 automated tests. Isolated Chromium rendering with bundled React and fixture API responses confirmed desktop mouse hover, actual 180-degree flip, ready-state return, small icon, hidden actions during animation, early-click rejection, and no overlap with the next product row. Direct navigation to the local server was blocked by browser policy in the testing environment. npm registry DNS was unavailable, so the React production build must be tested on your laptop before deployment. No remote deployment was performed.
