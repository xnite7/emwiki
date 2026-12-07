// Link previews (Discord etc.) for a public list: its name, who made it,
// how many items, and the cover item's picture. Private lists keep the
// page's generic preview.
export async function listEmbed(env, id, origin, res) {
  const row = await env.DBA.prepare(
    `SELECT l.name, l.description, l.image, l.items, l.is_public, u.display_name, u.username
     FROM user_lists l LEFT JOIN users u ON u.user_id = l.user_id WHERE l.id = ?`
  ).bind(id).first();
  if (!row || !row.is_public) return res;
  let items = [];
  try { items = JSON.parse(row.items); } catch { /* empty */ }
  const uploaded = typeof row.image === 'string' && row.image.startsWith('/api/lists/cover/');
  const coverName = uploaded ? null : items[0];
  const cover = uploaded ? { img: row.image } : coverName
    ? await env.DBA.prepare('SELECT img FROM items WHERE name = ?').bind(coverName).first().catch(() => null)
    : null;
  const who = row.display_name || row.username;
  const title = `${row.name}${who ? ` by ${who}` : ''} - EM Wiki`;
  const desc = row.description || `${items.length} Epic Minigames item${items.length === 1 ? '' : 's'}.`;
  const image = cover?.img ? new URL(cover.img, origin).href : null;
  const set = (v) => ({ element(el) { el.setAttribute('content', v); } });
  let rw = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc));
  if (image) rw = rw.on('meta[property="og:image"]', set(image));
  return rw.transform(res);
}
