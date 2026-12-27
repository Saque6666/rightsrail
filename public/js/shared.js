'use strict';
/* RightsRail shared chrome: API helper, toast, offline banner, service
   worker, notifications bell, profile menu, global search, onboarding,
   and the engagement-gated install popup (decision logic in
   install-core.js). */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = (n, cur) => `${cur || 'USD'} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem('rightsrail-' + k)); return v ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('rightsrail-' + k, JSON.stringify(v)); } catch {} },
  };
  async function api(path, opts) {
    const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    if (opts && opts.method && opts.method !== 'GET') markEngaged('write');
    return data;
  }
  let toastTimer;
  function toast(msg) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
  }
  function showError(err) {
    const box = $('#loadError');
    if (box) box.innerHTML = `<div class="notice coral" role="alert"><b>Something went wrong.</b> ${esc(err.message || err)}</div>`;
    toast(err.message || String(err));
  }
  const healthPill = (h) => `<span class="pill ${h.score >= 90 ? 'ok' : h.score >= 70 ? 'gold' : h.score >= 45 ? 'warn' : 'bad'}">${h.score}/100 · ${esc(h.grade)}</span>`;
  const healthBar = (h) => `<div class="health" role="img" aria-label="Metadata health ${h.score} of 100"><i style="width:${h.score}%"></i></div>`;
  const emptyState = (title, text, href, label) =>
    `<div class="empty card"><div class="big">${esc(title)}</div><p>${esc(text)}</p>${href ? `<a class="btn" href="${href}">${esc(label)}</a>` : ''}</div>`;

  // --- offline + SW ---
  const syncOnline = () => document.body.classList.toggle('is-offline', !navigator.onLine);
  addEventListener('online', () => { syncOnline(); toast('Back online'); });
  addEventListener('offline', syncOnline); syncOnline();
  if ('serviceWorker' in navigator) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  // --- account state (server) + profile / settings from localStorage ---
  (async () => {
    try {
      const me = await api('/api/auth/me');
      if (me.authenticated) {
        if ($('#avatarInitials')) $('#avatarInitials').textContent = (me.user.name || 'RR').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
        if ($('#avatarName')) $('#avatarName').textContent = me.user.name;
        if ($('#profileMenuName')) $('#profileMenuName').textContent = me.user.name;
        if ($('#profileMenuSub')) $('#profileMenuSub').textContent = `${me.user.email} · private catalogue`;
      }
    } catch {}
  })();
  const profile = store.get('profile', { name: 'Creator', role: 'Independent creator' });
  const initials = (profile.name || 'RR').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  if ($('#avatarInitials')) $('#avatarInitials').textContent = initials;
  if ($('#avatarName')) $('#avatarName').textContent = profile.name || 'Creator';
  if ($('#profileMenuName')) $('#profileMenuName').textContent = profile.name || 'Creator';
  if ($('#profileMenuSub')) $('#profileMenuSub').textContent = `${profile.role || 'Creator'} · local profile, no account sign-in yet`;

  // --- menus ---
  function wireMenu(btnId, panelId) {
    const btn = $(btnId), panel = $(panelId);
    if (!btn || !panel) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = panel.hidden;
      $$('.menu-panel').forEach((p) => { p.hidden = true; });
      panel.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    });
    panel.addEventListener('click', (e) => e.stopPropagation());
  }
  wireMenu('#bellBtn', '#bellPanel'); wireMenu('#profileBtn', '#profilePanel');
  document.addEventListener('click', () => $$('.menu-panel').forEach((p) => { p.hidden = true; }));
  const siteMenu = $('#siteMenuBtn');
  if (siteMenu) siteMenu.addEventListener('click', () => {
    const nav = $('#siteNav'); const open = nav.classList.toggle('open');
    siteMenu.setAttribute('aria-expanded', String(open));
  });

  // --- notifications ---
  async function loadAlerts() {
    try {
      const { alerts } = await api('/api/alerts');
      const read = store.get('alerts-read', 0);
      const unread = Math.max(0, alerts.length - (Date.now() - read < 86400000 ? alerts.length : 0));
      for (const id of ['#bellBadge', '#sideNotifBadge']) {
        const el = $(id); if (el) { el.hidden = !unread; el.textContent = unread; }
      }
      const list = $('#bellList');
      if (list) list.innerHTML = alerts.length
        ? alerts.slice(0, 6).map((a) => `<a class="notif-item" href="${esc(a.href)}"><b>${esc(a.title)}</b><br><span class="mut">${esc(a.detail)}</span></a>`).join('')
        : '<p class="mut panel-empty">All clear — no overdue payouts, at-risk claims or weak metadata.</p>';
      return alerts;
    } catch { return []; }
  }
  if ($('#bellBtn')) loadAlerts();
  const markRead = $('#bellMarkRead');
  if (markRead) markRead.addEventListener('click', () => { store.set('alerts-read', Date.now()); loadAlerts(); toast('Notifications marked read'); });

  // --- global search ---
  const search = $('#globalSearch'), results = $('#searchResults');
  if (search && results) {
    let t;
    search.addEventListener('input', () => {
      clearTimeout(t);
      const q = search.value.trim();
      if (q.length < 2) { results.hidden = true; return; }
      t = setTimeout(async () => {
        try {
          const { works } = await api('/api/works?q=' + encodeURIComponent(q));
          results.innerHTML = works.length
            ? works.slice(0, 6).map((w) => `<a href="/works/${w.id}"><b>${esc(w.title)}</b> <span class="mut">${esc(w.type)} · health ${w.health.score}</span></a>`).join('')
            : '<p class="mut panel-empty">No works match.</p>';
          results.hidden = false;
        } catch { results.hidden = true; }
      }, 220);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); }
    });
  }

  // --- onboarding (first run, app pages only) ---
  const onboard = $('#onboardDlg');
  if (onboard && location.pathname !== '/' && !store.get('onboarded', false)) {
    setTimeout(() => { try { onboard.showModal(); } catch {} }, 600);
  }
  $$('[data-onboard]').forEach((b) => b.addEventListener('click', async () => {
    store.set('onboarded', true);
    if (b.dataset.onboard === 'sample') {
      try { await api('/api/demo/seed', { method: 'POST', body: '{}' }); toast('Sample data loaded'); location.href = '/dashboard'; }
      catch (e) { showError(e); }
    } else if (onboard) onboard.close();
  }));

  // --- guided onboarding tour (replayable from Help / sidebar footer) ---
  const TOUR_STEPS = [
    { sel: '[data-nav="dashboard"]', title: 'Dashboard', text: 'Your control room: works, average metadata health, open claims and overdue payouts at a glance.' },
    { sel: '[data-nav="works"]', title: 'Works registry', text: 'Register every work with ISRC/ISWC, creators and splits totalling exactly 100%. Import a whole catalogue by CSV.' },
    { sel: '[data-nav="claims"]', title: 'Claims', text: 'Usage, piracy and AI-clone claims, routed by readiness — then export an evidence pack to submit yourself.' },
    { sel: '[data-nav="payouts"]', title: 'Payouts', text: 'Expected, due-soon and overdue royalties in 1–30 / 31–60 / 60+ day aging buckets. Mark each received.' },
    { sel: '[data-nav="reports"]', title: 'Reports & integrations', text: 'Health bands, claims mix and payout aging — exportable as CSV — plus live MusicBrainz and YouTube lookups, a real Spotify connector, and manual MLC/CISAC matching.' },
    { sel: '#installBtn', title: 'Install RightsRail', text: 'Install it for one-tap access that works offline. That is the tour — register your first work to start.' },
  ];
  function startTour() {
    let i = 0;
    const pop = document.createElement('div');
    pop.className = 'tour-pop'; pop.id = 'tourPop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'RightsRail tour');
    document.body.appendChild(pop);
    const render = () => {
      $$('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
      const step = TOUR_STEPS[i];
      const el = document.querySelector(step.sel);
      if (el) { el.classList.add('tour-highlight'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      pop.innerHTML = `<p class="mut">Step ${i + 1} of ${TOUR_STEPS.length}</p><h3>${esc(step.title)}</h3><p>${esc(step.text)}</p>
        <div class="toolbar" style="margin-bottom:0">
          ${i ? '<button class="btn ghost" type="button" data-tour="back">Back</button>' : ''}
          <button class="btn" type="button" data-tour="next">${i === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}</button>
          <button class="btn ghost" type="button" data-tour="skip">Skip tour</button>
        </div>`;
      pop.querySelector('[data-tour="next"]').addEventListener('click', () => { i++; i >= TOUR_STEPS.length ? endTour() : render(); });
      const back = pop.querySelector('[data-tour="back"]');
      if (back) back.addEventListener('click', () => { i--; render(); });
      pop.querySelector('[data-tour="skip"]').addEventListener('click', endTour);
    };
    const endTour = () => {
      $$('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
      store.set('tour-done', true); pop.remove();
    };
    render();
  }
  const tourBtn = $('#tourBtn'), tourRestart = $('#tourRestart');
  if (tourBtn) tourBtn.addEventListener('click', startTour);
  if (tourRestart) tourRestart.addEventListener('click', startTour);
  window.RR.startTour = startTour;

  // --- install popup: engagement-gated, cooldown, iOS instructions ---
  let deferredPrompt = null;
  const installState = () => store.get('install', { dismissedAt: 0, dismissCount: 0, installed: false, views: 0, engaged: false });
  function markEngaged() { const s = installState(); s.engaged = true; store.set('install', s); maybeShowInstall(); }
  (function countView() { const s = installState(); s.views = (s.views || 0) + 1; if (s.views >= 2) s.engaged = true; store.set('install', s); })();
  setTimeout(markEngaged, (window.RightsRailInstallCore || {}).ENGAGE_DELAY_MS || 25000);
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferredPrompt = e;
    const btn = $('#installBtn'); if (btn) btn.style.display = '';
    maybeShowInstall();
  });
  addEventListener('appinstalled', () => {
    const s = installState(); s.installed = true; store.set('install', s);
    toast('RightsRail installed — find it on your home screen');
    const pop = $('#installPop'); if (pop) pop.remove();
  });
  async function promptInstall() {
    if (!deferredPrompt) { location.href = '/install'; return; }
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    if (choice && choice.outcome !== 'accepted') dismissInstall();
    deferredPrompt = null;
    const pop = $('#installPop'); if (pop) pop.remove();
  }
  function dismissInstall() {
    const s = installState(); s.dismissedAt = Date.now(); s.dismissCount = (s.dismissCount || 0) + 1;
    store.set('install', s);
    const pop = $('#installPop'); if (pop) pop.remove();
  }
  function maybeShowInstall() {
    const core = window.RightsRailInstallCore;
    if (!core || $('#installPop')) return;
    const s = installState();
    const decision = core.decideInstall({
      now: Date.now(), standalone: core.isStandalone(window), installed: s.installed,
      dismissedAt: s.dismissedAt, dismissCount: s.dismissCount, hasPrompt: !!deferredPrompt,
      platform: core.platform(navigator.userAgent, navigator.maxTouchPoints),
      engaged: s.engaged, dialogOpen: !!(onboard && onboard.open), path: location.pathname,
    });
    if (!decision.show) return;
    setTimeout(() => {
      if ($('#installPop')) return;
      const pop = document.createElement('div');
      pop.className = 'install-pop'; pop.id = 'installPop'; pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Install RightsRail');
      const body = decision.variant === 'prompt'
        ? '<p class="mut">Install RightsRail for one-tap access to your works, claims and payouts — works offline too.</p>'
        : decision.variant === 'ios'
          ? '<p class="mut">On iPhone/iPad: tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>. RightsRail then opens like a native app.</p>'
          : '<p class="mut">To install on iOS, open RightsRail in <b>Safari</b>, tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>';
      pop.innerHTML = `<h3>Install RightsRail</h3>${body}
        <div class="toolbar" style="margin-bottom:0">
          ${decision.variant === 'prompt' ? '<button class="btn" id="installNow" type="button">Install app</button>' : '<a class="btn" href="/install">See install steps</a>'}
          <button class="btn ghost" id="installLater" type="button">Not now</button>
        </div>`;
      document.body.appendChild(pop);
      const now = $('#installNow'); if (now) now.addEventListener('click', promptInstall);
      $('#installLater').addEventListener('click', dismissInstall);
    }, core.MIN_DELAY_MS || 4000);
  }
  const installBtn = $('#installBtn');
  if (installBtn) installBtn.addEventListener('click', promptInstall);
  if (window.RightsRailInstallCore && /iPhone|iPad|iPod/.test(navigator.userAgent)) maybeShowInstall();

  window.RR = { $, $$, esc, money, api, toast, showError, store, healthPill, healthBar, emptyState, loadAlerts, promptInstall, markEngaged, startTour };
})();
