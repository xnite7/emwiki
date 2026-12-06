// Gamenights API
//   GET  /api/gamenights               → { live, next, upcoming, past, users, alerts, vapidKey }
//   GET  /api/gamenights/media/:id     a poster or photo (copied from Discord to R2)
//   GET  /api/gamenights/past?year=Y   that year's past gamenights
//   POST /api/gamenights/alerts        { subscription? }  turn alerts on for this browser / account
//   POST /api/gamenights/alerts/off    { endpoint? }      turn them off
//   POST /api/gamenights/sync          (admin) read the Discord channel now
//   POST /api/gamenights/test-alert    (admin) send yourself a test alert
import { getRequestUser, isAdmin } from '../_utils/users.js';
import { checkRateLimit } from '../_utils/rateLimit.js';
import { ensureTables, maybeSync, getState, getPast, getVapid, sendWebPush } from '../_utils/gamenights.js';
import { createNotification } from '../notifications/[[path]].js';

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });

const subId = async (text) => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
};

const validSub = (s) => s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000
  && typeof s.keys?.p256dh === 'string' && s.keys.p256dh.length < 200
  && typeof s.keys?.auth === 'string' && s.keys.auth.length < 100;

export async function onRequest({ request, env, params, waitUntil }) {
  const path = (Array.isArray(params.path) ? params.path.join('/') : params.path) || '';
  try {
    if (request.method === 'GET' && path.startsWith('media/')) {
      // ?s=t → the small copy for cards (falls back to the full picture).
      // Served from the edge cache after the first view, so pictures don't
      // go back to R2 every time.
      const id = path.slice(6);
      if (!/^\d{15,21}-\d{1,2}$/.test(id) || !env.MY_BUCKET) return json({ error: 'Not found' }, 404);
      const cache = caches.default;
      const hit = await cache.match(request);
      if (hit) return hit;
      const small = new URL(request.url).searchParams.get('s') === 't';
      const obj = (small && await env.MY_BUCKET.get(`gamenights/${id}-t`)) || await env.MY_BUCKET.get(`gamenights/${id}`);
      if (!obj) return json({ error: 'Not found' }, 404);
      const res = new Response(obj.body, { headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/png',
        'Cache-Control': 'public, max-age=31536000, immutable'
      } });
      waitUntil(cache.put(request, res.clone()));
      return res;
    }

    await ensureTables(env);

    if (request.method === 'GET' && path === 'past') {
      const year = Number(new URL(request.url).searchParams.get('year'));
      if (!Number.isInteger(year) || year < 2015 || year > 2100) return json({ error: 'Bad year' }, 400);
      const past = await getPast(env, year);
      const done = year < new Date().getUTCFullYear();
      return json({ year, past }, 200, { 'Cache-Control': `public, max-age=${done ? 86400 : 300}` });
    }

    if (request.method === 'GET' && !path) {
      await maybeSync(env);
      const user = await getRequestUser(request, env).catch(() => null);
      const state = await getState(env);
      const endpoint = new URL(request.url).searchParams.get('endpoint');
      let alerts = false;
      if (user) {
        alerts = !!(await env.DBA.prepare('SELECT 1 FROM gamenight_subs WHERE user_id = ? LIMIT 1').bind(String(user.user_id)).first());
      }
      if (!alerts && endpoint) {
        alerts = !!(await env.DBA.prepare('SELECT 1 FROM gamenight_subs WHERE endpoint = ? LIMIT 1').bind(endpoint).first());
      }
      const admin = isAdmin(user);
      if (!admin) delete state.syncError;
      const { publicKey } = await getVapid(env);
      return json({ ...state, alerts, signedIn: !!user, admin, vapidKey: publicKey, now: Date.now() },
        200, { 'Cache-Control': 'no-store' });
    }

    if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
    const user = await getRequestUser(request, env).catch(() => null);
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';

    if (path === 'alerts' || path === 'alerts/off') {
      if (!(await checkRateLimit(env, `gnalerts:${user?.user_id || ip}`, 20, 60))) return json({ error: 'Too many requests' }, 429);
      const body = await request.json().catch(() => ({}));
      const sub = body.subscription;

      if (path === 'alerts/off') {
        if (user) await env.DBA.prepare('DELETE FROM gamenight_subs WHERE user_id = ?').bind(String(user.user_id)).run();
        if (typeof body.endpoint === 'string') await env.DBA.prepare('DELETE FROM gamenight_subs WHERE endpoint = ?').bind(body.endpoint).run();
        return json({ ok: true, alerts: false });
      }

      if (!user && !validSub(sub)) return json({ error: 'Sign in or allow notifications in your browser' }, 400);
      const now = Date.now();
      if (validSub(sub)) {
        await env.DBA.prepare(`
          INSERT INTO gamenight_subs (id, endpoint, p256dh, auth, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id
        `).bind(await subId(sub.endpoint), sub.endpoint, sub.keys.p256dh, sub.keys.auth, user ? String(user.user_id) : null, now).run();
      } else {
        await env.DBA.prepare(`
          INSERT INTO gamenight_subs (id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING
        `).bind(`user-${user.user_id}`, String(user.user_id), now).run();
      }
      return json({ ok: true, alerts: true });
    }

    if (!isAdmin(user)) return json({ error: 'Admins only' }, 403);

    if (path === 'sync') {
      const result = await maybeSync(env, { force: true });
      return json({ ...result, state: await getState(env) });
    }

    if (path === 'test-alert') {
      const { results } = await env.DBA.prepare('SELECT * FROM gamenight_subs WHERE user_id = ?').bind(String(user.user_id)).all();
      const message = { title: '🎮 Test alert', body: 'Gamenight alerts work on this device.', link: '/gamenights', page: '/gamenights', tag: 'gn-test' };
      const sent = [];
      for (const s of results || []) {
        if (s.endpoint) sent.push(await sendWebPush(env, s, message).catch(e => e.message));
      }
      waitUntil(createNotification(env, user.user_id, 'gamenight', message.title, message.body, '/gamenights').catch(() => {}));
      return json({ ok: true, webPush: sent });
    }

    return json({ error: 'Not found' }, 404);
  } catch (error) {
    console.error('Gamenights API error:', error);
    return json({ error: 'Something went wrong' }, 500);
  }
}
