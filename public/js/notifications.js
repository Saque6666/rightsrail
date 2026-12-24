'use strict';
(async () => {
  const { $, esc, api, toast, showError, emptyState, store } = window.RR;
  try {
    const { alerts } = await api('/api/alerts');
    $('#notifList').innerHTML = alerts.length
      ? `<div class="grid c2">${alerts.map((a) => `<article class="card">
          <p><span class="pill ${a.kind.includes('overdue') ? 'bad' : 'warn'}">${esc(a.kind)}</span></p>
          <h3>${esc(a.title)}</h3><p class="mut">${esc(a.detail)}</p>
          <a class="btn ghost small" href="${esc(a.href)}">Open →</a></article>`).join('')}</div>`
      : emptyState('All clear', 'No overdue payouts, at-risk claims or weak metadata right now.', '/dashboard', 'Back to dashboard');
  } catch (e) { showError(e); }
  $('#markRead').addEventListener('click', () => { store.set('alerts-read', Date.now()); toast('Marked all read'); });
})();
