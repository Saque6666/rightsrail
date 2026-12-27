import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, parseWorksCsv, importWorks, claimsToCsv, payoutsToCsv, reportsToCsv,
  healthFixes, metadataHealth, WORKS_CSV_TEMPLATE } from '../src/core.mjs';
import { authStatus, verifyToken } from '../src/auth.mjs';
import { integrationStatus, parseMusicBrainzRecording, parseYoutubeOembed, spotifyConfigured } from '../src/lookup.mjs';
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

test('real integrations: live / needs-key / manual statuses, nothing simulated', () => {
  const byId = Object.fromEntries(integrationStatus().map((p) => [p.id, p]));
  assert.equal(Object.keys(byId).length, 5);
  assert.equal(byId.musicbrainz.status, 'live');
  assert.equal(byId.youtube.status, 'live');
  assert.equal(byId.spotify.status, spotifyConfigured() ? 'live' : 'needs-key');
  assert.equal(byId.mlc.status, 'manual');
  assert.equal(byId.cisac.status, 'manual');
  assert.ok(integrationStatus().every((p) => p.mock !== true));
  assert.ok(integrationStatus().every((p) => p.description && p.hint));
  // Parsers: real MusicBrainz + YouTube payloads shape correctly.
  const mb = parseMusicBrainzRecording({ count: 1, recordings: [{ id: 'mb-1', title: 'Midnight Signal',
    'artist-credit': [{ name: 'Aria Vale' }], length: 210000, score: 100,
    isrcs: ['USRC17607839'], releases: [{ title: 'Midnight', date: '2026-01-01', country: 'US', status: 'Official' }] }] });
  assert.equal(mb.title, 'Midnight Signal'); assert.equal(mb.artist, 'Aria Vale');
  assert.deepEqual(mb.isrcs, ['USRC17607839']); assert.equal(mb.releases[0].title, 'Midnight');
  assert.equal(parseMusicBrainzRecording({ recordings: [] }), null);
  const yt = parseYoutubeOembed({ title: 'Clip', author_name: 'Vale', author_url: 'https://youtube.com/@vale',
    thumbnail_url: 'https://i.ytimg.com/vi/x/hq.jpg', width: 480, height: 270 });
  assert.equal(yt.title, 'Clip'); assert.equal(yt.author, 'Vale');
  assert.equal(parseYoutubeOembed({}), null);
});

test('real auth: accounts exist, token guard accepts header and Bearer, rejects others', () => {
  delete process.env.RIGHTSRAIL_TOKEN;
  assert.equal(authStatus().mode, 'accounts');
  assert.equal(authStatus().stub, false);
  assert.equal(authStatus().accounts, true);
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
  assert.match(await page.text(), /Nothing here is simulated/);

  const auth = await (await fetch(base + '/api/auth/status')).json();
  assert.equal(auth.mode, 'accounts');
  assert.equal(auth.stub, false);
  assert.equal(auth.accounts, true);
  assert.ok(auth.storage && auth.storage.backend);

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
  // MLC has no public API: sync is an honest manual answer, never a fake match.
  const mlc = await fetch(base + '/api/integrations/mlc/sync', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(mlc.status, 200);
  const mlcJson = await mlc.json();
  assert.equal(mlcJson.status, 'manual');
  assert.match(mlcJson.note, /no public lookup API/);
  // Spotify without keys: honest needs-key, never simulated data.
  const spot = await fetch(base + '/api/integrations/spotify/sync', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(spot.status, 503);
  assert.equal((await spot.json()).status, 'needs-key');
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
  assert.match(read('public/pages/integrations.html'), /Nothing here is simulated/);
  assert.match(read('public/js/integrations.js'), /live sync/);
  assert.match(read('src/auth.mjs'), /verifyToken/);
});
