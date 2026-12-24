'use strict';
(async () => {
  const { $, esc, api, money, toast, showError, emptyState } = window.RR;
  async function load() {
    try {
      const [{ payouts, summary }, { works }] = await Promise.all([api('/api/payouts'), api('/api/works')]);
      const workTitle = Object.fromEntries(works.map((w) => [w.id, w.title]));
      $('#workId').innerHTML = '<option value="">— any / catalogue —</option>' +
        works.map((w) => `<option value="${w.id}">${esc(w.title)}</option>`).join('');
      $('#payoutKpis').innerHTML = [
        ['Expected', money(summary.expectedTotal)], ['Overdue', money(summary.overdueTotal)],
        ['Received', money(summary.receivedTotal)], ['Overdue count', summary.overdueCount],
      ].map(([l, v]) => `<article class="card"><div class="kpi-label">${esc(l)}</div><div class="kpi">${esc(v)}</div></article>`).join('');
      const order = { overdue: 0, due_soon: 1, expected: 2, received: 3 };
      const rows = [...payouts].sort((a, b) => order[a.aging.state] - order[b.aging.state]);
      $('#payoutsList').innerHTML = rows.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Source</th><th>Work</th><th>Amount</th><th>Due</th><th>Aging</th><th></th></tr></thead>
        <tbody>${rows.map((p) => `<tr>
          <td><b>${esc(p.source)}</b>${p.reference ? `<br><span class="mut">${esc(p.reference)}</span>` : ''}</td>
          <td>${esc(workTitle[p.workId] || '—')}</td><td><b>${esc(money(p.amount, p.currency))}</b></td>
          <td>${esc(p.dueDate || '—')}${p.paidDate ? `<br><span class="mut">paid ${esc(p.paidDate)}</span>` : ''}</td>
          <td><span class="pill ${p.aging.state === 'overdue' ? 'bad' : p.aging.state === 'due_soon' ? 'warn' : p.aging.state === 'received' ? 'ok' : ''}">${
            p.aging.state === 'overdue' ? `overdue ${p.aging.daysOverdue}d (${p.aging.bucket})`
            : p.aging.state === 'due_soon' ? `due in ${p.aging.daysUntilDue}d`
            : p.aging.state === 'received' ? (p.aging.daysLate ? `received ${p.aging.daysLate}d late` : 'received')
            : 'expected'}</span></td>
          <td>${p.aging.state !== 'received' ? `<button class="btn ghost small" data-received="${p.id}" type="button">Mark received</button>` : ''}</td>
        </tr>`).join('')}</tbody></table></div>`
        : emptyState('No payouts tracked', 'Add your first expected royalty, sync fee or revenue share above.', null);
      document.querySelectorAll('[data-received]').forEach((b) => b.addEventListener('click', async () => {
        try { await api(`/api/payouts/${b.dataset.received}/received`, { method: 'POST', body: '{}' });
          toast('Payout marked received'); load(); } catch (e) { showError(e); }
      }));
    } catch (e) { showError(e); }
  }
  $('#payoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/payouts', { method: 'POST', body: JSON.stringify({
        source: $('#source').value, workId: $('#workId').value || null, amount: $('#amount').value,
        currency: $('#currency').value, dueDate: $('#dueDate').value || null, reference: $('#reference').value }) });
      toast('Payout added'); e.target.reset(); $('#currency').value = 'USD'; load();
    } catch (err) { showError(err); }
  });
  load();
})();
