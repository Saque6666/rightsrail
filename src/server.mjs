// RightsRail server — zero deps, binds localhost by default.
// Multi-page application: each module is its own clean-URL route, its own
// view file (public/pages/*.html) and its own script (public/js/*.js),
// composed server-side into the shared layout (src/layout.mjs).
// Operator API: set RIGHTSRAIL_TOKEN to require header `x-rightsrail-token`.
// Honest limits: demo/ephemeral storage (Vercel /tmp), no real auth/DB,
// no legal advice, claims are evidence packs not takedown filing.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { Store, ValidationError, publicWork, publicClaim, publicPayout,
  filterWorks, filterClaims, worksToCsv, claimsToCsv, payoutsToCsv, reportsToCsv,
  WORKS_CSV_TEMPLATE, importWorks, listIntegrations, integrationSync,
  seedSample, metadataHealth, claimRouting, payoutAging } from './core.mjs';
import { authStatus, verifyToken, issueDemoApiKey } from './auth.mjs';
import { renderAppPage, renderSitePage, VERSION } from './layout.mjs';

export { VERSION };
const here = dirname(fileURLToPath(import.meta.url));
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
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

const crumb = (...labels) => labels.map((label, i) => i === 0 && label !== 'Dashboard'
  ? { label, href: '/' + label.toLowerCase().replace(/ /g, '-') } : { label });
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
    title: 'Integrations', description: 'Mock Spotify, YouTube, MLC and CISAC matching — simulated, no live accounts.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Integrations' }] },
  '/settings': { file: 'settings.html', script: 'settings.js', active: 'settings',
    title: 'Settings', description: 'Install RightsRail, preferences and honest storage notes.',
    breadcrumb: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Settings' }] },
  '/profile': { file: 'profile.html', script: 'profile.js', active: 'profile',
    title: 'Profile', description: 'Your local RightsRail creator profile. No account sign-in yet — stored on this device.',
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

export function createApp({ dataFile = process.env.RIGHTSRAIL_DATA || (process.env.VERCEL ? '/tmp/rightsrail-data.json' : join(here, '..', 'data', 'rightsrail.json')) } = {}) {
  let store = new Store();
  if (dataFile && existsSync(dataFile)) { try { store = Store.fromJSON(JSON.parse(readFileSync(dataFile, 'utf8'))); } catch { /* start fresh */ } }
  const save = () => { if (dataFile) try { mkdirSync(dirname(dataFile), { recursive: true }); writeFileSync(dataFile, JSON.stringify(store.toJSON(), null, 2)); } catch {} };
  const workOf = (c) => (c.workId ? store.works.get(c.workId) || null : null);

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
      if (p === '/api/health') return json(res, 200, { ok: true, service: 'rightsrail', version: VERSION,
        tagline: 'Prove it. Claim it. Get paid.',
        features: ['works-registry', 'ownership-splits-100', 'metadata-health', 'claims-evidence-packs',
          'ai-clone-claims', 'live-setlists', 'payout-aging', 'evidence-pack-export', 'csv-export',
          'csv-import', 'reports-csv-export', 'mock-integrations', 'onboarding-tour', 'auth-stub'],
        pwa: true, architecture: 'multi-page',
        limits: ['demo/ephemeral storage', 'no real auth/DB', 'no legal advice', 'claims are evidence packs, not takedown filing'],
        routes: [...Object.keys(PAGES), '/works/:id'] });
      if (p === '/api/auth/status') return json(res, 200, authStatus());
      if (p === '/api/auth/demo-key' && req.method === 'POST') return json(res, 200, issueDemoApiKey());

      const auth = verifyToken(req);
      if (!auth.ok) return json(res, 401, { error: auth.error });

      if (p === '/api/works' && req.method === 'GET') {
        const rows = filterWorks(store.listWorks(), { q: url.searchParams.get('q') || '',
          type: url.searchParams.get('type') || '', status: url.searchParams.get('status') || '',
          sort: url.searchParams.get('sort') || 'newest' });
        return json(res, 200, { summary: store.summary(), works: rows.map(publicWork) });
      }
      if (p === '/api/works' && req.method === 'POST') {
        const w = store.createWork(await readBody(req)); save();
        return json(res, 201, publicWork(w));
      }
      if (p === '/api/claims' && req.method === 'GET') {
        const rows = filterClaims(store.listClaims(), { q: url.searchParams.get('q') || '',
          kind: url.searchParams.get('kind') || '', status: url.searchParams.get('status') || '' });
        return json(res, 200, { claims: rows.map((c) => publicClaim(c, workOf(c))) });
      }
      if (p === '/api/claims' && req.method === 'POST') {
        const c = store.createClaim(await readBody(req)); save();
        return json(res, 201, publicClaim(c, workOf(c)));
      }
      if (p === '/api/payouts' && req.method === 'GET')
        return json(res, 200, { summary: store.summary(), payouts: store.listPayouts().map((x) => publicPayout(x)) });
      if (p === '/api/payouts' && req.method === 'POST') {
        const x = store.createPayout(await readBody(req)); save();
        return json(res, 201, publicPayout(x));
      }
      if (p === '/api/setlists' && req.method === 'GET')
        return json(res, 200, { setlists: store.listSetlists() });
      if (p === '/api/setlists' && req.method === 'POST') {
        const l = store.createSetlist(await readBody(req)); save();
        return json(res, 201, l);
      }
      if (p === '/api/reports' && req.method === 'GET') return json(res, 200, store.reports());
      if (p === '/api/summary' && req.method === 'GET') return json(res, 200, store.summary());
      if (p === '/api/alerts' && req.method === 'GET') {
        const alerts = [];
        for (const x of store.listPayouts()) { const a = payoutAging(x);
          if (a.state === 'overdue') alerts.push({ kind: 'payout-overdue', title: `Payout overdue ${a.daysOverdue}d`, detail: `${x.source} — ${x.currency} ${x.amount}`, href: '/payouts' });
          else if (a.state === 'due_soon') alerts.push({ kind: 'payout-due-soon', title: 'Payout due soon', detail: `${x.source} due ${x.dueDate}`, href: '/payouts' }); }
        for (const c of store.listClaims()) { const r = claimRouting(c, workOf(c));
          if (c.status === 'open' && r.route !== 'evidence-pack-ready')
            alerts.push({ kind: 'claim-at-risk', title: `Claim needs action (${r.route})`, detail: `${c.kind} on ${c.platform}`, href: '/claims' }); }
        for (const w of store.listWorks()) { const h = metadataHealth(w);
          if (h.score < 70 && w.status !== 'archived')
            alerts.push({ kind: 'metadata-health', title: `Metadata health ${h.score}/100`, detail: `${w.title} — fix ${h.missing.join(', ')}`, href: `/works/${w.id}` }); }
        return json(res, 200, { alerts });
      }
      if (p === '/api/export.csv' && req.method === 'GET') {
        const rows = filterWorks(store.listWorks(), { q: url.searchParams.get('q') || '',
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
        const out = importWorks(store, csv); save();
        return json(res, 201, out);
      }
      if (p === '/api/reports.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-reports.csv"', 'cache-control': 'no-store' });
        return res.end(reportsToCsv(store));
      }
      if (p === '/api/claims.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-claims.csv"', 'cache-control': 'no-store' });
        return res.end(claimsToCsv(store.listClaims(), store.works));
      }
      if (p === '/api/payouts.csv' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="rightsrail-payouts.csv"', 'cache-control': 'no-store' });
        return res.end(payoutsToCsv(store.listPayouts()));
      }
      if (p === '/api/integrations' && req.method === 'GET')
        return json(res, 200, { mock: true, integrations: listIntegrations(store),
          note: 'Mock integrations — simulated matching only. No live accounts, no data leaves RightsRail.' });
      const im = p.match(/^\/api\/integrations\/([^/]+)\/sync$/);
      if (im && req.method === 'POST') {
        const out = integrationSync(store, decodeURIComponent(im[1])); save();
        return json(res, 200, out);
      }
      if (p === '/api/demo/seed' && req.method === 'POST') {
        const out = seedSample(store); save(); return json(res, 201, out);
      }
      const wm = p.match(/^\/api\/works\/([^/]+)(\/evidence-pack)?$/);
      if (wm) {
        const id = decodeURIComponent(wm[1]);
        if (req.method === 'GET' && wm[2]) {
          const pack = store.evidencePack(id);
          if (url.searchParams.get('download') === '1') {
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8',
              'content-disposition': 'attachment; filename="rightsrail-evidence-pack.json"', 'cache-control': 'no-store' });
            return res.end(JSON.stringify(pack, null, 2));
          }
          return json(res, 200, pack);
        }
        if (req.method === 'GET') {
          const w = store.getWork(id);
          return json(res, 200, { ...publicWork(w),
            claims: store.listClaims().filter((c) => c.workId === id).map((c) => publicClaim(c, w)),
            payouts: store.listPayouts().filter((x) => x.workId === id).map((x) => publicPayout(x)) });
        }
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const w = store.updateWork(id, await readBody(req)); save(); return json(res, 200, publicWork(w));
        }
        if (req.method === 'DELETE') { const out = store.deleteWork(id); save(); return json(res, 200, out); }
      }
      const cm = p.match(/^\/api\/claims\/([^/]+)$/);
      if (cm) {
        const id = decodeURIComponent(cm[1]);
        if (req.method === 'GET') { const c = store.getClaim(id); return json(res, 200, publicClaim(c, workOf(c))); }
        if (req.method === 'PUT' || req.method === 'PATCH') {
          const c = store.updateClaim(id, await readBody(req)); save(); return json(res, 200, publicClaim(c, workOf(c)));
        }
      }
      const pm = p.match(/^\/api\/payouts\/([^/]+)\/received$/);
      if (pm && req.method === 'POST') {
        const x = store.markPayoutReceived(decodeURIComponent(pm[1]), await readBody(req)); save();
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
