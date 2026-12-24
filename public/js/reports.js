'use strict';
(async () => {
  const { $, esc, api, money, showError } = window.RR;
  const bars = (obj, fmt) => {
    const entries = Object.entries(obj);
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return entries.length ? entries.map(([k, v]) =>
      `<div class="bar-row"><span>${esc(k)}</span><span class="bar"><i style="width:${Math.round(v / max * 100)}%"></i></span><b>${esc(fmt ? fmt(v) : v)}</b></div>`).join('')
      : '<p class="mut">No data yet — load sample data from the dashboard.</p>';
  };
  try {
    const r = await api('/api/reports');
    const s = r.summary;
    $('#reportKpis').innerHTML = [
      ['Works', s.works], ['Avg health', s.works ? s.avgHealth + '/100' : '—'],
      ['Open claims', s.openClaims], ['Received', money(s.receivedTotal)],
    ].map(([l, v]) => `<article class="card"><div class="kpi-label">${esc(l)}</div><div class="kpi">${esc(v)}</div></article>`).join('');
    $('#healthBands').innerHTML = bars(r.healthBands);
    $('#aging').innerHTML = bars(r.payoutAging, (v) => money(v));
    $('#byType').innerHTML = bars(r.worksByType);
    $('#byClaim').innerHTML = '<h4>By kind</h4>' + bars(r.claimsByKind) + '<h4>By status</h4>' + bars(r.claimsByStatus);
  } catch (e) { showError(e); }
})();
