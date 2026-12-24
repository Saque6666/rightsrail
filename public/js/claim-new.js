'use strict';
(async () => {
  const { $, esc, api, toast, showError } = window.RR;
  try {
    const { works } = await api('/api/works');
    $('#workId').innerHTML = '<option value="">— link a registered work —</option>' +
      works.map((w) => `<option value="${w.id}">${esc(w.title)} (health ${w.health.score})</option>`).join('');
  } catch (e) { showError(e); }
  $('#claimForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const c = await api('/api/claims', { method: 'POST', body: JSON.stringify({
        workId: $('#workId').value || null, kind: $('#kind').value, platform: $('#platform').value,
        url: $('#url').value, amountClaimed: $('#amountClaimed').value, currency: $('#currency').value,
        description: $('#description').value, evidence: $('#evidence').value }) });
      toast(`Claim opened — route: ${c.routing.route}`);
      location.href = '/claims';
    } catch (err) { showError(err); }
  });
})();
