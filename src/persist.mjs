// RightsRail persistence — real storage, zero dependencies.
// Backend priority:
//   1. Vercel Blob (BLOB_READ_WRITE_TOKEN, set automatically when a Blob
//      store is connected to the Vercel project) — survives redeploys and
//      cold starts. State lives at one fixed object: rightsrail/data.json.
//      Writes/reads use the same HTTP API the official @vercel/blob SDK
//      uses (PUT/GET https://vercel.com/api/blob/?pathname=… with
//      `x-api-version`, `x-add-random-suffix: 0` and `x-allow-overwrite: 1`;
//      reads go through the list endpoint to get the blob's download URL,
//      which works for private stores too). Blob error bodies are included
//      in thrown errors so a failed write is diagnosable, never silent.
//   2. File (RIGHTSRAIL_DATA, or data/rightsrail.json locally,
//      /tmp/rightsrail-data.json on Vercel without a Blob store).
//   3. In-memory only (used when dataFile is null, e.g. tests).
// The adapter is injected so tests can pass a memory store; production
// uses the default chain above. No data is ever faked as persisted:
// describe() reports exactly which backend is active.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BLOB_PATHNAME = 'rightsrail/data.json';
export const BLOB_API = 'https://vercel.com/api/blob';
export const BLOB_API_VERSION = '11';

export function blobConfigured() { return !!process.env.BLOB_READ_WRITE_TOKEN; }

const blobHeaders = () => ({
  authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
  'x-api-version': BLOB_API_VERSION,
});
async function blobError(res, what) {
  const text = await res.text().catch(() => '');
  throw new Error(`blob ${what} failed (${res.status})${text ? `: ${text.slice(0, 300)}` : ''}`);
}
async function blobList(fetchImpl) {
  const url = `${BLOB_API}/?prefix=${encodeURIComponent('rightsrail/')}&limit=10`;
  const res = await fetchImpl(url, { headers: blobHeaders() });
  if (!res.ok) await blobError(res, 'list');
  const data = await res.json();
  return (data?.blobs || []).find((b) => b.pathname === BLOB_PATHNAME) || null;
}
async function blobGet(fetchImpl) {
  const found = await blobList(fetchImpl);
  if (!found?.downloadUrl && !found?.url) return null;
  const res = await fetchImpl(found.downloadUrl || found.url);
  if (res.status === 404) return null;
  if (!res.ok) await blobError(res, 'read');
  return res.json();
}
async function blobPut(state, fetchImpl) {
  const body = JSON.stringify(state);
  const res = await fetchImpl(`${BLOB_API}/?pathname=${encodeURIComponent(BLOB_PATHNAME)}`, {
    method: 'PUT',
    headers: {
      ...blobHeaders(),
      'x-vercel-blob-access': 'private',
      'x-content-type': 'application/json',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
      'x-content-length': String(Buffer.byteLength(body)),
    },
    body,
  });
  if (!res.ok) await blobError(res, 'write');
  return res.json().catch(() => ({}));
}

export class BlobAdapter {
  constructor(fetchImpl = globalThis.fetch) { this.fetchImpl = fetchImpl; this.kind = 'vercel-blob'; }
  async load() { return blobGet(this.fetchImpl); }
  async save(state) { await blobPut(state, this.fetchImpl); }
  describe() { return { backend: 'vercel-blob', location: `blob:${BLOB_PATHNAME}`, persistent: true }; }
}

export class FileAdapter {
  constructor(dataFile) { this.dataFile = dataFile; this.kind = 'file'; }
  async load() {
    if (!this.dataFile || !existsSync(this.dataFile)) return null;
    try { return JSON.parse(readFileSync(this.dataFile, 'utf8')); } catch { return null; }
  }
  async save(state) {
    if (!this.dataFile) return;
    mkdirSync(dirname(this.dataFile), { recursive: true });
    writeFileSync(this.dataFile, JSON.stringify(state, null, 2));
  }
  describe() { return { backend: 'file', location: this.dataFile, persistent: !String(this.dataFile || '').startsWith('/tmp/') }; }
}

export class MemoryAdapter {
  constructor(initial = null) { this.state = initial; this.kind = 'memory'; }
  async load() { return this.state ? JSON.parse(JSON.stringify(this.state)) : null; }
  async save(state) { this.state = JSON.parse(JSON.stringify(state)); }
  describe() { return { backend: 'memory', location: 'in-process only', persistent: false }; }
}

const here = dirname(fileURLToPath(import.meta.url));
export function defaultDataFile() {
  if (process.env.RIGHTSRAIL_DATA) return process.env.RIGHTSRAIL_DATA;
  return process.env.VERCEL ? '/tmp/rightsrail-data.json' : join(here, '..', 'data', 'rightsrail.json');
}

// The production chain. dataFile === null means "memory only" (tests).
export function defaultAdapter({ dataFile = defaultDataFile(), fetchImpl = globalThis.fetch } = {}) {
  if (blobConfigured()) return new BlobAdapter(fetchImpl);
  if (dataFile) return new FileAdapter(dataFile);
  return new MemoryAdapter();
}
