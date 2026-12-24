'use strict';
(async () => {
  const { $, esc, api, money, toast, showError, healthPill, healthBar } = window.RR;
  const id = location.pathname.split('/').pop();
  try {
    const w = await api('/api/works/' + encodeURIComponent(id));
    document.title = `${w.title} · RightsRail`;
    const crumb = $('#crumbCurrent'); if (crumb) crumb.textContent = w.title;
    $('#workDetail').innerHTML = `
    <div class="page-head"><div><h1>${esc(w.title)}</h1>
      <p><span class="pill">${esc(w.type)}</span> <span class="pill ${w.status === 'registered' ? 'ok' : w.status === 'flagged' ? 'bad' : ''}">${esc(w.status)}</span> ${healthPill(w.health)}</p></div>
      <div class="toolbar">
        <a class="btn ghost" href="/api/works/${w.id}/evidence-pack?download=1">Download evidence pack</a>
        <a class="btn ghost" href="/claims/new">New claim</a>
        <button class="btn ghost" id="deleteBtn" type="button">Delete</button>
      </div></div>
    <div class="grid c2">
      <section class="card"><h3>Metadata health ${w.health.score}/100</h3>${healthBar(w.health)}
        <ul class="checklist">${w.health.checks.map((c) => `<li>${c.ok ? '✓' : '✗'} <b>${esc(c.label)}</b> (${c.points}/${c.max})${c.hint ? `<br><span class="mut">${esc(c.hint)}</span>` : ''}</li>`).join('')}</ul>
        ${w.fixes.length ? `<h3>Fix next — worth ${w.fixes.reduce((a, f) => a + f.points, 0)} points</h3><ol>${w.fixes.map((f) => `<li><b>${esc(f.label)}</b> — ${esc(f.fix)}</li>`).join('')}</ol>` : '<p><span class="pill ok">Claim-ready — no fixes needed</span></p>'}</section>
      <section class="card"><h3>Registration</h3>
        <p><b>ISRC:</b> ${esc(w.isrc || '—')}<br><b>ISWC:</b> ${esc(w.iswc || '—')}<br>
        <b>Rights holder:</b> ${esc(w.rightsHolder || '—')}<br><b>Territory:</b> ${esc(w.territory || '—')}<br>
        <b>Release date:</b> ${esc(w.releaseDate || '—')}</p>
        <h3>Creators</h3><p>${(w.creators || []).map((c) => `${esc(c.name)} <span class="mut">(${esc(c.role)})</span>`).join('<br>') || '<span class="mut">None credited yet</span>'}</p>
        ${w.notes ? `<h3>Notes</h3><p>${esc(w.notes)}</p>` : ''}</section>
      <section class="card"><h3>Ownership splits — total ${w.splitsCheck.total}%</h3>
        ${(w.splits || []).map((s) => `<div class="bar-row"><span>${esc(s.name)}<br><span class="mut">${esc(s.role)}</span></span><span class="bar"><i style="width:${s.percent}%"></i></span><b>${s.percent}%</b></div>`).join('') || '<p class="mut">No splits recorded.</p>'}
        ${w.splitsCheck.valid ? '<p><span class="pill ok">Splits valid = 100%</span></p>' : `<p><span class="pill bad">${esc(w.splitsCheck.errors.join('; '))}</span></p>`}</section>
      <section class="card"><h3>Claims &amp; payouts</h3>
        <p><b>Claims:</b> ${w.claims.length ? w.claims.map((c) => `${esc(c.kind)} on ${esc(c.platform)} (${esc(c.status)}, ${esc(c.routing.route)})`).join('<br>') : '<span class="mut">none</span>'}</p>
        <p><b>Payouts:</b> ${w.payouts.length ? w.payouts.map((p) => `${esc(money(p.amount, p.currency))} — ${esc(p.source)} (${esc(p.aging.state)})`).join('<br>') : '<span class="mut">none</span>'}</p>
        <div class="notice">The evidence pack bundles this registration, splits, claims and payouts with a submission checklist. RightsRail does not file takedowns or give legal advice.</div></section>
    </div>
    <section class="card" style="margin-top:16px"><h3>Fix metadata</h3>
      <form id="editForm"><div class="grid c3">
        <div class="field"><label>ISRC</label><input name="isrc" value="${esc(w.isrc || '')}"></div>
        <div class="field"><label>ISWC</label><input name="iswc" value="${esc(w.iswc || '')}"></div>
        <div class="field"><label>Rights holder</label><input name="rightsHolder" value="${esc(w.rightsHolder || '')}"></div>
        <div class="field"><label>Territory</label><input name="territory" value="${esc(w.territory || 'Worldwide')}"></div>
        <div class="field"><label>Release date</label><input name="releaseDate" type="date" value="${esc(w.releaseDate || '')}"></div>
        <div class="field"><label>Status</label><select name="status">${['draft','registered','flagged','archived'].map((s) => `<option ${s === w.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      </div><button class="btn" type="submit">Save fixes</button></form></section>`;
    $('#editForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      try { const u = await api('/api/works/' + w.id, { method: 'PUT', body: JSON.stringify({ ...w, ...data }) });
        toast(`Saved — health now ${u.health.score}/100`); location.reload(); }
      catch (err) { showError(err); }
    });
    $('#deleteBtn').addEventListener('click', async () => {
      if (!confirm(`Delete “${w.title}” from the registry?`)) return;
      try { await api('/api/works/' + w.id, { method: 'DELETE' }); toast('Work deleted'); location.href = '/works'; }
      catch (err) { showError(err); }
    });
  } catch (e) {
    $('#workDetail').innerHTML = `<div class="empty card"><div class="big">Work not found</div><p>${esc(e.message)}</p><a class="btn" href="/works">Back to registry</a></div>`;
  }
})();
