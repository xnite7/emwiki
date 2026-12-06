/**
 * /wishlist/<userId> — a shareable wishlist link.
 *
 *  - Link-preview bots (Discord, etc.) get OpenGraph tags with a large picture
 *    of the items: the owner's own share card when it's up to date with the
 *    list, otherwise one drawn on the server (api/wishlist/image), plus a
 *    text list of the items read live from the database.
 *  - People are sent to the wishlist on that user's profile.
 */
import { loadWishlist, wishlistImage } from '../api/_utils/wishlist-image.js';

const BOT_RE = /bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i;

// Only ever hand out our own Cloudflare Images URLs as the embed picture.
function trustedCardUrl(url, env) {
  const hash = env.CF_ACCOUNT_HASH || 'I2Jsf9fuZwSztWJZaX0DJA';
  return typeof url === 'string' && url.startsWith(`https://imagedelivery.net/${hash}/`) ? url : null;
}

export async function onRequest({ params, request, env }) {
  const url = new URL(request.url);
  const userId = String(params.userId || '');
  if (!/^\d{1,20}$/.test(userId)) return new Response('Not found', { status: 404 });

  const profileUrl = `${url.origin}/profile/${userId}#wishlist`;
  const ua = request.headers.get('user-agent') || '';
  if (!BOT_RE.test(ua)) return Response.redirect(profileUrl, 302);

  let user = null;
  let names = [];
  let card = null;
  let listUpdated = 0;
  try {
    user = await env.DBA.prepare(
      'SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?'
    ).bind(userId).first();
    if (user) ({ names, card, listUpdated } = await loadWishlist(env, userId));
  } catch (e) {
    console.error('Wishlist embed lookup failed:', e);
  }

  if (!user) return new Response('User not found', { status: 404 });

  const name = user.display_name || user.username || 'Someone';
  const title = `${name}'s wishlist`;

  let description;
  if (names.length === 0) {
    description = 'This wishlist is empty right now.';
  } else {
    const listed = names.slice(0, 8).join(', ');
    const rest = names.length - Math.min(names.length, 8);
    description = `${names.length} item${names.length === 1 ? '' : 's'}: ${listed}${rest > 0 ? `, and ${rest} more` : ''}`;
  }

  // The owner's own card (their theme) when it was made after the list last
  // changed; otherwise the picture drawn here, versioned by what it shows so
  // Discord doesn't keep an old one.
  let image;
  const ownCard = names.length ? trustedCardUrl(card?.url, env) : null;
  if (ownCard && (Number(card.updated_at) || 0) >= listUpdated) {
    image = `${ownCard}${ownCard.includes('?') ? '&' : '?'}v=${Number(card.updated_at) || 0}`;
  } else {
    let hash = '0';
    try { ({ hash } = await wishlistImage(env, url.origin, user, names)); } catch (e) { console.error('Wishlist picture hash failed:', e); }
    image = `${url.origin}/api/wishlist/image/${userId}?v=${hash}`;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(title)} - EM Wiki</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="EM Wiki">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(`${url.origin}/wishlist/${userId}`)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#24ff5a">
</head>
<body>
<h1>${esc(title)}</h1>
<p>${esc(description)}</p>
<p><a href="${esc(profileUrl)}">Open the wishlist</a></p>
</body>
</html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'User-Agent' },
  });
}

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
