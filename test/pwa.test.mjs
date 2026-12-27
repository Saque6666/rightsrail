import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const pngSize = (p) => { const b = readFileSync(join(root, p)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('manifest: standalone, icons, shortcuts, screenshots', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.short_name, 'RightsRail');
  assert.equal(m.theme_color, '#2a0a4a');
  const purposes = m.icons.map((i) => `${i.sizes}:${i.purpose}`);
  assert.ok(purposes.includes('192x192:any') && purposes.includes('512x512:any') && purposes.includes('512x512:maskable'));
  assert.ok(m.shortcuts.length >= 4);
  assert.ok(m.screenshots.some((s) => s.form_factor === 'narrow') && m.screenshots.some((s) => s.form_factor === 'wide'));
});
test('icon + screenshot files exist at declared sizes', () => {
  assert.deepEqual(pngSize('public/icons/icon-192.png'), [192, 192]);
  assert.deepEqual(pngSize('public/icons/icon-512.png'), [512, 512]);
  assert.deepEqual(pngSize('public/icons/maskable-512.png'), [512, 512]);
  assert.deepEqual(pngSize('public/screenshots/dashboard-phone.png'), [390, 844]);
  assert.deepEqual(pngSize('public/screenshots/dashboard-desktop.png'), [1440, 900]);
  assert.ok(existsSync(join(root, 'public/logo.svg')) && existsSync(join(root, 'public/favicon.svg')));
});
test('service worker precaches pages, never caches API', () => {
  const sw = read('public/sw.js');
  for (const route of ['/dashboard', '/works', '/works/new', '/works/_detail', '/claims', '/payouts',
    '/setlists', '/reports', '/settings', '/profile', '/notifications', '/help', '/install', '/offline',
    '/about', '/contact', '/privacy', '/terms'])
    assert.ok(sw.includes(`'${route}'`), route);
  assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(sw, /503/);
});
test('every page view + script exists', () => {
  const pages = readdirSync(join(root, 'public/pages'));
  assert.ok(pages.length >= 21, pages.join(','));
  for (const js of ['shared.js', 'install-core.js', 'dashboard.js', 'works.js', 'work-new.js',
    'work-detail.js', 'claims.js', 'claim-new.js', 'payouts.js', 'setlists.js', 'reports.js',
    'settings.js', 'profile.js', 'notifications.js', 'help.js', 'install.js', 'landing.js', 'contact.js', 'page.js'])
    assert.ok(existsSync(join(root, 'public/js', js)), js);
});
test('brand: SAQUE only — no founder name, no local references', () => {
  const files = [];
  const walk = (dir) => { for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) walk(p);
    else if (/\.(mjs|js|html|css|md|json|webmanifest|svg)$/.test(f)) files.push(p);
  } };
  walk('src'); walk('public'); files.push('README.md', 'package.json');
  const all = files.map(read).join('\n');
  assert.match(all, /© 2026 RightsRail · SAQUE/);
  for (const banned of [/Mohammed/i, /Saque N\b/, /founder/i, /Ambur/i, /Tamil/i, /Melvisharam/i])
    assert.doesNotMatch(all, banned, String(banned));
});
test('honest limits stated in product', () => {
  const all = ['public/pages/help.html', 'public/pages/terms.html', 'public/pages/settings.html',
    'public/pages/landing.html', 'README.md'].map(read).join('\n');
  assert.match(all, /persistent/i);
  assert.match(all, /private catalogue/i);
  assert.match(all, /not legal advice/i);
  assert.match(all, /evidence packs?/i);
  assert.match(all, /does not file takedowns/i);
  assert.match(all, /no public API/i); // MLC / CISAC
  assert.match(all, /needs keys/i); // Spotify
  assert.doesNotMatch(all, /mock integrations/i);
  assert.doesNotMatch(all, /no real account/i);
});
test('gold button label is visible (no gold-on-gold cascade)', () => {
  const css = read('public/styles.css');
  // Regression: `.hero .gold{color:var(--gold)}` came after `.btn.gold`
  // with equal specificity, so the hero "Register your first work"
  // button rendered gold text on a gold background (invisible label).
  assert.doesNotMatch(css, /\.hero \.gold\s*\{/);
  assert.match(css, /\.hero h1 \.gold\{color:var\(--gold\)\}/);
  assert.match(css, /\.hero \.btn\.gold\{[^}]*color:#2a1800/);
  assert.match(css, /\.btn\.gold\{[^}]*color:#2a1800/);
  assert.match(css, /\.hero \.pill\.gold\{[^}]*color:#7c4a03/);
  const landing = read('public/pages/landing.html');
  // v1.1.2: label forced dark inline so even stale cached CSS on an
  // installed PWA cannot blank it; CSS version-query cache-busts styles.
  assert.match(landing, /class="btn gold"[^>]*style="color:#2a1800!important[^"]*"><span style="color:#2a1800!important">Register your first work<\/span>/);
  assert.match(css, /a\.btn\.gold[^{]*\{color:#2a1800!important/);
  assert.match(read('src/layout.mjs'), /\/styles\.css\?v=1\.2\.0/);
  assert.match(read('public/sw.js'), /network-first/);
});
test('vercel.json is empty object; server default-exports', () => {
  assert.deepEqual(JSON.parse(read('vercel.json')), {});
  assert.match(read('src/server.mjs'), /export default server/);
});
