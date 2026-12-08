// Who's behind EM: the people running Typical Games' games and Discord.
// Built from the Typical Games Discord #announcements and
// #game-night-announcements channels (_data/team.json).
//   GET /api/team               → { groups: [{ title, note, people: [...] }] }
//   GET /api/team/avatar/:id    their Discord picture (kept in R2, re-fetched from
//                               Discord every few days so changes show up)
// People with a Roblox account get roblox.head (their full Roblox avatar).
import team from '../_data/team.json';
import gamesSeed from '../_data/em-games.json';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const REFRESH_MS = 3 * 24 * 3600 * 1000;   // re-check Discord pictures every 3 days

// Fetch someone's current Discord picture with the bot and store it in R2.
async function refreshDiscordAvatar(env, id) {
  if (!env.DISCORD_BOT_TOKEN || !env.MY_BUCKET) return null;
  const u = await fetch(`https://discord.com/api/v10/users/${id}`, { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } });
  if (!u.ok) return null;
  const { avatar } = await u.json();
  if (!avatar) return null;
  const img = await fetch(`https://cdn.discordapp.com/avatars/${id}/${avatar}.webp?size=256`);
  if (!img.ok) return null;
  const body = await img.arrayBuffer();
  await env.MY_BUCKET.put(`team/${id}`, body, {
    httpMetadata: { contentType: 'image/webp' },
    customMetadata: { fetched: String(Date.now()), hash: avatar }
  });
  return body;
}

export async function onRequestGet({ params, env, waitUntil }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  if (parts[0] === 'avatar') {
    const id = parts[1] || '';
    if (!/^\d{15,21}$/.test(id) || !team.groups.some(g => g.people.some(p => p.id === id))) {
      return Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);
    }
    const obj = env.MY_BUCKET ? await env.MY_BUCKET.get(`team/${id}`) : null;
    const fetched = Number(obj?.customMetadata?.fetched || obj?.uploaded?.getTime() || 0);
    if (!obj) {
      const body = await refreshDiscordAvatar(env, id).catch(() => null);
      if (!body) return Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);
      return new Response(body, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400' } });
    }
    if (Date.now() - fetched > REFRESH_MS) waitUntil(refreshDiscordAvatar(env, id).catch(() => {}));
    return new Response(obj.body, { headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/webp',
      'Cache-Control': 'public, max-age=86400'
    } });
  }
  if (parts.length) return json({ error: 'Not found' }, 404);
  const data = await withRobloxHeads();
  const maps = await mapCounts(env);
  for (const g of data.groups) for (const p of g.people) {
    const n = p.roblox?.name && maps.get(p.roblox.name.toLowerCase());
    if (n && !p.maps) p.maps = n; // a number staff gave us wins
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
