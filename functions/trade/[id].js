/**
 * /trade/<id> — a shareable trade link.
 *
 *  - Link-preview bots (Discord, etc.) get OpenGraph tags: the trade's picture
 *    when the trader has saved one, plus a text summary read live from the
 *    database so the text is always current.
 *  - People are sent to the Trading Hub with that trade opened.
 */
const BOT_RE = /bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i;

// Only ever hand out our own Cloudflare Images URLs as the embed picture.
function trustedCardUrl(url, env) {
  const hash = env.CF_ACCOUNT_HASH || 'I2Jsf9fuZwSztWJZaX0DJA';
  return typeof url === 'string' && url.startsWith(`https://imagedelivery.net/${hash}/`) ? url : null;
}

function parseItems(raw) {
  try {
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function itemLabel(item) {
  const qty = item?.qty > 1 ? ` ×${item.qty}` : '';
  if (item?.type === 'robux') return `${item.amount} Robux`;
  if (item?.type === 'other-game') return `${item.game_name}: ${item.item_name}${qty}`;
  return `${item?.item_name || 'Item'}${qty}`;
}

function summarise(items, empty) {
  if (items.length === 0) return empty;
  const listed = items.slice(0, 6).map(itemLabel).join(', ');
  const rest = items.length - Math.min(items.length, 6);
  return `${listed}${rest > 0 ? `, and ${rest} more` : ''}`;
}

export async function onRequest({ params, request, env }) {
  const url = new URL(request.url);
  const id = String(params.id || '');
  if (!/^\d{1,12}$/.test(id)) return new Response('Not found', { status: 404 });

  const pageUrl = `${url.origin}/trading?trade=${id}`;
  const ua = request.headers.get('user-agent') || '';
  if (!BOT_RE.test(ua)) return Response.redirect(pageUrl, 302);

  let listing = null;
  let owner = null;
  let card = null;
  try {
    listing = await env.DBA.prepare(
      'SELECT id, user_id, description, status, offering_items, seeking_items FROM trade_listings WHERE id = ?'
    ).bind(id).first();
    if (listing) {
      const ownerId = String(listing.user_id).replace(/\.0$/, '');
      owner = await env.DBA.prepare(
        'SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?'
      ).bind(ownerId).first();
      const pref = await env.DBA.prepare(
        'SELECT preference_value FROM user_preferences WHERE user_id = ? AND preference_key = ?'
      ).bind(ownerId, `trade_card_${id}`).first();
      if (pref?.preference_value) {
        try { card = JSON.parse(pref.preference_value); } catch { /* ignore unreadable value */ }
      }
    }
  } catch (e) {
    console.error('Trade embed lookup failed:', e);
  }

  if (!listing) return new Response('Trade not found', { status: 404 });

  const name = owner?.username || owner?.display_name || 'Someone';
  const offering = parseItems(listing.offering_items);
  const seeking = parseItems(listing.seeking_items);
  const closed = listing.status && listing.status !== 'active';
  const title = `${name}'s trade${closed ? ` (${listing.status})` : ''}`;
  const description =
    `Offering: ${summarise(offering, 'nothing listed')}\nLooking for: ${summarise(seeking, 'open to offers')}` +
    (listing.description ? `\n“${String(listing.description).slice(0, 140)}”` : '');

  const cardUrl = trustedCardUrl(card?.url, env);
  const avatar = typeof owner?.avatar_url === 'string' && /^https:\/\//.test(owner.avatar_url) ? owner.avatar_url : `${url.origin}/imgs/placeholder.png`;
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
<meta property="og:url" content="${esc(`${url.origin}/trade/${id}`)}">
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
<p><a href="${esc(pageUrl)}">Open the trade</a></p>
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
