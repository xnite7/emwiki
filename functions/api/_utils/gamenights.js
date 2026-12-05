// Gamenights from Discord.
//
// EM's announcement channel is followed into our server (GN_CHANNEL). The
// site bot reads it and keeps every gamenight post in D1:
//   - a post with a Roblox server link  → the gamenight is live now
//   - a post with a Discord timestamp   → the next gamenight is at that time
// Reading happens on demand (the gamenights API, and page visits through the
// middleware), at most once a minute. When a new live post shows up, everyone
// who turned on gamenight alerts gets one: browser push (web push), plus an
// in-site notification and app push for signed-in users.

import { createNotification } from '../notifications/[[path]].js';

export const GN_CHANNEL = '1023682076060422194';
export const GN_GUILD = '988870148494622762';
const SYNC_EVERY_MS = 60 * 1000;
export const LIVE_FOR_MS = 3 * 60 * 60 * 1000;     // a live post counts as live for 3h
const NOTIFY_IF_NEWER_THAN_MS = 30 * 60 * 1000;    // don't alert for old posts found late

let tablesReady = false;
let lastLocalSync = 0;

export async function ensureTables(env) {
  if (tablesReady) return;
  await env.DBA.batch([
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenights (
      message_id TEXT PRIMARY KEY,
      posted_at INTEGER NOT NULL,
      starts_at INTEGER,
      link TEXT,
      text TEXT,
      notified INTEGER NOT NULL DEFAULT 0
    )`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_gamenights_posted ON gamenights (posted_at)'),
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenight_subs (
      id TEXT PRIMARY KEY,
      endpoint TEXT,
      p256dh TEXT,
      auth TEXT,
      user_id TEXT,
      created_at INTEGER NOT NULL
    )`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_gamenight_subs_user ON gamenight_subs (user_id)'),
    env.DBA.prepare('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)')
  ]);
  tablesReady = true;
}

/* ── Reading the channel ─────────────────────────────────────────────── */

const LINK_RE = /https?:\/\/(?:www\.)?roblox\.com\/(?:share\?[^\s<>)\]]+|games\/\d+[^\s<>)\]]*)/i;
const STAMP_RE = /<t:(\d{9,11})(?::[a-zA-Z])?>/;
const GN_RE = /game\s*-?\s*night/i;

function messageText(m) {
  const parts = [m.content || ''];
  for (const e of m.embeds || []) parts.push(e.title || '', e.description || '', e.url || '');
  return parts.join('\n');
}

/** Pull the gamenight facts out of one Discord message, or null. */
export function parseMessage(m) {
  const text = messageText(m);
  const link = LINK_RE.exec(text)?.[0]?.replace(/[.,!*_~`]+$/, '') || null;
  if (!GN_RE.test(text) && !link) return null;
  const stamp = STAMP_RE.exec(text);
  const clean = (m.content || text)
    .replace(/<t:(\d+)(?::[a-zA-Z])?>/g, '')
    .replace(/<[@#&!:a-zA-Z0-9_]+>/g, '')
    .replace(/[*_~`>|]/g, '')
    .replace(LINK_RE, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return {
    message_id: m.id,
    posted_at: Date.parse(m.timestamp),
    starts_at: stamp ? Number(stamp[1]) * 1000 : null,
    link,
    text: clean
  };
}

async function discord(env, path) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) throw new Error(`Discord ${res.status}`);
  return res.json();
}

async function getSetting(env, key) {
  return (await env.DBA.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first())?.value ?? null;
}

async function setSetting(env, key, value) {
  await env.DBA.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, String(value)).run();
}

/** Read new posts if the last read was over a minute ago. Never throws. */
export async function maybeSync(env, { force = false } = {}) {
  if (!env.DBA || !env.DISCORD_BOT_TOKEN) return { ok: false, error: 'not configured' };
  const now = Date.now();
  if (!force && now - lastLocalSync < SYNC_EVERY_MS) return { ok: true, skipped: true };
  lastLocalSync = now;
  try {
    await ensureTables(env);
    // Claim this minute so parallel requests don't all hit Discord.
    const claim = await env.DBA.prepare(`
      INSERT INTO app_settings (key, value) VALUES ('gn_last_sync', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
      WHERE CAST(app_settings.value AS INTEGER) < ?
    `).bind(String(now), now - (force ? 5000 : SYNC_EVERY_MS)).run();
    if (!claim.meta?.changes) return { ok: true, skipped: true };

    const lastId = await getSetting(env, 'gn_last_message');
    let messages = [];
    if (lastId) {
      messages = await discord(env, `/channels/${GN_CHANNEL}/messages?limit=100&after=${lastId}`);
    } else {
      // First run: read back through history (up to 500 posts).
      let before = '';
      for (let page = 0; page < 5; page++) {
        const batch = await discord(env, `/channels/${GN_CHANNEL}/messages?limit=100${before}`);
        messages.push(...batch);
        if (batch.length < 100) break;
        before = `&before=${batch[batch.length - 1].id}`;
      }
    }
    await setSetting(env, 'gn_error', '');
    if (!messages.length) return { ok: true, added: 0 };

    const newest = messages.reduce((a, m) => (BigInt(m.id) > BigInt(a) ? m.id : a), lastId || '0');
    const rows = messages.map(parseMessage).filter(Boolean);
    if (rows.length) {
      await env.DBA.batch(rows.map(r => env.DBA.prepare(`
        INSERT INTO gamenights (message_id, posted_at, starts_at, link, text, notified) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(message_id) DO NOTHING
      `).bind(r.message_id, r.posted_at, r.starts_at, r.link, r.text,
        // Old posts found on the first read never alert anyone.
        (r.link && now - r.posted_at < NOTIFY_IF_NEWER_THAN_MS) ? 0 : 1)));
    }
    await setSetting(env, 'gn_last_message', newest);
    await notifyNewLive(env);
    return { ok: true, added: rows.length };
  } catch (error) {
    console.error('Gamenights sync failed:', error);
    try { await setSetting(env, 'gn_error', `${error.message} @ ${new Date().toISOString()}`); } catch { /* ignore */ }
    return { ok: false, error: error.message };
  }
}

/* ── State for the page ──────────────────────────────────────────────── */

export async function getState(env) {
  await ensureTables(env);
  const now = Date.now();
  const { results } = await env.DBA.prepare(
    'SELECT message_id, posted_at, starts_at, link, text FROM gamenights ORDER BY posted_at DESC LIMIT 200'
  ).all();
  const rows = results || [];
  const liveRow = rows.find(r => r.link && now - r.posted_at < LIVE_FOR_MS && (!r.starts_at || r.starts_at <= now + 5 * 60 * 1000));
  const nextRow = rows.filter(r => r.starts_at && r.starts_at > now).sort((a, b) => a.starts_at - b.starts_at)[0];
  // One entry per gamenight: the posts with a join link.
  const history = rows.filter(r => r.link).map(r => ({ at: r.starts_at || r.posted_at }));
  return {
    live: liveRow ? { id: liveRow.message_id, link: liveRow.link, at: liveRow.starts_at || liveRow.posted_at, text: liveRow.text } : null,
    next: nextRow ? { id: nextRow.message_id, at: nextRow.starts_at, text: nextRow.text, link: nextRow.link } : null,
    history,
    lastSync: Number(await getSetting(env, 'gn_last_sync')) || null,
    syncError: (await getSetting(env, 'gn_error')) || null
  };
}

/* ── Alerts ──────────────────────────────────────────────────────────── */

async function notifyNewLive(env) {
  const { results } = await env.DBA.prepare(
    'SELECT message_id, link, text FROM gamenights WHERE notified = 0 AND link IS NOT NULL'
  ).all();
  for (const row of results || []) {
    // Mark first so two syncs can never both send it.
    const claimed = await env.DBA.prepare('UPDATE gamenights SET notified = 1 WHERE message_id = ? AND notified = 0')
      .bind(row.message_id).run();
    if (!claimed.meta?.changes) continue;
    await sendGamenightAlerts(env, row);
  }
}

export async function sendGamenightAlerts(env, row) {
  const title = '🎮 Gamenight is live!';
  const body = 'Tap to join the server. Code GAMENIGHT in the shop or /gamenight in chat also works.';
  const { results: subs } = await env.DBA.prepare('SELECT id, endpoint, p256dh, auth, user_id FROM gamenight_subs').all();

  const users = new Set();
  const dead = [];
  const pushes = [];
  for (const s of subs || []) {
    if (s.user_id) users.add(s.user_id);
    if (s.endpoint) {
      pushes.push(sendWebPush(env, s, { title, body, link: row.link, page: '/gamenights', tag: `gn-${row.message_id}` })
        .then(status => { if (status === 404 || status === 410) dead.push(s.id); })
        .catch(() => {}));
    }
  }
  for (const userId of users) {
    pushes.push(createNotification(env, userId, 'gamenight', title, 'Gamenight just started. Join from the Gamenights page.', '/gamenights').catch(() => {}));
  }
  await Promise.all(pushes);
  if (dead.length) {
    await env.DBA.batch(dead.map(id => env.DBA.prepare('DELETE FROM gamenight_subs WHERE id = ?').bind(id)));
  }
}

/* ── Web push (RFC 8030 + VAPID RFC 8292 + aes128gcm RFC 8291) ───────── */

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/** The site's VAPID key pair, made once and kept in D1. */
export async function getVapid(env) {
  await ensureTables(env);
  let stored = await getSetting(env, 'vapid_jwk');
  if (!stored) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    // Only the first writer wins, so every request uses the same key.
    await env.DBA.prepare("INSERT INTO app_settings (key, value) VALUES ('vapid_jwk', ?) ON CONFLICT(key) DO NOTHING")
      .bind(JSON.stringify(jwk)).run();
    stored = await getSetting(env, 'vapid_jwk');
  }
  const jwk = JSON.parse(stored);
  const publicKey = b64u(concat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y)));
  return { jwk, publicKey };
}

async function vapidHeader(env, endpoint) {
  const { jwk, publicKey } = await getVapid(env);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: 'https://emwiki.net'
  })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`;
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

export async function encryptPayload(p256dh, authSecret, payload) {
  const uaPublic = unb64u(p256dh);
  const auth = unb64u(authSecret);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(enc.encode(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));

  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}

/** Send one push. Returns the push service's HTTP status. */
export async function sendWebPush(env, sub, message) {
  const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(message));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(env, sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '3600',
      Urgency: 'high'
    },
    body,
    signal: AbortSignal.timeout(5000)
  });
  return res.status;
}
