# RightsRail — Prove it. Claim it. Get paid.

The entertainment rights & revenue trust layer for creators (music / film /
video / live), anywhere in the world. Installable multi-page PWA, zero
dependencies (Node ≥ 18 standard library only).

© 2026 RightsRail · SAQUE

## What it does

- **Works registry** — every song, film, video and live work with ISRC/ISWC,
  credited creators, rights holder, territory and release date.
- **Ownership splits validation** — splits must total **exactly 100%**;
  duplicates, zero/over-100 shares and missing owners are rejected.
- **Metadata health score (0–100)** — title, type, ISRC, ISWC, creators,
  splits, rights/territory and release date, each gap with its exact fix.
  90+ = claim-ready.
- **Claims** — unlicensed usage, piracy, **AI voice/likeness clones** and
  missing credit, routed by readiness (`fix-metadata-first`,
  `needs-evidence`, `manual-review`, `evidence-pack-ready`) with priority.
- **Evidence pack export** — per-work JSON pack (registration, splits,
  claims, payouts, submission checklist) to submit to a platform or
  collecting society yourself.
- **Live setlists** — log every show so performance royalties can match.
- **Payout tracker** — expected / due-soon / overdue (1–30, 31–60, 60+
  aging buckets) / received, with late-payment days.
- **Reports + CSV export**, search/filter/sort, empty states, notifications,
  profile/settings/help/about/contact/privacy/terms/install/offline/404.
- **Catalogue CSV import** — upload a CSV (template on `/works`) with creators
  and splits; every row is validated with the same rules as registration,
  bad rows are skipped and listed, never half-imported.
- **Reports/claims/payouts CSV export** — `/api/reports.csv`, `/api/claims.csv`,
  `/api/payouts.csv` alongside the works export.
- **Real integrations** — `/integrations`: MusicBrainz ISRC lookup and
  YouTube oEmbed run **live** with no key; Spotify is a real connector
  (`SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET`) that reports `needs-key`
  until keys are set; MLC/CISAC have no public API, so matching there is
  manual via your evidence pack. Nothing is simulated.
- **Onboarding tour** — first-run dialog plus a replayable 6-step guided tour
  (Help → “Take the guided tour”, or the sidebar footer).
- **Real accounts + per-user catalogues** — `src/auth.mjs`: register with
  email + password (scrypt-hashed, salted; sessions are hashed random
  tokens in an HttpOnly cookie). Each account sees only its own works,
  claims, payouts and setlists; without signing in you use the shared demo
  workspace. `GET /api/auth/me` reports who you are; `DELETE /api/auth/me`
  removes the account and its whole catalogue. With `RIGHTSRAIL_TOKEN`
  set, anonymous writes still need `x-rightsrail-token` or
  `Authorization: Bearer <token>` (signed-in accounts use their session).
- **Installable PWA** — manifest (standalone, shortcuts, screenshots,
  maskable icon), service worker precaching every module page and **never
  caching API responses**, engagement-gated install popup with dismissal
  cooldown and iOS Share → Add to Home Screen instructions, mobile bottom
  nav + desktop sidebar.

## Storage & accounts (real, v1.2.0)

- **Persistent storage**: a Vercel Blob store (`rightsrail-data`, region
  `bom1`, private) holds one object, `rightsrail/data.json`, via the Blob
  REST API when `BLOB_READ_WRITE_TOKEN` is set — it is set automatically
  when the store is connected to the project. Fallback chain: Blob → file
  (`RIGHTSRAIL_DATA`, or `data/rightsrail.json` locally,
  `/tmp/rightsrail-data.json` on Vercel without a Blob store) → memory.
  `GET /api/health` reports the active backend under `storage`.
  Without a Blob store, Vercel data can still reset (the `/tmp` fallback).
- **Real accounts**: see above. The demo workspace (no sign-in) is shared —
  anyone with the URL can view and edit demo data. Optional operator guard:
  set `RIGHTSRAIL_TOKEN` and send header `x-rightsrail-token`.

## Honest limits

- **No legal advice.** RightsRail is a registry/evidence tool, not a law firm.
- **Claims are evidence packs, not takedown filing.** You submit them
  yourself; RightsRail never files or messages in your name.
- **MLC/CISAC have no public API** — matching there is manual, never simulated.
- **Spotify / YouTube Data API need keys** (`SPOTIFY_CLIENT_ID` +
  `SPOTIFY_CLIENT_SECRET`, `YOUTUBE_API_KEY`) — until set, Spotify reports
  `needs-key` and returns no data; YouTube oEmbed works keyless.
- **No legal advice.** RightsRail is a registry/evidence tool, not a law firm.
- **Claims are evidence packs, not takedown filing.** You submit them
  yourself; RightsRail never files or messages in your name.

## Routes

Pages: `/` `/dashboard` `/works` `/works/new` `/works/:id` `/claims`
`/claims/new` `/payouts` `/setlists` `/reports` `/integrations` `/settings` `/profile`
`/notifications` `/help` `/about` `/contact` `/privacy` `/terms`
`/install` `/offline` (+ styled 404).

APIs: `GET /api/health` · `GET /api/auth/status` · `POST /api/auth/register|login|logout` ·
`GET|DELETE /api/auth/me` · `GET /api/lookup/musicbrainz?isrc=|q=` ·
`GET /api/lookup/youtube?url=` · `GET|POST /api/works` ·
`POST /api/works/import` · `GET /api/works/template.csv` · `GET|PUT|DELETE
/api/works/:id` · `GET /api/works/:id/evidence-pack[?download=1]` ·
`GET|POST /api/claims` · `GET|PUT /api/claims/:id` · `GET|POST
/api/payouts` · `POST /api/payouts/:id/received` · `GET|POST
/api/setlists` · `GET /api/reports` · `GET /api/summary` · `GET
/api/alerts` · `GET /api/export.csv` · `GET /api/reports.csv` ·
`GET /api/claims.csv` · `GET /api/payouts.csv` · `GET /api/integrations` ·
`POST /api/integrations/:provider/sync` (live for MusicBrainz/YouTube/Spotify-with-keys;
manual answer for MLC/CISAC; `needs-key` for Spotify without keys) · `POST /api/demo/seed`.

CSV import format: header `title,type,status,isrc,iswc,creators,splits,rights_holder,territory,release_date,notes`;
creators as `Name (role); Name (role)`, splits as `Name 60%; Name 40%` totalling 100%.

## Run & test

```sh
npm start          # http://127.0.0.1:8791  (PORT/HOST overridable)
npm test           # node --test: core logic, HTTP routes, PWA files, install rules
```

Architecture mirrors sister products: pure logic in `src/core.mjs`, shared
chrome in `src/layout.mjs`, zero-dep server in `src/server.mjs`
(`export default` server), one view in `public/pages/` and one script in
`public/js/` per module.

## Deploy (Vercel)

`vercel.json` is `{}` — Vercel auto-detects the Node server entry
(`src/server.mjs` default-exports the HTTP server). Import
`github.com/Saque6666/rightsrail` in Vercel, framework preset "Other",
no build command, then deploy. Storage: connect a Vercel Blob store named
`rightsrail-data` (already connected — `BLOB_READ_WRITE_TOKEN` is set
automatically for production/preview/development) so data persists across
redeploys; without it the `/tmp` fallback can reset. Set
`RIGHTSRAIL_TOKEN` in project env vars to guard anonymous write APIs, and
`SPOTIFY_CLIENT_ID`/`SPOTIFY_CLIENT_SECRET` (+ `YOUTUBE_API_KEY` for the
full YouTube Data API) to enable those connectors.
