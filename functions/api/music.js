/**
 * Song search for gallery posts.
 *
 *   GET /api/music?q=<words>  → up to 20 songs matching the words
 *   GET /api/music?id=<id>    → one song by its catalogue id
 *
 * Two public catalogues are tried in order: Deezer, then Apple's iTunes
 * Search. A song's id says which one it came from: "d123" is Deezer, a bare
 * number is iTunes. Only what the page needs is passed on (id, name, artist,
 * cover, the 30-second preview clip, the song's page). Nothing is stored
 * here; a post keeps the id. Deezer's clip addresses expire, which is why a
 * clip is always looked up again when it is played.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; emwiki.net song search)',
  Accept: 'application/json',
};

const BUSY = 'Song search is busy. Try again in a moment.';

// Busy states answer 200 with a `busy` flag: an error status would have its
// body swapped for a generic error page on the way out.
const json = (body, status = 200, cacheSeconds = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': cacheSeconds ? `public, max-age=${cacheSeconds}` : 'no-store',
      ...CORS_HEADERS,
    },
  });

const getJson = async (url) => {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error('catalogue ' + res.status);
  return res.json();
};

const fromDeezer = (t) => ({
  id: 'd' + t.id,
  name: t.title,
  artist: t.artist?.name || '',
  art: t.album?.cover_medium || t.album?.cover || null,
  preview: t.preview,
  url: t.link || null,
  explicit: !!t.explicit_lyrics,
});

const fromApple = (r) => ({
  id: String(r.trackId),
  name: r.trackName,
  artist: r.artistName,
  art: r.artworkUrl100 || r.artworkUrl60 || null,
  preview: r.previewUrl,
  url: r.trackViewUrl || null,
  explicit: r.trackExplicitness === 'explicit',
});

async function searchDeezer(q) {
  const data = await getJson(`https://api.deezer.com/search?limit=25&q=${encodeURIComponent(q)}`);
  if (data.error) throw new Error('deezer');
  return (data.data || []).filter((t) => t.preview).map(fromDeezer);
}

async function searchApple(q) {
  const data = await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent(q)}`);
  return (data.results || []).filter((r) => r.kind === 'song' && r.previewUrl).map(fromApple);
}

export const SONG_ID = /^d?\d{1,14}$/;

/* One song by id. Returns the song, null when the catalogue has no such
   song, or undefined when the catalogue could not be reached at all. */
export async function lookupSong(id) {
  id = String(id);
  if (!SONG_ID.test(id)) return null;
  try {
    if (id[0] === 'd') {
      const t = await getJson(`https://api.deezer.com/track/${id.slice(1)}`);
      if (t.error) return t.error.code === 800 ? null : undefined;
      return t.preview ? fromDeezer(t) : null;
    }
    const data = await getJson(`https://itunes.apple.com/lookup?id=${id}&entity=song`);
    const hit = (data.results || []).find((r) => r.kind === 'song' && r.previewUrl);
    return hit ? fromApple(hit) : null;
  } catch {
    return undefined;
  }
}

export async function onRequest({ request }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);

  if (id) {
    const song = await lookupSong(id);
    if (song) return json({ song }, 200, 600);
    return song === null ? json({ error: 'Song not found' }, 404) : json({ error: BUSY, busy: true });
  }
  if (q.length < 2) return json({ songs: [] });

  for (const search of [searchDeezer, searchApple]) {
    try {
      const songs = (await search(q)).filter((s) => !s.explicit).slice(0, 20);
      return json({ songs }, 200, 600);
    } catch { /* try the next catalogue */ }
  }
  return json({ songs: [], busy: true, error: BUSY });
}
