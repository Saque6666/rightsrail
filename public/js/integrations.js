'use strict';
(async () => {
  const { $, esc, api, toast, showError } = window.RR;
  async function load() {
    try {
      const { integrations } = await api('/api/integrations');
      $('#integrationsList').innerHTML = `<div class="grid c2">${integrations.map((p) => `
        <article class="card"><p><span class="pill gold">Mock</span> <span class="pill">${esc(p.kind)}</span></p>
        <h3>${esc(p.name)}</h3><p class="mut">${esc(p.description)}</p>
        <p class="mut">${esc(p.hint)}</p>
        <button class="btn small" type="button" data-sync="${esc(p.id)}">Run mock sync</button></article>`).join('')}</div>`;
      $$('[data-sync]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const r = await api(`/api/integrations/${b.dataset.sync}/sync`, { method: 'POST', body: '{}' });
          $('#syncResult').innerHTML = `<section class="card"><h3>${esc(r.name)} — mock sync</h3>
            <p>Matched <b>${r.matchedWorks}</b> of ${r.totalWorks} works · ${r.usageEvents} simulated usage events · ${r.unmatchedWorks} unmatched (add a valid ISRC/ISWC).</p>
            <p>${r.matchedTitles.length ? 'Matched: ' + esc(r.matchedTitles.join(', ')) : 'No works matched yet — register a work with an ISRC/ISWC first.'}</p>
            <p class="mut">${esc(r.note)}</p></section>`;
          toast(`${r.name} mock sync: ${r.matchedWorks} matched`);
        } catch (e) { showError(e); } finally { b.disabled = false; }
      }));
    } catch (e) { showError(e); }
  }
  function $$ (s) { return [...document.querySelectorAll(s)]; }
  load();
})();
