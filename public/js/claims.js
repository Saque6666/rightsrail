'use strict';
(async () => {
  const { $, esc, api, money, toast, showError, emptyState } = window.RR;
  async function load() {
    const q = new URLSearchParams({ q: $('#q').value, kind: $('#kind').value, status: $('#status').value });
    try {
      const { claims } = await api('/api/claims?' + q);
      $('#claimsList').innerHTML = claims.length ? `<div class="grid c2">${claims.map((c) => `
        <article class="card">
          <p><span class="pill ${c.kind === 'ai-clone' || c.kind === 'piracy' ? 'bad' : 'gold'}">${esc(c.kind)}</span>
          <span class="pill">${esc(c.status)}</span>
          <span class="pill ${c.routing.route === 'evidence-pack-ready' ? 'ok' : 'warn'}">${esc(c.routing.route)}</span>
          <span class="pill">${esc(c.routing.priority)} priority</span></p>
          <h3>${esc(c.workTitle || 'No work linked')}</h3>
          <p><b>${esc(c.platform)}</b>${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">usage URL</a>` : ''}<br>
          ${esc(c.description || '')}</p>
          <p class="mut">${c.amountClaimed ? `Claiming ${esc(money(c.amountClaimed, c.currency))} · ` : ''}Evidence: ${c.evidence.length ? esc(c.evidence.join('; ')) : 'none attached'}</p>
          <p class="mut">${esc(c.routing.reasons.join(' '))}</p>
          <div class="toolbar">
            ${c.workId ? `<a class="btn ghost small" href="/api/works/${c.workId}/evidence-pack?download=1">Evidence pack</a>` : ''}
            <select data-status="${c.id}" aria-label="Update claim status">
              ${['open','reviewing','submitted','resolved','rejected'].map((s) => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </article>`).join('')}</div>`
        : emptyState('No claims match', 'No misuse to chase right now — or open a claim when you spot some.', '/claims/new', 'New claim');
      document.querySelectorAll('[data-status]').forEach((sel) => sel.addEventListener('change', async () => {
        try { await api('/api/claims/' + sel.dataset.status, { method: 'PUT', body: JSON.stringify({ status: sel.value }) });
          toast('Claim updated'); load(); } catch (e) { showError(e); }
      }));
    } catch (e) { showError(e); }
  }
  let t;
  for (const id of ['#q', '#kind', '#status'])
    $(id).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
  load();
})();
