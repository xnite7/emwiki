/**
 * /wishlist/<userId> — a shareable wishlist link.
 *
 *  - Link-preview bots (Discord, etc.) get OpenGraph tags: the owner's wishlist
 *    card as a large image, plus a text list of the items read live from the
 *    database, so the text is always current even if the picture is older.
 *  - People are sent to the wishlist on that user's profile.
 */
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
  try {
    user = await env.DBA.prepare(
      'SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?'
    ).bind(userId).first();
    if (user) {
      // Older rows keep the id as text with a trailing ".0" (e.g. "2257394152.0").
      const prefs = await env.DBA.prepare(
        `SELECT preference_key, preference_value FROM user_preferences
         WHERE user_id IN (?, ?) AND preference_key IN ('wishlist', 'wishlist_card')`
      ).bind(userId, `${userId}.0`).all();
      for (const row of prefs.results || []) {
        try {
          const value = JSON.parse(row.preference_value);
          if (row.preference_key === 'wishlist' && Array.isArray(value)) names = value.filter((n) => typeof n === 'string');
          if (row.preference_key === 'wishlist_card') card = value;
        } catch { /* ignore unreadable preference */ }
      }
    }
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

  const cardUrl = names.length ? trustedCardUrl(card?.url, env) : null;
  // Through our own domain: Roblox labels its pictures "image/Png", which Discord won't show.
  const avatar = `${url.origin}/api/wishlist/avatar/${userId}`;
  // Version the picture by its save time so Discord doesn't show a cached old card.
  const image = cardUrl ? `${cardUrl}${cardUrl.includes('?') ? '&' : '?'}v=${Number(card.updated_at) || 0}` : avatar;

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
${cardUrl ? '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="${cardUrl ? 'summary_large_image' : 'summary'}">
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
