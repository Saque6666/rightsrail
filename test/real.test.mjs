import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';
import { MemoryAdapter, BlobAdapter } from '../src/persist.mjs';
import { lookupMusicBrainz, spotifySearchByIsrc } from '../src/lookup.mjs';
import { registerUser, loginUser, userFromRequest } from '../src/auth.mjs';
import { Store } from '../src/core.mjs';

// ---- unit: real accounts in the Store ----
test('accounts: register, login, wrong password rejected, sessions resolve', () => {
  const s = new Store();
  const { user, session } = registerUser(s, { email: 'Aria@Example.com', password: 'correct-horse-1', name: 'Aria Vale' });
  assert.equal(user.email, 'aria@example.com'); // lowercased
  assert.ok(!String(user.passwordHash).includes('correct-horse-1')); // never stored plain
  assert.match(user.passwordHash, /^scrypt\$/);
  assert.ok(session.token.length >= 32);
  assert.throws(() => registerUser(s, { email: 'aria@example.com', password: 'another-pass-1', name: 'Dup' }), /already exists/);
  assert.throws(() => registerUser(s, { email: 'new@example.com', password: 'short', name: 'X' }), /at least 8/);
  assert.throws(() => loginUser(s, { email: 'aria@example.com', password: 'wrong-pass-1' }), /invalid email or password/);
  const again = loginUser(s, { email: 'aria@example.com', password: 'correct-horse-1' });
  assert.equal(again.user.id, user.id);
  const who = userFromRequest(s, { headers: { cookie: `rr_session=${again.session.token}` } });
  assert.equal(who.email, 'aria@example.com');
  assert.equal(userFromRequest(s, { headers: { cookie: 'rr_session=nope' } }), null);
  assert.equal(userFromRequest(s, { headers: { authorization: `Bearer ${again.session.token}` } })?.id, user.id);
});

// ---- unit: Blob adapter round-trips through stubbed fetch ----
test('blob adapter: save PUTs one fixed object, load lists then downloads it', async () => {
  let saved = null;
  const stub = async (url, opts = {}) => {
    if (opts.method === 'PUT') {
      assert.match(url, /vercel\.com\/api\/blob\/\?pathname=rightsrail%2Fdata\.json/);
      assert.equal(opts.headers['x-add-random-suffix'], '0');
      assert.equal(opts.headers['x-allow-overwrite'], '1');
      assert.equal(opts.headers['x-vercel-blob-access'], 'private');
      saved = JSON.parse(opts.body);
      return { ok: true, status: 200, json: async () => ({ url, downloadUrl: 'https://example.invalid/dl' }) };
    }
    if (String(url).includes('/api/blob/')) {
      return { ok: true, status: 200, json: async () => ({ blobs: saved
        ? [{ pathname: 'rightsrail/data.json', downloadUrl: 'https://example.invalid/dl' }] : [] }) };
    }
    if (saved) return { ok: true, status: 200, json: async () => saved };
    return { ok: false, status: 404, text: async () => 'not found', json: async () => ({}) };
  };
  const adapter = new BlobAdapter(stub);
  assert.equal(await adapter.load(), null);
  await adapter.save({ works: [{ id: 'w1' }], users: [] });
  assert.deepEqual((await adapter.load()).works, [{ id: 'w1' }]);
  assert.equal(adapter.describe().backend, 'vercel-blob');
  assert.equal(adapter.describe().persistent, true);
});

// ---- unit: lookups use stubbed fetch, Spotify honestly needs keys ----
test('lookups: MusicBrainz parses live-shaped data; Spotify needs keys without env', async () => {
  const stub = async () => ({ ok: true, status: 200, json: async () => ({ count: 1,
    recordings: [{ id: 'mb-9', title: 'Neon Reels', 'artist-credit': [{ name: 'Studio Orbit' }],
      isrcs: ['FRZ039876543'], releases: [] }] }) });
  const r = await lookupMusicBrainz({ isrc: 'FRZ039876543' }, stub);
  assert.equal(r.live, true);
  assert.equal(r.recording.title, 'Neon Reels');
  assert.equal(r.recording.artist, 'Studio Orbit');
  delete process.env.SPOTIFY_CLIENT_ID; delete process.env.SPOTIFY_CLIENT_SECRET;
  const sp = await spotifySearchByIsrc('USRC17607839', stub);
  assert.equal(sp.status, 'needs-key');
  assert.equal(sp.live, false);
  assert.match(sp.error, /needs keys/);
});

// ---- HTTP: accounts, per-user catalogues, persistence across restarts ----
const adapter = new MemoryAdapter();
let server, base;
before(async () => {
  server = createApp({ persistence: adapter });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const req = async (method, p, { body, cookie } = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})),
    setCookie: r.headers.get('set-cookie') || '' };
};
const cookieOf = (r) => (r.setCookie.match(/rr_session=[^;]+/) || [''])[0];
const mkWork = (title) => ({ title, type: 'music', isrc: 'USRC17607839',
  creators: [{ name: 'Aria Vale', role: 'writer' }], splits: [{ name: 'Aria Vale', percent: 100 }] });

test('HTTP accounts: register/login/me/logout/delete + private catalogues', async () => {
  const reg = await req('POST', '/api/auth/register', { body: { email: 'aria@example.com', password: 'correct-horse-1', name: 'Aria Vale' } });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.user.email, 'aria@example.com');
  const cookieA = cookieOf(reg);
  assert.match(cookieA, /rr_session=/);

  const dup = await req('POST', '/api/auth/register', { body: { email: 'aria@example.com', password: 'other-pass-1', name: 'Dup' } });
  assert.equal(dup.status, 400);
  const short = await req('POST', '/api/auth/register', { body: { email: 'b@example.com', password: 'short', name: 'B' } });
  assert.equal(short.status, 400);

  const badLogin = await req('POST', '/api/auth/login', { body: { email: 'aria@example.com', password: 'wrong-pass-1' } });
  assert.equal(badLogin.status, 400);
  const login = await req('POST', '/api/auth/login', { body: { email: 'aria@example.com', password: 'correct-horse-1' } });
  assert.equal(login.status, 200);
  const cookieA2 = cookieOf(login);

  // A creates a work in her private catalogue.
  const created = await req('POST', '/api/works', { body: mkWork('Aria Private Song'), cookie: cookieA2 });
  assert.equal(created.status, 201);
  const workId = created.json.id;

  // Signed out (demo workspace) cannot see A's work.
  const demoList = await req('GET', '/api/works');
  assert.ok(!demoList.json.works.some((w) => w.id === workId));
  assert.equal(demoList.json.workspace, 'shared demo workspace');
  const demoGet = await req('GET', `/api/works/${workId}`);
  assert.equal(demoGet.status, 400);

  // A sees it; B (second account) does not.
  const regB = await req('POST', '/api/auth/register', { body: { email: 'jonas@example.com', password: 'correct-horse-2', name: 'Jonas Kade' } });
  assert.equal(regB.status, 201);
  const cookieB = cookieOf(regB);
  const bList = await req('GET', '/api/works', { cookie: cookieB });
  assert.ok(!bList.json.works.some((w) => w.id === workId));
  const bGet = await req('GET', `/api/works/${workId}`, { cookie: cookieB });
  assert.equal(bGet.status, 400);
  const bDel = await req('DELETE', `/api/works/${workId}`, { cookie: cookieB });
  assert.equal(bDel.status, 400);
  const aList = await req('GET', '/api/works', { cookie: cookieA2 });
  assert.ok(aList.json.works.some((w) => w.id === workId));
  assert.equal(aList.json.workspace, 'private catalogue');

  const me = await req('GET', '/api/auth/me', { cookie: cookieA2 });
  assert.equal(me.json.authenticated, true);
  assert.equal(me.json.user.email, 'aria@example.com');

  const out = await req('POST', '/api/auth/logout', { body: {}, cookie: cookieA2 });
  assert.equal(out.status, 200);
  const meAfter = await req('GET', '/api/auth/me', { cookie: cookieA2 });
  assert.equal(meAfter.json.authenticated, false);

  // B deletes her account: her catalogue goes with it, A is untouched.
  const del = await req('DELETE', '/api/auth/me', { cookie: cookieB });
  assert.equal(del.status, 200);
  const meB = await req('GET', '/api/auth/me', { cookie: cookieB });
  assert.equal(meB.json.authenticated, false);
  void cookieA;
});

test('HTTP persistence: a work survives a server restart on the same adapter', async () => {
  const created = await req('POST', '/api/works', { body: mkWork('Survivor Song') });
  assert.equal(created.status, 201);
  server.close();
  const server2 = createApp({ persistence: adapter });
  await new Promise((r) => server2.listen(0, '127.0.0.1', r));
  try {
    const list = await (await fetch(`http://127.0.0.1:${server2.address().port}/api/works`)).json();
    assert.ok(list.works.some((w) => w.title === 'Survivor Song'));
  } finally { server2.close(); }
  // Reopen the original server for any later tests in this file.
  server = createApp({ persistence: adapter });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test('HTTP health reports storage + real features, lookup routes validate input', async () => {
  const health = await (await fetch(base + '/api/health')).json();
  assert.equal(health.version, '1.2.0');
  assert.ok(health.features.includes('real-accounts'));
  assert.ok(health.features.includes('musicbrainz-live-lookup'));
  assert.ok(health.storage && health.storage.backend === 'memory'); // test adapter
  assert.ok(!health.features.includes('mock-integrations'));
  const ints = await (await fetch(base + '/api/integrations')).json();
  assert.ok(ints.integrations.some((p) => p.id === 'musicbrainz' && p.status === 'live'));
  assert.ok(ints.integrations.some((p) => p.id === 'mlc' && p.status === 'manual'));
  const badIsrc = await fetch(base + '/api/lookup/musicbrainz?isrc=BAD');
  assert.equal(badIsrc.status, 400);
  const noQ = await fetch(base + '/api/lookup/musicbrainz');
  assert.equal(noQ.status, 400);
  const badYt = await fetch(base + '/api/lookup/youtube?url=https://example.com/x');
  assert.equal(badYt.status, 400);
});
