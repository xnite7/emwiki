/**
 * Song search for gallery posts.
 *
 *   GET /api/music?q=<words>   → up to 20 songs matching the words
 *   GET /api/music?id=<number> → one song by its catalogue id
 *
 * Songs come from Apple's public iTunes Search API. Only what the page needs
 * is passed on: id, name, artist, cover picture, the 30-second preview clip
 * and the song's store page. Nothing is stored here; a post keeps the id.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const json = (body, status = 200, cacheSeconds = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': cacheSeconds ? `public, max-age=${cacheSeconds}` : 'no-store',
      ...CORS_HEADERS,
    },
  });

const shape = (r) => ({
  id: r.trackId,
  name: r.trackName,
  artist: r.artistName,
  art: r.artworkUrl100 || r.artworkUrl60 || null,
  preview: r.previewUrl,
  url: r.trackViewUrl || null,
  explicit: r.trackExplicitness === 'explicit',
});

/* One song by id, or null. Shared with the gallery API, which checks a
   picked song exists before saving it on a post. */
export async function lookupSong(id) {
  if (!/^\d{1,12}$/.test(String(id))) return null;
  const res = await fetch(`https://itunes.apple.com/lookup?id=${id}&entity=song`, {
    signal: AbortSignal.timeout(6000),
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!res.ok) return null;
  const data = await res.json();
  const hit = (data.results || []).find((r) => r.kind === 'song' && r.previewUrl);
  return hit ? shape(hit) : null;
}

export async function onRequest({ request }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);

  try {
    if (id) {
      const song = await lookupSong(id);
      return song ? json({ song }, 200, 86400) : json({ error: 'Song not found' }, 404);
    }
    if (q.length < 2) return json({ songs: [] });

    const api = new URL('https://itunes.apple.com/search');
    api.searchParams.set('term', q);
    api.searchParams.set('media', 'music');
    api.searchParams.set('entity', 'song');
    api.searchParams.set('limit', '25');
    const res = await fetch(api, {
      signal: AbortSignal.timeout(6000),
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (!res.ok) return json({ error: 'Song search is busy. Try again in a moment.' }, 502);
    const data = await res.json();
    const songs = (data.results || [])
      .filter((r) => r.kind === 'song' && r.previewUrl && r.trackExplicitness !== 'explicit')
      .slice(0, 20)
      .map(shape);
    return json({ songs }, 200, 3600);
  } catch {
    return json({ error: 'Song search is busy. Try again in a moment.' }, 502);
  }
}
