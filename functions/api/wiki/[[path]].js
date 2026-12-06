// Games wiki: every Epic Minigames minigame and its maps.
//
// The starting content comes from the Typical Games Fandom wiki (CC BY-SA),
// imported into _data/em-games.json (scripts/fandom-games-parse.py). Admins
// edit pages on the site; an edit is stored whole in D1 and wins over the
// imported copy. "Revert" drops the edit and shows the imported page again.
//
//   GET    /api/wiki/games              → { games: [slim], canEdit }
//   GET    /api/wiki/games/:slug        → { game, canEdit, edited }
//   PUT    /api/wiki/games/:slug        (admin) save a page
//   POST   /api/wiki/games              (admin) new page
//   DELETE /api/wiki/games/:slug        (admin) hide a page
//   POST   /api/wiki/games/:slug/revert (admin) back to the imported page
//   POST   /api/wiki/upload             (admin) picture → { ref }
//   GET    /api/wiki/img/:ref           picture (imported ones are copied to R2 on first view)
//   GET    /api/wiki/update-img/:id     picture from an update announcement (R2)
//
// Update history: Epic Minigames update posts from the Typical Games Discord
// #announcements channel (2017 on), in _data/em-updates.json. A minigame's
// page lists the posts that name it, with just the lines about it.
import seed from '../_data/em-games.json';
import updatesData from '../_data/em-updates.json';
import { getRequestUser, isAdmin } from '../_utils/users.js';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const TYPES = ['Controller', 'Luck', 'Racing', 'Survival', 'Team', 'Versus'];
const STATUSES = ['current', 'seasonal', 'event', 'removed'];
const SEED = new Map(seed.games.map(g => [g.slug, g]));

/* Update posts naming a minigame, newest first, trimmed to the lines about it. */
function updatesFor(game) {
  const name = String(game.name || '').replace(/&amp;/g, '&');
  const nameRe = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[- ]?')}\\b`, 'i');
  return updatesData.updates
    .filter(u => u.minigames.includes(game.slug))
    .map(u => {
      const lines = u.text.split('\n').map(l => l.trim()).filter(Boolean);
      const about = lines.filter(l => nameRe.test(l));
      const text = (about.length && about.length < lines.length ? about.join('\n') : u.text).slice(0, 600);
      return { id: u.id, at: u.at, by: u.by, text, images: u.images.slice(0, 4) };
    })
    .reverse();
}

let tableReady = false;
async function ensureTables(env) {
  if (tableReady) return;
  await env.DBA.batch([
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS wiki_games (
      slug TEXT PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL)`),
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS wiki_edits (
      id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, data TEXT, edited_by TEXT, edited_at INTEGER NOT NULL)`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_wiki_edits_slug ON wiki_edits (slug, edited_at)')
  ]);
  tableReady = true;
}

async function overrides(env) {
  const { results } = await env.DBA.prepare('SELECT slug, data, updated_by, updated_at FROM wiki_games').all();
  return new Map((results || []).map(r => [r.slug, r]));
}

async function allGames(env) {
  const edits = await overrides(env);
  const games = new Map(SEED);
  for (const [slug, row] of edits) {
    const data = JSON.parse(row.data);
    if (data.deleted) games.delete(slug);
    else games.set(slug, { ...data, slug, _edited: { at: row.updated_at } });
  }
  return { games, edits };
}

const slim = (g) => ({
  slug: g.slug, name: g.name, type: g.type, status: g.status, badge: !!g.badge,
  maps: (g.maps || []).map(m => ({ name: m.name, image: m.image || null, note: m.note || null, creator: m.creator || null }))
});

/* ── HTML clean-up for admin edits (allow-list, no attributes but links) ── */

const ALLOWED = new Set(['p', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'br', 'a', 'table', 'tr', 'th', 'td', 'h4']);
const escapeText = (s) => s.replace(/&(?![a-z]+;|#\d+;)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function cleanHtml(input, max = 20000) {
  let s = String(input || '').slice(0, max);
  s = s.replace(/<(script|style|iframe|object|embed|template|svg|math)[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<div[^>]*>/gi, '<p>').replace(/<\/div\s*>/gi, '</p>');
  let out = '';
  let last = 0;
  const tagRe = /<\/?([a-z0-9]+)([^>]*)>/gi;
  let m;
  while ((m = tagRe.exec(s))) {
    out += escapeText(s.slice(last, m.index));
    last = tagRe.lastIndex;
    const name = m[1].toLowerCase();
    const closing = m[0][1] === '/';
    if (!ALLOWED.has(name)) continue;
    if (closing) { if (name !== 'br') out += `</${name}>`; continue; }
    if (name === 'a') {
      const href = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i.exec(m[2]);
      const url = (href?.[1] ?? href?.[2] ?? '').trim();
      out += /^https?:\/\//i.test(url)
        ? `<a href="${url.replace(/"/g, '%22')}" target="_blank" rel="noopener nofollow">`
        : '<a>';
      continue;
    }
    out += name === 'br' ? '<br>' : `<${name}>`;
  }
  out += escapeText(s.slice(last));
  return out.replace(/<p>\s*<\/p>/g, '').trim();
}

const cleanText = (s, max = 200) => escapeText(String(s ?? '').replace(/<[^>]*>/g, '').trim()).slice(0, max);
const cleanRef = (s) => {
  const v = String(s || '').trim();
  if (/^up:[a-z0-9-]+\.(webp|png|jpe?g|gif)$/i.test(v)) return v;
  if (seed.images[v]) return v;
  return null;
};

function cleanGame(input, slug) {
  const maps = (Array.isArray(input.maps) ? input.maps : []).slice(0, 40).map(m => ({
    name: cleanText(m.name, 80) || 'Untitled map',
    note: cleanText(m.note, 80) || null,
    image: cleanRef(m.image),
    creator: cleanText(m.creator, 120) || null,
    description: cleanHtml(m.description, 8000)
  }));
  const song = input.song && (input.song.title || input.song.url) ? {
    title: cleanText(input.song.title, 120),
    url: /^https?:\/\//.test(String(input.song.url || '')) ? String(input.song.url).slice(0, 300) : null
  } : null;
  return {
    slug,
    name: cleanText(input.name, 80),
    type: TYPES.includes(input.type) ? input.type : null,
    status: STATUSES.includes(input.status) ? input.status : 'current',
    badge: !!input.badge,
    summary: cleanHtml(input.summary, 6000),
    gameplay: cleanHtml(input.gameplay, 20000),
    tips: (Array.isArray(input.tips) ? input.tips : []).map(t => cleanHtml(t, 1500)).filter(Boolean).slice(0, 60),
    trivia: (Array.isArray(input.trivia) ? input.trivia : []).map(t => cleanHtml(t, 1500)).filter(Boolean).slice(0, 80),
    maps,
    scripter: cleanText(input.scripter, 120) || null,
    largeServer: cleanText(input.largeServer, 200) || null,
    song,
    source: SEED.get(slug)?.source || null
  };
}

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/* ── Pictures ─────────────────────────────────────────────────────────── */

async function serveImage(env, ref) {
  const headers = { 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (ref.startsWith('up:')) {
    const obj = await env.MY_BUCKET?.get(`wiki/up/${ref.slice(3)}`);
    if (!obj) return new Response('Not found', { status: 404 });
    return new Response(obj.body, { headers: { ...headers, 'Content-Type': obj.httpMetadata?.contentType || 'image/webp' } });
  }
  const info = seed.images[ref];
  if (!info) return new Response('Not found', { status: 404 });
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(info.url)))]
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const key = `wiki/fandom/${hash}`;
  const cached = await env.MY_BUCKET?.get(key);
  if (cached) return new Response(cached.body, { headers: { ...headers, 'Content-Type': cached.httpMetadata?.contentType || 'image/png' } });
  const res = await fetch(info.url, { headers: { 'User-Agent': 'emwiki.net (games wiki)' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return Response.redirect(info.url, 302);
  const type = res.headers.get('Content-Type') || 'image/png';
  const bytes = await res.arrayBuffer();
  if (env.MY_BUCKET && bytes.byteLength < 8 * 1024 * 1024) {
    await env.MY_BUCKET.put(key, bytes, { httpMetadata: { contentType: type } }).catch(() => {});
  }
  return new Response(bytes, { headers: { ...headers, 'Content-Type': type } });
}

/* ── Routes ───────────────────────────────────────────────────────────── */

export async function onRequest({ request, env, params }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const method = request.method;
  try {
    if (parts[0] === 'update-img' && /^\d{15,21}-\d{1,2}$/.test(parts[1] || '') && method === 'GET') {
      const obj = env.MY_BUCKET && await env.MY_BUCKET.get(`wiki/updates/${parts[1]}`);
      if (!obj) return json({ error: 'Not found' }, 404);
      return new Response(obj.body, { headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable'
      } });
    }
    if (parts[0] === 'img' && parts[1] && method === 'GET') {
      return await serveImage(env, decodeURIComponent(parts.slice(1).join('/')));
    }

    await ensureTables(env);
    const user = await getRequestUser(request, env).catch(() => null);
    const canEdit = isAdmin(user);

    if (parts[0] === 'games') {
      const slug = parts[1];
      if (method === 'GET' && !slug) {
        const { games } = await allGames(env);
        const list = [...games.values()].sort((a, b) => a.name.localeCompare(b.name)).map(slim);
        return json({ games: list, canEdit }, 200, { 'Cache-Control': canEdit ? 'no-store' : 'public, max-age=60' });
      }
      if (method === 'GET' && slug) {
        const { games, edits } = await allGames(env);
        const game = games.get(slug);
        if (!game) return json({ error: 'No such minigame' }, 404);
        const row = edits.get(slug);
        let editedBy = null;
        if (row?.updated_by) {
          editedBy = await env.DBA.prepare('SELECT username, display_name FROM users WHERE user_id = ?').bind(row.updated_by).first().catch(() => null);
        }
        const { _edited, ...clean } = game;
        return json({
          game: clean, canEdit, updates: updatesFor(game),
          edited: row ? { at: row.updated_at, by: editedBy?.display_name || editedBy?.username || null } : null,
          fromSeed: SEED.has(slug)
        }, 200, { 'Cache-Control': 'no-store' });
      }

      if (!canEdit) return json({ error: 'Only admins can edit the wiki' }, 403);
      const now = Date.now();
      const save = async (s, data) => {
        const text = JSON.stringify(data);
        await env.DBA.batch([
          env.DBA.prepare(`INSERT INTO wiki_games (slug, data, updated_by, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(slug) DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
            .bind(s, text, String(user.user_id), now),
          env.DBA.prepare('INSERT INTO wiki_edits (slug, data, edited_by, edited_at) VALUES (?, ?, ?, ?)').bind(s, text, String(user.user_id), now)
        ]);
      };

      if (method === 'POST' && !slug) {
        const body = await request.json().catch(() => ({}));
        const name = cleanText(body.name, 80);
        const newSlug = slugify(name);
        if (!newSlug) return json({ error: 'Give it a name' }, 400);
        const { games } = await allGames(env);
        if (games.has(newSlug)) return json({ error: 'A page with that name already exists', slug: newSlug }, 409);
        const game = cleanGame({ ...body, name }, newSlug);
        await save(newSlug, game);
        return json({ ok: true, game }, 201);
      }
      if (method === 'PUT' && slug) {
        const body = await request.json().catch(() => null);
        if (!body?.game) return json({ error: 'Nothing to save' }, 400);
        const game = cleanGame(body.game, slug);
        if (!game.name) return json({ error: 'The page needs a name' }, 400);
        await save(slug, game);
        return json({ ok: true, game });
      }
      if (method === 'DELETE' && slug) {
        await save(slug, { deleted: true });
        return json({ ok: true });
      }
      if (method === 'POST' && slug && parts[2] === 'revert') {
        if (!SEED.has(slug)) return json({ error: 'This page was made on the site, so there is nothing to revert to' }, 400);
        await env.DBA.batch([
          env.DBA.prepare('DELETE FROM wiki_games WHERE slug = ?').bind(slug),
          env.DBA.prepare('INSERT INTO wiki_edits (slug, data, edited_by, edited_at) VALUES (?, NULL, ?, ?)').bind(slug, String(user.user_id), now)
        ]);
        return json({ ok: true, game: SEED.get(slug) });
      }
    }

    if (parts[0] === 'upload' && method === 'POST') {
      if (!canEdit) return json({ error: 'Only admins can upload' }, 403);
      if (!env.MY_BUCKET) return json({ error: 'Storage is not set up' }, 500);
      const form = await request.formData().catch(() => null);
      const file = form?.get('file');
      if (!file || typeof file === 'string') return json({ error: 'No picture' }, 400);
      const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' }[file.type];
      if (!ext) return json({ error: 'Use a PNG, JPG, WebP or GIF' }, 400);
      if (file.size > 10 * 1024 * 1024) return json({ error: 'Pictures can be up to 10 MB' }, 400);
      const id = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
      await env.MY_BUCKET.put(`wiki/up/${id}.${ext}`, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
      return json({ ok: true, ref: `up:${id}.${ext}` }, 201);
    }

    return json({ error: 'Not found' }, 404);
  } catch (error) {
    console.error('Wiki API error:', error);
    return json({ error: 'Something went wrong' }, 500);
  }
}
