# V10 acceptance / limitations

| Test | Expected |
|---|---|
| Invalid delivery PIN | No payment page; no payment attempt |
| Valid delivery PIN | Server quote and address confirmation; then payment |
| Agent unassigned order | 404 |
| Agent tries admin API | 403 |
| Agent dispatch then install | Admin/customer order moves Confirmed -> Dispatched -> Active |
| Agent attempts skip or close | 409 |
| Corporate request owner | Only owner and admin can view; customer sees admin response |
| Maintenance | Public page contains no staff login; protected APIs return 503 |
| Out-of-stock | Dimmed image, disabled Rent now; backend rejects order |
| Staff map | Real OSM tiles when reachable; public landmark search or click; address opens external Maps |

Run npm test. UI tests render React element trees, not real browser actions. External services not exercised. Map network, exact private-address geocoder, automatic email/SMS to agent, visual quality, mobile gesture and responsive layout need browser acceptance checks. Google Maps URLs are free to construct and do not require API key: https://developers.google.com/maps/documentation/urls/get-started. Nominatim public-service rules: https://operations.osmfoundation.org/policies/nominatim/. OSM tile policy: https://operations.osmfoundation.org/policies/tiles/. Do not use public Nominatim for real customer addresses. Use an authorized geocoding provider and verify data retention/licensing terms for a commercial deployment. The map is not GPS tracking. Proposed free maintenance / relocation / cancellation terms require business approval before advertising as guaranteed.

The retained photos are illustrative concept images, not exact manufacturer product photographs. No real support phone or email is configured. Use fictional contacts and data. Do not publish a production service on the free demo configuration.
