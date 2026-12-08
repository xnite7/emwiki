// Custom item lists (besides Liked and Wishlist, which live in preferences).
//   GET    /api/lists              your lists (signed in)
//   POST   /api/lists              { name, description?, image?, show_value?, is_public? }
//   GET    /api/lists/:id          one list: yours, or anyone's public list
//   PATCH  /api/lists/:id          change name / description / image / show_value / is_public
//   DELETE /api/lists/:id
//   POST   /api/lists/:id/items    { item: 'Name', on: true | false }
//   PUT    /api/lists/:id/cover    your own picture (webp/png/jpeg, up to 1 MB); DELETE puts the 4-item collage back
//   GET    /api/lists/cover/:key   the picture
//   GET    /api/lists?user=<id>    someone's public lists (for their profile)
//   GET    /api/lists/:id/image    a public list's link-preview picture (PNG)
//   GET    /api/lists/liked/:userId  someone's Liked items, once they've shared them
import { getRequestUser } from '../_utils/users.js';
import { loadWishlist, wishlistImage } from '../_utils/wishlist-image.js';

const MAX_LISTS = 50;
const MAX_ITEMS = 500;

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', ...extra },
});

const COVER = /^[a-z0-9]{6,16}-[a-z0-9]{4,12}$/;
const COVER_URL = '/api/lists/cover/';
const isUpload = (img) => typeof img === 'string' && img.startsWith(COVER_URL);

// Ids come out of D1 as numbers that can read "123.0"; lists store them as text.
const uidOf = (v) => String(v ?? '').replace(/\.0+$/, '');

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function shape(row, owner = null) {
  let items = [];
  try { items = JSON.parse(row.items); } catch { /* corrupt: empty */ }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    // Only an uploaded picture counts; otherwise the cover is the first 4 items.
    image: isUpload(row.image) ? row.image : null,
    show_value: !!row.show_value,
    is_public: !!row.is_public,
    items: Array.isArray(items) ? items : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(owner ? { owner } : {}),
  };
}

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

export async function onRequest({ request, env, params }) {
  const parts = Array.isArray(params.path) ? params.path : [];
  const [id, sub] = parts;
  const method = request.method;

  if (id === 'cover' && method === 'GET') {
    if (!COVER.test(sub || '') || !env.MY_BUCKET) return new Response('Not found', { status: 404 });
    const obj = await env.MY_BUCKET.get(`lists/${sub}`, { onlyIf: request.headers });
    if (!obj) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(obj.body || null, { status: obj.body ? 200 : 304, headers });
  }

  const user = await getRequestUser(request, env);

  // ---- someone's Liked items (public once they've used Share on Liked) ----
  if (id === 'liked' && method === 'GET') {
    const uid = String(sub || '');
    if (!/^\d{1,20}$/.test(uid)) return json({ error: 'Not found' }, 404);
    const { names, card } = await loadWishlist(env, uid, 'favorites');
    const mine = !!user && uidOf(user.user_id) === uid;
    if (!mine && !card) return json({ error: 'These liked items are private' }, 403);
    const o = await env.DBA.prepare('SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?')
      .bind(uid).first().catch(() => null);
    if (!o) return json({ error: 'Not found' }, 404);
    const owner = { userId: o.user_id, username: o.username, displayName: o.display_name, avatarUrl: o.avatar_url };
    return json({
      list: { id: `liked-${uid}`, name: `${o.display_name || o.username}'s liked items`, description: '', image: null,
        show_value: true, is_public: true, items: names, owner },
      mine: false,
    }, 200, { 'Cache-Control': 'private, no-store' });
  }

  // ---- one list ----
  if (id) {
    if (!/^[a-z0-9]{6,16}$/.test(id)) return json({ error: 'Not found' }, 404);
    const row = await env.DBA.prepare('SELECT * FROM user_lists WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'Not found' }, 404);
    const mine = !!user && uidOf(user.user_id) === uidOf(row.user_id);

    if (method === 'GET' && !sub) {
      if (!mine && !row.is_public) return json({ error: 'This list is private' }, 403);
      const o = await env.DBA.prepare('SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?')
        .bind(row.user_id).first().catch(() => null);
      const owner = o ? { userId: o.user_id, username: o.username, displayName: o.display_name, avatarUrl: o.avatar_url } : null;
      return json({ list: shape(row, owner), mine: !!mine }, 200, { 'Cache-Control': 'private, no-store' });
    }
    if (method === 'GET' && sub === 'image') {
      if (!row.is_public) return new Response('Not found', { status: 404 });
      try {
        const o = await env.DBA.prepare('SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?')
          .bind(row.user_id).first();
        let names = [];
        try { names = JSON.parse(row.items); } catch { /* empty */ }
        const { png } = await wishlistImage(env, new URL(request.url).origin, o || { user_id: row.user_id }, Array.isArray(names) ? names : [],
          { draw: true, heading: row.name, key: `list-${row.id}` });
        return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' } });
      } catch (e) {
        console.error('List picture failed:', e);
        return new Response('Not found', { status: 404 });
      }
    }
    if (!mine) return json({ error: user ? 'Not your list' : 'Sign in first' }, user ? 403 : 401);

    if (sub === 'cover' && (method === 'PUT' || method === 'DELETE')) {
      if (!env.MY_BUCKET) return json({ error: 'Picture storage is not set up' }, 503);
      let image = null;
      if (method === 'PUT') {
        const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
        if (!['image/webp', 'image/png', 'image/jpeg'].includes(type)) return json({ error: 'Use a PNG, JPG or WebP picture' }, 400);
        const buf = await request.arrayBuffer();
        if (!buf.byteLength) return json({ error: 'No picture' }, 400);
        if (buf.byteLength > 1024 * 1024) return json({ error: 'Picture is too big (1 MB max)' }, 400);
        const key = `${id}-${Date.now().toString(36)}`;
        await env.MY_BUCKET.put(`lists/${key}`, buf, { httpMetadata: { contentType: type } });
        image = COVER_URL + key;
      }
      if (isUpload(row.image)) await env.MY_BUCKET.delete(`lists/${row.image.slice(COVER_URL.length)}`).catch(() => {});
      const now = Date.now();
      await env.DBA.prepare('UPDATE user_lists SET image = ?, updated_at = ? WHERE id = ?').bind(image, now, id).run();
      return json({ list: shape({ ...row, image, updated_at: now }) });
    }

    if (method === 'DELETE' && !sub) {
      if (isUpload(row.image) && env.MY_BUCKET) await env.MY_BUCKET.delete(`lists/${row.image.slice(COVER_URL.length)}`).catch(() => {});
    }

    if (method === 'DELETE' && !sub) {
      await env.DBA.prepare('DELETE FROM user_lists WHERE id = ?').bind(id).run();
      return json({ success: true });
    }

    const body = await request.json().catch(() => ({}));
    const now = Date.now();

    if (method === 'PATCH' && !sub) {
      const sets = [], vals = [];
      if ('name' in body) {
        const name = clean(body.name, 40);
        if (!name) return json({ error: 'Give the list a name' }, 400);
        sets.push('name = ?'); vals.push(name);
      }
      if ('description' in body) { sets.push('description = ?'); vals.push(clean(body.description, 200)); }
      if ('show_value' in body) { sets.push('show_value = ?'); vals.push(body.show_value ? 1 : 0); }
      if ('is_public' in body) { sets.push('is_public = ?'); vals.push(body.is_public ? 1 : 0); }
      if (!sets.length) return json({ error: 'Nothing to change' }, 400);
      await env.DBA.prepare(`UPDATE user_lists SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`)
        .bind(...vals, now, id).run();
      const updated = await env.DBA.prepare('SELECT * FROM user_lists WHERE id = ?').bind(id).first();
      return json({ list: shape(updated) });
    }

    if (method === 'POST' && sub === 'items') {
      const item = clean(body.item, 200);
      if (!item || typeof body.on !== 'boolean') return json({ error: 'Invalid item' }, 400);
      let items = shape(row).items.filter(n => typeof n === 'string');
      const has = items.includes(item);
      if (body.on && !has) {
        if (items.length >= MAX_ITEMS) return json({ error: `A list can hold ${MAX_ITEMS} items` }, 400);
        items.push(item);
      } else if (!body.on && has) {
        items = items.filter(n => n !== item);
      }
      await env.DBA.prepare('UPDATE user_lists SET items = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(items), now, id).run();
      return json({ list: shape({ ...row, items: JSON.stringify(items), updated_at: now }) });
    }
    return json({ error: 'Not found' }, 404);
  }

  // ---- someone's public lists (their profile page) ----
  const who = new URL(request.url).searchParams.get('user');
  if (method === 'GET' && who) {
    if (!/^\d{1,20}$/.test(who)) return json({ lists: [] });
    const { results } = await env.DBA.prepare('SELECT * FROM user_lists WHERE user_id IN (?, ?) AND is_public = 1 ORDER BY created_at')
      .bind(who, `${who}.0`).all();
    return json({ lists: (results || []).map(r => shape(r)) }, 200, { 'Cache-Control': 'public, max-age=60' });
  }

  // ---- your lists ----
  if (!user) return json({ error: 'Sign in first' }, 401);

  if (method === 'GET') {
    const uid = uidOf(user.user_id);
    const { results } = await env.DBA.prepare('SELECT * FROM user_lists WHERE user_id IN (?, ?) ORDER BY created_at')
      .bind(uid, `${uid}.0`).all();
    return json({ lists: (results || []).map(r => shape(r)) }, 200, { 'Cache-Control': 'private, no-store' });
  }

  if (method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const name = clean(body.name, 40);
    if (!name) return json({ error: 'Give the list a name' }, 400);
    const uid = uidOf(user.user_id);
    const count = await env.DBA.prepare('SELECT COUNT(*) AS n FROM user_lists WHERE user_id IN (?, ?)').bind(uid, `${uid}.0`).first();
    if ((count?.n || 0) >= MAX_LISTS) return json({ error: `You can have up to ${MAX_LISTS} lists` }, 400);
    const now = Date.now();
    const items = Array.isArray(body.items) ? body.items.map(n => clean(n, 200)).filter(Boolean).slice(0, MAX_ITEMS) : [];
    const row = {
      id: newId(), user_id: uid, name, description: clean(body.description, 200),
      image: null, show_value: body.show_value === false ? 0 : 1,
      is_public: body.is_public ? 1 : 0, items: JSON.stringify([...new Set(items)]), created_at: now, updated_at: now,
    };
    await env.DBA.prepare(`INSERT INTO user_lists (id, user_id, name, description, image, show_value, is_public, items, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(row.id, row.user_id, row.name, row.description, row.image, row.show_value, row.is_public, row.items, now, now).run();
    return json({ list: shape(row) }, 201);
  }
  return json({ error: 'Method not allowed' }, 405);
}
