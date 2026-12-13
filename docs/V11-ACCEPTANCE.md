# V11 validation record
- Base: existing V10 source ZIP, not a new backend.
- `npm test`: 29 test groups passed. Tests run local temporary SQLite instances and a stub gateway. Frontend tests check component trees and selected state transitions; not full browser E2E.
- Chromium navigation to the running local HTTP server failed with ERR_BLOCKED_BY_ADMINISTRATOR. Animation appearance, pointer behavior, responsive layout, search dropdown, sign-in continuation and complete checkout still require browser acceptance testing.
- Maps: street tile picker retained, wider dialog, optional Geoapify address search, explicit candidate selection, customer map for assigned destination. No API key supplied; external address lookup not tested. No live GPS or exact-address guarantee. No private information should be used in this demo.
- Catalogue image overlays removed; photos are still representative concept images. Exact model photos not supplied. Admin image upload and official product links retained.
- Staff checkout blocked; use a separate customer login. No impersonation/assisted checkout.
- Main hero uses compact manual controls; curved perspective collection cards are a separate navigation strip. Hover motion and looping benefits are CSS-driven, with touch/keyboard and reduced-motion fallback.
- Production React build, actual payment/email/SMS providers, public deployment and commercial readiness remain unverified. No live payments enabled.
