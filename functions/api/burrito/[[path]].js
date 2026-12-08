/**
 * Burrito game leaderboard.
 *   GET  /api/burrito/top  → top 10: { rows: [{ name, avatar, userId, score }] }
 *   POST /api/burrito      → { score } from a signed-in player; keeps their best.
 *
 * Scores are tied to EM Wiki accounts (name + avatar come from the account).
 * Old scores from the previous typed-name leaderboard are still shown; when an
 * old name matches an account's username, it shows as that account.
 */
import { getRequestUser } from '../_utils/users.js';
import { checkRateLimit } from '../_utils/rateLimit.js';

const OLD_BOARD = 'https://burrito-leaderboard.xnite7.workers.dev/top';
const SCORE_CAP = 100000;
const CRUDE = /cum|pussy|dick|cock|porn|sex|nigg|fag|rape|penis|vagina|whore|slut|bitch|fuck|shit|huesos|yelele/i;
const KEY = 'burrito_best';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const cleanId = (id) => String(id).replace(/\.0+$/, '');

async function oldRows() {
  try {
    const res = await fetch(OLD_BOARD, { cf: { cacheTtl: 600, cacheEverything: true } });
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : [])
      .filter((r) => r && Number.isFinite(r.score) && r.score > 0 && r.score <= SCORE_CAP)
      .map((r) => ({ name: String(r.name || '').trim().slice(0, 20), score: Math.floor(r.score) }))
      .filter((r) => r.name && r.name !== 'Player' && !CRUDE.test(r.name));
  } catch {
    return [];
  }
}

async function top(env) {
  const best = new Map(); // key → row (one row per account, or per old name)
  const put = (key, row) => {
    const had = best.get(key);
    if (!had || row.score > had.score) best.set(key, row);
  };

  const { results } = await env.DBA.prepare(`
    SELECT p.user_id, p.preference_value, u.username, u.display_name, u.avatar_url
    FROM user_preferences p JOIN users u ON u.user_id = p.user_id
    WHERE p.preference_key = ?
    ORDER BY CAST(p.preference_value AS INTEGER) DESC LIMIT 50
  `).bind(KEY).all();
  for (const r of results || []) {
    const score = parseInt(r.preference_value, 10);
    if (!(score > 0 && score <= SCORE_CAP)) continue;
    const id = cleanId(r.user_id);
    put(`u:${id}`, { userId: id, name: r.display_name || r.username, avatar: r.avatar_url || null, score });
  }

  const old = await oldRows();
  if (old.length) {
    // Old typed names that match an account's username become that account.
    const names = [...new Set(old.map((r) => r.name.toLowerCase()))].slice(0, 90);
    const accounts = new Map();
    if (names.length) {
      const { results: users } = await env.DBA.prepare(
        `SELECT user_id, username, display_name, avatar_url FROM users WHERE lower(username) IN (${names.map(() => '?').join(',')})`
      ).bind(...names).all();
      for (const u of users || []) accounts.set(String(u.username).toLowerCase(), u);
    }
    for (const r of old) {
      const u = accounts.get(r.name.toLowerCase());
      if (u) {
        const id = cleanId(u.user_id);
        put(`u:${id}`, { userId: id, name: u.display_name || u.username, avatar: u.avatar_url || null, score: r.score });
      } else {
        put(`n:${r.name.toLowerCase()}`, { userId: null, name: r.name, avatar: null, score: r.score });
      }
    }
  }

  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 10);
}

export async function onRequestGet({ env, params }) {
  const path = (params.path || []).join('/');
  if (path !== 'top') return json({ error: 'Not found' }, 404);
  try {
    return json({ rows: await top(env) }, 200, { 'Cache-Control': 'public, max-age=30' });
  } catch (e) {
    console.error('burrito top failed:', e);
    return json({ rows: [] }, 500);
  }
}

export async function onRequestPost({ request, env, params }) {
  if ((params.path || []).length) return json({ error: 'Not found' }, 404);
  const user = await getRequestUser(request, env);
  if (!user) return json({ error: 'Sign in to save your score' }, 401);
  if (!(await checkRateLimit(env, `burrito:${user.user_id}`, 10, 60))) return json({ error: 'Slow down' }, 429);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const score = Math.floor(Number(body?.score));
  if (!(score > 0 && score <= SCORE_CAP)) return json({ error: 'Bad score' }, 400);

  const now = Date.now();
  const row = await env.DBA.prepare(
    'SELECT preference_value FROM user_preferences WHERE user_id = ? AND preference_key = ?'
  ).bind(user.user_id, KEY).first();
  const had = row ? parseInt(row.preference_value, 10) || 0 : 0;
  if (score > had) {
    await env.DBA.prepare(`
      INSERT INTO user_preferences (user_id, preference_key, preference_value, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, preference_key) DO UPDATE SET
        preference_value = excluded.preference_value, updated_at = excluded.updated_at
    `).bind(user.user_id, KEY, String(score), now).run();
  }
  return json({ best: Math.max(score, had) });
}
