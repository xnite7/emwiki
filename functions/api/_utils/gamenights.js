// Gamenights from Discord.
//
// The Typical Games announcement channel is followed into our server
// (GN_CHANNEL). The site bot reads it and turns posts into gamenights:
//   - announcement: one or more Discord timestamps (<t:…>), each one a
//     gamenight, with its game, hosts, title and "no prizes" read from the
//     lines around it. Its pictures become the gamenight's poster.
//   - invite: a Roblox server link. That gamenight is live now.
//   - recap: "thanks for coming… spot yourselves in the photos". Its pictures
//     become the photos of the gamenight that just happened.
// Discord picture links expire, so pictures are copied to R2 a few at a time.
// Reading happens on demand (the gamenights API, and page visits through the
// middleware), at most once a minute. A new announcement and a gamenight
// going live each alert everyone who turned alerts on.

import { createNotification } from '../notifications/[[path]].js';
import team from '../_data/team.json';

// Only Epic Minigames gamenights are shown (game 'em', or no game named).
const EM_ONLY = "(game IS NULL OR game = 'em')";
const isEm = (g) => !g || g === 'em';

export const GN_CHANNEL = '1023682076060422194';
const SYNC_EVERY_MS = 60 * 1000;
export const LIVE_FOR_MS = 3 * 60 * 60 * 1000;       // an invite counts as live for 3h
const ALERT_IF_NEWER_THAN_MS = 30 * 60 * 1000;      // don't alert for old posts found late
const MEDIA_PER_SYNC = 6;
const USERS_PER_SYNC = 6;

// Games gamenights have been held in. `match` finds the game in the text of
// a post; `place` is its Roblox place id, read from server links.
export const GAMES = {
  em: { name: 'Epic Minigames', places: ['277751860'], match: /epic\s*minigames|<a?:epic:\d+>|\bEM\b/i },
  crusher: { name: 'The Crusher', places: ['191068294'], match: /crushe?r\b|\bTC\b/i },
  energy: { name: 'Energy Assault', places: ['6172932937'], match: /energy\s*assault/i },
  swordclash: { name: 'Sword Clash', places: ['14694295200'], match: /sword\s*clash/i },
  silent: { name: 'Silent Assassin', places: ['1382113806', '6304503379'], match: /silent\s*assassin/i },
  crocs: { name: 'Crocs World', places: ['10906235788'], match: /crocs?\s*world|dev\s*duels/i },
  bloxquest: { name: 'Blox Quest', places: ['25669867'], match: /blox\s*quest/i },
  monster: { name: 'Monster Islands', places: ['10487699'], match: /monster\s*islands/i },
  nds: { name: 'Natural Disaster Survival', places: ['189707'], match: /natural\s*disaster/i },
  cartride: { name: 'Cart Ride Into TypicalType', places: ['7214386920'], match: /cart\s*ride/i },
  ftf: { name: 'Flee the Facility', places: [], match: /flee\s*the\s*facility/i }
};

let tablesReady = false;
let lastLocalSync = 0;

export async function ensureTables(env) {
  if (tablesReady) return;
  await env.DBA.batch([
    // Every gamenight-related post, as read.
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenight_posts (
      message_id TEXT PRIMARY KEY,
      posted_at INTEGER NOT NULL,
      kind TEXT NOT NULL,
      link TEXT,
      game TEXT,
      text TEXT,
      alerted INTEGER NOT NULL DEFAULT 0
    )`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_gn_posts_time ON gamenight_posts (posted_at)'),
    // Scheduled gamenights, one per (time, game).
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenight_events (
      id TEXT PRIMARY KEY,
      starts_at INTEGER NOT NULL,
      game TEXT,
      title TEXT,
      hosts TEXT,
      prizes INTEGER,
      message_id TEXT NOT NULL,
      alerted INTEGER NOT NULL DEFAULT 0
    )`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_gn_events_time ON gamenight_events (starts_at)'),
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenight_media (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      url TEXT,
      r2_key TEXT,
      width INTEGER,
      height INTEGER,
      posted_at INTEGER NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0
    )`),
    env.DBA.prepare('CREATE INDEX IF NOT EXISTS idx_gn_media_msg ON gamenight_media (message_id)'),
    env.DBA.prepare(`CREATE TABLE IF NOT EXISTS gamenight_users (
      id TEXT PRIMARY KEY, name TEXT, avatar TEXT, fetched_at INTEGER NOT NULL
    )`),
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

/* ── Reading posts ───────────────────────────────────────────────────── */

const LINK_RE = /https?:\/\/(?:www\.)?roblox\.com\/(?:share\?[^\s<>)\]]+|games\/\d+[^\s<>)\]]*)/i;
const STAMP_RE = /<t:(\d{9,11})(?::[a-zA-Z])?>/g;
const GN_RE = /game\s*-?\s*nights?/i;
// "@Night Gamers" (a role ping), @everyone or @here.
const PING_RE = /<@&\d+>|@everyone|@here/i;
// "Thanks for coming!", "group photos", "spot yourselves in the photos"…
const RECAP_RE = /(?:thanks?|thank you|ty|tysm)\s*(?:so much\s*|all\s*|everyone\s*|to everyone\s*|you all\s*|again\s*)*(?:for|4)\s*(?:coming|joining|attending|participating|showing up)|(?:thanks?|thank you) (?:to )?(?:everyone|all) who (?:came|joined|attended)|group (?:photo|pic|screenshot)s?|spot yourselves|in the photos|photos below/i;
// "has started", "join now", ";gamenight", "it's time"…
const START_RE = /has (?:officially )?(?:started|begun)|it'?s time|join now|starting now|is (?:now )?live|we(?:'re| are) live|;gamenight|started!|begin(?:ning)? now|use (?:this|the) link/i;
const CANCEL_RE = /cancel+ed|postponed?|won'?t be (?:a|any) game\s*night|no game\s*night|delayed until|moved to/i;
const USER_RE = /<@!?(\d{15,21})>/g;
// "10pm UK time", "5:00 PM CST", "8pm GMT"
const CLOCK_RE = /\b(\d{1,2})(?::(\d\d))?\s*(am|pm)\s*(uk|gmt|bst|est|edt|et|cst|cdt|cet|utc|pst|pdt)?\b/i;
const TZ_HOURS = { est: -5, edt: -4, et: -5, cst: -6, cdt: -5, cet: 1, utc: 0, gmt: 0, pst: -8, pdt: -7 };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function gameIn(text) {
  const hits = Object.entries(GAMES).filter(([key, g]) => key !== 'em' && g.match.test(text));
  if (hits.length === 1) return hits[0][0];
  if (hits.length > 1) return null;               // several named (a vote): not known yet
  return GAMES.em.match.test(text) ? 'em' : null;
}

function gameFromLink(link) {
  const place = /games\/(\d+)/.exec(link || '')?.[1];
  return Object.entries(GAMES).find(([, g]) => g.places.includes(place))?.[0] || null;
}

function titleFrom(text) {
  const tag = /(?:^|\s)#([a-z][\w-]{2,30})/i.exec(text)?.[1];
  if (tag) return `#${tag}`;
  if (/collab/i.test(text)) return 'Collab gamenight';
  if (/battle royale/i.test(text)) return 'Battle Royale';
  if (/casual/i.test(text)) return 'Casual gamenight';
  return null;
}

function prizesFrom(text) {
  if (/no prizes?|prizes? will not|without prizes/i.test(text)) return 0;
  if (/prize|monthly item|giveaway|staff pet/i.test(text)) return 1;
  return null;
}

/* London wall-clock time → UTC ms (London is UTC or UTC+1). */
function londonToUtc(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo, d, h, mi);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' });
  const londonHour = Number(fmt.format(new Date(guess)));
  const shift = ((londonHour - new Date(guess).getUTCHours()) + 24) % 24;
  return guess - shift * 3600e3;
}

/* Start times written in words: "tomorrow at 10pm UK time",
   "Saturday at 5:00 PM CST", "tonight at 8pm GMT". */
function spokenTimes(text, postedAt) {
  const c = CLOCK_RE.exec(text);
  if (!c) return [];
  const hour = (Number(c[1]) % 12) + (c[3].toLowerCase() === 'pm' ? 12 : 0);
  const min = Number(c[2] || 0);
  const zone = (c[4] || 'uk').toLowerCase();
  const london = new Date(new Date(postedAt).toLocaleString('en-US', { timeZone: 'Europe/London' }));
  const low = text.toLowerCase();
  let add;
  if (/\btomorrow\b/.test(low)) add = 1;
  else if (/\b(today|tonight)\b/.test(low)) add = 0;
  else {
    const day = WEEKDAYS.findIndex(w => new RegExp(`\\b${w}\\b`).test(low));
    if (day < 0) return [];
    add = (day - london.getDay() + 7) % 7;
  }
  const d = new Date(london.getFullYear(), london.getMonth(), london.getDate() + add);
  if (zone === 'uk' || zone === 'bst') return [londonToUtc(d.getFullYear(), d.getMonth(), d.getDate(), hour, min)];
  return [Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), hour, min) - TZ_HOURS[zone] * 3600e3];
}

function images(m) {
  const out = [];
  for (const a of m.attachments || []) {
    if (/^image\//.test(a.content_type || '') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(a.url || '')) {
      out.push({ url: a.url, width: a.width || null, height: a.height || null });
    }
  }
  for (const e of m.embeds || []) {
    const img = e.image || (e.type === 'image' ? e.thumbnail : null);
    if (img?.url) out.push({ url: img.proxy_url || img.url, width: img.width || null, height: img.height || null });
  }
  // The same picture can come as an attachment and as an embed: keep one.
  const seen = new Set();
  return out.filter(p => {
    const key = String(p.url).split('?')[0].split('/').pop();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 20);
}

/** Pull the gamenight facts out of one Discord message, or null.
    The kinds of post, as seen in the channel since 2021:
    - announce: names a start time, as Discord timestamps or in words
      ("tomorrow at 10pm UK time"). Each time is one gamenight.
    - live: a Roblox server link or "it has started, join now", posted at
      the start. Rejoin posts after a crash count too (same gamenight).
    - recap: "thanks for coming", usually with the group photos.
    - cancel: "postponed" / "cancelled" with the role ping. */
export function parseMessage(m) {
  const text = [m.content || '', ...(m.embeds || []).flatMap(e => [e.title || '', e.description || ''])].join('\n');
  let link = LINK_RE.exec(text)?.[0]?.replace(/[.,!*_~`]+$/, '') || null;
  if (!link) link = (m.embeds || []).map(e => e.url).find(u => /roblox\.com\/games\/\d+/.test(u || '')) || null;
  const posted_at = Date.parse(m.timestamp);
  const pinged = PING_RE.test(m.content || '');
  const isGN = GN_RE.test(text);
  const stampTimes = [...text.matchAll(STAMP_RE)].map(x => Number(x[1]) * 1000);
  const ahead = stampTimes.some(t => t - posted_at > 3600e3);
  const pics = images(m);

  let kind = null;
  if (RECAP_RE.test(m.content || '') && (pics.length || pinged || isGN)) kind = 'recap';
  else if (link && ahead) kind = 'announce';
  else if (link && (pinged || START_RE.test(text) || isGN)) kind = 'live';
  else if (pinged && isGN && CANCEL_RE.test(text)) kind = 'cancel';
  else if ((pinged || isGN) && (stampTimes.length || spokenTimes(text, posted_at).length)) kind = 'announce';
  else if (pinged && START_RE.test(text)) kind = 'live';
  if (!kind) return null;

  const voting = /\bvote\b/i.test(text) && !link;
  const wholeGame = voting ? null : (gameFromLink(link) || gameIn(text));
  // A postponement can name the new time ("postponed until <t:…>").
  const times = kind === 'announce' || kind === 'cancel'
    ? (stampTimes.length ? [...new Set(stampTimes)] : spokenTimes(text, posted_at)).filter(t => kind === 'announce' || t > posted_at)
    : [];

  // Each time is a gamenight; its details come from its own paragraph.
  const blocks = text.split(/\n\s*\n/);
  const events = times.map((at) => {
    const block = blocks.find(b => b.includes(`<t:${at / 1000}`)) || text;
    const game = voting ? null : (gameIn(block) || wholeGame);
    const hosts = [...new Set([...block.matchAll(USER_RE)].map(x => x[1]))];
    return {
      id: `${at}|${game || 'x'}`,
      starts_at: at,
      game,
      title: titleFrom(block) || titleFrom(text),
      hosts: hosts.length ? hosts : [...new Set([...text.matchAll(USER_RE)].map(x => x[1]))].slice(0, 6),
      prizes: prizesFrom(block) ?? prizesFrom(text)
    };
  });

  return {
    message_id: m.id,
    posted_at,
    kind,
    link,
    game: wholeGame,
    text: (m.content || text).slice(0, 2000),
    events,
    images: pics,
    users: [...new Set([...text.matchAll(USER_RE)].map(x => x[1]))]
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

async function storeParsed(env, rows, now) {
  const stmts = [];
  for (const r of rows) {
    const fresh = now - r.posted_at < ALERT_IF_NEWER_THAN_MS;
    if (r.kind === 'cancel') {
      // Called off: drop the gamenight that was coming up in the next day and a half.
      stmts.push(env.DBA.prepare(`DELETE FROM gamenight_events WHERE starts_at BETWEEN ? AND ?
        AND id NOT IN (${r.events.map(() => '?').join(',') || "''"})`).bind(r.posted_at, r.posted_at + 36 * 3600e3, ...r.events.map(e => e.id)));
    }
    stmts.push(env.DBA.prepare(`
      INSERT INTO gamenight_posts (message_id, posted_at, kind, link, game, text, alerted) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(message_id) DO NOTHING
    `).bind(r.message_id, r.posted_at, r.kind, r.link, r.game, r.text, (r.kind === 'live' && fresh) ? 0 : 1));
    for (const e of r.events) {
      // A reminder for the same gamenight updates it; it is only ever alerted once.
      stmts.push(env.DBA.prepare(`
        INSERT INTO gamenight_events (id, starts_at, game, title, hosts, prizes, message_id, alerted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = COALESCE(excluded.title, gamenight_events.title),
          hosts = CASE WHEN excluded.hosts != '[]' THEN excluded.hosts ELSE gamenight_events.hosts END,
          prizes = COALESCE(excluded.prizes, gamenight_events.prizes)
      `).bind(e.id, e.starts_at, e.game, e.title, JSON.stringify(e.hosts), e.prizes, r.message_id,
        (fresh && (r.kind === 'announce' || r.kind === 'cancel') && e.starts_at > now) ? 0 : 1));
    }
    if (r.kind === 'announce' || r.kind === 'recap') {
      r.images.forEach((img, i) => stmts.push(env.DBA.prepare(`
        INSERT INTO gamenight_media (id, message_id, kind, url, width, height, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).bind(`${r.message_id}-${i}`, r.message_id, r.kind === 'recap' ? 'photo' : 'poster', img.url, img.width, img.height, r.posted_at)));
    }
    for (const id of r.users) {
      stmts.push(env.DBA.prepare('INSERT INTO gamenight_users (id, fetched_at) VALUES (?, 0) ON CONFLICT(id) DO NOTHING').bind(id));
    }
  }
  for (let i = 0; i < stmts.length; i += 80) await env.DBA.batch(stmts.slice(i, i + 80));
}

/* Copy a few pictures to R2. Expired Discord links are refreshed by
   re-reading their message. */
async function copyMedia(env) {
  if (!env.MY_BUCKET) return;
  const { results } = await env.DBA.prepare(
    'SELECT id, message_id, url FROM gamenight_media WHERE r2_key IS NULL AND tries < 4 ORDER BY posted_at DESC LIMIT ?'
  ).bind(MEDIA_PER_SYNC).all();
  const refreshed = new Map();
  for (const row of results || []) {
    let url = row.url;
    let res = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) {
      try {
        if (!refreshed.has(row.message_id)) {
          refreshed.set(row.message_id, images(await discord(env, `/channels/${GN_CHANNEL}/messages/${row.message_id}`)));
        }
        const idx = Number(row.id.split('-').pop());
        url = refreshed.get(row.message_id)[idx]?.url;
        res = url ? await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null) : null;
      } catch { res = null; }
    }
    if (!res?.ok) {
      await env.DBA.prepare('UPDATE gamenight_media SET tries = tries + 1 WHERE id = ?').bind(row.id).run();
      continue;
    }
    const type = res.headers.get('Content-Type') || 'image/png';
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > 15 * 1024 * 1024) {
      await env.DBA.prepare('UPDATE gamenight_media SET tries = 99 WHERE id = ?').bind(row.id).run();
      continue;
    }
    const key = `gamenights/${row.id}`;
    await env.MY_BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
    await env.DBA.prepare('UPDATE gamenight_media SET r2_key = ?, url = NULL WHERE id = ?').bind(key, row.id).run();
  }
}

/* Names and avatars for host mentions. */
async function fetchUsers(env) {
  const { results } = await env.DBA.prepare(
    'SELECT id FROM gamenight_users WHERE fetched_at < ? ORDER BY fetched_at LIMIT ?'
  ).bind(Date.now() - 7 * 864e5, USERS_PER_SYNC).all();
  for (const { id } of results || []) {
    try {
      const u = await discord(env, `/users/${id}`);
      const avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=64` : null;
      await env.DBA.prepare('UPDATE gamenight_users SET name = ?, avatar = ?, fetched_at = ? WHERE id = ?')
        .bind(u.global_name || u.username || null, avatar, Date.now(), id).run();
    } catch {
      await env.DBA.prepare('UPDATE gamenight_users SET fetched_at = ? WHERE id = ?').bind(Date.now() - 6 * 864e5, id).run();
    }
  }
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

    let added = 0;
    if (messages.length) {
      const newest = messages.reduce((a, m) => (BigInt(m.id) > BigInt(a) ? m.id : a), lastId || '0');
      const rows = messages.map(parseMessage).filter(Boolean);
      added = rows.length;
      if (rows.length) await storeParsed(env, rows, now);
      await setSetting(env, 'gn_last_message', newest);
      await sendNewAlerts(env);
    }
    await fetchUsers(env);
    await copyMedia(env);
    return { ok: true, added };
  } catch (error) {
    console.error('Gamenights sync failed:', error);
    try { await setSetting(env, 'gn_error', `${error.message} @ ${new Date().toISOString()}`); } catch { /* ignore */ }
    return { ok: false, error: error.message };
  }
}

/* ── State for the page ──────────────────────────────────────────────── */

const parseHosts = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };

const pic = (m) => ({ src: `/api/gamenights/media/${m.id}`, w: m.width, h: m.height });

/* Gamenights starting in [from, to), with poster, recap photos and hosts.
   Recap photos go to the latest gamenight that started before the recap. */
async function eventsBetween(env, from, to, limit = 400) {
  const [events, recaps] = await Promise.all([
    env.DBA.prepare(`SELECT id, starts_at, game, title, hosts, prizes, message_id FROM gamenight_events
      WHERE starts_at >= ? AND starts_at < ? AND ${EM_ONLY} ORDER BY starts_at DESC LIMIT ?`).bind(from, to, limit).all(),
    env.DBA.prepare(`SELECT message_id, posted_at FROM gamenight_posts
      WHERE kind = 'recap' AND ${EM_ONLY} AND posted_at >= ? AND posted_at < ? ORDER BY posted_at`).bind(from, to + 4 * 864e5).all()
  ]);
  const evRows = events.results || [];
  const recapRows = recaps.results || [];
  const ids = [...new Set([...evRows.map(e => e.message_id), ...recapRows.map(r => r.message_id)])];
  const mediaBy = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const { results } = await env.DBA.prepare(`SELECT id, message_id, kind, width, height FROM gamenight_media
      WHERE r2_key IS NOT NULL AND message_id IN (${chunk.map(() => '?').join(',')}) ORDER BY id`).bind(...chunk).all();
    for (const m of results || []) {
      if (!mediaBy.has(m.message_id)) mediaBy.set(m.message_id, []);
      mediaBy.get(m.message_id).push(m);
    }
  }
  const evs = evRows.map(e => ({
    id: e.id, at: e.starts_at, game: e.game, title: e.title, hosts: parseHosts(e.hosts),
    prizes: e.prizes === null ? null : !!e.prizes,
    poster: (mediaBy.get(e.message_id) || []).filter(m => m.kind === 'poster').map(pic)[0] || null,
    photos: []
  }));
  for (const r of recapRows) {
    const ev = evs.find(e => e.at <= r.posted_at && r.posted_at - e.at < 4 * 864e5);
    if (ev) ev.photos.push(...(mediaBy.get(r.message_id) || []).filter(m => m.kind === 'photo').map(pic));
  }
  return evs;
}

/* Hosts are shown by their Roblox name and picture when we know their
   Roblox account (from the team list); otherwise their Discord ones. */
const ROBLOX_BY_DISCORD = Object.fromEntries(team.groups.flatMap(g => g.people)
  .filter(p => p.id && p.roblox?.id).map(p => [p.id, p.roblox]));

async function withRoblox(users) {
  const ids = [...new Set(Object.keys(users).map(id => ROBLOX_BY_DISCORD[id]?.id).filter(Boolean))];
  const heads = {};
  if (ids.length) {
    try {
      const res = await fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(',')}&size=150x150&format=Png&isCircular=false`,
        { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(1500) });
      if (res.ok) for (const t of (await res.json()).data || []) if (t.state === 'Completed') heads[t.targetId] = t.imageUrl;
    } catch { /* slow or down: fall back to Discord pictures */ }
  }
  for (const [id, u] of Object.entries(users)) {
    const r = ROBLOX_BY_DISCORD[id];
    if (r) users[id] = { name: r.name, avatar: heads[r.id] || u.avatar, roblox: r.id };
  }
  return users;
}

/** Past gamenights of one year, newest first (for the page's year tabs). */
export async function getPast(env, year) {
  await ensureTables(env);
  const from = Date.UTC(year, 0, 1);
  const to = Math.min(Date.UTC(year + 1, 0, 1), Date.now());
  return eventsBetween(env, from, to);
}

export async function getState(env) {
  await ensureTables(env);
  const now = Date.now();
  const [posts, evs, users, years] = await Promise.all([
    env.DBA.prepare(`SELECT message_id, posted_at, kind, link, game, text FROM gamenight_posts
      WHERE kind = 'live' ORDER BY posted_at DESC LIMIT 30`).all(),
    eventsBetween(env, now - 120 * 864e5, now + 120 * 864e5, 80),
    env.DBA.prepare('SELECT id, name, avatar FROM gamenight_users WHERE name IS NOT NULL').all(),
    env.DBA.prepare(`SELECT CAST(strftime('%Y', starts_at / 1000, 'unixepoch') AS INTEGER) AS y, COUNT(*) AS n
      FROM gamenight_events WHERE starts_at <= ? AND ${EM_ONLY} GROUP BY y ORDER BY y DESC`).bind(now).all()
  ]);
  const postRows = (posts.results || []).filter(p => isEm(p.game));

  // Live: an invite in the last 3 hours, matched to its scheduled gamenight.
  const liveRow = postRows.find(p => now - p.posted_at < LIVE_FOR_MS);
  let live = null;
  if (liveRow) {
    const ev = evs.filter(e => Math.abs(e.at - liveRow.posted_at) < 3 * 3600e3)
      .sort((a, b) => Math.abs(a.at - liveRow.posted_at) - Math.abs(b.at - liveRow.posted_at))[0];
    live = { id: liveRow.message_id, link: liveRow.link, at: liveRow.posted_at, game: liveRow.game || ev?.game || null, event: ev || null };
  }

  const upcoming = evs.filter(e => e.at > now - 15 * 60e3 && e.id !== live?.event?.id).sort((a, b) => a.at - b.at).slice(0, 6);
  const past = evs.filter(e => e.at <= now && e.id !== live?.event?.id);
  // Invites with no announced time still count as past gamenights.
  for (const p of postRows.filter(p => p.message_id !== liveRow?.message_id && now - p.posted_at < 120 * 864e5)) {
    if (!evs.some(e => Math.abs(e.at - p.posted_at) < 3 * 3600e3)) {
      past.push({ id: `live-${p.message_id}`, at: p.posted_at, game: p.game, title: null, hosts: [], prizes: null, poster: null, photos: [] });
    }
  }
  past.sort((a, b) => b.at - a.at);

  return {
    live,
    next: upcoming[0] || null,
    upcoming: upcoming.slice(1),
    past: past.slice(0, 24),
    years: (years.results || []).map(r => ({ year: r.y, count: r.n })),
    users: await withRoblox(Object.fromEntries((users.results || []).map(u => [u.id, { name: u.name, avatar: u.avatar }]))),
    games: Object.fromEntries(Object.entries(GAMES).map(([k, g]) => [k, g.name])),
    lastSync: Number(await getSetting(env, 'gn_last_sync')) || null,
    syncError: (await getSetting(env, 'gn_error')) || null
  };
}

/* ── Alerts ──────────────────────────────────────────────────────────── */

const fmtWhen = (ms) => new Date(ms).toUTCString().replace(/:\d\d GMT$/, ' UTC');

async function sendNewAlerts(env) {
  const [lives, events] = await Promise.all([
    env.DBA.prepare("SELECT message_id, link, game FROM gamenight_posts WHERE alerted = 0 AND kind = 'live'").all(),
    env.DBA.prepare('SELECT id, starts_at, game, title FROM gamenight_events WHERE alerted = 0').all()
  ]);
  for (const row of lives.results || []) {
    const claimed = await env.DBA.prepare('UPDATE gamenight_posts SET alerted = 1 WHERE message_id = ? AND alerted = 0').bind(row.message_id).run();
    if (!claimed.meta?.changes || !isEm(row.game)) continue;
    const game = GAMES[row.game]?.name;
    await sendGamenightAlerts(env, {
      title: '🎮 Gamenight is live!',
      body: `${game ? `${game} · ` : ''}Tap to join the server.`,
      link: row.link,
      tag: `gn-live-${row.message_id}`
    });
  }
  for (const ev of events.results || []) {
    const claimed = await env.DBA.prepare('UPDATE gamenight_events SET alerted = 1 WHERE id = ? AND alerted = 0').bind(ev.id).run();
    if (!claimed.meta?.changes || !isEm(ev.game)) continue;
    const game = GAMES[ev.game]?.name;
    await sendGamenightAlerts(env, {
      title: `📅 ${ev.title && ev.title.startsWith('#') ? `${ev.title} gamenight` : 'New gamenight'} announced`,
      body: `${game ? `${game} · ` : ''}${fmtWhen(ev.starts_at)}. See the countdown on EM Wiki.`,
      link: '/gamenights',
      tag: `gn-ev-${ev.id}`
    });
  }
}

export async function sendGamenightAlerts(env, msg) {
  const { results: subs } = await env.DBA.prepare('SELECT id, endpoint, p256dh, auth, user_id FROM gamenight_subs').all();
  const users = new Set();
  const dead = [];
  const jobs = [];
  for (const s of subs || []) {
    if (s.user_id) users.add(s.user_id);
    if (s.endpoint) {
      jobs.push(sendWebPush(env, s, { ...msg, page: '/gamenights' })
        .then(status => { if (status === 404 || status === 410) dead.push(s.id); })
        .catch(() => {}));
    }
  }
  for (const userId of users) {
    jobs.push(createNotification(env, userId, 'gamenight', msg.title, msg.body, '/gamenights').catch(() => {}));
  }
  await Promise.all(jobs);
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
