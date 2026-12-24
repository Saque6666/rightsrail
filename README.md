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
- **Mock integrations** — `/integrations`: Spotify, YouTube, MLC and CISAC
  simulated matching by ISRC/ISWC. Clearly labelled mock; no live accounts,
  no data leaves RightsRail.
- **Onboarding tour** — first-run dialog plus a replayable 6-step guided tour
  (Help → “Take the guided tour”, or the sidebar footer).
- **Backend-ready API/auth stub** — `src/auth.mjs`: `GET /api/auth/status`
  reports demo vs token-guarded mode; with `RIGHTSRAIL_TOKEN` set, write APIs
  need `x-rightsrail-token` or `Authorization: Bearer <token>`. Wire a real
  identity provider / key store before handling real royalties.
- **Installable PWA** — manifest (standalone, shortcuts, screenshots,
  maskable icon), service worker precaching every module page and **never
  caching API responses**, engagement-gated install popup with dismissal
  cooldown and iOS Share → Add to Home Screen instructions, mobile bottom
  nav + desktop sidebar.

## Honest limits

- **Demo/ephemeral storage**: on Vercel data lives in a `/tmp` JSON file and
  can reset on redeploy/cold start. Locally it persists to
  `data/rightsrail.json` (git-ignored).
- **No real auth/DB yet**: profile/preferences are browser-local; anyone
  with the URL can edit the demo workspace. Optional API guard:
  set `RIGHTSRAIL_TOKEN` and send header `x-rightsrail-token`.
- **No legal advice.** RightsRail is a registry/evidence tool, not a law firm.
- **Claims are evidence packs, not takedown filing.** You submit them
  yourself; RightsRail never files or messages in your name.

## Routes

Pages: `/` `/dashboard` `/works` `/works/new` `/works/:id` `/claims`
`/claims/new` `/payouts` `/setlists` `/reports` `/integrations` `/settings` `/profile`
`/notifications` `/help` `/about` `/contact` `/privacy` `/terms`
`/install` `/offline` (+ styled 404).

APIs: `GET /api/health` · `GET /api/auth/status` · `GET|POST /api/works` ·
`POST /api/works/import` · `GET /api/works/template.csv` · `GET|PUT|DELETE
/api/works/:id` · `GET /api/works/:id/evidence-pack[?download=1]` ·
`GET|POST /api/claims` · `GET|PUT /api/claims/:id` · `GET|POST
/api/payouts` · `POST /api/payouts/:id/received` · `GET|POST
/api/setlists` · `GET /api/reports` · `GET /api/summary` · `GET
/api/alerts` · `GET /api/export.csv` · `GET /api/reports.csv` ·
`GET /api/claims.csv` · `GET /api/payouts.csv` · `GET /api/integrations` ·
`POST /api/integrations/:provider/sync` (mock) · `POST /api/demo/seed`.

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
no build command, then deploy. Expect ephemeral `/tmp` storage as noted
above; set `RIGHTSRAIL_TOKEN` in project env vars to guard write APIs.
