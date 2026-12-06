// Link previews (Discord etc.) for /games/<slug>: the game's name, a short
// description and a picture of its first map, written into games.html.
import seed from '../_data/em-games.json';
import updatesData from '../_data/em-updates.json';

const SEED = new Map(seed.games.map(g => [g.slug, g]));
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    }
    return NAMED[e.toLowerCase()] ?? m;
  })
  .replace(/\s+/g, ' ').trim();

// A failed lookup throws, so a hidden page never gets a preview by mistake.
async function findGame(env, slug) {
  const row = await env.DBA.prepare('SELECT data FROM wiki_games WHERE slug = ?').bind(slug).first();
  if (row) {
    const data = JSON.parse(row.data);
    return data.deleted ? null : { ...data, slug };
  }
  return SEED.get(slug) || null;
}

export async function gameEmbed(env, slug, origin, res) {
  const game = await findGame(env, slug);
  if (!game) return res;
  const name = plain(game.name);
  let desc = plain(game.summary);
  if (desc.length > 200) desc = `${desc.slice(0, 197).replace(/\s+\S*$/, '')}…`;
  if (!desc) desc = `${name}: how to play, tips, maps and trivia on EM Wiki.`;
  const ref = (game.maps || []).find(m => m.image)?.image;
  let image = ref ? `${origin}/api/wiki/img/${encodeURIComponent(ref)}` : null;
  if (!image) {
    const up = [...updatesData.updates].reverse().find(u => u.minigames.includes(slug) && u.images.length);
    if (up) image = `${origin}/api/wiki/update-img/${up.images[0].id}`;
  }
  const title = `${name} - EM Wiki`;
  const set = (v) => ({ element(el) { el.setAttribute('content', v); } });
  let rw = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc))
    .on('head', { element(el) {
      el.append(`<meta property="og:url" content="${origin}/games/${slug}">`, { html: true });
      if (image) el.append('<meta name="twitter:card" content="summary_large_image">', { html: true });
    } });
  if (image) rw = rw.on('meta[property="og:image"]', set(image));
  return rw.transform(res);
}
