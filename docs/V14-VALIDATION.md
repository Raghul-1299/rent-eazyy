# V14 verification
- Node 22.16.0: `npm test` passed 37/37 tests (35 existing groups, 2 new frontend element-tree tests).
- Offline server starts successfully on 3014 with a temporary SQLite database.
- Browser test attempted using Chromium; localhost navigation blocked by environment (`ERR_BLOCKED_BY_ADMINISTRATOR`). No visual approval claimed.
- Browser acceptance on laptop: check carousel rotates after 5 seconds without hover, arrow/dot selection, swipe on mobile, hover photo remains visible, brief shake and burst, effects stop before actions, keyboard focus and reduced-motion access, card shadows, no duplicate old hero, catalogue/checkout and staff access.
- Existing representative product photos reused. New animation is a CSS/SVG effect, not physical simulation. No new categories seeded.
- No changes to backend business rules; default port only. No live gateway, email or mapping credentials included.
