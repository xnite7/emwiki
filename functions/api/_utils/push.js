// Phone push notifications for the EM Wiki app.
//
// The app registers an Expo push token per device (POST /api/push/register).
// Whenever the site creates an in-site notification for a user, sendPush()
// forwards the same title/message to that user's devices through Expo's push
// service. Everything here is best-effort: a push failure never breaks the
// request that triggered it.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$/;
const MAX_DEVICES_PER_USER = 8;

let tableReady = false;

async function ensureTable(env) {
  if (tableReady) return;
  await env.DBA.prepare(`
    CREATE TABLE IF NOT EXISTS push_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      platform TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `).run();
  await env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id)').run();
  tableReady = true;
}

// Trade tables can carry ids like "137377499.0"; store one canonical form.
const canonicalId = (userId) => String(userId ?? '').trim().replace(/\.0+$/, '');

export const isValidPushToken = (token) => typeof token === 'string' && TOKEN_RE.test(token);

export async function registerPushToken(env, userId, token, platform) {
  await ensureTable(env);
  const now = Date.now();
  const id = canonicalId(userId);
  // A device token belongs to whoever signed in on that device last.
  await env.DBA.prepare(`
    INSERT INTO push_tokens (token, user_id, platform, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at
  `).bind(token, id, platform === 'android' ? 'android' : 'ios', now, now).run();
  // Keep only the most recent devices.
  await env.DBA.prepare(`
    DELETE FROM push_tokens WHERE user_id = ? AND token NOT IN (
      SELECT token FROM push_tokens WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?
    )
  `).bind(id, id, MAX_DEVICES_PER_USER).run();
}

export async function unregisterPushToken(env, userId, token) {
  await ensureTable(env);
  await env.DBA.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(token, canonicalId(userId)).run();
}

/** Send one notification to every device a user has registered. Never throws. */
export async function sendPush(env, userId, { title, body, link = null, type = null }) {
  try {
    const id = canonicalId(userId);
    if (!id) return;
    await ensureTable(env);
    const rows = await env.DBA.prepare('SELECT token FROM push_tokens WHERE user_id = ?').bind(id).all();
    const tokens = (rows.results || []).map((r) => r.token);
    if (!tokens.length) return;

    const messages = tokens.map((to) => ({
      to,
      title: String(title || 'EM Wiki').slice(0, 120),
      body: String(body || '').slice(0, 400),
      sound: 'default',
      data: { link, type },
    }));

    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return;

    // Drop tokens Expo says are dead so we stop sending to uninstalled apps.
    const json = await res.json().catch(() => null);
    const dead = (json?.data || [])
      .map((ticket, i) => (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered' ? tokens[i] : null))
      .filter(Boolean);
    for (const token of dead) {
      await env.DBA.prepare('DELETE FROM push_tokens WHERE token = ?').bind(token).run();
    }
  } catch (e) {
    console.warn('[push] send failed:', e?.message || e);
  }
}
