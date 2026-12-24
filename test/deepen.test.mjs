import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, parseWorksCsv, importWorks, claimsToCsv, payoutsToCsv, reportsToCsv,
  listIntegrations, integrationSync, healthFixes, metadataHealth, WORKS_CSV_TEMPLATE } from '../src/core.mjs';
import { authStatus, verifyToken } from '../src/auth.mjs';
import { createApp, PAGES } from '../src/server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('CSV import: valid rows import, bad splits row skipped with row number', () => {
  const s = new Store();
  const csv = 'title,type,isrc,iswc,creators,splits,rights_holder,territory,release_date\n'
    + 'Good Song,music,USRC17607839,T0345246801,"Aria Vale (writer); Jonas Kade (producer)","Aria Vale 60%; Jonas Kade 40%",Vale Records,Worldwide,2026-01-01\n'
    + '"Comma, Song",music,,,,"A 50%; B 40%",,Worldwide,\n'
    + 'Bad Splits,music,USRC17607840,,,,"A 80%",,Worldwide,\n';
  const out = importWorks(s, csv);
  assert.equal(out.created, 1);
  assert.equal(out.skipped, 2);
  assert.ok(out.errors.some((e) => e.row === 3 && /100%/.test(e.message)));
  assert.equal(s.listWorks()[0].title, 'Good Song');
  assert.equal(metadataHealth(s.listWorks()[0]).score, 100);
});

test('CSV import: template parses, quoted fields survive, empty CSV errors', () => {
  const { works, errors } = parseWorksCsv(WORKS_CSV_TEMPLATE);
  assert.equal(errors.length, 0);
  assert.equal(works[0].title, 'Midnight Signal');
  assert.deepEqual(parseWorksCsv('').errors[0].message, 'CSV is empty');
  assert.match(parseWorksCsv('name\nx\n').errors[0].message, /title column/);
});

test('reports/claims/payouts CSV export', () => {
  const s = new Store();
  const w = s.createWork({ title: 'Midnight Signal', type: 'music', isrc: 'USRC17607839',
    iswc: 'T0345246801', creators: [{ name: 'Aria Vale', role: 'writer' }],
    splits: [{ name: 'Aria Vale', percent: 100 }], rightsHolder: 'Vale Records', releaseDate: '2026-01-01' });
  const c = s.createClaim({ workId: w.id, kind: 'usage', platform: 'Site', url: 'https://x.example', evidence: ['shot'] });
  s.createPayout({ workId: w.id, source: 'Streaming', amount: 100, dueDate: '2020-01-01' });
  assert.match(claimsToCsv(s.listClaims(), s.works), /evidence-pack-ready/);
  assert.match(payoutsToCsv(s.listPayouts()), /overdue/);
  assert.match(reportsToCsv(s), /# Summary/);
  assert.match(reportsToCsv(s), /claim_ready_works,1/);
  assert.ok(c);
});

test('health fixes: ordered fixes for a bare draft, none for a complete work', () => {
  const s = new Store();
  const bare = s.createWork({ title: 'Bare', splits: [{ name: 'A', percent: 100 }] });
  const fixes = healthFixes(bare);
  assert.ok(fixes.length >= 4);
  assert.ok(fixes.every((f) => f.fix && f.points > 0));
  const full = s.createWork({ title: 'Full', type: 'music', isrc: 'USRC17607839', iswc: 'T0345246801',
    creators: [{ name: 'A', role: 'writer' }], splits: [{ name: 'A', percent: 100 }],
    rightsHolder: 'H', territory: 'Worldwide', releaseDate: '2026-01-01' });
  assert.deepEqual(healthFixes(full), []);
});

test('mock integrations: all four providers, deterministic match, unknown rejected', () => {
  const s = new Store();
  s.createWork({ title: 'With ISRC', isrc: 'USRC17607839', splits: [{ name: 'A', percent: 100 }] });
  s.createWork({ title: 'No codes', splits: [{ name: 'A', percent: 100 }] });
  assert.equal(listIntegrations(s).length, 4);
  assert.ok(listIntegrations(s).every((p) => p.mock === true));
  for (const id of ['spotify', 'youtube', 'mlc', 'cisac']) {
    const r = integrationSync(s, id);
    assert.equal(r.mock, true);
    assert.match(r.note, /Mock integration/);
    assert.equal(r.totalWorks, 2);
  }
  const mlc = integrationSync(s, 'mlc');
  assert.equal(mlc.matchedWorks, 0); // MLC needs a valid ISWC
  assert.equal(integrationSync(s, 'spotify').matchedWorks, 1);
  assert.throws(() => integrationSync(s, 'nope'), /unknown integration/);
});

test('auth stub: demo mode open, token guard accepts header and Bearer, rejects others', () => {
  delete process.env.RIGHTSRAIL_TOKEN;
  assert.equal(authStatus().mode, 'demo');
  assert.equal(verifyToken({ headers: {} }).ok, true);
  process.env.RIGHTSRAIL_TOKEN = 'secret-token';
  try {
    assert.equal(authStatus().mode, 'token-guarded');
    assert.equal(verifyToken({ headers: { 'x-rightsrail-token': 'secret-token' } }).ok, true);
    assert.equal(verifyToken({ headers: { authorization: 'Bearer secret-token' } }).ok, true);
    assert.equal(verifyToken({ headers: { 'x-rightsrail-token': 'wrong' } }).ok, false);
  } finally { delete process.env.RIGHTSRAIL_TOKEN; }
});

let server, base;
before(async () => {
  server = createApp({ dataFile: null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('HTTP: integrations page, CSV import, reports/claims/payouts CSV, auth status', async () => {
  assert.ok(PAGES['/integrations']);
  const page = await fetch(base + '/integrations');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Mock matching/);

  const auth = await (await fetch(base + '/api/auth/status')).json();
  assert.equal(auth.mode, 'demo');
  assert.equal(auth.stub, true);

  const csv = 'title,type,isrc,creators,splits,rights_holder,territory,release_date\n'
    + 'HTTP Import,music,USRC17607839,"Aria Vale (writer)","Aria Vale 100%",Vale Records,Worldwide,2026-01-01\n'
    + 'Bad Row,music,,"A 50%","A 80%",,,,\n';
  const imp = await fetch(base + '/api/works/import', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csv }) });
  assert.equal(imp.status, 201);
  const impJson = await imp.json();
  assert.equal(impJson.created, 1);
  assert.equal(impJson.skipped, 1);

  const tmpl = await fetch(base + '/api/works/template.csv');
  assert.match(tmpl.headers.get('content-type'), /text\/csv/);
  assert.match(await tmpl.text(), /title,type,status/);

  for (const p of ['/api/reports.csv', '/api/claims.csv', '/api/payouts.csv']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /text\/csv/, p);
    assert.ok((await r.text()).length > 10, p);
  }
  const sync = await fetch(base + '/api/integrations/spotify/sync', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(sync.status, 200);
  const syncJson = await sync.json();
  assert.equal(syncJson.mock, true);
  assert.equal(syncJson.matchedWorks, 1);
  const badSync = await fetch(base + '/api/integrations/nope/sync', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(badSync.status, 400);
});

test('tour + import UI shipped: shared.js tour, works import card, reports export links', () => {
  assert.match(read('public/js/shared.js'), /TOUR_STEPS/);
  assert.match(read('public/js/shared.js'), /startTour/);
  assert.match(read('public/styles.css'), /\.tour-pop/);
  assert.match(read('public/pages/works.html'), /Import catalogue \(CSV\)/);
  assert.match(read('public/pages/works.html'), /csvFile/);
  assert.match(read('public/pages/reports.html'), /reports\.csv/);
  assert.match(read('public/pages/integrations.html'), /Mock only/);
  assert.match(read('public/js/integrations.js'), /mock sync/);
  assert.match(read('src/auth.mjs'), /verifyToken/);
});
