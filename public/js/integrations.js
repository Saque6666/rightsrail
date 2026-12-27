'use strict';
(async () => {
  const { $, esc, api, toast, showError } = window.RR;
  const $$ = (s) => [...document.querySelectorAll(s)];
  const pill = (status) => status === 'live' ? '<span class="pill ok">Live</span>'
    : status === 'needs-key' ? '<span class="pill warn">Needs key</span>'
    : '<span class="pill gold">Manual</span>';
  async function load() {
    try {
      const { integrations } = await api('/api/integrations');
      $('#integrationsList').innerHTML = `<div class="grid c2">${integrations.map((p) => `
        <article class="card"><p>${pill(p.status)} <span class="pill">${esc(p.kind)}</span></p>
        <h3>${esc(p.name)}</h3><p class="mut">${esc(p.description)}</p>
        <p class="mut">${esc(p.hint)}</p>
        <button class="btn small" type="button" data-sync="${esc(p.id)}">${p.status === 'manual' ? 'How to match' : p.status === 'needs-key' ? 'Check status' : 'Run live sync'}</button></article>`).join('')}</div>`;
      $$('[data-sync]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const r = await api(`/api/integrations/${b.dataset.sync}/sync`, { method: 'POST', body: '{}' });
          if (r.status === 'manual') {
            $('#syncResult').innerHTML = `<section class="card"><h3>${esc(r.name)} — manual matching</h3>
              <p>${esc(r.note)}</p><p class="mut">${esc(r.hint)}</p>
              <p class="mut">Works with a valid ISWC in your catalogue: <b>${r.worksWithIswc}</b>. Export an evidence pack from a work to take to the portal.</p></section>`;
            toast(`${r.name}: manual — no public API`);
          } else if (r.status === 'needs-key') {
            $('#syncResult').innerHTML = `<section class="card"><h3>${esc(r.name)} — needs keys</h3>
              <p>${esc(r.error)}</p><p class="mut">Set the keys in Vercel → Project → Settings → Environment Variables, then redeploy. No data was simulated.</p></section>`;
            toast(`${r.name} needs keys`);
          } else {
            const rows = (r.results || []).map((x) => {
              const title = x.recording ? `${esc(x.recording.title || '')} — ${esc(x.recording.artist || '')}` : x.track ? `${esc(x.track.name)} — ${esc((x.track.artists || []).join(', '))}` : x.title ? `${esc(x.title)} — ${esc(x.author || '')}` : '';
              return `<li>${esc(x.title || x.url || '')} — ${x.found ? `<b>found live</b>: ${title}` : `<span class="mut">not found live${x.error ? ` (${esc(x.error)})` : ''}</span>`}</li>`;
            }).join('');
            $('#syncResult').innerHTML = `<section class="card"><h3>${esc(r.name)} — live sync</h3>
              <p>Matched <b>${r.matchedWorks}</b> of ${r.totalWorks} works, checked live.</p>
              ${rows ? `<ul>${rows}</ul>` : `<p class="mut">${esc(r.note || '')}</p>`}
              <p class="mut">${esc(r.note || '')}</p></section>`;
            toast(`${r.name} live sync: ${r.matchedWorks} matched`);
          }
        } catch (e) { showError(e); } finally { b.disabled = false; }
      }));
    } catch (e) { showError(e); }
  }
  $('#mbForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const isrc = $('#mbIsrc').value.trim();
    if (!isrc) return;
    $('#mbResult').innerHTML = '<p class="mut">Looking up on MusicBrainz…</p>';
    try {
      const r = await api('/api/lookup/musicbrainz?isrc=' + encodeURIComponent(isrc));
      $('#mbResult').innerHTML = r.recording
        ? `<p><b>${esc(r.recording.title)}</b> — ${esc(r.recording.artist || 'unknown artist')}</p>
           <p class="mut">MusicBrainz ID ${esc(r.recording.mbid || '')} · ISRCs: ${esc((r.recording.isrcs || []).join(', '))}</p>
           ${r.recording.releases.length ? `<p class="mut">Releases: ${r.recording.releases.map((x) => esc(`${x.title || ''} (${x.date || 'no date'})`)).join('; ')}</p>` : ''}`
        : '<p class="mut">No recording found on MusicBrainz for that ISRC — check the code and try again.</p>';
    } catch (err) { showError(err); $('#mbResult').innerHTML = ''; }
  });
  load();
})();
