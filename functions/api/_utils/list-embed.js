// Link previews (Discord etc.) for a public list: its name, who made it,
// "14 items · Total value: 63 600", and a big picture of the items drawn on
// the server (GET /api/lists/:id/image, same card as a wishlist link).
// Private lists keep the page's generic preview.
import { listSummary, wishlistImage } from './wishlist-image.js';

export async function listEmbed(env, id, origin, res) {
  const row = await env.DBA.prepare(
    `SELECT l.id, l.user_id, l.name, l.description, l.items, l.is_public, l.show_value, u.display_name, u.username, u.avatar_url
     FROM user_lists l LEFT JOIN users u ON u.user_id = l.user_id WHERE l.id = ?`
  ).bind(id).first();
  if (!row || !row.is_public) return res;
  let items = [];
  try { items = JSON.parse(row.items); } catch { /* empty */ }
  if (!Array.isArray(items)) items = [];
  const who = row.display_name || row.username;
  const title = `${row.name}${who ? ` by ${who}` : ''}`;
  const summary = await listSummary(env, items, { showValue: !!row.show_value });
  const desc = row.description ? `${row.description}\n${summary}` : summary;
  let hash = '0';
  try {
    ({ hash } = await wishlistImage(env, origin, { user_id: row.user_id, display_name: row.display_name, username: row.username, avatar_url: row.avatar_url },
      items, { heading: row.name, key: `list-${row.id}` }));
  } catch { /* picture still loads, just not versioned */ }
  const image = `${origin}/api/lists/${row.id}/image?v=${hash}`;
  const set = (v) => ({ element(el) { el.setAttribute('content', v); } });
  return new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(`${title} - EM Wiki`); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc))
    .on('meta[property="og:image"]', set(image))
    .on('meta[name="twitter:card"]', set('summary_large_image'))
    .on('meta[name="twitter:image"]', set(image))
    .on('head', { element(el) { el.append('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">', { html: true }); } })
    .transform(res);
}
