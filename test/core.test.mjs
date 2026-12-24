import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, ValidationError, validateSplits, metadataHealth, claimRouting,
  payoutAging, isValidIsrc, isValidIswc, filterWorks, worksToCsv, seedSample } from '../src/core.mjs';

const fullWork = (store) => store.createWork({ title: 'Midnight Signal', type: 'music', status: 'registered',
  isrc: 'USRC17607839', iswc: 'T0345246801', creators: [{ name: 'Aria Vale', role: 'writer' }],
  splits: [{ name: 'Aria Vale', percent: 60 }, { name: 'Jonas Kade', percent: 40 }],
  rightsHolder: 'Vale Records', territory: 'Worldwide', releaseDate: '2026-01-01' });

test('splits: exactly 100 valid, decimals allowed', () => {
  assert.equal(validateSplits([{ name: 'A', percent: 33.33 }, { name: 'B', percent: 33.33 }, { name: 'C', percent: 33.34 }]).valid, true);
  assert.equal(validateSplits([{ name: 'A', percent: 100 }]).total, 100);
});
test('splits: under/over 100 rejected with total in message', () => {
  const under = validateSplits([{ name: 'A', percent: 97 }]);
  assert.equal(under.valid, false); assert.match(under.errors.join(' '), /97%/);
  assert.equal(validateSplits([{ name: 'A', percent: 60 }, { name: 'B', percent: 50 }]).valid, false);
});
test('splits: duplicates, zero, >100, empty rejected', () => {
  assert.equal(validateSplits([{ name: 'A', percent: 50 }, { name: 'a', percent: 50 }]).valid, false);
  assert.equal(validateSplits([{ name: 'A', percent: 0 }, { name: 'B', percent: 100 }]).valid, false);
  assert.equal(validateSplits([{ name: 'A', percent: 101 }]).valid, false);
  assert.equal(validateSplits([]).valid, false);
});
test('createWork refuses invalid splits', () => {
  const s = new Store();
  assert.throws(() => s.createWork({ title: 'X', splits: [{ name: 'A', percent: 90 }] }), ValidationError);
});
test('ISRC/ISWC format validation', () => {
  assert.equal(isValidIsrc('US-RC1-76-07839'), true);
  assert.equal(isValidIsrc('USRC1760783'), false);
  assert.equal(isValidIswc('T-034.524.680-1'), true);
  assert.equal(isValidIswc('T034524680'), false);
  const s = new Store();
  assert.throws(() => s.createWork({ title: 'X', isrc: 'NOPE' }), /ISRC/);
});
test('health: complete work scores 100 claim-ready', () => {
  const h = metadataHealth(fullWork(new Store()));
  assert.equal(h.score, 100); assert.equal(h.grade, 'claim-ready'); assert.deepEqual(h.missing, []);
});
test('health: bare draft scores low with named gaps', () => {
  const s = new Store();
  const w = s.createWork({ title: 'Paper Moons', type: 'film', splits: [{ name: 'Mina', percent: 100 }] });
  const h = metadataHealth(w);
  assert.ok(h.score < 45, `score ${h.score}`);
  assert.ok(h.missing.includes('isrc') && h.missing.includes('creators') && h.missing.includes('release'));
  assert.ok(h.checks.every((c) => c.ok || c.hint));
});
test('claim routing: ready / metadata / evidence / ai-clone / unlinked', () => {
  const s = new Store(); const w = fullWork(s);
  const ready = { kind: 'usage', url: 'https://x.example/1', evidence: ['shot'], amountClaimed: 500 };
  assert.equal(claimRouting(ready, w).route, 'evidence-pack-ready');
  assert.equal(claimRouting({ ...ready, evidence: [] }, w).route, 'needs-evidence');
  assert.equal(claimRouting({ ...ready, kind: 'ai-clone', amountClaimed: 20000 }, w).route, 'manual-review');
  assert.equal(claimRouting({ ...ready, kind: 'ai-clone', amountClaimed: 20000 }, w).priority, 'urgent');
  assert.equal(claimRouting(ready, null).route, 'needs-work-link');
  const weak = s.createWork({ title: 'Weak', splits: [{ name: 'A', percent: 100 }] });
  assert.equal(claimRouting(ready, weak).route, 'fix-metadata-first');
  assert.match(claimRouting(ready, w).note, /does not file takedowns/);
});
test('payout aging buckets', () => {
  const now = new Date('2026-12-24T00:00:00Z').getTime();
  assert.equal(payoutAging({ status: 'expected', dueDate: '2026-12-10' }, now).bucket, '1-30');
  assert.equal(payoutAging({ status: 'expected', dueDate: '2026-11-10' }, now).bucket, '31-60');
  assert.equal(payoutAging({ status: 'expected', dueDate: '2026-09-01' }, now).bucket, '60+');
  assert.equal(payoutAging({ status: 'expected', dueDate: '2026-12-28' }, now).state, 'due_soon');
  assert.equal(payoutAging({ status: 'expected', dueDate: '2027-02-01' }, now).state, 'expected');
  const paid = payoutAging({ status: 'received', dueDate: '2026-12-01', paidDate: '2026-12-06' }, now);
  assert.equal(paid.state, 'received'); assert.equal(paid.daysLate, 5);
});
test('store CRUD + evidence pack + reports', () => {
  const s = new Store(); const w = fullWork(s);
  const c = s.createClaim({ workId: w.id, kind: 'piracy', platform: 'Site', url: 'https://x.example', evidence: 'shot\nlog' });
  assert.equal(c.evidence.length, 2);
  s.updateClaim(c.id, { status: 'submitted' });
  assert.equal(s.getClaim(c.id).status, 'submitted');
  const p = s.createPayout({ workId: w.id, source: 'Streaming', amount: 100, dueDate: '2020-01-01' });
  assert.equal(s.summary().overdueCount, 1);
  s.markPayoutReceived(p.id, { paidDate: '2020-01-03' });
  assert.equal(s.summary().receivedTotal, 100);
  const pack = s.evidencePack(w.id);
  assert.equal(pack.work.title, 'Midnight Signal');
  assert.match(pack.disclaimer, /Not legal advice/);
  assert.ok(s.reports().healthBands['claim-ready'] >= 1);
  s.deleteWork(w.id);
  assert.throws(() => s.getWork(w.id), /not found/);
});
test('filter + CSV escaping', () => {
  const s = new Store(); fullWork(s);
  s.createWork({ title: 'Comma, "Quoted" Song', type: 'video', splits: [{ name: 'A', percent: 100 }] });
  assert.equal(filterWorks(s.listWorks(), { q: 'aria' }).length, 1);
  assert.equal(filterWorks(s.listWorks(), { type: 'video' }).length, 1);
  const csv = worksToCsv(s.listWorks());
  assert.match(csv, /"Comma, ""Quoted"" Song"/);
  assert.match(csv.split('\n')[0], /health_score/);
});
test('setlist requires songs; seed creates sample catalogue', () => {
  const s = new Store();
  assert.throws(() => s.createSetlist({ eventName: 'Gig', songs: '' }), /at least one song/);
  const out = seedSample(s);
  assert.equal(out.works.length, 4);
  assert.ok(s.summary().works >= 4 && s.listClaims().length === 3 && s.listSetlists().length === 2);
  assert.ok(s.summary().overdueCount >= 1);
});
