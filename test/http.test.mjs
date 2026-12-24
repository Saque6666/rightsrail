import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, PAGES } from '../src/server.mjs';

let server, base;
before(async () => {
  server = createApp({ dataFile: null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, text: await r.text(), type: r.headers.get('content-type') }; };
const send = async (method, p, body) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

test('health endpoint', async () => {
  const r = await fetch(base + '/api/health'); const j = await r.json();
  assert.equal(j.ok, true); assert.equal(j.service, 'rightsrail');
  assert.ok(j.routes.includes('/works') && j.routes.includes('/install'));
  assert.ok(j.limits.join(' ').includes('no legal advice'));
});
test('every page route serves branded HTML with SAQUE copyright', async () => {
  for (const route of Object.keys(PAGES)) {
    const { status, text } = await get(route);
    assert.equal(status, 200, route);
    assert.match(text, /RightsRail/, route);
    assert.match(text, /© 2026 RightsRail · SAQUE/, route);
    assert.match(text, /manifest\.webmanifest/, route);
  }
});
test('works CRUD over HTTP with split validation', async () => {
  const bad = await send('POST', '/api/works', { title: 'Bad', splits: [{ name: 'A', percent: 80 }] });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /100%/);
  const ok = await send('POST', '/api/works', { title: 'HTTP Song', type: 'music', isrc: 'USRC17607839',
    creators: [{ name: 'Aria Vale', role: 'writer' }], splits: [{ name: 'Aria Vale', percent: 100 }],
    rightsHolder: 'Vale Records', releaseDate: '2026-06-01' });
  assert.equal(ok.status, 201); assert.ok(ok.json.health.score >= 70);
  const id = ok.json.id;
  const detail = await get('/works/' + id);
  assert.equal(detail.status, 200); assert.match(detail.text, /work-detail\.js/);
  const upd = await send('PUT', '/api/works/' + id, { ...ok.json, status: 'registered' });
  assert.equal(upd.json.status, 'registered');
  const pack = await (await fetch(`${base}/api/works/${id}/evidence-pack`)).json();
  assert.equal(pack.work.title, 'HTTP Song');
  const del = await send('DELETE', '/api/works/' + id);
  assert.equal(del.status, 200);
});
test('claims, payouts, setlists, reports, csv, seed', async () => {
  const seed = await send('POST', '/api/demo/seed');
  assert.equal(seed.status, 201);
  const claims = await (await fetch(base + '/api/claims?kind=ai-clone')).json();
  assert.equal(claims.claims.length, 1);
  assert.equal(claims.claims[0].routing.route, 'manual-review');
  const payouts = await (await fetch(base + '/api/payouts')).json();
  assert.ok(payouts.payouts.some((p) => p.aging.state === 'overdue'));
  const open = payouts.payouts.find((p) => p.aging.state === 'overdue');
  const paid = await send('POST', `/api/payouts/${open.id}/received`, {});
  assert.equal(paid.json.aging.state, 'received');
  const setlists = await (await fetch(base + '/api/setlists')).json();
  assert.equal(setlists.setlists.length, 2);
  const reports = await (await fetch(base + '/api/reports')).json();
  assert.ok(reports.summary.works >= 4 && reports.payoutAging);
  const csv = await get('/api/export.csv');
  assert.match(csv.type, /text\/csv/); assert.match(csv.text, /Midnight Signal/);
  const alerts = await (await fetch(base + '/api/alerts')).json();
  assert.ok(Array.isArray(alerts.alerts));
});
test('404 page and API 404', async () => {
  const page = await get('/no-such-module');
  assert.equal(page.status, 404); assert.match(page.text, /404/);
  const api = await fetch(base + '/api/nope');
  assert.equal(api.status, 404);
});
test('static PWA assets served', async () => {
  for (const p of ['/styles.css', '/sw.js', '/manifest.webmanifest', '/logo.svg', '/favicon.svg',
    '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png',
    '/js/shared.js', '/js/install-core.js', '/screenshots/dashboard-phone.png']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
  }
});
