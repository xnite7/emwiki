// Who's behind EM: the people running Typical Games' games and Discord.
// Built from the Typical Games Discord #announcements and
// #game-night-announcements channels (_data/team.json).
//   GET /api/team               → { groups: [{ title, note, people: [...] }] }
//   GET /api/team/avatar/:id    their Discord picture (copied to R2)
// People with a Roblox account get roblox.head (their Roblox headshot).
import team from '../_data/team.json';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

export async function onRequestGet({ params, env }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  if (parts[0] === 'avatar') {
    const id = parts[1] || '';
    const obj = /^\d{15,21}$/.test(id) && env.MY_BUCKET ? await env.MY_BUCKET.get(`team/${id}`) : null;
    if (!obj) return Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);
    return new Response(obj.body, { headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/webp',
      'Cache-Control': 'public, max-age=604800'
    } });
  }
  if (parts.length) return json({ error: 'Not found' }, 404);
  return json(await withRobloxHeads(), 200, { 'Cache-Control': 'public, max-age=3600' });
}

// Roblox headshots for everyone with a Roblox account, one batch call.
async function withRobloxHeads() {
  const people = team.groups.flatMap(g => g.people).filter(p => p.roblox?.id);
  const ids = [...new Set(people.map(p => p.roblox.id))];
  let heads = {};
  try {
    const res = await fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(',')}&size=150x150&format=Png&isCircular=false`,
      { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (res.ok) for (const t of (await res.json()).data || []) if (t.state === 'Completed') heads[t.targetId] = t.imageUrl;
  } catch (e) { console.error('team headshots:', e); }
  return { ...team, groups: team.groups.map(g => ({ ...g, people: g.people.map(p =>
    p.roblox?.id ? { ...p, roblox: { ...p.roblox, head: heads[p.roblox.id] || null } } : p) })) };
}
