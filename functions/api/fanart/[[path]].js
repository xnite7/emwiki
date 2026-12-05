// Fan art gallery API.
//
//   GET    /api/fanart              every piece, newest first, plus whether the
//                                   signed-in user may upload (admins/mods)
//   POST   /api/fanart              admin/mod: add one piece (multipart form)
//   DELETE /api/fanart/<id>         admin/mod: remove a piece and its files
//   GET    /api/fanart/img/<name>   the picture or its thumbnail, from R2
//
// Pictures live in the R2 bucket (binding MY_BUCKET) under fanart/, with a
// small webp thumbnail the uploader's browser makes, so the mosaic never has
// to pull full-size art. No Cloudflare Images, so nothing is billed per image.

import { getRequestUser, isAdmin } from '../_utils/users.js';

const PREFIX = 'fanart/';
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const MAX_BYTES = 15 * 1024 * 1024;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;
const NAME = /^fa-[a-z0-9-]+\.(jpg|png|webp|gif)$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
});

let tableReady = false;
async function ensureTable(env) {
    if (tableReady) return;
    await env.DBA.prepare(`
        CREATE TABLE IF NOT EXISTS fanart (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            file TEXT NOT NULL,
            thumb TEXT,
            title TEXT,
            artist TEXT NOT NULL,
            artist_link TEXT,
            event TEXT NOT NULL,
            year INTEGER NOT NULL,
            width INTEGER,
            height INTEGER,
            uploaded_by TEXT,
            created_at INTEGER NOT NULL
        )
    `).run();
    tableReady = true;
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function cleanLink(v) {
    const s = clean(v, 300);
    if (!s) return null;
    try {
        const u = new URL(s);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
    } catch {
        return null;
    }
}

const toPiece = (r) => ({
    id: r.id,
    url: `/api/fanart/img/${r.file}`,
    thumb: r.thumb ? `/api/fanart/img/${r.thumb}` : `/api/fanart/img/${r.file}`,
    title: r.title || '',
    artist: r.artist,
    artistLink: r.artist_link || null,
    event: r.event,
    year: r.year,
    width: r.width || null,
    height: r.height || null,
    createdAt: r.created_at
});

async function list(request, env) {
    await ensureTable(env);
    const { results } = await env.DBA.prepare(
        'SELECT * FROM fanart ORDER BY year DESC, created_at DESC'
    ).all();
    const user = await getRequestUser(request, env).catch(() => null);
    return json({ pieces: (results || []).map(toPiece), canUpload: isAdmin(user), storage: !!env.MY_BUCKET });
}

async function upload(request, env) {
    const user = await getRequestUser(request, env);
    if (!isAdmin(user)) return json({ error: 'Only admins can add fan art.' }, 403);
    if (!env.MY_BUCKET) return json({ error: 'Picture storage (R2 bucket MY_BUCKET) is not set up.' }, 503);
    await ensureTable(env);

    let form;
    try { form = await request.formData(); } catch { return json({ error: 'Expected a form upload.' }, 400); }
    const file = form.get('file');
    const thumb = form.get('thumb');
    if (!file || typeof file === 'string') return json({ error: 'No picture attached.' }, 400);
    const ext = TYPES[file.type];
    if (!ext) return json({ error: 'Pictures only: JPG, PNG, WebP or GIF.' }, 400);
    if (file.size > MAX_BYTES) return json({ error: 'That picture is over 15 MB.' }, 400);

    const artist = clean(form.get('artist'), 60);
    const event = clean(form.get('event'), 40);
    const year = parseInt(form.get('year'), 10);
    if (!artist) return json({ error: 'Add the artist’s name.' }, 400);
    if (!event) return json({ error: 'Pick the event.' }, 400);
    if (!(year >= 2010 && year <= new Date().getUTCFullYear() + 1)) return json({ error: 'That year doesn’t look right.' }, 400);
    const width = Math.max(0, Math.min(20000, parseInt(form.get('width'), 10) || 0)) || null;
    const height = Math.max(0, Math.min(20000, parseInt(form.get('height'), 10) || 0)) || null;

    const id = `fa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const name = `${id}.${ext}`;
    const meta = { customMetadata: { uploaded_by: String(user.user_id) } };
    await env.MY_BUCKET.put(PREFIX + name, file.stream(), { httpMetadata: { contentType: file.type }, ...meta });

    let thumbName = null;
    let row;
    try {
        if (thumb && typeof thumb !== 'string' && thumb.type === 'image/webp' && thumb.size <= THUMB_MAX_BYTES) {
            thumbName = `${id}-t.webp`;
            await env.MY_BUCKET.put(PREFIX + thumbName, thumb.stream(), { httpMetadata: { contentType: 'image/webp' }, ...meta });
        }

        row = await env.DBA.prepare(`
        INSERT INTO fanart (file, thumb, title, artist, artist_link, event, year, width, height, uploaded_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING *
    `).bind(name, thumbName, clean(form.get('title'), 80) || null, artist, cleanLink(form.get('artist_link')),
        event, year, width, height, String(user.user_id), Date.now()).first();
    } catch (err) {
        // Nothing gets listed, so don't leave the files behind either.
        await env.MY_BUCKET.delete([PREFIX + name, ...(thumbName ? [PREFIX + thumbName] : [])]).catch(() => {});
        throw err;
    }

    return json({ piece: toPiece(row) }, 201);
}

async function remove(request, env, id) {
    const user = await getRequestUser(request, env);
    if (!isAdmin(user)) return json({ error: 'Only admins can remove fan art.' }, 403);
    await ensureTable(env);
    const row = await env.DBA.prepare('SELECT * FROM fanart WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'Not found' }, 404);
    // Files first: if that fails the piece stays listed and can be removed again.
    if (!env.MY_BUCKET) return json({ error: 'Picture storage is not set up, so the files can’t be removed.' }, 503);
    await env.MY_BUCKET.delete([PREFIX + row.file, ...(row.thumb ? [PREFIX + row.thumb] : [])]);
    await env.DBA.prepare('DELETE FROM fanart WHERE id = ?').bind(id).run();
    return json({ ok: true });
}

async function serve(request, env, name) {
    if (!NAME.test(name) && !/^fa-[a-z0-9-]+-t\.webp$/.test(name)) return new Response('Not found', { status: 404 });
    if (!env.MY_BUCKET) return new Response('Not found', { status: 404 });
    const object = await env.MY_BUCKET.get(PREFIX + name, { onlyIf: request.headers });
    if (!object) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (!object.body) return new Response(null, { status: 304, headers });
    return new Response(object.body, { headers });
}

export async function onRequest({ request, env, params }) {
    const path = params.path || [];
    try {
        if (request.method === 'GET' && path[0] === 'img' && path[1]) return serve(request, env, path[1]);
        if (request.method === 'GET' && path.length === 0) return list(request, env);
        if (request.method === 'POST' && path.length === 0) return upload(request, env);
        if (request.method === 'DELETE' && /^\d+$/.test(path[0] || '')) return remove(request, env, Number(path[0]));
        return json({ error: 'Not found' }, 404);
    } catch (err) {
        console.error('Fan art API error:', err);
        return json({ error: 'Something went wrong. Try again.' }, 500);
    }
}
