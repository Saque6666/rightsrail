'use strict';
(async () => {
  const { $, esc, api, money, toast, showError, healthPill, emptyState } = window.RR;
  async function load() {
    try {
      const [s, worksRes, claimsRes, payoutsRes, alertsRes] = await Promise.all([
        api('/api/summary'), api('/api/works'), api('/api/claims'), api('/api/payouts'), api('/api/alerts')]);
      $('#kpis').innerHTML = [
        ['Works', s.works, `${s.registered} registered · ${s.claimReady} claim-ready`],
        ['Avg health', s.works ? s.avgHealth + '/100' : '—', 'metadata claim-readiness'],
        ['Open claims', s.openClaims, `${s.claimsAtRisk} need action`],
        ['Overdue payouts', money(s.overdueTotal), `${s.overdueCount} overdue · ${money(s.expectedTotal)} expected`],
      ].map(([l, v, sub]) => `<article class="card"><div class="kpi-label">${esc(l)}</div><div class="kpi">${esc(v)}</div><p class="mut">${esc(sub)}</p></article>`).join('');
      $('#alerts').innerHTML = alertsRes.alerts.length
        ? alertsRes.alerts.slice(0, 6).map((a) => `<p><a href="${esc(a.href)}"><b>${esc(a.title)}</b></a><br><span class="mut">${esc(a.detail)}</span></p>`).join('')
        : '<p class="mut">All clear — nothing overdue, at risk or under-registered.</p>';
      $('#recentWorks').innerHTML = worksRes.works.length
        ? worksRes.works.slice(0, 5).map((w) => `<p><a href="/works/${w.id}"><b>${esc(w.title)}</b></a> <span class="pill">${esc(w.type)}</span> ${healthPill(w.health)}</p>`).join('')
        : emptyState('No works yet', 'Register your first work or load sample data to explore.', '/works/new', 'Register a work');
      const open = claimsRes.claims.filter((c) => ['open', 'reviewing'].includes(c.status));
      $('#recentClaims').innerHTML = open.length
        ? open.slice(0, 5).map((c) => `<p><b>${esc(c.kind)}</b> on ${esc(c.platform)} <span class="pill ${c.routing.route === 'evidence-pack-ready' ? 'ok' : 'warn'}">${esc(c.routing.route)}</span><br><span class="mut">${esc(c.workTitle || 'No work linked')} · ${esc(c.routing.priority)} priority</span></p>`).join('')
        : '<p class="mut">No open claims. Spot misuse? <a href="/claims/new">Open a claim</a>.</p>';
      const chase = payoutsRes.payouts.filter((p) => ['overdue', 'due_soon'].includes(p.aging.state));
      $('#chasePayouts').innerHTML = chase.length
        ? chase.slice(0, 5).map((p) => `<p><b>${esc(money(p.amount, p.currency))}</b> — ${esc(p.source)}<br><span class="pill ${p.aging.state === 'overdue' ? 'bad' : 'warn'}">${p.aging.state === 'overdue' ? `overdue ${p.aging.daysOverdue}d` : 'due soon'}</span> <span class="mut">due ${esc(p.dueDate || '—')}</span></p>`).join('')
        : '<p class="mut">Nothing overdue or due soon. <a href="/payouts">View payouts</a>.</p>';
    } catch (e) { showError(e); }
  }
  const seed = $('#seedBtn');
  if (seed) seed.addEventListener('click', async () => {
    try { await api('/api/demo/seed', { method: 'POST', body: '{}' }); toast('Sample data loaded'); load(); }
    catch (e) { showError(e); }
  });
  load();
})();
