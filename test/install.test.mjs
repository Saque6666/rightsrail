import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// install-core.js is a browser IIFE that also exports via module.exports
// when present; load it with a fake module to unit-test the pure logic.
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public/js/install-core.js'), 'utf8');
const mod = { exports: {} };
new Function('module', 'window', src)(mod, undefined);
const core = mod.exports;
const base = { now: 1_000_000_000_000, standalone: false, installed: false, dismissedAt: 0,
  dismissCount: 0, hasPrompt: true, platform: 'android', engaged: true, dialogOpen: false, path: '/dashboard' };

test('engaged + prompt shows native variant', () => {
  const d = core.decideInstall(base);
  assert.equal(d.show, true); assert.equal(d.variant, 'prompt');
});
test('not engaged / standalone / installed / dialog open never show', () => {
  assert.equal(core.decideInstall({ ...base, engaged: false }).show, false);
  assert.equal(core.decideInstall({ ...base, standalone: true }).show, false);
  assert.equal(core.decideInstall({ ...base, installed: true }).show, false);
  assert.equal(core.decideInstall({ ...base, dialogOpen: true }).show, false);
  assert.equal(core.decideInstall({ ...base, path: '/install' }).show, false);
  assert.equal(core.decideInstall({ ...base, path: '/settings' }).show, false);
});
test('dismissal cooldown 14d, 60d after 3 dismissals', () => {
  const day = 86400000;
  assert.equal(core.decideInstall({ ...base, dismissedAt: base.now - 13 * day, dismissCount: 1 }).show, false);
  assert.equal(core.decideInstall({ ...base, dismissedAt: base.now - 15 * day, dismissCount: 1 }).show, true);
  assert.equal(core.decideInstall({ ...base, dismissedAt: base.now - 30 * day, dismissCount: 3 }).show, false);
  assert.equal(core.cooldownMs(3), 60 * day);
});
test('iOS variants and platform detection', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
  const chromeIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1';
  assert.equal(core.platform(safari, 5), 'ios-safari');
  assert.equal(core.platform(chromeIos, 5), 'ios-other');
  assert.equal(core.platform('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile', 5), 'android');
  const ios = core.decideInstall({ ...base, hasPrompt: false, platform: 'ios-safari' });
  assert.equal(ios.show, true); assert.equal(ios.variant, 'ios');
  assert.equal(core.decideInstall({ ...base, hasPrompt: false, platform: 'desktop' }).show, false);
});
