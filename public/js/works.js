'use strict';
(async () => {
  const { $, esc, api, showError, healthPill, healthBar, emptyState } = window.RR;
  const params = new URLSearchParams(location.search);
  if (params.get('q')) $('#q').value = params.get('q');
  async function load() {
    const q = new URLSearchParams({ q: $('#q').value, type: $('#type').value, status: $('#status').value, sort: $('#sort').value });
    $('#csvBtn').href = '/api/export.csv?' + q;
    try {
      const { works } = await api('/api/works?' + q);
      $('#worksList').innerHTML = works.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Work</th><th>Type</th><th>Identifiers</th><th>Splits</th><th>Metadata health</th><th>Status</th></tr></thead>
        <tbody>${works.map((w) => `<tr>
          <td><a href="/works/${w.id}"><b>${esc(w.title)}</b></a><br><span class="mut">${esc((w.creators || []).map((c) => c.name).join(', ') || 'No creators credited')}</span></td>
          <td><span class="pill">${esc(w.type)}</span></td>
          <td>${w.isrc ? `ISRC ${esc(w.isrc)}<br>` : ''}${w.iswc ? `ISWC ${esc(w.iswc)}` : ''}${!w.isrc && !w.iswc ? '<span class="mut">none yet</span>' : ''}</td>
          <td>${esc((w.splits || []).map((s) => `${s.name} ${s.percent}%`).join(' · ') || '—')}</td>
          <td>${healthBar(w.health)}${healthPill(w.health)}</td>
          <td><span class="pill ${w.status === 'registered' ? 'ok' : w.status === 'flagged' ? 'bad' : ''}">${esc(w.status)}</span></td>
        </tr>`).join('')}</tbody></table></div>`
        : emptyState('No works match', 'Try a different search, or register a new work to start proving ownership.', '/works/new', 'Register a work');
    } catch (e) { showError(e); }
  }
  let t;
  for (const id of ['#q', '#type', '#status', '#sort'])
    $(id).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
  const file = $('#csvFile');
  if (file) file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    const csv = await f.text();
    $('#importResult').innerHTML = '<p class="mut">Importing…</p>';
    try {
      const r = await api('/api/works/import', { method: 'POST', body: JSON.stringify({ csv }) });
      $('#importResult').innerHTML = `<div class="notice ${r.skipped ? 'coral' : ''}"><b>Imported ${r.created} work(s)</b>${r.skipped ? ` · skipped ${r.skipped} row(s)` : ''}.
        ${r.errors.length ? '<br>' + r.errors.map((e) => `Row ${e.row}${e.title ? ` “${esc(e.title)}”` : ''}: ${esc(e.message)}`).join('<br>') : ''}</div>`;
      if (r.created) { toast(`Imported ${r.created} work(s)`); load(); }
    } catch (e) { $('#importResult').innerHTML = `<div class="notice coral">${esc(e.message)}</div>`; }
    file.value = '';
  });
  load();
})();
