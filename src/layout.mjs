// RightsRail shared layout — deep purple/violet + gold/coral entertainment brand.
// Every module is its own route/view/script; this file owns sidebar, app
// header, public header, full footer, onboarding, dialog and toast.
export const VERSION = '1.2.0';
export const BRAND = { name: 'RightsRail', tagline: 'Prove it. Claim it. Get paid.',
  purple: '#2a0a4a', violet: '#7c3aed', gold: '#f5b942', coral: '#ff6b5e', owner: 'SAQUE' };

const I = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  bell: '<path d="M18 16v-5a6 6 0 10-12 0v5l-2 3h16z"/><path d="M10 21a2.2 2.2 0 004 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.9-3.8 4-6 8-6s7.1 2.2 8 6"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3A2.6 2.6 0 1112 12.6V14"/><path d="M12 17.5h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/>',
};
export const icon = (name, size = 19) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ''}</svg>`;

export const MODULES = [
  { group: 'Overview', items: [
    { key: 'dashboard', href: '/dashboard', icon: 'home', label: 'Dashboard' },
    { key: 'notifications', href: '/notifications', icon: 'bell', label: 'Notifications' },
  ] },
  { group: 'Rights', items: [
    { key: 'works', href: '/works', icon: 'disc', label: 'Works registry' },
    { key: 'work-new', href: '/works/new', icon: 'plus', label: 'Register a work' },
    { key: 'claims', href: '/claims', icon: 'shield', label: 'Claims' },
    { key: 'claim-new', href: '/claims/new', icon: 'plus', label: 'New claim' },
    { key: 'setlists', href: '/setlists', icon: 'list', label: 'Live setlists' },
  ] },
  { group: 'Revenue', items: [
    { key: 'payouts', href: '/payouts', icon: 'money', label: 'Payouts' },
    { key: 'reports', href: '/reports', icon: 'chart', label: 'Reports' },
    { key: 'integrations', href: '/integrations', icon: 'search', label: 'Integrations' },
  ] },
  { group: 'Account', items: [
    { key: 'profile', href: '/profile', icon: 'user', label: 'Profile' },
    { key: 'settings', href: '/settings', icon: 'gear', label: 'Settings' },
    { key: 'install', href: '/install', icon: 'download', label: 'Install app' },
    { key: 'help', href: '/help', icon: 'help', label: 'Help & FAQ' },
  ] },
];
const BOTTOM = [
  ['dashboard', '/dashboard', 'home', 'Home'],
  ['works', '/works', 'disc', 'Works'],
  ['work-new', '/works/new', 'plus', 'Register'],
  ['claims', '/claims', 'shield', 'Claims'],
  ['payouts', '/payouts', 'money', 'Payouts'],
  ['setlists', '/setlists', 'list', 'Setlists'],
  ['notifications', '/notifications', 'bell', 'Alerts'],
  ['settings', '/settings', 'gear', 'More'],
];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const logoMark = (size = 36) => `<img class="logo-mark" src="/logo.svg" alt="" width="${size}" height="${size}">`;
const wordmark = (sub) => `<span class="wordmark"><span class="wm-rr">Rights</span>Rail${sub ? `<small>${sub}</small>` : ''}</span>`;

function head({ title, description }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · RightsRail</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#2a0a4a">
<meta property="og:title" content="${esc(title)} · RightsRail">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:image" content="/icons/icon-512.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icons/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="RightsRail">
<link rel="stylesheet" href="/styles.css?v=1.2.0">
<script>try{var t=JSON.parse(localStorage.getItem('rightsrail-settings')||'{}').theme;if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>`;
}
const banners = `
<div class="banner off" id="offlineBanner" role="alert">You're offline. RightsRail still opens — changes need a connection and will tell you if they could not save.</div>
<div class="banner queue" id="queueBanner"></div>`;
const dialogAndToast = `
<dialog id="dlg" aria-labelledby="dlgTitle"><h3 id="dlgTitle"></h3>
  <form id="dlgForm" method="dialog"><div id="dlgFields" style="display:flex;flex-direction:column;gap:10px"></div>
  <div style="display:flex;gap:8px;margin-top:14px">
    <button class="btn" id="dlgSubmit" type="submit">Save</button>
    <button class="btn ghost" type="button" id="dlgCancel">Cancel</button>
  </div></form></dialog>
<dialog id="onboardDlg" class="onboard" aria-labelledby="onboardTitle">
  <div class="onboard-brand">${logoMark(52)}<div><h3 id="onboardTitle">Welcome to RightsRail</h3>
  <p class="mut">Prove it. Claim it. Get paid.</p></div></div>
  <ol class="steps">
    <li><b>Register your works</b> — title, ISRC/ISWC, creators and ownership splits that total exactly 100%.</li>
    <li><b>Fix metadata health</b> — a claim-ready score makes usage, piracy and AI-clone claims hard to dispute.</li>
    <li><b>Claim and get paid</b> — export an evidence pack, submit it yourself, and track every payout to received.</li>
  </ol>
  <p class="mut">Honest note: RightsRail prepares evidence packs — it does not file takedowns or give legal advice. Data persists server-side; register on Profile for a private catalogue. See <a href="/settings">Settings</a>.</p>
  <div class="toolbar">
    <button class="btn" type="button" data-onboard="sample">Load sample data</button>
    <a class="btn ghost" href="/works/new" data-onboard="create">Register my first work</a>
    <button class="btn ghost" type="button" data-onboard="skip">Skip for now</button>
  </div>
</dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>`;

function sidebar(active) {
  return `<nav class="side" aria-label="Main modules">
  <a class="side-brand" href="/dashboard">${logoMark(38)}${wordmark('SAQUE')}</a>
${MODULES.map((g) => `  <div class="side-group">${g.group}</div>\n` +
    g.items.map((i) => `  <a href="${i.href}" data-nav="${i.key}"${i.key === active ? ' class="active" aria-current="page"' : ''}>${icon(i.icon)}<span>${i.label}</span>${i.key === 'notifications' ? '<span class="nav-badge" id="sideNotifBadge" hidden></span>' : ''}</a>`).join('\n')).join('\n')}
  <div class="side-foot">RightsRail v${VERSION}<br>
  <a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a><br>
  <a href="/integrations">Integrations</a> · <button class="link-btn" type="button" id="tourRestart" style="padding:0">Take the tour</button><br>
  © 2026 RightsRail · SAQUE</div>
</nav>`;
}
function bottomNav(active) {
  return `<nav class="bottomnav" aria-label="Mobile modules">
${BOTTOM.map(([key, href, ic, label]) =>
  `  <a href="${href}" data-nav="${key}"${key === active ? ' class="active" aria-current="page"' : ''}>${icon(ic, 21)}<span>${label}</span></a>`).join('\n')}
</nav>`;
}
function crumbs(list) {
  if (!list?.length) return '';
  return `<nav class="crumbs" aria-label="Breadcrumb">${list.map((c, i) =>
    i === list.length - 1 || !c.href
      ? `<span aria-current="page" id="crumbCurrent">${esc(c.label)}</span>`
      : `<a href="${esc(c.href)}">${esc(c.label)}</a><span class="crumb-sep" aria-hidden="true">›</span>`).join('')}</nav>`;
}
const headerActions = `
  <div class="menu-wrap">
    <button class="icon-btn" id="bellBtn" type="button" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${icon('bell', 21)}<span class="bell-badge" id="bellBadge" hidden></span></button>
    <div class="menu-panel notif-panel" id="bellPanel" role="menu" hidden>
      <div class="panel-head"><b>Notifications</b><button class="link-btn" type="button" id="bellMarkRead">Mark all read</button></div>
      <div id="bellList"><p class="mut panel-empty">Loading alerts…</p></div>
      <a class="panel-foot" href="/notifications">View all notifications →</a>
    </div>
  </div>
  <div class="menu-wrap">
    <button class="avatar-btn" id="profileBtn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Account menu">
      <span class="avatar" id="avatarInitials">RR</span><span class="avatar-name" id="avatarName">Creator</span></button>
    <div class="menu-panel" id="profilePanel" role="menu" hidden>
      <div class="panel-head"><div><b id="profileMenuName">Creator</b><br><span class="mut" id="profileMenuSub">Demo workspace — sign in on Profile for your own catalogue</span><br><span class="mut"><b>SAQUE</b></span></div></div>
      <a role="menuitem" href="/profile">${icon('user', 17)} Profile</a>
      <a role="menuitem" href="/notifications">${icon('bell', 17)} Notifications</a>
      <a role="menuitem" href="/settings">${icon('gear', 17)} Settings</a>
      <a role="menuitem" href="/install">${icon('download', 17)} Install app</a>
      <a role="menuitem" href="/help">${icon('help', 17)} Help &amp; FAQ</a>
      <a role="menuitem" href="/about">About RightsRail</a>
    </div>
  </div>`;

export function siteFooter() {
  return `<footer class="site-footer">
  <div class="foot-grid">
    <div class="foot-brand">
      <a class="foot-logo" href="/">${logoMark(40)}${wordmark('Prove it. Claim it. Get paid.')}</a>
      <p>The rights &amp; revenue trust layer for music, film, video and live creators — works registry, ownership splits, metadata health, claims evidence and payout tracking, for creators anywhere.</p>
      <p><b>SAQUE</b></p>
      <p class="mut">Evidence packs, not takedown filing. Not legal advice.</p>
    </div>
    <nav aria-label="Product"><h4>Product</h4>
      <a href="/dashboard">Dashboard</a><a href="/works">Works registry</a>
      <a href="/claims">Claims</a><a href="/payouts">Payouts</a>
      <a href="/setlists">Live setlists</a><a href="/reports">Reports</a><a href="/integrations">Integrations</a></nav>
    <nav aria-label="Workspace"><h4>Workspace</h4>
      <a href="/works/new">Register a work</a><a href="/claims/new">New claim</a>
      <a href="/notifications">Notifications</a><a href="/profile">Profile</a>
      <a href="/settings">Settings</a><a href="/install">Install app</a></nav>
    <nav aria-label="Company"><h4>Company</h4>
      <a href="/about">About</a><a href="/contact">Contact</a><a href="/help">Help &amp; FAQ</a>
      <a href="https://github.com/Saque6666/rightsrail" target="_blank" rel="noopener">GitHub</a></nav>
    <nav aria-label="Legal"><h4>Legal</h4>
      <a href="/privacy">Privacy policy</a><a href="/terms">Terms of use</a></nav>
  </div>
  <div class="foot-base">
    <span>© 2026 RightsRail · SAQUE. All rights reserved.</span>
    <span>RightsRail v${VERSION} · Prove it. Claim it. Get paid.</span>
  </div>
</footer>`;
}

export function renderAppPage({ title, description, active, breadcrumb, body, script }) {
  return `${head({ title, description })}
<body data-module="${esc(active)}">
<a class="skip" href="#main">Skip to content</a>
<div class="shell">
${sidebar(active)}
<div class="shell-main">
<header class="top">
  <a class="top-brand" href="/dashboard">${logoMark(34)}${wordmark()}</a>
  ${crumbs(breadcrumb)}
  <div class="spacer"></div>
  <form class="top-search" action="/works" method="get" role="search">
    <span class="search-ic">${icon('search', 17)}</span>
    <input type="search" name="q" id="globalSearch" placeholder="Search title, ISRC, creator…" aria-label="Search works" autocomplete="off">
    <kbd aria-hidden="true">/</kbd>
    <div class="search-results" id="searchResults" hidden></div>
  </form>
  <button class="btn ghost" id="installBtn" style="display:none" type="button">Install app</button>
  <a class="btn" href="/works/new">+ Register work</a>
  ${headerActions}
</header>
${banners}
<main id="main">
<div id="loadError"></div>
${body}
</main>
${siteFooter()}
</div>
</div>
${bottomNav(active)}
${dialogAndToast}
<script src="/js/install-core.js?v=1.2.0" defer></script>
<script src="/js/shared.js?v=1.2.0" defer></script>
${script ? `<script src="/js/${esc(script)}?v=1.2.0" defer></script>` : ''}
</body>
</html>`;
}

export function renderSitePage({ title, description, body, script, active = 'landing' }) {
  const nav = [['/', 'Home'], ['/dashboard', 'Dashboard'], ['/works', 'Works'],
    ['/claims', 'Claims'], ['/about', 'About'], ['/help', 'Help'], ['/contact', 'Contact']];
  return `${head({ title, description })}
<body data-module="${esc(active)}">
<a class="skip" href="#main">Skip to content</a>
<header class="top site-top">
  <a class="top-brand" href="/">${logoMark(38)}${wordmark('Prove it. Claim it. Get paid.')}</a>
  <div class="spacer"></div>
  <nav class="site-nav" id="siteNav" aria-label="Site">
    ${nav.map(([href, label]) => `<a href="${href}"${href === '/' + active || (active === 'landing' && href === '/') ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
  </nav>
  <button class="btn ghost" id="installBtn" style="display:none" type="button">Install app</button>
  <a class="btn" href="/dashboard">Open RightsRail</a>
  <button class="icon-btn site-menu-btn" id="siteMenuBtn" type="button" aria-label="Menu" aria-expanded="false">${icon('menu', 22)}</button>
</header>
${banners}
<main class="site-main" id="main">
<div id="loadError"></div>
${body}
</main>
${siteFooter()}
${dialogAndToast}
<script src="/js/install-core.js?v=1.2.0" defer></script>
<script src="/js/shared.js?v=1.2.0" defer></script>
${script ? `<script src="/js/${esc(script)}?v=1.2.0" defer></script>` : ''}
</body>
</html>`;
}
