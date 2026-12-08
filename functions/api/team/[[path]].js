// Who's behind EM: the people running Typical Games' games and Discord.
// Built from the Typical Games Discord #announcements and
// #game-night-announcements channels (_data/team.json).
//   GET /api/team               → { groups: [{ title, note, people: [...] }] }
//   GET /api/team/avatar/:id    their Discord picture (kept in R2, re-fetched from
//                               Discord every few days so changes show up)
//   GET /api/team/banner/:id    their Discord banner, if they have one (404 if not)
// People with a Roblox account get roblox.head (their full Roblox avatar).
import team from '../_data/team.json';
import gamesSeed from '../_data/em-games.json';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const REFRESH_MS = 3 * 24 * 3600 * 1000;   // re-check Discord pictures every 3 days

// Fetch someone's current Discord picture and banner with the bot and store
// both in R2. Animated ones (hash starts with a_) stay animated (animated WebP).
// No banner → a small "none" marker, so we don't ask Discord on every view.
async function refreshDiscord(env, id) {
  if (!env.DISCORD_BOT_TOKEN || !env.MY_BUCKET) return {};
  const u = await fetch(`https://discord.com/api/v10/users/${id}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } });
  if (!u.ok) return {};
  const { avatar, banner, accent_color } = await u.json();
  const grab = async (kind, hash, size) => {
    const anim = hash.startsWith('a_') ? '&animated=true' : '';
    const r = await fetch(`https://cdn.discordapp.com/${kind}/${id}/${hash}.webp?size=${size}${anim}`);
    return r.ok ? r.arrayBuffer() : null;
  };
  const meta = { fetched: String(Date.now()) };
  const out = {};
  if (avatar) {
    out.avatar = await grab('avatars', avatar, 256);
    if (out.avatar) await env.MY_BUCKET.put(`team/v2/${id}`, out.avatar, { httpMetadata: { contentType: 'image/webp' }, customMetadata: { ...meta, hash: avatar } });
  }
  out.banner = banner ? await grab('banners', banner, 600) : null;
  let type = 'image/webp';
  // No banner picture but a banner colour → a plain block of that colour
  if (!out.banner && Number.isInteger(accent_color)) {
    const hex = '#' + accent_color.toString(16).padStart(6, '0');
    out.banner = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="${hex}"/></svg>`);
    type = 'image/svg+xml';
  }
  out.bannerType = type;
  await env.MY_BUCKET.put(`team/banner2/${id}`, out.banner || new Uint8Array(0), {
    httpMetadata: { contentType: type },
    customMetadata: { ...meta, hash: banner || '', none: out.banner ? '' : '1' }
  });
  return out;
}

const img = (body, type = 'image/webp') =>
  new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });

export async function onRequestGet({ params, env, waitUntil }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  // /avatar/:id → Discord picture, /banner/:id → Discord banner (404 if none)
  if (parts[0] === 'avatar' || parts[0] === 'banner') {
    const isBanner = parts[0] === 'banner';
    const id = parts[1] || '';
    const known = /^\d{15,21}$/.test(id) && team.groups.some(g => g.people.some(p => p.id === id));
    const none = () => isBanner ? new Response('No banner', { status: 404, headers: { 'Cache-Control': 'public, max-age=3600' } })
                                : Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);
    if (!known) return none();
    const obj = env.MY_BUCKET ? await env.MY_BUCKET.get(isBanner ? `team/banner2/${id}` : `team/v2/${id}`) : null;
    if (!obj) {
      const got = await refreshDiscord(env, id).catch(() => ({}));
      const body = isBanner ? got.banner : got.avatar;
      return body ? img(body, isBanner ? got.bannerType : 'image/webp') : none();
    }
    const fetched = Number(obj.customMetadata?.fetched || 0);
    if (Date.now() - fetched > REFRESH_MS) waitUntil(refreshDiscord(env, id).catch(() => {}));
    if (obj.customMetadata?.none === '1') return none();
    return img(obj.body, obj.httpMetadata?.contentType || 'image/webp');
  }
  if (parts.length) return json({ error: 'Not found' }, 404);
  const data = await withRobloxHeads();
  const maps = await mapCounts(env);
  const items = await itemCounts(env);
  for (const g of data.groups) for (const p of g.people) {
    const n = p.roblox?.name && maps.get(p.roblox.name.toLowerCase());
    if (n && !p.maps) p.maps = n; // a number staff gave us wins
    const k = p.roblox?.id && items.get(String(p.roblox.id));
    if (k) p.items = k; // catalog items that credit their Roblox account
  }
  return json(data, 200, { 'Cache-Control': 'public, max-age=600' });
}

// Full Roblox avatars for everyone with a Roblox account, one batch call.
async function withRobloxHeads() {
  const people = team.groups.flatMap(g => g.people).filter(p => p.roblox?.id);
  const ids = [...new Set(people.map(p => p.roblox.id))];
  let heads = {};
  try {
    // Kept 10 minutes, so a new Roblox avatar shows up soon after it's made.
    const res = await fetch(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${ids.join(',')}&size=420x420&format=Png&isCircular=false&r=2`,
      { cf: { cacheTtl: 600, cacheEverything: true } });
    if (res.ok) for (const t of (await res.json()).data || []) if (t.state === 'Completed') heads[t.targetId] = t.imageUrl;
  } catch (e) { console.error('team headshots:', e); }
  return { ...team, groups: team.groups.map(g => ({ ...g, people: g.people.map(p =>
    p.roblox?.id ? { ...p, roblox: { ...p.roblox, head: heads[p.roblox.id] || null } } : p) })) };
}

// How many catalog items credit each Roblox user id (items.credits).
async function itemCounts(env) {
  const out = new Map();
  try {
    const { results } = await env.DBA.prepare(
      "SELECT TRIM(credits) AS c, COUNT(*) AS n FROM items WHERE credits IS NOT NULL AND TRIM(credits) != '' GROUP BY TRIM(credits)").all();
    for (const r of results || []) out.set(String(r.c), r.n);
  } catch { /* no items table: no counts */ }
  return out;
}

// How many maps each Roblox name made, from the Games wiki (edited copies in
// D1 win over the imported list). "A & B" credits both.
async function mapCounts(env) {
  const games = new Map(gamesSeed.games.map(g => [g.slug, g]));
  try {
    const { results } = await env.DBA.prepare('SELECT slug, data FROM wiki_games').all();
    for (const r of results || []) {
      try { const d = JSON.parse(r.data); if (d.deleted) games.delete(r.slug); else games.set(r.slug, d); } catch { /* skip bad row */ }
    }
  } catch { /* no table yet: imported list only */ }
  const counts = new Map();
  for (const g of games.values()) for (const m of g.maps || []) {
    for (const name of String(m.creator || '').split(/\s*(?:&amp;|&|,|\band\b)\s*/i)) {
      const k = name.trim().toLowerCase();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return counts;
}
