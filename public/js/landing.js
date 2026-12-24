'use strict';
(async () => {
  const { $, esc, api, money, toast, showError } = window.RR;
  async function load() {
    try {
      const s = await api('/api/summary');
      $('#landingKpis').innerHTML = [
        ['Works registered', s.works], ['Avg metadata health', s.works ? s.avgHealth + '/100' : '—'],
        ['Open claims', s.openClaims], ['Payouts overdue', money(s.overdueTotal)],
      ].map(([l, v]) => `<article class="card"><div class="kpi-label">${esc(l)}</div><div class="kpi">${esc(v)}</div></article>`).join('');
    } catch (e) { showError(e); }
  }
  const seed = $('#seedBtn');
  if (seed) seed.addEventListener('click', async () => {
    try { await api('/api/demo/seed', { method: 'POST', body: '{}' }); toast('Sample data loaded — open the dashboard'); load(); }
    catch (e) { showError(e); }
  });
  load();
})();
