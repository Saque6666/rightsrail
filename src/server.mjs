// RightsRail server v1.2.0 — zero deps, binds localhost by default.
// Multi-page application: each module is its own clean-URL route, its own
// view file (public/pages/*.html) and its own script (public/js/*.js),
// composed server-side into the shared layout (src/layout.mjs).
//
// REAL in v1.2.0 (was mock/ephemeral in v1.1.2):
//  - Persistent storage: Vercel Blob (BLOB_READ_WRITE_TOKEN, auto-set when
//    a Blob store is connected) with file fallback; see src/persist.mjs.
//  - Real accounts: email + scrypt password, sessions, per-user catalogues;
//    no session = shared demo workspace. See src/auth.mjs.
//  - Real integrations: MusicBrainz ISRC lookup + YouTube oEmbed live with
//    no key; Spotify is a real connector that reports `needs-key` until
//    SPOTIFY_CLIENT_ID/SECRET are set; MLC/CISAC have no public API and
//    stay manual. See src/lookup.mjs.
// Operator API: set RIGHTSRAIL_TOKEN to require header `x-rightsrail-token`
// for anonymous writes (signed-in accounts use their session instead).
// Honest limits: no legal advice; claims are evidence packs, not takedown
// filing; MLC/CISAC matching is manual.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { Store, ValidationError, publicWork, publicClaim, publicPayout,
  filterWorks, filterClaims, worksToCsv, claimsToCsv, payoutsToCsv, reportsToCsv,
  WORKS_CSV_TEMPLATE, importWorks, seedSample, metadataHealth, claimRouting, payoutAging } from './core.mjs';
import { authStatus, verifyToken, registerUser, loginUser, logoutUser, deleteAccount,
  userFromRequest, sessionCookieHeader, clearSessionCookieHeader } from './auth.mjs';
import { defaultAdapter, defaultDataFile } from './persist.mjs';
import { integrationStatus, integrationById, lookupMusicBrainz, lookupYoutubeOembed,
  spotifySearchByIsrc, spotifyConfigured } from './lookup.mjs';
import { isValidIsrc as validIsrc, isValidIswc } from './core.mjs';
import { renderAppPage, renderSitePage, VERSION } from './layout.mjs';

export { VERSION };
const here = dirname(fileURLToPath(import.meta.url));
const json = (res, code, body, extraHeaders = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve, reject) => {
  let s = ''; req.on('data', (d) => { s += d; if (s.length > 1e6) reject(new ValidationError('body too large')); });
  req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new ValidationError('invalid JSON')); } });
});
const readRaw = (req) => new Promise((resolve, reject) => {
  let s = ''; req.on('data', (d) => { s += d; if (s.length > 2e6) reject(new ValidationError('body too large')); });
  req.on('end', () => resolve(s));
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const STATIC = new Set(['/app.js', '/styles.css', '/manifest.webmanifest', '/sw.js', '/logo.svg', '/favicon.svg',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png']);
const isStatic = (p) => STATIC.has(p) || /^\/js\/[a-z][a-z-]*\.js$/.test(p)
  || /^\/screenshots\/[a-z0-9-]+\.png$/.test(p);
function serveStatic(res, p) {
  const file = join(here, '..', 'public', p);
  if (!existsSync(file)) return json(res, 404, { error: 'not found' });
  const headers = { 'content-type': MIME[extname(p)] || 'application/octet-stream' };
  headers['cache-control'] = (p === '/sw.js' || p === '/manifest.webmanifest' || p.endsWith('.css') || p.endsWith('.js')) ? 'no-cache' : 'public, max-age=3600';
  if (p === '/sw.js') headers['service-worker-allowed'] = '/';
  res.writeHead(200, headers); return res.end(readFileSync(file));
}
const view = (name) => readFileSync(join(here, '..', 'public', 'pages', name), 'utf8');
const html = (res, code, bodyHtml) => { res.writeHead(code, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' }); return res.end(bodyHtml); };
const redirect = (res, to) => { res.writeHead(301, { location: to }); return res.end(); };

export const PAGES = {
  '/': { file: 'landing.html', script: 'landing.js', site: true, active: 'landing',
    title: 'Prove it. Claim it. Get paid.', description: 'RightsRail is the entertainment rights & revenue trust layer for music, film, video and live creators: works registry, ownership splits, metadata health, claims evidence and payouts.' },
  '/dashboard': { file: 'dashboard.html', script: 'dashboard.js', active: 'dashboard',
    title: 'Dashboard', description: 'RightsRail control room: works, metadata health, open claims and payout aging.', breadcrumb: [{ label: 'Dashboard' }] },
  '/works': { file: 'works.html', script: 'works.js', active: 'works',
    title: 'Works registry', description: 'Search, filter and export every registered work with its metadata health score.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Works registry' }] },
  '/works/new': { file: 'work-new.html', script: 'work-new.js', active: 'work-new',
    title: 'Register a work', description: 'Register a song, film, video or live work with creators and ownership splits totalling 100%.',
    breadcrumb: [{ label: 'Works', href: '/works' }, { label: 'Register a work' }] },
  '/claims': { file: 'claims.html', script: 'claims.js', active: 'claims',
    title: 'Claims', description: 'Usage, piracy, AI-clone and missing-credit claims with evidence-pack routing.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Claims' }] },
  '/claims/new': { file: 'claim-new.html', script: 'claim-new.js', active: 'claim-new',
    title: 'New claim', description: 'Open a usage, piracy or AI-clone claim and attach evidence.',
    breadcrumb: [{ label: 'Claims', href: '/claims' }, { label: 'New claim' }] },
  '/payouts': { file: 'payouts.html', script: 'payouts.js', active: 'payouts',
    title: 'Payouts', description: 'Expected, due-soon, overdue and received royalties with aging buckets.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Payouts' }] },
  '/setlists': { file: 'setlists.html', script: 'setlists.js', active: 'setlists',
    title: 'Live setlists', description: 'Log live setlists so performance royalties can be matched to your works.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Live setlists' }] },
  '/reports': { file: 'reports.html', script: 'reports.js', active: 'reports',
    title: 'Reports', description: 'Metadata health bands, claims by kind/status and payout aging analytics.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Reports' }] },
  '/integrations': { file: 'integrations.html', script: 'integrations.js', active: 'integrations',
    title: 'Integrations', description: 'Live MusicBrainz + YouTube lookups, real Spotify connector (needs keys), manual MLC/CISAC.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Integrations' }] },
  '/settings': { file: 'settings.html', script: 'settings.js', active: 'settings',
    title: 'Settings', description: 'Install RightsRail, preferences, account and storage details.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Settings' }] },
  '/profile': { file: 'profile.html', script: 'profile.js', active: 'profile',
    title: 'Profile', description: 'Your RightsRail account — register or sign in for your own private catalogue.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Profile' }] },
  '/notifications': { file: 'notifications.html', script: 'notifications.js', active: 'notifications',
    title: 'Notifications', description: 'Overdue payouts, at-risk claims and low metadata-health alerts.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Notifications' }] },
  '/help': { file: 'help.html', script: 'help.js', active: 'help',
    title: 'Help', description: 'How RightsRail works, module guide, offline behaviour and honest limits.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Help' }] },
  '/install': { file: 'install.html', script: 'install.js', active: 'install',
    title: 'Install app', description: 'Install RightsRail on Android, iOS, Windows, macOS or Linux.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Install app' }] },
  '/about': { file: 'about.html', script: 'page.js', site: true, active: 'about',
    title: 'About', description: 'About RightsRail: the entertainment rights & revenue trust layer, built by SAQUE.' },
  '/contact': { file: 'contact.html', script: 'contact.js', site: true, active: 'contact',
    title: 'Contact', description: 'Contact RightsRail via GitHub, or compose a message to copy and send.' },
  '/privacy': { file: 'privacy.html', script: 'page.js', site: true, active: 'privacy',
    title: 'Privacy policy', description: 'What RightsRail stores, where it is stored, and what it never does.' },
  '/terms': { file: 'terms.html', script: 'page.js', site: true, active: 'terms',
    title: 'Terms of use', description: 'Terms for using RightsRail, including honest limits on storage, claims and legal advice.' },
  '/offline': { file: 'offline.html', script: null, active: 'dashboard',
    title: 'Offline', description: 'RightsRail offline — your installed app shell still opens.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Offline' }] },
};
const WORK_DETAIL = { file: 'work-detail.html', script: 'work-detail.js', active: 'works',
  title: 'Work detail', description: 'Ownership splits, metadata health, claims, payouts and evidence pack for one work.',
  breadcrumb: [{ label: 'Works', href: '/works' }, { label: 'Work' }] };
function servePage(res, def, code = 200) {
  const body = view(def.file);
  return html(res, code, def.site ? renderSitePage({ ...def, body }) : renderAppPage({ ...def, body }));
}

// Simple per-IP rate limit for auth endpoints (10 attempts / 60s).
const authAttempts = new Map();
function authRateLimited(req) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const rec = authAttempts.get(ip) || { count: 0, resetAt: now + 60000 };
  if (now > rec.resetAt) { rec.count = 0; rec.resetAt = now + 60000; }
  rec.count += 1; authAttempts.set(ip, rec);
  return rec.count > 10;
}
const isSecureReq = (req) => !!process.env.VERCEL
  || req.headers['x-forwarded-proto'] === 'https' || !!req.socket?.encrypted;

export function createApp({ dataFile, persistence, fetchImpl = globalThis.fetch } = {}) {
  const adapter = persistence || defaultAdapter({ dataFile: dataFile === undefined ? defaultDataFile() : dataFile, fetchImpl });
  let cache = { at: 0, store: null };
  const loadStore = async () => {
    if (cache.store && Date.now() - cache.at < 3000) return cache.store;
    const raw = await adapter.load().catch(() => null);
    const store = raw ? Store.fromJSON(raw) : new Store();
    cache = { at: Date.now(), store };
    return store;
  };
  const saveStore = async (store) => { cache = { at: Date.now(), store }; await adapter.save(store.toJSON()); };
  // Reports/CSV need scope-aware aggregates: rebuild a scoped Store view.
  const scopedStore = (store, ownerId) => {
    const s = new Store();
    s.works = new Map(store.scoped([...store.works.values()], ownerId).map((w) => [w.id, w]));
    s.claims = new Map(store.scoped([...store.claims.values()], ownerId).map((c) => [c.id, c]));
    s.payouts = new Map(store.scoped([...store.payouts.values()], ownerId).map((p) => [p.id, p]));
    s.setlists = new Map(store.scoped([...store.setlists.values()], ownerId).map((l) => [l.id, l]));
    return s;
  };
  const ownerOf = (store, req) => userFromRequest(store, req)?.id || null;

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const p = url.pathname;
      if (req.method === 'GET') {
        if (p === '/index.html') return redirect(res, '/');
        if (p === '/offline.html') return redirect(res, '/offline');
        if (p.length > 1 && p.endsWith('/')) return redirect(res, p.slice(0, -1));
        if (PAGES[p]) return servePage(res, PAGES[p]);
        if (p === '/works/_detail') return servePage(res, WORK_DETAIL); // SW offline shell
        if (/^\/works\/[^/]+$/.test(p)) return servePage(res, WORK_DETAIL);
        if (isStatic(p)) return serveStatic(res, p);
      }
      // ---- public API ----
      if (p === '/api/health') return json(res, 200, { ok: true, service: 'rightsrail', version: VERSION,
        tagline: 'Prove it. Claim it. Get paid.',
        features: ['works-registry', 'ownership-splits-100', 'metadata-health', 'claims-evidence-packs',
          'ai-clone-claims', 'live-setlists', 'payout-aging', 'evidence-pack-export', 'csv-export',
          'csv-import', 'reports-csv-export', 'real-accounts', 'per-user-catalogues',
          'musicbrainz-live-lookup', 'youtube-oembed-live', 'spotify-connector-needs-key', 'onboarding-tour'],
        storage: adapter.describe(),
        pwa: true, architecture: 'multi-page',
        limits: ['no legal advice', 'claims are evidence packs, not takedown filing',
          'MLC/CISAC have no public API — matching is manual',
          'Spotify / YouTube Data API need keys (SPOTIFY_CLIENT_ID/SECRET, YOUTUBE_API_KEY)'],
        routes: [...Object.keys(PAGES), '/works/:id'] });
      if (p === '/api/auth/status') return json(res, 200, { ...authStatus(), storage: adapter.describe() });
      if (p === '/api/auth/demo-key' && req.method === 'POST')
        return json(res, 200, { apiKey: null, scope: 'none', accepted: false,
          note: 'Demo keys were retired in v1.2.0 — register a real account at /profile instead. No fake credentials are issued.' });
      if (p === '/api/auth/me' && req.method === 'GET') {
        const store = await loadStore();
        const user = userFromRequest(store, req);
        return json(res, 200, { authenticated: !!user, user: user || null,
          workspace: user ? 'private catalogue' : 'shared demo workspace' });
      }
      if (p === '/api/auth/register' && req.method === 'POST') {
        if (authRateLimited(req)) return json(res, 429, { error: 'too many attempts — try again in a minute' });
        const store = await loadStore();
        try {
          const { user, session } = registerUser(store, await readBody(req));
          await saveStore(store);
          return json(res, 201, { user: { id: user.id, email: user.email, name: user.name },
            expiresAt: session.expiresAt, workspace: 'private catalogue' },
            { 'set-cookie': sessionCookieHeader(session.token, { secure: isSecureReq(req) }) });
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/auth/login' && req.method === 'POST') {
        if (authRateLimited(req)) return json(res, 429, { error: 'too many attempts — try again in a minute' });
        const store = await loadStore();
        try {
          const { user, session } = loginUser(store, await readBody(req));
          await saveStore(store);
          return json(res, 200, { user: { id: user.id, email: user.email, name: user.name },
            expiresAt: session.expiresAt, workspace: 'private catalogue' },
            { 'set-cookie': sessionCookieHeader(session.token, { secure: isSecureReq(req) }) });
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/auth/logout' && req.method === 'POST') {
        const store = await loadStore();
        logoutUser(store, req); await saveStore(store);
        return json(res, 200, { loggedOut: true }, { 'set-cookie': clearSessionCookieHeader });
      }
      if (p === '/api/auth/me' && req.method === 'DELETE') {
        const store = await loadStore();
        const user = userFromRequest(store, req);
        if (!user) return json(res, 401, { error: 'sign in first' });
        const out = deleteAccount(store, user.id); await saveStore(store);
        return json(res, 200, out, { 'set-cookie': clearSessionCookieHeader });
      }
      // ---- live lookups (public, no key) ----
      if (p === '/api/lookup/musicbrainz' && req.method === 'GET') {
        const isrc = url.searchParams.get('isrc') || '';
        const q = url.searchParams.get('q') || '';
        if (!isrc && !q) return json(res, 400, { error: 'pass ?isrc= or ?q=' });
        if (isrc && !validIsrc(isrc)) return json(res, 400, { error: 'ISRC must be 12 characters: 2-letter country, 3-char registrant, 2-digit year, 5-digit designation' });
        try { return json(res, 200, await lookupMusicBrainz({ isrc: isrc || null, query: q || null }, fetchImpl)); }
        catch (e) { return json(res, 502, { error: `MusicBrainz lookup failed: ${e.message}` }); }
      }
      if (p === '/api/lookup/youtube' && req.method === 'GET') {
        const videoUrl = url.searchParams.get('url') || '';
        if (!/^https?:\/\/(www\.)?(youtube\.com\/watch|youtu\.be\/)/.test(videoUrl))
          return json(res, 400, { error: 'pass a YouTube watch or youtu.be ?url=' });
        try { return json(res, 200, await lookupYoutubeOembed(videoUrl, fetchImpl)); }
        catch (e) { return json(res, 502, { error: `YouTube lookup failed: ${e.message}` }); }
      }
      if (p === '/api/integrations' && req.method === 'GET')
        return json(res, 200, { integrations: integrationStatus(),
          note: 'MusicBrainz + YouTube oEmbed are live with no key. Spotify is a real connector that needs keys. MLC/CISAC have no public API — manual matching only. Nothing here is simulated.' });

      // ---- everything below needs a store + write guard ----
      const store = await loadStore();
      const user = userFromRequest(store, req);
      const ownerId = user?.id || null;
      const scope = scopedStore(store, ownerId);
      const workOf = (c) => (c.workId ? scope.works.get(c.workId) || null : null);
      const ownWork = (id) => { const w = scope.works.get(id); if (!w) throw new ValidationError('work not found'); return w; };
      const auth = verifyToken(req);
      if (!user && !auth.ok) return json(res, 401, { error: auth.error });

      if (p === '/api/works' && req.method === 'GET') {
        const rows = filterWorks(scope.listWorks(), { q: url.searchParams.get('q') || '',
          type: url.searchParams.get('type') || '', status: url.searchParams.get('status') || '',
          sort: url.searchParams.get('sort') || 'newest' });
        return json(res, 200, { summary: scope.summary(), works: rows.map(publicWork), workspace: user ? 'private catalogue' : 'shared demo workspace' });
      }
      if (p === '/api/works' && req.method === 'POST') {
        const w = store.createWork({ ...(await readBody(req)), ownerId }); await saveStore(store);
        return json(res, 201, publicWork(w));
      }
      if (p === '/api/claims' && req.method === 'GET') {
        const rows = filterClaims(scope.listClaims(), { q: url.searchParams.get('q') || '',
          kind: url.searchParams.get('kind') || '', status: url.searchParams.get('status') || '' });
        return json(res, 200, { claims: rows.map((c) => publicClaim(c, workOf(c))) });
      }
      if (p === '/api/claims' && req.method === 'POST') {
        const body = await readBody(req);
        if (body.workId) ownWork(body.workId);
        const c = store.createClaim({ ...body, ownerId }); await saveStore(store);
        return json(res, 201, publicClaim(c, workOf(c)));
      }
      if (p === '/api/payouts' && req.method === 'GET')
        return json(res, 200, { summary: scope.summary(), payouts: scope.listPayouts().map((x) => publicPayout(x)) });
      if (p === '/api/payouts' && req.method === 'POST') {
        const body = await readBody(req);
        if (body.workId) ownWork(body.workId);
        const x = store.createPayout({ ...body, ownerId }); await saveStore(store);
        return json(res, 201, publicPayout(x));
      }
      if (p === '/api/setlists' && req.method === 'GET')
        return json(res, 200, { setlists: scope.listSetlists() });
      if (p === '/api/setlists' && req.method === 'POST') {
        const l = store.createSetlist({ ...(await readBody(req)), ownerId }); await saveStore(store);
        return json(res, 201, l);
      }
      if (p === '/api/reports' && req.method === 'GET') return json(res, 200, scope.reports());
      if (p === '/api/summary' && req.method === 'GET') return json(res, 200, scope.summary());
      if (p === '/api/alerts' && req.method === 'GET') {
        const alerts = [];
        for (const x of scope.listPayouts()) { const a = payoutAging(x);
          if (a.state === 'overdue') alerts.push({ kind: 'payout-overdue', title: `Payout overdue ${a.daysOverdue}d`, detail: `${x.source} — ${x.currency} ${x.amount}`, href: '/payouts' });
          else if (a.state === 'due_soon') alerts.push({ kind: 'payout-due-soon', title: 'Payout due soon', detail: `${x.source} due ${x.dueDate}`, href: '/payouts' }); }
        for (const c of scope.listClaims()) { const r = claimRouting(c, workOf(c));
          if (c.status === 'open' && r.route !== 'evidence-pack-ready')
            alerts.push({ kind: 'claim-at-risk', title: `Claim needs action (${r.route})`, detail: `${c.kind} on ${c.platform}`, href: '/claims' }); }
        for (const w of scope.listWorks()) { const h = metadataHealth(w);
          if (h.score < 70 && w.status !== 'archived')
            alerts.push({ kind: 'metadata-health', title: `Metadata health ${h.score}/100`, detail: `${w.title} — fix ${h.missing.join(', ')}`, href: `/works/${w.id}` }); }
        return json(res, 200, { alerts });
      }
      if (p === '/api/export.csv' && req.method === 'GET') {
        const rows = filterWorks(scope.listWorks(), { q: url.searchParams.get('q') || '',
          type: url.searchParams.get('type') || '', status: url.searchParams.get('status') || '' });
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-works.csv"', 'cache-control': 'no-store' });
        return res.end(worksToCsv(rows));
      }
      if (p === '/api/works/template.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-catalog-template.csv"', 'cache-control': 'no-store' });
        return res.end(WORKS_CSV_TEMPLATE);
      }
      if (p === '/api/works/import' && req.method === 'POST') {
        const ct = String(req.headers['content-type'] || '');
        const csv = ct.includes('text/csv') || ct.includes('text/plain') ? await readRaw(req) : (await readBody(req)).csv;
        if (!String(csv || '').trim()) return json(res, 400, { error: 'send a CSV file or { "csv": "..." }' });
        const out = importWorks(store, csv, ownerId);
        await saveStore(store);
        return json(res, 201, out);
      }
      if (p === '/api/reports.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-reports.csv"', 'cache-control': 'no-store' });
        return res.end(reportsToCsv(scope));
      }
      if (p === '/api/claims.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-claims.csv"', 'cache-control': 'no-store' });
        return res.end(claimsToCsv(scope.listClaims(), scope.works));
      }
      if (p === '/api/payouts.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-payouts.csv"', 'cache-control': 'no-store' });
        return res.end(payoutsToCsv(scope.listPayouts()));
      }
      const im = p.match(/^\/api\/integrations\/([^/]+)\/sync$/);
      if (im && req.method === 'POST') {
        const providerId = decodeURIComponent(im[1]);
        let provider;
        try { provider = integrationById(providerId); }
        catch { return json(res, 400, { error: `unknown integration: ${providerId}` }); }
        const nowIso = new Date().toISOString();
        if (provider.status === 'manual') {
          return json(res, 200, { provider: provider.id, name: provider.name, kind: provider.kind,
            status: 'manual', live: false, syncedAt: nowIso,
            note: `${provider.name} has no public lookup API, so there is no live sync to run. Use your evidence pack and the ${provider.name} portal. Nothing was simulated.`,
            hint: provider.hint, worksWithIswc: scope.listWorks().filter((w) => isValidIswc(w.iswc)).length });
        }
        if (providerId === 'spotify' && !spotifyConfigured()) {
          return json(res, 503, { provider: 'spotify', name: 'Spotify', status: 'needs-key', live: false,
            error: 'Spotify needs keys: set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Vercel env vars. No data is simulated.' });
        }
        if (providerId === 'musicbrainz') {
          const targets = scope.listWorks().filter((w) => validIsrc(w.isrc)).slice(0, 8);
          const results = [];
          for (const w of targets) {
            try { const r = await lookupMusicBrainz({ isrc: w.isrc }, fetchImpl);
              results.push({ workId: w.id, title: w.title, isrc: w.isrc, found: !!r.recording, recording: r.recording }); }
            catch (e) { results.push({ workId: w.id, title: w.title, isrc: w.isrc, found: false, error: e.message }); }
          }
          return json(res, 200, { provider: 'musicbrainz', name: 'MusicBrainz', kind: 'metadata', status: 'live', live: true,
            syncedAt: nowIso, totalWorks: scope.listWorks().length, matchedWorks: results.filter((r) => r.found).length,
            unmatchedWorks: scope.listWorks().length - results.filter((r) => r.found).length,
            results, note: 'Live MusicBrainz ISRC lookup — real recording data, no key needed.' });
        }
        if (providerId === 'youtube') {
          const targets = scope.listClaims()
            .filter((c) => /^https?:\/\/(www\.)?(youtube\.com\/watch|youtu\.be\/)/.test(String(c.url || ''))).slice(0, 8);
          const results = [];
          for (const c of targets) {
            try { const r = await lookupYoutubeOembed(c.url, fetchImpl);
              results.push({ claimId: c.id, url: c.url, found: !!r.title, title: r.title, author: r.author }); }
            catch (e) { results.push({ claimId: c.id, url: c.url, found: false, error: e.message }); }
          }
          return json(res, 200, { provider: 'youtube', name: 'YouTube', kind: 'video', status: 'live', live: true,
            syncedAt: nowIso, totalWorks: scope.listWorks().length, matchedWorks: results.filter((r) => r.found).length,
            results, note: results.length
              ? 'Live YouTube oEmbed check of the YouTube URLs on your claims — real titles, no key needed.'
              : 'No YouTube URLs on your claims yet — add a claim with a youtube.com / youtu.be URL to check it live.' });
        }
        if (providerId === 'spotify') {
          const targets = scope.listWorks().filter((w) => validIsrc(w.isrc)).slice(0, 8);
          const results = [];
          for (const w of targets) {
            try { const r = await spotifySearchByIsrc(w.isrc, fetchImpl);
              results.push({ workId: w.id, title: w.title, isrc: w.isrc, found: !!r.track, track: r.track }); }
            catch (e) { results.push({ workId: w.id, title: w.title, isrc: w.isrc, found: false, error: e.message }); }
          }
          return json(res, 200, { provider: 'spotify', name: 'Spotify', kind: 'streaming', status: 'live', live: true,
            syncedAt: nowIso, totalWorks: scope.listWorks().length, matchedWorks: results.filter((r) => r.found).length,
            results, note: 'Live Spotify ISRC search (client-credentials).' });
        }
        return json(res, 400, { error: `unknown integration: ${providerId}` });
      }
      if (p === '/api/demo/seed' && req.method === 'POST') {
        const out = seedSample(store, Date.now(), ownerId); await saveStore(store); return json(res, 201, out);
      }
      const wm = p.match(/^\/api\/works\/([^/]+)(\/evidence-pack)?$/);
      if (wm) {
        const id = decodeURIComponent(wm[1]);
        if (req.method === 'GET' && wm[2]) {
          const w = ownWork(id);
          const pack = store.evidencePack(id);
          void w;
          if (url.searchParams.get('download') === '1') {
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8',
              'content-disposition': 'attachment; filename="rightsrail-evidence-pack.json"', 'cache-control': 'no-store' });
            return res.end(JSON.stringify(pack, null, 2));
          }
          return json(res, 200, pack);
        }
        if (req.method === 'GET') {
          const w = ownWork(id);
          return json(res, 200, { ...publicWork(w),
            claims: scope.listClaims().filter((c) => c.workId === id).map((c) => publicClaim(c, w)),
            payouts: scope.listPayouts().filter((x) => x.workId === id).map((x) => publicPayout(x)) });
        }
        if (req.method === 'PUT' || req.method === 'PATCH') {
          ownWork(id);
          const w = store.updateWork(id, await readBody(req)); await saveStore(store); return json(res, 200, publicWork(w));
        }
        if (req.method === 'DELETE') { ownWork(id); const out = store.deleteWork(id); await saveStore(store); return json(res, 200, out); }
      }
      const cm = p.match(/^\/api\/claims\/([^/]+)$/);
      if (cm) {
        const id = decodeURIComponent(cm[1]);
        const c = scope.claims.get(id);
        if (!c) return json(res, 400, { error: 'claim not found' });
        if (req.method === 'GET') return json(res, 200, publicClaim(c, workOf(c)));
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const updated = store.updateClaim(id, await readBody(req)); await saveStore(store);
          return json(res, 200, publicClaim(updated, workOf(updated)));
        }
      }
      const pm = p.match(/^\/api\/payouts\/([^/]+)\/received$/);
      if (pm && req.method === 'POST') {
        const id = decodeURIComponent(pm[1]);
        if (!scope.payouts.get(id)) return json(res, 400, { error: 'payout not found' });
        const x = store.markPayoutReceived(id, await readBody(req)); await saveStore(store);
        return json(res, 200, publicPayout(x));
      }
      if (req.method === 'GET' && !p.startsWith('/api/'))
        return servePage(res, { file: 'not-found.html', script: null, active: 'dashboard',
          title: 'Page not found', description: 'That RightsRail module does not exist.',
          breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Not found' }] }, 404);
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      return json(res, e instanceof ValidationError ? 400 : 500, { error: e.message });
    }
  });
}

const server = createApp();
export default server;

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 8791);
  server.listen(port, process.env.HOST || '127.0.0.1', () =>
    console.log(`RightsRail v${VERSION} → http://127.0.0.1:${port}  (Prove it. Claim it. Get paid.)`));
}
