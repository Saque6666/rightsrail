// RightsRail core — pure logic, zero dependencies.
// Entertainment rights & revenue trust layer: works registry, ownership
// splits, metadata health, usage/piracy/AI-clone claims, live setlists,
// payout tracking and evidence packs. Honest limits: this is a demo
// workspace with ephemeral storage, not legal advice, and claims here are
// evidence packs — RightsRail does not file takedowns for you.
import { randomUUID } from 'node:crypto';

export class ValidationError extends Error {}
const DAY = 86400000;
export const WORK_TYPES = ['music', 'film', 'video', 'live', 'other'];
export const WORK_STATUSES = ['draft', 'registered', 'flagged', 'archived'];
export const CLAIM_KINDS = ['usage', 'piracy', 'ai-clone', 'missing-credit', 'other'];
export const CLAIM_STATUSES = ['open', 'reviewing', 'submitted', 'resolved', 'rejected'];
export const PAYOUT_STATUSES = ['expected', 'received'];
const req = (v, name) => { const s = String(v ?? '').trim(); if (!s) throw new ValidationError(`${name} is required`); return s; };
const opt = (v) => { const s = String(v ?? '').trim(); return s || null; };
const num = (v, name, { min = null } = {}) => {
  const n = Number(v); if (!Number.isFinite(n)) throw new ValidationError(`${name} must be a number`);
  if (min !== null && n < min) throw new ValidationError(`${name} must be at least ${min}`); return n;
};
const oneOf = (v, list, name, fallback) => {
  const s = String(v ?? fallback ?? '').trim().toLowerCase();
  if (!list.includes(s)) throw new ValidationError(`${name} must be one of: ${list.join(', ')}`);
  return s;
};
const isoDate = (v, name) => {
  if (!v) return null; const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ValidationError(`${name} must be a valid date`);
  return d.toISOString().slice(0, 10);
};

// ---------- identifiers & metadata ----------
export const ISRC_RE = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/; // CC-XXX-YY-NNNNN, hyphens stripped
export const ISWC_RE = /^T\d{10}$/; // T-XXX.XXX.XXX-C, punctuation stripped
export const normalizeIsrc = (v) => opt(v)?.toUpperCase().replace(/[\s-]/g, '') || null;
export const normalizeIswc = (v) => opt(v)?.toUpperCase().replace(/[\s.-]/g, '') || null;
export const isValidIsrc = (v) => !!v && ISRC_RE.test(normalizeIsrc(v) || '');
export const isValidIswc = (v) => !!v && ISWC_RE.test(normalizeIswc(v) || '');

// ---------- ownership splits ----------
export function validateSplits(splits) {
  const errors = [];
  if (!Array.isArray(splits) || splits.length === 0) return { valid: false, total: 0, errors: ['at least one ownership split is required'] };
  const seen = new Set(); let total = 0;
  for (const s of splits) {
    const name = String(s?.name ?? '').trim();
    const pct = Number(s?.percent);
    if (!name) errors.push('every split needs a name');
    else if (seen.has(name.toLowerCase())) errors.push(`duplicate split for ${name}`);
    else seen.add(name.toLowerCase());
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) errors.push(`split for ${name || '(unnamed)'} must be > 0 and ≤ 100`);
    else total += pct;
  }
  total = Math.round(total * 100) / 100;
  if (Math.abs(total - 100) > 0.01) errors.push(`splits must total exactly 100% (currently ${total}%)`);
  return { valid: errors.length === 0, total, errors };
}
export function normalizeSplits(splits) {
  if (!Array.isArray(splits)) return [];
  return splits.map((s) => ({ name: String(s?.name ?? '').trim(), role: opt(s?.role) || 'owner',
    percent: Math.round(Number(s?.percent) * 100) / 100 })).filter((s) => s.name || s.percent);
}

// ---------- metadata health ----------
// Ordered, actionable fixes for every failed health check.
export function healthFixes(work) {
  return metadataHealth(work).checks.filter((c) => !c.ok)
    .map((c) => ({ key: c.key, label: c.label, points: c.max, fix: c.hint }));
}

export function metadataHealth(work) {
  const checks = [];
  const add = (key, label, points, ok, hint) => checks.push({ key, label, points: ok ? points : 0, max: points, ok: !!ok, hint: ok ? null : hint });
  add('title', 'Title', 15, !!String(work?.title ?? '').trim(), 'Add the official title exactly as released.');
  add('type', 'Work type', 5, WORK_TYPES.includes(work?.type), 'Choose music, film, video, live or other.');
  const recording = ['music', 'video', 'live'].includes(work?.type);
  add('isrc', 'ISRC (recording code)', 20, isValidIsrc(work?.isrc),
    recording ? 'Add a valid 12-character ISRC (e.g. USRC17607839).' : 'Add an ISRC if this work has a recording.');
  add('iswc', 'ISWC (composition code)', 15, isValidIswc(work?.iswc), 'Add a valid ISWC (T + 10 digits) for the underlying composition.');
  add('creators', 'Creators credited', 15, Array.isArray(work?.creators) && work.creators.some((c) => String(c?.name ?? '').trim()),
    'Credit at least one creator with a role (writer, performer, director…).');
  const splits = validateSplits(work?.splits || []);
  add('splits', 'Ownership splits = 100%', 15, splits.valid, splits.errors[0] || 'Make ownership splits total exactly 100%.');
  add('rights', 'Rights holder & territory', 10, !!opt(work?.rightsHolder) && !!opt(work?.territory),
    'Name the rights holder and the territory the rights cover (e.g. Worldwide).');
  add('release', 'Release date', 5, !!work?.releaseDate, 'Add the first release / publication date.');
  const score = checks.reduce((a, c) => a + c.points, 0);
  const grade = score >= 90 ? 'claim-ready' : score >= 70 ? 'strong' : score >= 45 ? 'needs-work' : 'at-risk';
  return { score, grade, checks, missing: checks.filter((c) => !c.ok).map((c) => c.key) };
}

// ---------- claim routing ----------
export function claimRouting(claim, work) {
  const health = work ? metadataHealth(work) : null;
  const evidence = Array.isArray(claim?.evidence) ? claim.evidence.filter((e) => String(e).trim()) : [];
  const amount = Number(claim?.amountClaimed || 0);
  let priority = 'normal';
  if (claim?.kind === 'piracy' || claim?.kind === 'ai-clone') priority = 'high';
  if (amount >= 10000) priority = 'urgent'; else if (amount >= 1000 && priority === 'normal') priority = 'high';
  const reasons = [];
  let route;
  if (!work) { route = 'needs-work-link'; reasons.push('Link the claim to a registered work first.'); }
  else if (health.score < 70) { route = 'fix-metadata-first'; reasons.push(`Metadata health is ${health.score}/100 — fix ${health.missing.join(', ')} before submitting, or the claim is easy to dispute.`); }
  else if (evidence.length === 0 || !opt(claim?.url)) { route = 'needs-evidence'; reasons.push('Add the infringing/usage URL and at least one evidence item (screenshot, timestamp, match report).'); }
  else if (claim?.kind === 'ai-clone') { route = 'manual-review'; reasons.push('AI-clone claims need human review of voice/likeness evidence before any platform submission.'); }
  else { route = 'evidence-pack-ready'; reasons.push('Metadata is strong and evidence is attached — export the evidence pack and submit it to the platform/collecting society yourself.'); }
  return { route, priority, reasons, healthScore: health?.score ?? null,
    note: 'RightsRail prepares evidence packs. It does not file takedowns or give legal advice.' };
}

// ---------- payout aging ----------
export function payoutAging(payout, now = Date.now()) {
  if (payout?.status === 'received' || payout?.paidDate) {
    const late = payout.dueDate && payout.paidDate
      ? Math.max(0, Math.floor((new Date(payout.paidDate) - new Date(payout.dueDate)) / DAY)) : 0;
    return { state: 'received', bucket: 'paid', daysOverdue: 0, daysLate: late };
  }
  if (!payout?.dueDate) return { state: 'expected', bucket: 'no-due-date', daysOverdue: 0, daysLate: 0 };
  const diff = Math.floor((new Date(payout.dueDate).getTime() - now) / DAY);
  if (diff < 0) {
    const d = -diff;
    return { state: 'overdue', bucket: d <= 30 ? '1-30' : d <= 60 ? '31-60' : '60+', daysOverdue: d, daysLate: 0 };
  }
  if (diff <= 7) return { state: 'due_soon', bucket: 'due-soon', daysOverdue: 0, daysLate: 0, daysUntilDue: diff };
  return { state: 'expected', bucket: 'current', daysOverdue: 0, daysLate: 0, daysUntilDue: diff };
}

// ---------- store ----------
const stamp = () => new Date().toISOString();
export class Store {
  constructor() { this.works = new Map(); this.claims = new Map(); this.payouts = new Map(); this.setlists = new Map(); }
  static fromJSON(data) {
    const s = new Store();
    for (const w of data?.works || []) s.works.set(w.id, w);
    for (const c of data?.claims || []) s.claims.set(c.id, c);
    for (const p of data?.payouts || []) s.payouts.set(p.id, p);
    for (const l of data?.setlists || []) s.setlists.set(l.id, l);
    return s;
  }
  toJSON() { return { works: [...this.works.values()], claims: [...this.claims.values()],
    payouts: [...this.payouts.values()], setlists: [...this.setlists.values()] }; }
  get isEmpty() { return this.works.size === 0 && this.claims.size === 0; }

  createWork(input = {}) {
    const splits = normalizeSplits(input.splits);
    if (input.splits !== undefined && splits.length) {
      const v = validateSplits(splits);
      if (!v.valid) throw new ValidationError(v.errors.join('; '));
    }
    const work = {
      id: randomUUID(), title: req(input.title, 'title'),
      type: oneOf(input.type, WORK_TYPES, 'type', 'music'),
      status: oneOf(input.status, WORK_STATUSES, 'status', 'draft'),
      isrc: normalizeIsrc(input.isrc), iswc: normalizeIswc(input.iswc),
      creators: (Array.isArray(input.creators) ? input.creators : [])
        .map((c) => typeof c === 'string' ? { name: c.trim(), role: 'creator' }
          : { name: String(c?.name ?? '').trim(), role: opt(c?.role) || 'creator' }).filter((c) => c.name),
      splits, rightsHolder: opt(input.rightsHolder), territory: opt(input.territory) || 'Worldwide',
      releaseDate: isoDate(input.releaseDate, 'releaseDate'), notes: opt(input.notes),
      createdAt: stamp(), updatedAt: stamp(),
    };
    if (work.isrc && !isValidIsrc(work.isrc)) throw new ValidationError('ISRC must be 12 characters: 2-letter country, 3-char registrant, 2-digit year, 5-digit designation');
    if (work.iswc && !isValidIswc(work.iswc)) throw new ValidationError('ISWC must be T followed by 10 digits');
    this.works.set(work.id, work); return work;
  }
  getWork(id) { const w = this.works.get(id); if (!w) throw new ValidationError('work not found'); return w; }
  updateWork(id, input = {}) {
    const w = this.getWork(id);
    const merged = { ...w, ...input, id: w.id, createdAt: w.createdAt };
    const splits = normalizeSplits(merged.splits);
    if (splits.length) { const v = validateSplits(splits); if (!v.valid) throw new ValidationError(v.errors.join('; ')); }
    Object.assign(w, { title: req(merged.title, 'title'),
      type: oneOf(merged.type, WORK_TYPES, 'type', 'music'),
      status: oneOf(merged.status, WORK_STATUSES, 'status', 'draft'),
      isrc: normalizeIsrc(merged.isrc), iswc: normalizeIswc(merged.iswc),
      creators: merged.creators || [], splits, rightsHolder: opt(merged.rightsHolder),
      territory: opt(merged.territory) || 'Worldwide',
      releaseDate: isoDate(merged.releaseDate, 'releaseDate'), notes: opt(merged.notes), updatedAt: stamp() });
    if (w.isrc && !isValidIsrc(w.isrc)) throw new ValidationError('invalid ISRC');
    if (w.iswc && !isValidIswc(w.iswc)) throw new ValidationError('invalid ISWC');
    return w;
  }
  deleteWork(id) { this.getWork(id); this.works.delete(id); return { deleted: id }; }
  listWorks() { return [...this.works.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

  createClaim(input = {}) {
    const work = input.workId ? this.getWork(input.workId) : null;
    const claim = { id: randomUUID(), workId: work?.id || null,
      kind: oneOf(input.kind, CLAIM_KINDS, 'kind', 'usage'),
      platform: req(input.platform, 'platform'), url: opt(input.url),
      description: opt(input.description),
      amountClaimed: input.amountClaimed === undefined || input.amountClaimed === '' ? 0 : num(input.amountClaimed, 'amountClaimed', { min: 0 }),
      currency: (opt(input.currency) || 'USD').toUpperCase().slice(0, 3),
      status: oneOf(input.status, CLAIM_STATUSES, 'status', 'open'),
      evidence: (Array.isArray(input.evidence) ? input.evidence : String(input.evidence || '').split('\n'))
        .map((e) => String(e).trim()).filter(Boolean),
      createdAt: stamp(), updatedAt: stamp() };
    this.claims.set(claim.id, claim); return claim;
  }
  getClaim(id) { const c = this.claims.get(id); if (!c) throw new ValidationError('claim not found'); return c; }
  updateClaim(id, input = {}) {
    const c = this.getClaim(id);
    if (input.status !== undefined) c.status = oneOf(input.status, CLAIM_STATUSES, 'status');
    if (input.evidence !== undefined) c.evidence = (Array.isArray(input.evidence) ? input.evidence : String(input.evidence).split('\n')).map((e) => String(e).trim()).filter(Boolean);
    if (input.url !== undefined) c.url = opt(input.url);
    if (input.description !== undefined) c.description = opt(input.description);
    c.updatedAt = stamp(); return c;
  }
  listClaims() { return [...this.claims.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

  createPayout(input = {}) {
    const p = { id: randomUUID(), workId: input.workId ? this.getWork(input.workId).id : null,
      source: req(input.source, 'source'), amount: num(input.amount, 'amount', { min: 0 }),
      currency: (opt(input.currency) || 'USD').toUpperCase().slice(0, 3),
      dueDate: isoDate(input.dueDate, 'dueDate'), paidDate: isoDate(input.paidDate, 'paidDate'),
      status: input.paidDate ? 'received' : oneOf(input.status, PAYOUT_STATUSES, 'status', 'expected'),
      reference: opt(input.reference), createdAt: stamp(), updatedAt: stamp() };
    this.payouts.set(p.id, p); return p;
  }
  markPayoutReceived(id, input = {}) {
    const p = this.payouts.get(id); if (!p) throw new ValidationError('payout not found');
    p.status = 'received'; p.paidDate = isoDate(input.paidDate, 'paidDate') || stamp().slice(0, 10);
    if (input.reference) p.reference = opt(input.reference);
    p.updatedAt = stamp(); return p;
  }
  listPayouts() { return [...this.payouts.values()].sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))); }

  createSetlist(input = {}) {
    const songs = (Array.isArray(input.songs) ? input.songs : String(input.songs || '').split('\n'))
      .map((s) => typeof s === 'string' ? { title: s.trim(), workId: null }
        : { title: String(s?.title ?? '').trim(), workId: s?.workId || null }).filter((s) => s.title);
    if (!songs.length) throw new ValidationError('a setlist needs at least one song');
    const l = { id: randomUUID(), eventName: req(input.eventName, 'eventName'),
      venue: opt(input.venue), date: isoDate(input.date, 'date'), songs,
      status: oneOf(input.status, ['draft', 'submitted'], 'status', 'draft'),
      createdAt: stamp(), updatedAt: stamp() };
    this.setlists.set(l.id, l); return l;
  }
  listSetlists() { return [...this.setlists.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))); }

  summary(now = Date.now()) {
    const works = this.listWorks(), claims = this.listClaims(), payouts = this.listPayouts();
    const health = works.map((w) => metadataHealth(w).score);
    const aging = payouts.map((p) => ({ p, a: payoutAging(p, now) }));
    return {
      works: works.length, registered: works.filter((w) => w.status === 'registered').length,
      avgHealth: health.length ? Math.round(health.reduce((a, b) => a + b, 0) / health.length) : 0,
      claimReady: works.filter((w) => metadataHealth(w).score >= 90).length,
      openClaims: claims.filter((c) => ['open', 'reviewing'].includes(c.status)).length,
      claimsAtRisk: claims.filter((c) => c.status === 'open' && claimRouting(c, c.workId ? this.works.get(c.workId) : null).route !== 'evidence-pack-ready').length,
      expectedTotal: aging.filter((x) => x.a.state !== 'received').reduce((a, x) => a + x.p.amount, 0),
      overdueTotal: aging.filter((x) => x.a.state === 'overdue').reduce((a, x) => a + x.p.amount, 0),
      overdueCount: aging.filter((x) => x.a.state === 'overdue').length,
      receivedTotal: aging.filter((x) => x.a.state === 'received').reduce((a, x) => a + x.p.amount, 0),
      setlists: this.setlists.size,
    };
  }
  reports(now = Date.now()) {
    const byType = {}; for (const w of this.works.values()) byType[w.type] = (byType[w.type] || 0) + 1;
    const byKind = {}; for (const c of this.claims.values()) byKind[c.kind] = (byKind[c.kind] || 0) + 1;
    const byStatus = {}; for (const c of this.claims.values()) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    const agingBuckets = { current: 0, 'due-soon': 0, '1-30': 0, '31-60': 0, '60+': 0, paid: 0, 'no-due-date': 0 };
    for (const p of this.payouts.values()) agingBuckets[payoutAging(p, now).bucket] += p.amount;
    const healthBands = { 'claim-ready': 0, strong: 0, 'needs-work': 0, 'at-risk': 0 };
    for (const w of this.works.values()) healthBands[metadataHealth(w).grade] += 1;
    return { summary: this.summary(now), worksByType: byType, claimsByKind: byKind,
      claimsByStatus: byStatus, payoutAging: agingBuckets, healthBands };
  }
  evidencePack(workId) {
    const work = this.getWork(workId);
    const claims = this.listClaims().filter((c) => c.workId === workId);
    const payouts = this.listPayouts().filter((p) => p.workId === workId);
    return { service: 'rightsrail', exportedAt: stamp(), work: publicWork(work),
      claims: claims.map((c) => publicClaim(c, work)), payouts: payouts.map((p) => publicPayout(p)),
      checklist: ['Official title and identifiers (ISRC/ISWC) as registered',
        'Ownership splits totalling 100% with every owner named',
        'Infringing/usage URL with date-stamped evidence',
        'Your identity/rights-holder proof for the platform or society',
        'Submit through the platform or collecting society yourself — RightsRail does not file for you'],
      disclaimer: 'Evidence pack only. Not legal advice and not a takedown filing.' };
  }
}

export const publicWork = (w) => ({ ...w, health: metadataHealth(w), fixes: healthFixes(w), splitsCheck: validateSplits(w.splits || []) });
export const publicClaim = (c, work) => ({ ...c, workTitle: work?.title || null, routing: claimRouting(c, work || null) });
export const publicPayout = (p, now) => ({ ...p, aging: payoutAging(p, now) });

export function filterWorks(works, { q = '', type = '', status = '', sort = 'newest' } = {}) {
  const needle = q.trim().toLowerCase();
  let rows = works.filter((w) => (!type || w.type === type) && (!status || w.status === status) &&
    (!needle || [w.title, w.isrc, w.iswc, w.rightsHolder, ...(w.creators || []).map((c) => c.name)]
      .join(' ').toLowerCase().includes(needle)));
  if (sort === 'health') rows = [...rows].sort((a, b) => metadataHealth(b).score - metadataHealth(a).score);
  else if (sort === 'title') rows = [...rows].sort((a, b) => a.title.localeCompare(b.title));
  else rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return rows;
}
export function filterClaims(claims, { q = '', kind = '', status = '' } = {}) {
  const needle = q.trim().toLowerCase();
  return claims.filter((c) => (!kind || c.kind === kind) && (!status || c.status === status) &&
    (!needle || [c.platform, c.url, c.description, c.kind].join(' ').toLowerCase().includes(needle)));
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function worksToCsv(works) {
  const head = ['id', 'title', 'type', 'status', 'isrc', 'iswc', 'creators', 'splits', 'rights_holder', 'territory', 'release_date', 'health_score'];
  const lines = works.map((w) => [w.id, w.title, w.type, w.status, w.isrc, w.iswc,
    (w.creators || []).map((c) => `${c.name} (${c.role})`).join('; '),
    (w.splits || []).map((s) => `${s.name} ${s.percent}%`).join('; '),
    w.rightsHolder, w.territory, w.releaseDate, metadataHealth(w).score].map(csvCell).join(','));
  return [head.join(','), ...lines].join('\n') + '\n';
}
export const WORKS_CSV_TEMPLATE =
  'title,type,status,isrc,iswc,creators,splits,rights_holder,territory,release_date,notes\n' +
  'Midnight Signal,music,registered,USRC17607839,T0345246801,"Aria Vale (writer/performer); Jonas Kade (producer)","Aria Vale 60%; Jonas Kade 40%",Vale Records,Worldwide,2026-01-01,Example row — replace with your catalogue\n';

// ---------- catalog CSV import ----------
export function parseCsvText(text) {
  const rows = []; let row = [], field = '', quoted = false;
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}
const parseCreatorsCsv = (v) => String(v || '').split(';').map((part) => {
  const m = part.trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? { name: m[1].trim(), role: m[2].trim() } : { name: part.trim(), role: 'creator' };
}).filter((c) => c.name);
const parseSplitsCsv = (v) => String(v || '').split(';').map((part) => {
  const m = part.trim().match(/^(.*?)\s+([\d.]+)\s*%?\s*$/);
  return m ? { name: m[1].trim(), percent: Number(m[2]) } : null;
}).filter(Boolean);
export function parseWorksCsv(text) {
  const rows = parseCsvText(text);
  if (!rows.length) return { works: [], errors: [{ row: 0, message: 'CSV is empty' }] };
  const head = rows[0].map((h) => String(h).trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const idx = (name) => head.indexOf(name);
  if (idx('title') === -1) return { works: [], errors: [{ row: 1, message: 'CSV header must include a title column' }] };
  const works = [], errors = [];
  rows.slice(1).forEach((r, i) => {
    const get = (name) => (idx(name) === -1 ? '' : (r[idx(name)] ?? '').trim());
    const input = { title: get('title'), type: get('type') || 'music', status: get('status') || 'draft',
      isrc: get('isrc'), iswc: get('iswc'), creators: parseCreatorsCsv(get('creators')),
      splits: parseSplitsCsv(get('splits')), rightsHolder: get('rights_holder') || get('rights-holder'),
      territory: get('territory'), releaseDate: get('release_date'), notes: get('notes') };
    // Validate without persisting: reuse the same rules createWork applies.
    try {
      const probe = new Store(); probe.createWork(input);
      works.push(input);
    } catch (e) { errors.push({ row: i + 2, title: input.title || '(untitled)', message: e.message }); }
  });
  return { works, errors };
}
export function importWorks(store, text) {
  const { works, errors } = parseWorksCsv(text);
  const created = works.map((input) => store.createWork(input));
  return { created: created.length, createdTitles: created.map((w) => w.title),
    skipped: errors.length, errors };
}

// ---------- reports / claims / payouts CSV ----------
export function claimsToCsv(claims, worksById = new Map()) {
  const head = ['id', 'work_title', 'kind', 'platform', 'url', 'amount_claimed', 'currency', 'status', 'routing', 'priority'];
  const lines = claims.map((c) => { const w = worksById.get(c.workId); const r = claimRouting(c, w || null);
    return [c.id, w?.title, c.kind, c.platform, c.url, c.amountClaimed, c.currency, c.status, r.route, r.priority].map(csvCell).join(','); });
  return [head.join(','), ...lines].join('\n') + '\n';
}
export function payoutsToCsv(payouts, now = Date.now()) {
  const head = ['id', 'source', 'amount', 'currency', 'due_date', 'paid_date', 'status', 'aging_state', 'aging_bucket', 'days_overdue', 'days_late', 'reference'];
  const lines = payouts.map((p) => { const a = payoutAging(p, now);
    return [p.id, p.source, p.amount, p.currency, p.dueDate, p.paidDate, p.status, a.state, a.bucket, a.daysOverdue, a.daysLate, p.reference].map(csvCell).join(','); });
  return [head.join(','), ...lines].join('\n') + '\n';
}
export function reportsToCsv(store, now = Date.now()) {
  const r = store.reports(now);
  const sec = (title, obj, fmt = (v) => v) => [`# ${title}`, 'key,value',
    ...Object.entries(obj).map(([k, v]) => [k, fmt(v)].map(csvCell).join(',')), ''];
  return [...sec('Summary', { works: r.summary.works, registered: r.summary.registered, avg_health: r.summary.avgHealth,
      claim_ready_works: r.summary.claimReady, open_claims: r.summary.openClaims, claims_at_risk: r.summary.claimsAtRisk,
      expected_total: r.summary.expectedTotal, overdue_total: r.summary.overdueTotal, overdue_count: r.summary.overdueCount,
      received_total: r.summary.receivedTotal, setlists: r.summary.setlists }),
    ...sec('Works by type', r.worksByType), ...sec('Claims by kind', r.claimsByKind),
    ...sec('Claims by status', r.claimsByStatus), ...sec('Payout aging (amount)', r.payoutAging),
    ...sec('Metadata health bands', r.healthBands)].join('\n');
}

// ---------- mock integrations (no real accounts, no live data) ----------
export const INTEGRATIONS = [
  { id: 'spotify', name: 'Spotify', kind: 'streaming', description: 'Streaming usage and ISRC matching for your registered works.' },
  { id: 'youtube', name: 'YouTube', kind: 'video', description: 'Content ID-style usage matches for video and music works.' },
  { id: 'mlc', name: 'MLC', kind: 'collecting-society', description: 'Mechanical Licensing Collective — US mechanical royalties matching by ISWC.' },
  { id: 'cisac', name: 'CISAC', kind: 'collecting-society', description: 'CISAC societies network — performance royalty matching by work and setlist.' },
];
export function integrationSync(store, providerId, now = Date.now()) {
  const provider = INTEGRATIONS.find((p) => p.id === providerId);
  if (!provider) throw new ValidationError(`unknown integration: ${providerId}`);
  const works = store.listWorks();
  const matchable = works.filter((w) => (providerId === 'mlc' ? isValidIswc(w.iswc) : isValidIsrc(w.isrc) || isValidIswc(w.iswc)));
  const seed = [...providerId].reduce((a, c) => a + c.charCodeAt(0), 0);
  const usageEvents = matchable.length * (3 + (seed % 5));
  return { provider: provider.id, name: provider.name, kind: provider.kind, mock: true,
    syncedAt: new Date(now).toISOString(), totalWorks: works.length,
    matchedWorks: matchable.length, unmatchedWorks: works.length - matchable.length,
    usageEvents, matchedTitles: matchable.map((w) => w.title),
    note: 'Mock integration — simulated match only. Connect a real account in the production backend to fetch live usage; nothing here contacts Spotify, YouTube, MLC or CISAC.' };
}
export function listIntegrations(store) {
  return INTEGRATIONS.map((p) => ({ ...p, mock: true, status: 'mock-ready',
    hint: p.id === 'mlc' ? 'Matches works with a valid ISWC.' : 'Matches works with a valid ISRC or ISWC.' }));
}

// Sample seed — clearly sample data, international examples.
export function seedSample(store, now = Date.now()) {
  const d = (offset) => new Date(now + offset * DAY).toISOString().slice(0, 10);
  const a = store.createWork({ title: 'Midnight Signal', type: 'music', status: 'registered',
    isrc: 'USRC17607839', iswc: 'T0345246801',
    creators: [{ name: 'Aria Vale', role: 'writer/performer' }, { name: 'Jonas Kade', role: 'producer' }],
    splits: [{ name: 'Aria Vale', role: 'master+publishing', percent: 60 }, { name: 'Jonas Kade', role: 'publishing', percent: 40 }],
    rightsHolder: 'Vale Records', territory: 'Worldwide', releaseDate: d(-180) });
  const b = store.createWork({ title: 'Harbour Lights (Live at Aurora Hall)', type: 'live', status: 'registered',
    isrc: 'GBUM71501234', creators: [{ name: 'The Northline Band', role: 'performer' }],
    splits: [{ name: 'The Northline Band', percent: 70 }, { name: 'Aurora Live', percent: 30 }],
    rightsHolder: 'Northline Music Ltd', territory: 'Worldwide', releaseDate: d(-60) });
  const c = store.createWork({ title: 'Paper Moons — Short Film', type: 'film', status: 'draft',
    creators: [{ name: 'Mina Sorel', role: 'director' }], splits: [{ name: 'Mina Sorel', percent: 100 }],
    territory: 'Worldwide' }); // intentionally incomplete metadata: health demo
  const e = store.createWork({ title: 'Neon Reels Ep. 12', type: 'video', status: 'flagged',
    isrc: 'FRZ039876543', iswc: 'T1234567890',
    creators: [{ name: 'Studio Orbit', role: 'producer' }],
    splits: [{ name: 'Studio Orbit', percent: 80 }, { name: 'Lena Park', percent: 20 }],
    rightsHolder: 'Studio Orbit', territory: 'Worldwide', releaseDate: d(-30) });
  store.createClaim({ workId: a.id, kind: 'usage', platform: 'Short-video platform', url: 'https://example.com/clip/8821',
    description: 'Unlicensed 30s hook used in a brand advert.', amountClaimed: 2400,
    evidence: ['Screenshot with timestamp 2026-12-20', 'Audio match report 98%'] });
  store.createClaim({ workId: e.id, kind: 'ai-clone', platform: 'AI voice marketplace', url: 'https://example.com/voice/lena-park-clone',
    description: 'Synthetic voice clone marketed using the presenter likeness.', amountClaimed: 15000,
    evidence: ['Listing capture', 'Voice comparison notes'] });
  store.createClaim({ workId: c.id, kind: 'piracy', platform: 'File-sharing site', url: 'https://example.com/paper-moons',
    description: 'Full short film re-uploaded without credit.', evidence: [] }); // needs metadata + evidence
  store.createPayout({ workId: a.id, source: 'Streaming royalties — Q3', amount: 1840.5, currency: 'USD', dueDate: d(-12) });
  store.createPayout({ workId: b.id, source: 'Live performance royalties', amount: 960, currency: 'EUR', dueDate: d(5) });
  store.createPayout({ workId: a.id, source: 'Sync licence — advert', amount: 5000, currency: 'USD', dueDate: d(-40), paidDate: d(-38), reference: 'SYNC-1042' });
  store.createPayout({ workId: e.id, source: 'Platform revenue share', amount: 320.75, currency: 'USD', dueDate: d(21) });
  store.createSetlist({ eventName: 'Aurora Hall — Winter Show', venue: 'Aurora Hall', date: d(-14),
    status: 'submitted', songs: [{ title: 'Harbour Lights', workId: b.id }, { title: 'Midnight Signal', workId: a.id }, 'Encore: Paper Moons Theme'] });
  store.createSetlist({ eventName: 'Riverside Festival', venue: 'Riverside Stage', date: d(9),
    songs: ['Midnight Signal', 'Harbour Lights', 'New Song (unreleased)'] });
  return { works: [a, b, c, e].map((w) => w.title), note: 'Sample data only — delete or edit freely.' };
}
