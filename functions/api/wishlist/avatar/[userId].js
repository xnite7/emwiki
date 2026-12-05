/**
 * GET /api/wishlist/avatar/<userId> — the member's Roblox headshot, served
 * from our own domain for link previews.
 *
 * Roblox sends its pictures as "image/Png" (capital P), which Discord refuses
 * ("Image failed to load"), so the wishlist embed points here instead and we
 * pass the same picture on as a plain image/png.
 */
const ALLOWED_HOST = /(^|\.)rbxcdn\.com$/;

export async function onRequestGet({ params, env }) {
  const userId = String(params.userId || '');
  if (!/^\d{1,20}$/.test(userId)) return new Response('Not found', { status: 404 });

  let src = null;
  try {
    const row = await env.DBA.prepare('SELECT avatar_url FROM users WHERE user_id = ?').bind(userId).first();
    src = row?.avatar_url || null;
  } catch (e) {
    console.error('Avatar lookup failed:', e);
  }

  let host = '';
  try { host = new URL(src).hostname; } catch { /* no usable url */ }
  if (!src || !src.startsWith('https://') || !ALLOWED_HOST.test(host)) {
    return Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);
  }

  const res = await fetch(src, { cf: { cacheTtl: 86400, cacheEverything: true } });
  if (!res.ok) return Response.redirect('https://emwiki.net/imgs/placeholder.png', 302);

  return new Response(res.body, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
