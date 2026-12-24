'use strict';
(async () => {
  const { $, esc, api, toast, showError, emptyState } = window.RR;
  async function load() {
    try {
      const { setlists } = await api('/api/setlists');
      $('#setlistsList').innerHTML = setlists.length ? `<div class="grid c2">${setlists.map((l) => `
        <article class="card"><p><span class="pill ${l.status === 'submitted' ? 'ok' : 'warn'}">${esc(l.status)}</span>
        <span class="mut">${esc(l.date || 'date TBC')}${l.venue ? ' · ' + esc(l.venue) : ''}</span></p>
        <h3>${esc(l.eventName)}</h3>
        <ol>${l.songs.map((s) => `<li>${esc(s.title)}${s.workId ? ' <span class="pill ok">registered work</span>' : ''}</li>`).join('')}</ol>
        <p class="mut">${l.songs.length} songs · report this setlist to the venue/society so performance royalties match.</p></article>`).join('')}</div>`
        : emptyState('No setlists logged', 'Log your next show above — unreported setlists are unclaimed performance royalties.', null);
    } catch (e) { showError(e); }
  }
  $('#setlistForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/setlists', { method: 'POST', body: JSON.stringify({
        eventName: $('#eventName').value, venue: $('#venue').value, date: $('#date').value || null,
        songs: $('#songs').value, status: $('#status').value }) });
      toast('Setlist saved'); e.target.reset(); load();
    } catch (err) { showError(err); }
  });
  load();
})();
