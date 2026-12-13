# V15 validation
- Automated API, frontend element tree and stub gateway tests: 41 passing, 0 failing. Node 22.16.0.
- Added tests: early touch click blocked; delivery confirmation controls; mandatory coordinates and persistence/ownership; admin customer block/unblock with session revocation and protected fields.
- Offline startup with temporary SQLite succeeded. Chromium returned ERR_BLOCKED_BY_ADMINISTRATOR on localhost; no real browser approval, real touch gestures or visual timing claim.
- Acceptance on laptop/phone: hover and tap (first tap animates, second after 2.4 s opens; no early action); reduced-motion accessibility; photo and icons visible; slider rotation at 3 s when not paused, next/previous/swipe; valid PIN and selected map point then login, payment, admin map; check Featured filter; block/unblock disposable user and test login.
- Geoapify external key not supplied; no real geocoding test. Manual map point needs internet tiles. Point is not proof of street/PIN accuracy. Public demo deliberately disables automatic address search and simulated OTP. Existing representative images reused.
- Public deployment/build not verified here; see deployment guide and use fictional data only. Free hosting may reset storage. No production readiness claim.
