/**
 * GET /api/title-art?u=<url> — a title's picture, passed through our site.
 *
 * Some titles' art is an <image> on i.ibb.co, which sends its CORS header
 * twice ("*, *"), so browsers refuse to read it and the share card can't draw
 * it. Only picture hosts that title art actually uses are allowed.
 */
const HOSTS = new Set(['i.ibb.co', 'imagedelivery.net', 'emwiki.net']);

export async function onRequestGet({ request }) {
  let target;
  try { target = new URL(new URL(request.url).searchParams.get('u') || ''); } catch { /* bad url */ }
  if (!target || target.protocol !== 'https:' || !HOSTS.has(target.hostname)) return new Response('Not allowed', { status: 400 });
  const res = await fetch(target.href, { cf: { cacheTtl: 86400, cacheEverything: true } });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\//.test(type)) return new Response('Not found', { status: 404 });
  return new Response(res.body, {
    headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' },
  });
}
