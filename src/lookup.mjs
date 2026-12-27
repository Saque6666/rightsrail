// RightsRail real integrations — zero dependencies.
// What is REAL here (no key, public API, live data):
//   - MusicBrainz: ISRC / title lookup over the public API. No key.
//   - YouTube oEmbed: resolves a public YouTube URL to its real title,
//     author and thumbnail. No key.
// What is a REAL connector that NEEDS a key (never faked as live):
//   - Spotify: client-credentials flow, SPOTIFY_CLIENT_ID + SPOTIFY_CLIENT_SECRET.
//     Without them the connector reports `needs-key` and refuses to invent data.
//   - YouTube Data API: YOUTUBE_API_KEY (oEmbed above is the keyless path).
// What has NO public API and stays manual:
//   - MLC and CISAC: no public lookup API exists. RightsRail points at the
//     evidence pack and the society's own portal instead of simulating matches.
import { normalizeIsrc } from './core.mjs';

export const MUSICBRAINZ_UA = 'RightsRail/1.2.0 (https://rightsrail-five.vercel.app)';
const MB = 'https://musicbrainz.org/ws/2';
const fetchJson = async (url, fetchImpl, { timeoutMs = 8000, headers = {} } = {}) => {
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`lookup failed (${res.status})`);
  return res.json();
};

export const musicBrainzIsrcUrl = (isrc) =>
  `${MB}/recording/?query=isrc:${encodeURIComponent(normalizeIsrc(isrc) || '')}&fmt=json`;
export const musicBrainzQueryUrl = (query) =>
  `${MB}/recording/?query=${encodeURIComponent(query)}&fmt=json`;

export function parseMusicBrainzRecording(data) {
  const rec = data?.recordings?.[0];
  if (!rec) return null;
  return {
    source: 'musicbrainz', mbid: rec.id || null, title: rec.title || null,
    artist: rec['artist-credit']?.map((a) => a?.name).filter(Boolean).join(', ') || null,
    lengthMs: rec.length || null, score: rec.score ?? null,
    isrcs: (rec.isrcs || []).filter(Boolean),
    releases: (rec.releases || []).slice(0, 5).map((r) => ({
      title: r.title || null, date: r.date || null,
      country: r.country || null, status: r.status || null })),
  };
}
export async function lookupMusicBrainz({ isrc = null, query = null } = {}, fetchImpl = globalThis.fetch) {
  const url = isrc ? musicBrainzIsrcUrl(isrc) : musicBrainzQueryUrl(query);
  const data = await fetchJson(url, fetchImpl, { headers: { 'user-agent': MUSICBRAINZ_UA, accept: 'application/json' } });
  return { live: true, source: 'musicbrainz', query: isrc || query, recording: parseMusicBrainzRecording(data),
    total: data?.count ?? 0 };
}

export const youtubeOembedUrl = (videoUrl) =>
  `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
export function parseYoutubeOembed(data) {
  if (!data?.title) return null;
  return { source: 'youtube-oembed', title: data.title, author: data.author_name || null,
    authorUrl: data.author_url || null, thumbnail: data.thumbnail_url || null,
    width: data.width || null, height: data.height || null };
}
export async function lookupYoutubeOembed(videoUrl, fetchImpl = globalThis.fetch) {
  const data = await fetchJson(youtubeOembedUrl(videoUrl), fetchImpl);
  return { live: true, ...parseYoutubeOembed(data), url: videoUrl };
}

// ---------- Spotify (real connector, needs keys) ----------
export const spotifyConfigured = () => !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
async function spotifyAccessToken(fetchImpl) {
  const creds = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  const res = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { authorization: `Basic ${creds}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`spotify auth failed (${res.status})`);
  return (await res.json()).access_token;
}
export async function spotifySearchByIsrc(isrc, fetchImpl = globalThis.fetch) {
  if (!spotifyConfigured()) {
    return { live: false, status: 'needs-key', provider: 'spotify',
      error: 'Spotify needs keys: set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Vercel env vars. No data is simulated.' };
  }
  const token = await spotifyAccessToken(fetchImpl);
  const data = await fetchJson(
    `https://api.spotify.com/v1/search?q=isrc:${encodeURIComponent(normalizeIsrc(isrc) || '')}&type=track&limit=1`,
    fetchImpl, { headers: { authorization: `Bearer ${token}` } });
  const t = data?.tracks?.items?.[0];
  return { live: true, status: 'live', provider: 'spotify', isrc,
    track: t ? { id: t.id, name: t.name, artists: (t.artists || []).map((a) => a.name),
      album: t.album?.name || null, url: t.external_urls?.spotify || null,
      popularity: t.popularity ?? null } : null };
}

// ---------- integration catalogue (honest status per provider) ----------
export const INTEGRATIONS = [
  { id: 'musicbrainz', name: 'MusicBrainz', kind: 'metadata', status: 'live',
    description: 'Open music encyclopaedia — real ISRC and title lookup, no key needed.',
    hint: 'Look a work up by ISRC to verify its real title, artist and releases before you claim on it.' },
  { id: 'youtube', name: 'YouTube', kind: 'video', status: 'live',
    description: 'Public oEmbed lookup — resolves a real YouTube URL to its title and author. No key needed.',
    hint: 'Paste a video URL from a claim and RightsRail checks it live. Full Data API search needs YOUTUBE_API_KEY.' },
  { id: 'spotify', name: 'Spotify', kind: 'streaming', status: 'needs-key',
    description: 'Real ISRC search via the Spotify Web API (client-credentials flow).',
    hint: 'Needs SPOTIFY_CLIENT_ID + SPOTIFY_CLIENT_SECRET in env vars. Until then it reports needs-key and returns no data.' },
  { id: 'mlc', name: 'MLC', kind: 'collecting-society', status: 'manual',
    description: 'Mechanical Licensing Collective — US mechanical royalties. No public lookup API exists.',
    hint: 'Match by ISWC in your evidence pack, then search the MLC portal yourself. RightsRail never simulates an MLC match.' },
  { id: 'cisac', name: 'CISAC', kind: 'collecting-society', status: 'manual',
    description: 'CISAC societies network — performance royalties. No public lookup API exists.',
    hint: 'Use your setlists + evidence pack with your local society. RightsRail never simulates a CISAC match.' },
];
export function integrationStatus() {
  return INTEGRATIONS.map((p) => p.id === 'spotify'
    ? { ...p, status: spotifyConfigured() ? 'live' : 'needs-key' } : { ...p });
}
export function integrationById(id) {
  const found = integrationStatus().find((p) => p.id === id);
  if (!found) throw new Error(`unknown integration: ${id}`);
  return found;
}
