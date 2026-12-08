/**
 * GET /api/wishlist/image/<userId> — the wishlist picture for link previews.
 * Drawn on the server (see _utils/wishlist-image.js), kept in R2, and only
 * redrawn when the list or an item's value changes. The embed adds ?v=<hash>
 * so Discord fetches the new picture when it changes.
 */
import { loadWishlist, wishlistImage } from '../../_utils/wishlist-image.js';

export async function onRequestGet({ params, request, env }) {
  const userId = String(params.userId || '').replace(/\.png$/i, '');
  if (!/^\d{1,20}$/.test(userId)) return new Response('Not found', { status: 404 });

  try {
    const user = await env.DBA.prepare(
      'SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?'
    ).bind(userId).first();
    if (!user) return new Response('Not found', { status: 404 });

    // ?list=favorites → their Liked items (only once they've shared them)
    const fav = new URL(request.url).searchParams.get('list') === 'favorites';
    const { names, card } = await loadWishlist(env, userId, fav ? 'favorites' : 'wishlist');
    if (fav && !card) return new Response('Not found', { status: 404 });
    const name = user.display_name || user.username || 'Someone';
    const { png } = await wishlistImage(env, new URL(request.url).origin, user, names,
      fav ? { draw: true, heading: `${name}'s liked items`, key: `fav-${userId}` } : { draw: true });
    return new Response(png, {
      headers: {
        'Content-Type': 'image/png',
        // The URL carries the list's hash, so a given URL never changes.
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (e) {
    console.error('Wishlist picture failed:', e);
    return Response.redirect(`${new URL(request.url).origin}/api/wishlist/avatar/${userId}`, 302);
  }
}
