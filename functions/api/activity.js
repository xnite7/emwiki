// Activity API - the latest real things that happened on the wiki, for the
// homepage strip. Read-only and public. Every row comes straight from the
// tables below; nothing here is made up or padded.
//
// GET /api/activity -> { events: [{ type, text parts, url, at }] }

const WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // older than this is not "activity"
const MAX_EVENTS = 12;
const CACHE_SECONDS = 120; // one set of DB reads per two minutes, at most

const HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
};

// Some tables store seconds and some store milliseconds.
const toMs = (t) => {
  const n = Number(t) || 0;
  return n < 1e11 ? n * 1000 : n;
};

const itemSlug = (name) => encodeURIComponent(String(name).replace(/ /g, '-'));

async function safeAll(stmt) {
  try {
    const { results } = await stmt.all();
    return results || [];
  } catch (error) {
    console.error('Activity query failed:', error);
    return [];
  }
}

// Someone listing five trades in a row should show up once, not five times.
function onePerUser(rows, limit) {
  const seen = new Set();
  return rows.filter(r => !seen.has(r.username) && seen.add(r.username)).slice(0, limit);
}

async function loadEvents(env) {
  const sinceMs = Date.now() - WINDOW_MS;
  const sinceSec = Math.floor(sinceMs / 1000);
  const db = env.DBA;

  const [gallery, trades, completed, items, forum, joins] = await Promise.all([
    safeAll(db.prepare(
      `SELECT g.id, g.created_at AS at, u.username, u.avatar_url
         FROM gallery_items g JOIN users u ON u.user_id = g.user_id
        WHERE g.status = 1 AND g.created_at > ?
        ORDER BY g.created_at DESC LIMIT 3`
    ).bind(sinceMs)),
    safeAll(db.prepare(
      `SELECT t.id, t.created_at AS at, u.username, u.avatar_url
         FROM trade_listings t JOIN users u ON u.user_id = CAST(t.user_id AS INTEGER)
        WHERE t.status = 'active' AND t.created_at > ?
          AND t.user_id NOT IN (SELECT user_id FROM trade_bans)
        ORDER BY t.created_at DESC LIMIT 15`
    ).bind(sinceMs)),
    safeAll(db.prepare(
      `SELECT c.id, c.completed_at AS at, s.username AS username, s.avatar_url,
              b.username AS other
         FROM completed_trades c
         JOIN users s ON s.user_id = CAST(c.seller_id AS INTEGER)
         JOIN users b ON b.user_id = CAST(c.buyer_id AS INTEGER)
        WHERE c.completed_at > ?
        ORDER BY c.completed_at DESC LIMIT 2`
    ).bind(sinceMs)),
    safeAll(db.prepare(
      `SELECT id, name, created_at AS at FROM items
        WHERE created_at > ? AND removed = 0
        ORDER BY created_at DESC LIMIT 4`
    ).bind(sinceSec)),
    safeAll(db.prepare(
      `SELECT p.id, p.created_at AS at, u.username, u.avatar_url
         FROM forum_posts p JOIN users u ON u.user_id = CAST(p.user_id AS INTEGER)
        WHERE p.status = 'active' AND p.created_at > ?
        ORDER BY p.created_at DESC LIMIT 2`
    ).bind(sinceSec)),
    safeAll(db.prepare(
      `SELECT user_id AS id, created_at AS at, username, avatar_url FROM users
        WHERE created_at > ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(sinceMs)),
  ]);

  const who = (r) => ({ user: r.username, avatar: r.avatar_url || null });

  const events = [
    ...gallery.map(r => ({ type: 'gallery', ...who(r), action: 'posted in Gallery', url: `/gallery/${r.id}`, at: toMs(r.at) })),
    ...onePerUser(trades, 5).map(r => ({ type: 'trade', ...who(r), action: 'listed a new trade', url: `/trade/${r.id}`, at: toMs(r.at) })),
    ...completed.map(r => ({ type: 'completed', ...who(r), action: `traded with ${r.other}`, url: '/trading', at: toMs(r.at) })),
    ...items.map(r => ({ type: 'item', user: null, avatar: null, action: 'New item added:', subject: r.name, url: `/?item=${itemSlug(r.name)}`, at: toMs(r.at) })),
    ...forum.map(r => ({ type: 'forum', ...who(r), action: 'posted in the Forum', url: `/forum/${r.id}`, at: toMs(r.at) })),
    ...joins.map(r => ({ type: 'join', ...who(r), action: 'joined the wiki', url: `/profile/${r.id}`, at: toMs(r.at) })),
  ];

  return events
    .filter(e => e.at > sinceMs && e.at <= Date.now() + 60000)
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_EVENTS);
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(new URL('/api/activity', request.url).toString());

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  let events = [];
  try {
    events = await loadEvents(env);
  } catch (error) {
    console.error('Activity API error:', error);
  }

  const response = new Response(JSON.stringify({ events }), { headers: HEADERS });
  if (cache) context.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
