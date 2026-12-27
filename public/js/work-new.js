'use strict';
(() => {
  const { $, $$, esc, api, toast, showError } = window.RR;
  const rows = $('#splitRows');
  function addRow(name = '', role = '', percent = '') {
    const div = document.createElement('div');
    div.className = 'split-row';
    div.innerHTML = `<input placeholder="Owner name" value="${esc(name)}" aria-label="Owner name">
      <input placeholder="Role (master, publishing…)" value="${esc(role)}" aria-label="Role">
      <input type="number" min="0" max="100" step="0.01" placeholder="%" value="${esc(percent)}" aria-label="Percent">
      <button class="btn ghost small" type="button" aria-label="Remove owner">✕</button>`;
    div.querySelector('button').addEventListener('click', () => { div.remove(); total(); });
    div.addEventListener('input', total);
    rows.appendChild(div);
  }
  function splits() {
    return $$('.split-row', rows).map((r) => {
      const [name, role, percent] = $$('input', r).map((i) => i.value.trim());
      return { name, role, percent: Number(percent) };
    }).filter((s) => s.name || s.percent);
  }
  function total() {
    const sum = Math.round(splits().reduce((a, s) => a + (s.percent || 0), 0) * 100) / 100;
    const el = $('#splitTotal');
    el.textContent = `Total ${sum}%${sum === 100 ? ' ✓' : ` — needs ${Math.round((100 - sum) * 100) / 100}% more`}`;
    el.className = 'pill ' + (sum === 100 ? 'ok' : 'warn');
    return sum;
  }
  $('#mbLookup').addEventListener('click', async () => {
    const isrc = $('#isrc').value.trim();
    const out = $('#mbLookupResult');
    if (!isrc) { out.textContent = 'Enter an ISRC first.'; return; }
    out.textContent = 'Looking up on MusicBrainz…';
    try {
      const r = await api('/api/lookup/musicbrainz?isrc=' + encodeURIComponent(isrc));
      if (!r.recording) { out.textContent = 'No recording found for that ISRC.'; return; }
      if (!$('#title').value.trim()) $('#title').value = r.recording.title || '';
      if (r.recording.artist && !$('#creators').value.trim()) $('#creators').value = r.recording.artist;
      out.textContent = `Found live: ${r.recording.title} — ${r.recording.artist || 'unknown artist'}. Title/creators filled in where blank.`;
      toast('MusicBrainz match found');
    } catch (err) { out.textContent = ''; showError(err); }
  });
  addRow('', '', 100); total();
  $('#addSplit').addEventListener('click', () => addRow());
  $('#workForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (total() !== 100) { toast('Ownership splits must total exactly 100%'); return; }
    const creators = $('#creators').value.split('\n').map((line) => {
      const [name, role] = line.split(/—|-/).map((s) => (s || '').trim());
      return name ? { name, role: role || 'creator' } : null;
    }).filter(Boolean);
    try {
      const w = await api('/api/works', { method: 'POST', body: JSON.stringify({
        title: $('#title').value, type: $('#type').value, isrc: $('#isrc').value, iswc: $('#iswc').value,
        rightsHolder: $('#rightsHolder').value, territory: $('#territory').value,
        releaseDate: $('#releaseDate').value || null, status: $('#status').value,
        creators, splits: splits(), notes: $('#notes').value }) });
      toast(`Registered “${w.title}” — health ${w.health.score}/100`);
      location.href = '/works/' + w.id;
    } catch (err) { showError(err); }
  });
})();
