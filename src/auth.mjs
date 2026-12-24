// RightsRail auth stub — backend-ready, no real identity provider yet.
// Production wiring: replace `verifyToken` with your IdP / JWT verification
// (e.g. Clerk, Auth0, or a signed session cookie) and persist API keys in a
// database instead of the single env token. Until then:
//  - no token configured  -> demo mode: anyone with the URL can use the demo workspace
//  - RIGHTSRAIL_TOKEN set -> every non-GET / write API call needs
//    `x-rightsrail-token: <token>` or `Authorization: Bearer <token>`
//  - GET /api/health and GET /api/auth/status stay public so uptime checks work.
import { randomUUID } from 'node:crypto';

export const AUTH_MODES = ['demo', 'token-guarded'];
export function authStatus() {
  const guarded = !!process.env.RIGHTSRAIL_TOKEN;
  return {
    mode: guarded ? 'token-guarded' : 'demo',
    authenticated: false,
    header: 'x-rightsrail-token',
    bearer: 'Authorization: Bearer <token>',
    roles: ['creator', 'admin'],
    publicEndpoints: ['GET /api/health', 'GET /api/auth/status'],
    stub: true,
    note: guarded
      ? 'Token guard is on. Set the token in the deployment env vars; never commit it.'
      : 'Demo mode — no real auth yet. Set RIGHTSRAIL_TOKEN to guard write APIs, and wire a real identity provider before handling real royalties.',
  };
}
export function verifyToken(req) {
  const expected = process.env.RIGHTSRAIL_TOKEN;
  if (!expected) return { ok: true, mode: 'demo', role: 'creator' };
  const header = req.headers['x-rightsrail-token'];
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (header === expected || bearer === expected) return { ok: true, mode: 'token-guarded', role: 'admin' };
  return { ok: false, mode: 'token-guarded', error: 'missing/invalid x-rightsrail-token (or Authorization: Bearer token)' };
}
// Stub for the future API-key flow: issues a demo-scoped key that is NOT
// accepted by verifyToken until a real store exists. Kept explicit so no
// one mistakes a demo key for a credential.
export function issueDemoApiKey() {
  return { apiKey: `rr_demo_${randomUUID().replace(/-/g, '').slice(0, 24)}`,
    scope: 'demo-read-only', accepted: false,
    note: 'Demo key only — not accepted by the API until a real key store is wired.' };
}
