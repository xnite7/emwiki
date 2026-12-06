// Who's behind EM: the people running Typical Games' games and Discord.
// Built from the Typical Games Discord #announcements and
// #game-night-announcements channels (_data/team.json).
//   GET /api/team               → { groups: [{ title, note, people: [...] }] }
//   GET /api/team/avatar/:id    their Discord picture (copied to R2)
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
  return json(team, 200, { 'Cache-Control': 'public, max-age=3600' });
}
