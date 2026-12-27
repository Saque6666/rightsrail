// RightsRail auth — REAL accounts, zero dependencies.
// Passwords: scrypt (node:crypto) with a per-user random salt; only the
// hash is stored. Sessions: random 32-byte tokens, only the SHA-256 hash
// is stored server-side, delivered as an HttpOnly cookie (and accepted as
// `Authorization: Bearer <token>` for API clients). Sessions last 30 days.
// Users and sessions live in the same persistent store as the catalogue,
// so accounts survive redeploys exactly like works do.
// Operator guard: RIGHTSRAIL_TOKEN (unchanged) still guards write APIs
// when set and no session is present — the old token behaviour is kept.
// Demo workspace: with no session, the shared demo catalogue (ownerId
// null) is used, exactly as before. A signed-in account sees ONLY its own
// catalogue; demo rows are never mixed into it.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const SESSION_DAYS = 30;
const SESSION_COOKIE = 'rr_session';
const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
const hashPassword = (password, salt) => scryptSync(password, salt, 64).toString('hex');
const newSalt = () => randomBytes(16).toString('hex');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function authStatus() {
  const guarded = !!process.env.RIGHTSRAIL_TOKEN;
  return {
    mode: guarded ? 'token-guarded' : 'accounts',
    authenticated: false,
    accounts: true,
    header: 'x-rightsrail-token',
    bearer: 'Authorization: Bearer <token>',
    sessionCookie: SESSION_COOKIE,
    sessionDays: SESSION_DAYS,
    roles: ['creator', 'admin'],
    publicEndpoints: ['GET /api/health', 'GET /api/auth/status'],
    stub: false,
    note: guarded
      ? 'Token guard is on for anonymous writes. Signed-in accounts use their own session instead.'
      : 'Real accounts: register with email + password, each account gets its own catalogue. Without signing in you use the shared demo workspace.',
  };
}

export function verifyToken(req) {
  const expected = process.env.RIGHTSRAIL_TOKEN;
  if (!expected) return { ok: true, mode: 'accounts', role: 'creator' };
  const header = req.headers['x-rightsrail-token'];
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (header === expected || bearer === expected) return { ok: true, mode: 'token-guarded', role: 'admin' };
  return { ok: false, mode: 'token-guarded', error: 'missing/invalid x-rightsrail-token (or Authorization: Bearer token)' };
}

export function parseSessionToken(req) {
  const bearer = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (bearer && !bearer.startsWith('rr_demo_')) return bearer;
  const cookie = String(req.headers?.cookie || '');
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
export function sessionCookieHeader(token, { secure = false } = {}) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
export const clearSessionCookieHeader = `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;

// `store` here is the core Store (users/sessions live in its JSON).
export function registerUser(store, { email, password, name }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(cleanEmail)) throw new Error('a valid email is required');
  if (typeof password !== 'string' || password.length < 8) throw new Error('password must be at least 8 characters');
  const displayName = String(name || '').trim() || cleanEmail.split('@')[0];
  if (store.findUserByEmail(cleanEmail)) throw new Error('an account with that email already exists');
  const salt = newSalt();
  const user = { id: randomBytes(12).toString('hex'), email: cleanEmail, name: displayName,
    passwordHash: `scrypt$${salt}$${hashPassword(password, salt)}`,
    createdAt: new Date().toISOString() };
  store.users.set(user.id, user);
  return { user, session: issueSession(store, user.id) };
}
export function loginUser(store, { email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = store.findUserByEmail(cleanEmail);
  if (!user) throw new Error('invalid email or password');
  const [, salt, expected] = String(user.passwordHash || '').split('$');
  if (!salt || !expected) throw new Error('invalid email or password');
  const actual = hashPassword(String(password || ''), salt);
  const a = Buffer.from(actual, 'hex'), b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error('invalid email or password');
  return { user, session: issueSession(store, user.id) };
}
export function issueSession(store, userId) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const session = { tokenHash: hashToken(token), userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_DAYS * 86400000).toISOString() };
  store.sessions.set(session.tokenHash, session);
  return { token, expiresAt: session.expiresAt };
}
export function userFromRequest(store, req) {
  const token = parseSessionToken(req);
  if (!token) return null;
  const session = store.sessions.get(hashToken(token));
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) { store.sessions.delete(session.tokenHash); return null; }
  const user = store.users.get(session.userId);
  return user ? { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt } : null;
}
export function logoutUser(store, req) {
  const token = parseSessionToken(req);
  if (token) store.sessions.delete(hashToken(token));
  return { loggedOut: true };
}
export function deleteAccount(store, userId) {
  const user = store.users.get(userId);
  if (!user) throw new Error('account not found');
  for (const [h, s] of store.sessions) if (s.userId === userId) store.sessions.delete(h);
  for (const m of [store.works, store.claims, store.payouts, store.setlists])
    for (const [id, row] of m) if (row.ownerId === userId) m.delete(id);
  store.users.delete(userId);
  return { deleted: user.email };
}
// Kept for compatibility: the old demo-key issuer is gone — real sessions
// replaced it. Any caller gets an explicit pointer instead of a fake key.
export function issueDemoApiKey() {
  return { apiKey: null, scope: 'none', accepted: false,
    note: 'Demo keys were retired in v1.2.0 — register a real account at /profile instead. No fake credentials are issued.' };
}
