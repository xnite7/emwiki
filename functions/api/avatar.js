// Roblox picture proxy: GET /api/avatar?u=<https://...rbxcdn.com/...>
// Some networks (schools, offices) block rbxcdn.com, so the site falls back to
// loading avatars through its own domain. Only Roblox CDN images are allowed,
// and they are cached at the edge for a day.
export async function onRequestGet({ request }) {
  const raw = new URL(request.url).searchParams.get('u') || '';
  let target;
  try { target = new URL(raw); } catch { return new Response('bad url', { status: 400 }); }
  if (target.protocol !== 'https:' || !/(^|\.)rbxcdn\.com$/i.test(target.hostname)) {
    return new Response('not allowed', { status: 400 });
  }
  try {
    const upstream = await fetch(target.toString(), {
      headers: { 'User-Agent': 'emwiki-avatar-proxy' },
      cf: { cacheEverything: true, cacheTtl: 86400 },
    });
    const type = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !/^image\//i.test(type)) return new Response('unavailable', { status: 404 });
    return new Response(upstream.body, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('unavailable', { status: 502 });
  }
}
