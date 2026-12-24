# PLAY11 — India's Cricket Community Platform

Digital cricket scoring, real-time match centres, tournaments, team management, grounds discovery, and career statistics built for India's cricket community (no video streaming or video hosting).

## Architecture

- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide icons, PWA (`vite-plugin-pwa` + IndexedDB offline scoring queue)
- **Backend**: Express + Socket.IO real-time match rooms (`match:{matchId}`), Zod validation, Helmet, rate limiting
- **Database**: Cloud SQL PostgreSQL with Drizzle ORM (`src/db/schema.ts`, 32 normalized tables with UUID keys)
- **Authentication**: Firebase Authentication (Google Sign-In) verified server-side via `firebase-admin`
- **Scoring Engine**: Pure, deterministic, format-configurable engine in `src/modules/scoring/` with Vitest unit tests

## Key Modules

- `src/modules/scoring/` — Rulesets (T20, T10, ODI, Test, Tennis 8/10, Super Over, Custom), delivery validation, strike rotation, overs/CRR/RRR/NRR, match result evaluation, transactional DB persistence, undo & audit trail.
- `server/api/routes.ts` — REST API under `/api/v1` (OpenAPI spec at `/api/v1/docs.json`).
- `src/pages/MatchCentrePage.tsx` — Live scoreboard, batting/bowling scorecards, fall of wickets, partnerships, recent deliveries, and ball-by-ball commentary updated over Socket.IO.
- `src/pages/ScorerPage.tsx` — Ball-by-ball scorer workspace with `0 1 2 3 4 6`, extras, dismissal modal, undo, end innings, and IndexedDB offline queue synchronization.
- `src/pages/TournamentsPage.tsx` — Tournament setup, team registration, auto-generated round-robin fixtures, and points table with NRR.
- `src/pages/ProfileAndAdminPages.tsx` — User profile editor and role-protected Admin Console with match verification and audit logs.

## Scripts

- `npm run dev` — Start full-stack Express + Socket.IO + Vite dev server on port 3000
- `npm run build` — Production build with PWA service worker generation
- `npm run lint` — TypeScript check
- `npm test` — Run Vitest scoring engine test suite

## Environment Variables

See `.env.example` for `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, and optional `SMS_PROVIDER_API_KEY`.
