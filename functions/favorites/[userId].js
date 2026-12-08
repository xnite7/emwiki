/**
 * /favorites/<userId> — a shareable link to someone's Liked items.
 *
 * Liked items stay private until their owner presses Share on Liked (that
 * saves a `favorites_card`, which is what makes the link work).
 *  - Link-preview bots get OpenGraph tags: "Name's liked items",
 *    "14 items · Total value: 63 600" and a picture of the items (the owner's
 *    own card when it's up to date, otherwise one drawn on the server).
 *  - People get the list page (list.html), which reads /api/lists/liked/<id>.
 */
import { listSummary, loadWishlist, wishlistImage } from '../api/_utils/wishlist-image.js';

const BOT_RE = /bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i;

function trustedCardUrl(url, env) {
  const hash = env.CF_ACCOUNT_HASH || 'I2Jsf9fuZwSztWJZaX0DJA';
  return typeof url === 'string' && url.startsWith(`https://imagedelivery.net/${hash}/`) ? url : null;
}

export async function onRequest({ params, request, env }) {
  const url = new URL(request.url);
  const userId = String(params.userId || '');
  if (!/^\d{1,20}$/.test(userId)) return new Response('Not found', { status: 404 });

  const ua = request.headers.get('user-agent') || '';
  if (!BOT_RE.test(ua)) {
    // The list page shows them (it reads the id from the path).
    if (env.ASSETS) {
      let assetUrl = new URL('/list.html', url.origin);
      for (let i = 0; i < 5; i++) {
        const res = await env.ASSETS.fetch(assetUrl);
        if (res.ok) return res;
        const loc = res.headers.get('location');
        if (!loc || res.status < 301 || res.status > 308) break;
        assetUrl = new URL(loc, assetUrl);
      }
    }
    return Response.redirect(`${url.origin}/profile/${userId}`, 302);
  }

  let user = null;
  let names = [];
  let card = null;
  let listUpdated = 0;
  try {
    user = await env.DBA.prepare(
      'SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?'
    ).bind(userId).first();
    if (user) ({ names, card, listUpdated } = await loadWishlist(env, userId, 'favorites'));
  } catch (e) {
    console.error('Favorites embed lookup failed:', e);
  }
  if (!user || !card) return new Response('Not found', { status: 404 });

  const name = user.display_name || user.username || 'Someone';
  const title = `${name}'s liked items`;
  const description = names.length ? await listSummary(env, names) : 'Nothing liked yet.';

  let image;
  const ownCard = names.length ? trustedCardUrl(card?.url, env) : null;
  if (ownCard && (Number(card.updated_at) || 0) >= listUpdated) {
    image = `${ownCard}${ownCard.includes('?') ? '&' : '?'}v=${Number(card.updated_at) || 0}`;
  } else {
    let hash = '0';
    try { ({ hash } = await wishlistImage(env, url.origin, user, names, { heading: title, key: `fav-${userId}` })); } catch (e) { console.error('Favorites picture hash failed:', e); }
    image = `${url.origin}/api/wishlist/image/${userId}?list=favorites&v=${hash}`;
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
<meta property="og:url" content="${esc(`${url.origin}/favorites/${userId}`)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#6ea8ea">
</head>
<body>
<h1>${esc(title)}</h1>
<p>${esc(description)}</p>
<p><a href="${esc(`${url.origin}/favorites/${userId}`)}">Open the list</a></p>
</body>
</html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'User-Agent' },
  });
}

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
