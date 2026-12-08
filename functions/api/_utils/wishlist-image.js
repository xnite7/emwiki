/**
 * The wishlist picture for link previews (Discord etc.), drawn on the server.
 *
 * functions/wishlist/[userId].js puts it in the embed, so every wishlist link
 * shows the actual items, not just an avatar — even if the owner never pressed
 * Share. It is the same look as the owner's own share card (js/components/
 * wishlist-card.js, "Default" theme): header with avatar and name, then the
 * items as coloured tiles with their value.
 *
 * How: an SVG is put together here and turned into a PNG by resvg (vendored
 * WebAssembly in ../_lib/resvg). resvg can't read WebP, which is what our item
 * pictures are, so those are decoded first (../_lib/webp) and re-packed as
 * small PNGs. The finished PNG is kept in R2 and only redrawn when the list or
 * a value changes (see wishlistImage below).
 */
import { initWasm, Resvg } from '../_lib/resvg/index.mjs';
import resvgWasm from '../_lib/resvg/resvg.wasm';
import webpDecode, { init as initWebp } from '../_lib/webp/decode.js';
import webpWasm from '../_lib/webp/codec/dec/webp_dec.wasm';

const W = 1200;
const H = 630;
const MAX_TILES = 27;          // 9 × 3 at the smallest tile size
const VERSION = 5;             // bump to redraw every stored picture
const R2_PREFIX = 'wishcards/auto/';

const CATEGORY_COLOR = {
  gears: '#5bfe6a', deaths: '#ff7a5e', effects: '#ffb135', titles: '#c960fe', pets: '#377afa',
};
// "Default" look (js/components/wishlist-card.js THEMES.slate): flat tiles with
// the category as a band along the top.
const LOOK = { bg: ['#14171d', '#1c212b'], text: '#e9ecf1', sub: '#9aa3b2', brand: '#6ea8ea', faint: '#667080', tile: 'category', more: '#252b36', moreLine: '#3a4250' };
const ROBUX_PATH = 'M6.251 6.993v3.999h4.025V6.99Zm-.156-4.689c1.917-1.213 2.507-1.154 4.484.034l3.37 2.027c.648.43 1.255.949 1.157 2.077v4.444c.009 1.578-.127 2.032-1.065 2.656l-3.492 2.052c-2.118 1.195-2.219 1.353-4.55.001l-3.28-1.913c-.886-.562-1.373-1.115-1.315-2.45V6.733c-.025-1.63.458-1.874 1.242-2.405Zm.395 1.298c1.287-.804 1.855-1.088 3.612.034l2.777 1.641c.568.423.954.838.96 1.652v3.952c-.007.705-.271 1.405-.9 1.77l-2.813 1.684c-1.786.942-1.799 1.004-3.127.287l-3.22-1.835c-.658-.474-1.038-.651-1.006-2.009V7.131c.005-1.044.193-1.432.991-1.952ZM5.605.944C7.71-.331 8.871-.345 11.011.985l4.062 2.444c.646.363 1.512 1.515 1.528 2.588v5.847c.003 1.055-.645 2.014-1.424 2.63l-4.178 2.501c-1.843 1.087-3.052 1.56-5.486.002l-3.928-2.348C.71 14.043-.006 13.267 0 11.695V6.272c.033-1.551.668-2.233 1.498-2.899Z';

const FONT_FILES = ['/fonts/SF-Slapstick-Comic.ttf', '/fonts/BuilderSans-Bold-700.ttf', '/fonts/BuilderSans-Medium-500.ttf'];

/* ── Engines (once per worker) ──────────────────────────────────────────── */
let ready = null;
function engines() {
  ready ||= (async () => {
    await initWasm(resvgWasm);
    await initWebp(webpWasm);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

let fontCache = null;
async function fonts(env, origin) {
  if (!fontCache) {
    const loaded = await Promise.all(FONT_FILES.map(async (path) => {
      const res = env.ASSETS ? await env.ASSETS.fetch(new URL(path, origin)) : await fetch(new URL(path, origin));
      return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
    }));
    fontCache = loaded.filter(Boolean);
  }
  return fontCache;
}

/* ── Data ───────────────────────────────────────────────────────────────── */

/** Wishlist / favorites names in the owner's order, when the list last
 *  changed, and the owner's own uploaded card (`<key>_card`). */
export async function loadWishlist(env, userId, key = 'wishlist') {
  // Older rows keep the id as text with a trailing ".0" (e.g. "2257394152.0").
  const { results = [] } = await env.DBA.prepare(
    `SELECT preference_key, preference_value, updated_at FROM user_preferences
     WHERE user_id IN (?, ?) AND preference_key IN (?, ?)`
  ).bind(userId, `${userId}.0`, key, `${key}_card`).all();
  let names = [];
  let listUpdated = 0;
  let card = null;
  for (const row of results) {
    try {
      const value = JSON.parse(row.preference_value);
      if (row.preference_key === key && Array.isArray(value)) {
        names = value.filter((n) => typeof n === 'string');
        listUpdated = Number(row.updated_at) || 0;
      }
      if (row.preference_key === `${key}_card`) card = value;
    } catch { /* unreadable preference */ }
  }
  return { names, listUpdated, card };
}

/** Item rows for the first few names (picture, value, category). */
async function loadItems(env, names) {
  const wanted = names.slice(0, MAX_TILES);
  if (!wanted.length) return [];
  const rows = await env.DBA.prepare(
    `SELECT name, category, img, svg, price FROM items WHERE name IN (${wanted.map(() => '?').join(',')})`
  ).bind(...wanted).all();
  const byName = new Map();
  for (const r of rows.results || []) if (!byName.has(r.name)) byName.set(r.name, r);
  return wanted.map((n) => byName.get(n) || { name: n, category: '', img: null, svg: null, price: null });
}

/** "14 items · Total value: 63 600" for link previews (value of every item,
 *  not just the ones on the picture). showValue=false leaves the value off. */
export async function listSummary(env, names, { showValue = true } = {}) {
  const n = names.length;
  const head = `${n} item${n === 1 ? '' : 's'}`;
  if (!n || !showValue) return head;
  let total = 0;
  try {
    for (let i = 0; i < names.length; i += 90) {
      const chunk = names.slice(i, i + 90);
      const { results = [] } = await env.DBA.prepare(
        `SELECT name, price FROM items WHERE name IN (${chunk.map(() => '?').join(',')})`
      ).bind(...chunk).all();
      const price = new Map(results.map((r) => [r.name, r.price]));
      for (const name of chunk) total += numericPrice(price.get(name));
    }
  } catch { return head; }
  const value = Math.round(total).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${head} · Total value: ${value}`;
}

/** Short fingerprint of what the picture shows, so it's only redrawn on change. */
async function fingerprint(user, names, items, heading) {
  const text = JSON.stringify([VERSION, heading, user.display_name, user.avatar_url, names.length, items.map((i) => [i.name, i.price, i.img])]);
  const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The picture for a wishlist, as { hash, png? }. With draw=false it only
 * works out the hash (for the embed's image URL); with draw=true it returns
 * the PNG, from R2 when it's already been drawn for this exact list.
 */
export async function wishlistImage(env, origin, user, names, { draw = false, heading = null, key = null } = {}) {
  const name = user.display_name || user.username || 'Someone';
  heading ||= `${name}'s wishlist`;
  const items = await loadItems(env, names);
  const hash = await fingerprint(user, names, items, heading);
  if (!draw) return { hash };

  key = `${R2_PREFIX}${key || user.user_id}.png`;
  const stored = await env.MY_BUCKET?.get(key);
  if (stored && stored.customMetadata?.hash === hash) {
    return { hash, png: new Uint8Array(await stored.arrayBuffer()) };
  }

  const png = await renderPng(env, origin, user, names.length, items, heading);
  await env.MY_BUCKET?.put(key, png, {
    httpMetadata: { contentType: 'image/png' },
    customMetadata: { hash },
  });
  return { hash, png };
}

/* ── Pictures in ────────────────────────────────────────────────────────── */

async function fetchBytes(env, origin, url) {
  const abs = new URL(url, origin);
  const res = abs.origin === origin && env.ASSETS ? await env.ASSETS.fetch(abs) : await fetch(abs, { cf: { cacheTtl: 86400 } });
  if (!res.ok) return null;
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: (res.headers.get('content-type') || '').toLowerCase() };
}

/** Any picture we can get → a data: URL resvg can draw (PNG / JPEG / SVG). */
async function toDataUrl(env, origin, url) {
  try {
    // Item pictures are served from this site (/imgs/items/, with a small copy
    // under /t/), named by their old Cloudflare Images id.
    const local = /^(?:https?:\/\/[^/]+)?\/imgs\/items\/([A-Za-z0-9-]+)\.webp$/.exec(url)
      || /^https:\/\/imagedelivery\.net\/[^/]+\/([A-Za-z0-9-]+)\//.exec(url);
    let got = local ? await fetchBytes(env, origin, `/imgs/items/t/${local[1]}.webp`) : null;
    if (!got && !/imagedelivery\.net/.test(url)) got = await fetchBytes(env, origin, url);
    if (!got) return null;
    const { bytes } = got;
    const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45; // RIFF....WEBP
    if (isWebp) {
      const image = await webpDecode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      return `data:image/png;base64,${base64(await encodePng(image.data, image.width, image.height))}`;
    }
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (isPng) return `data:image/png;base64,${base64(bytes)}`;
    if (isJpeg) return `data:image/jpeg;base64,${base64(bytes)}`;
    return null;
  } catch (e) {
    console.warn('Wishlist picture skipped:', url, e?.message || e);
    return null;
  }
}

/* Some titles' art is a picture on another site (<image href="https://…png">).
   resvg can't fetch, so each one is put inside the SVG as a data: URL. */
async function inlineSvgImages(env, origin, svg) {
  // Old links to emwiki.com (expired) live on this site now.
  svg = svg.replace(/https?:\/\/(?:www\.)?emwiki\.com\//gi, `${origin}/`);
  const urls = [...new Set([...svg.matchAll(/<image\b[^>]*?\bhref\s*=\s*"(https?:[^"]+)"/gi)].map((m) => m[1]))];
  for (const u of urls.slice(0, 4)) {
    const data = await toDataUrl(env, origin, u);
    svg = data ? svg.split(`"${u}"`).join(`"${data}"`) : svg;
  }
  return svg;
}

/* ── Drawing ────────────────────────────────────────────────────────────── */

async function renderPng(env, origin, user, total, items, heading) {
  await engines();
  const fontBuffers = await fonts(env, origin);

  const count = Math.max(total, items.length);
  const shown = items.slice(0, count > MAX_TILES ? MAX_TILES - 1 : MAX_TILES);
  const extra = count - shown.length;

  // Roblox headshot, straight from Roblox (only their picture host).
  let avatarUrl = null;
  try { if (/(^|\.)rbxcdn\.com$/.test(new URL(user.avatar_url).hostname)) avatarUrl = user.avatar_url; } catch { /* none */ }
  const [avatar, ...pics] = await Promise.all([
    avatarUrl ? toDataUrl(env, origin, avatarUrl) : null,
    ...shown.map((it, i) => (it.img && it.img !== 'None'
      ? toDataUrl(env, origin, it.img)
      : (it.svg ? inlineSvgImages(env, origin, it.svg).then((svg) => ({ svg, id: i })) : Promise.resolve(null)))),
  ]);

  const pad = 44;
  const avatarSize = 76;
  const parts = [];
  parts.push(`<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${LOOK.bg.map((c, i) => `<stop offset="${i / Math.max(1, LOOK.bg.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs>`);
  parts.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);

  // Header: avatar, "Name's wishlist", count and rough worth; wordmark on the right.
  parts.push(`<clipPath id="av"><rect x="${pad}" y="${pad}" width="${avatarSize}" height="${avatarSize}" rx="18"/></clipPath>`);
  parts.push(`<rect x="${pad}" y="${pad}" width="${avatarSize}" height="${avatarSize}" rx="18" fill="${LOOK.more}"/>`);
  if (avatar) parts.push(`<image href="${avatar}" x="${pad}" y="${pad}" width="${avatarSize}" height="${avatarSize}" clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>`);

  const titleX = pad + avatarSize + 20;
  const titleMax = W - titleX - pad - 190;
  const titlePx = fitPx(heading, titleMax, 44, 26, 0.56);
  parts.push(text(ellipsize(heading, titleMax, titlePx, 0.56), titleX, pad + 42, { size: titlePx, family: 'SF Slapstick Comic', fill: LOOK.text }));

  const totalWorth = items.length === count ? items.reduce((sum, it) => sum + numericPrice(it.price), 0) : 0;
  const countText = `${count} item${count === 1 ? '' : 's'}`;
  parts.push(text(totalWorth > 0 ? `${countText}, worth about ${compact(totalWorth)}` : countText, titleX, pad + 72, { size: 21, weight: 500, fill: LOOK.sub }));

  parts.push(text('EM wiki', W - pad, pad + 38, { size: 32, family: 'SF Slapstick Comic', fill: LOOK.brand, anchor: 'end' }));
  parts.push(text('emwiki.net', W - pad, pad + 66, { size: 17, weight: 500, fill: LOOK.faint, anchor: 'end' }));

  // Item grid: square tiles, as large as the count allows.
  const gridTop = pad + avatarSize + 28;
  const gap = 12;
  const cells = shown.length + (extra > 0 ? 1 : 0) || 1;
  const areaW = W - pad * 2;
  const areaH = H - gridTop - pad;
  const { cols, rows, size } = bestGrid(cells, areaW, areaH, gap);
  const gridW = cols * size + gap * (cols - 1);
  const gridH = rows * size + gap * (rows - 1);
  const originX = pad + (areaW - gridW) / 2;
  const originY = gridTop + (areaH - gridH) / 2;
  const k = size / 140;
  const radius = Math.max(10, 18 * k);
  const at = (i) => ({ x: originX + (i % cols) * (size + gap), y: originY + Math.floor(i / cols) * (size + gap) });

  if (!shown.length) {
    parts.push(text('Nothing here yet', W / 2, gridTop + areaH / 2, { size: 30, weight: 500, fill: LOOK.faint, anchor: 'middle' }));
  }

  shown.forEach((item, i) => {
    const { x, y } = at(i);
    const color = CATEGORY_COLOR[String(item.category || '').toLowerCase()] || '#3a4250';
    const isTitle = !(item.img && item.img !== 'None');
    const priced = hasPrice(item.price);
    const pillH = Math.max(18, 26 * k);
    const pillY = y + size - pillH - Math.max(6, 9 * k);
    const bottom = priced ? pillY - 4 * k : y + size - 10 * k;

    parts.push(`<clipPath id="t${i}"><rect x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" rx="${f(radius)}"/></clipPath>`);
    parts.push(`<g clip-path="url(#t${i})">`);
    parts.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" fill="${LOOK.tile === 'category' ? color : LOOK.tile}"/>`);
    if (LOOK.tile !== 'category') parts.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(Math.max(4, 6 * k))}" fill="${color}"/>`);

    if (isTitle) {
      // A title's own art is the picture: no name over it.
      const top = y + 12 * k;
      const boxH = bottom - top;
      const art = pics[i]?.svg ? nestSvg(pics[i].svg, `t${i}_`, x + 8 * k, top, size - 16 * k, boxH) : null;
      if (art) parts.push(art);
      else parts.push(outlined(ellipsize(item.name || '', size - 14 * k, Math.max(13, 20 * k), 0.56), x + size / 2, top + boxH / 2 + 7 * k, Math.max(13, 20 * k), k, 'SF Slapstick Comic'));
    } else {
      const namePx = Math.max(11, 15 * k);
      const lines = twoLines(item.name || '', size - 12 * k, namePx, 0.55);
      const nameTop = y + 6 * k;
      lines.forEach((line, li) => parts.push(outlined(line, x + size / 2, nameTop + namePx * (li + 1), namePx, k)));
      const top = nameTop + namePx * lines.length + 4 * k;
      const boxH = bottom - top;
      if (pics[i] && boxH > 8) parts.push(`<image href="${pics[i]}" x="${f(x + 8 * k)}" y="${f(top)}" width="${f(size - 16 * k)}" height="${f(boxH)}" preserveAspectRatio="xMidYMid meet"/>`);
    }

    if (priced) {
      const label = formatPrice(item.price);
      const px = Math.max(11, 15 * k);
      const icon = px * 0.95;
      const textW = label.length * px * 0.58;
      const pillW = Math.min(size - 12 * k, textW + icon + 18 * k);
      const px0 = x + (size - pillW) / 2;
      parts.push(`<rect x="${f(px0)}" y="${f(pillY)}" width="${f(pillW)}" height="${f(pillH)}" rx="${f(pillH / 2)}" fill="rgba(0,0,0,0.55)"/>`);
      const iconX = px0 + 7 * k;
      const iconY = pillY + (pillH - icon) / 2;
      parts.push(`<path d="${ROBUX_PATH}" fill="#ffffff" fill-rule="evenodd" transform="translate(${f(iconX)} ${f(iconY)}) scale(${f(icon / 16.6)})"/>`);
      parts.push(text(label, iconX + icon + 4 * k, pillY + pillH / 2 + px * 0.36, { size: px, weight: 700, fill: '#ffffff' }));
    }
    parts.push('</g>');
  });

  if (extra > 0) {
    const { x, y } = at(shown.length);
    parts.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" rx="${f(radius)}" fill="${LOOK.more}" stroke="${LOOK.moreLine}" stroke-width="2"/>`);
    parts.push(text(`+${extra}`, x + size / 2, y + size / 2 + 4 * k, { size: Math.max(18, 34 * k), weight: 700, fill: LOOK.text, anchor: 'middle' }));
    parts.push(text('more', x + size / 2, y + size / 2 + 26 * k, { size: Math.max(11, 15 * k), weight: 500, fill: LOOK.sub, anchor: 'middle' }));
  }

  const opts = {
    fitTo: { mode: 'width', value: W },
    font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'Builder Sans', sansSerifFamily: 'Builder Sans' },
  };
  const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  let resvg;
  try {
    resvg = new Resvg(wrap(parts.join('')), opts);
  } catch (e) {
    // A title's own SVG it can't read: draw the card without title art.
    console.warn('Wishlist picture: redrawing without title art:', e?.message || e);
    resvg = new Resvg(wrap(parts.filter((p) => !p.startsWith('<svg x=')).join('')), opts);
  }
  const out = resvg.render().asPng();
  resvg.free?.();
  return out;
}

/* ── SVG helpers ────────────────────────────────────────────────────────── */

/* A title's own SVG, placed inside the card as a nested <svg> (not as a
   picture) so its text can use the fonts loaded here; a typeface we don't
   have falls back to Builder Sans. Ids get a prefix so two titles' gradients
   can't clash. */
/* Animated titles (shimmering gradients) keep their colours in <animate>
   tags: freeze each one on a frame partway through by copying that value onto
   its parent, then drop the animations. */
function stillFrame(svg) {
  return svg.replace(/<(\w+)([^<>]*?)>((?:\s*<animate\b[^>]*\/>)+)/gi, (all, tag, attrs, anims) => {
    let out = attrs;
    for (const m of anims.matchAll(/<animate\b([^>]*)\/>/gi)) {
      const name = /attributeName\s*=\s*"([^"]+)"/i.exec(m[1])?.[1];
      const vals = /values\s*=\s*"([^"]+)"/i.exec(m[1])?.[1]?.split(';').map((v) => v.trim()).filter(Boolean);
      if (!name || !vals?.length) continue;
      // Colours: the strongest one (a shimmer is mostly see-through); anything else: a frame partway in.
      const alpha = (c) => (/^#[0-9a-f]{8}$/i.test(c) ? parseInt(c.slice(7), 16) : /^#[0-9a-f]{4}$/i.test(c) ? parseInt(c[4] + c[4], 16) : 255);
      const v = /color|fill|stroke/i.test(name)
        ? vals.reduce((best, c) => (alpha(c) > alpha(best) ? c : best))
        : vals[Math.min(1, vals.length - 1)];
      out = out.replace(new RegExp(`\\s${name}\\s*=\\s*"[^"]*"`, 'i'), '') + ` ${name}="${v}"`;
    }
    return `<${tag}${out}>`;
  }).replace(/<animate\b[^>]*\/>|<animate\b[\s\S]*?<\/animate>/gi, '');
}

function nestSvg(src, prefix, x, y, w, h) {
  const open = /<svg\b([^>]*)>/i.exec(src);
  const close = src.lastIndexOf('</svg>');
  if (!open || close < 0) return null;
  const attrs = open[1];
  const viewBox = /viewBox\s*=\s*"([^"]+)"/i.exec(attrs)?.[1]
    || (() => {
      const vw = parseFloat(/\bwidth\s*=\s*"([\d.]+)/i.exec(attrs)?.[1]);
      const vh = parseFloat(/\bheight\s*=\s*"([\d.]+)/i.exec(attrs)?.[1]);
      return vw && vh ? `0 0 ${vw} ${vh}` : null;
    })();
  if (!viewBox) return null;
  let inner = stillFrame(src.slice(open.index + open[0].length, close))
    .replace(/\bid="([^"]+)"/g, (m, id) => `id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${prefix}${id})`)
    .replace(/href="#([^"]+)"/g, (m, id) => `href="#${prefix}${id}"`);
  // Name the fallback typeface after any it asks for.
  inner = inner.replace(/&quot;/g, "'")
    .replace(/(font-family\s*:\s*)([^;">]+)/gi, (m, a, fam) => `${a}${fam.trim()}, 'Builder Sans Bold'`)
    .replace(/(font-family\s*=\s*")([^"]+)/gi, (m, a, fam) => `${a}${fam.trim()}, 'Builder Sans Bold'`)
    .replace(/(font\s*:\s*[^;">]*?\d+(?:\.\d+)?px(?:\/[\d.]+)?\s*)([^;">]+)/gi, (m, a, fam) => `${a}${fam.trim()}, 'Builder Sans Bold'`);
  return `<svg x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
}

const f = (n) => Number(n.toFixed(1));

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The bold cut is its own family in its font file ("Builder Sans Bold").
const famFor = (family, weight) => (family === 'Builder Sans' && weight >= 700 ? 'Builder Sans Bold, Builder Sans' : family);

function text(str, x, y, { size, weight = 400, family = 'Builder Sans', fill, anchor = 'start' }) {
  family = famFor(family, weight);
  return `<text x="${f(x)}" y="${f(y)}" font-family="${family}" font-size="${f(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(str)}</text>`;
}

// White text with a dark outline, like the catalog tiles.
function outlined(str, x, y, size, k, family = 'Builder Sans') {
  family = famFor(family, 700);
  return `<text x="${f(x)}" y="${f(y)}" font-family="${family}" font-size="${f(size)}" font-weight="700" fill="#ffffff" stroke="rgba(0,0,0,0.85)" stroke-width="${f(Math.max(3, 4 * k))}" stroke-linejoin="round" paint-order="stroke" text-anchor="middle">${esc(str)}</text>`;
}

// No text measuring here, so widths are estimated from an average glyph width.
const width = (s, px, em) => s.length * px * em;

function fitPx(s, max, big, small, em) {
  let px = big;
  while (px > small && width(s, px, em) > max) px -= 1;
  return px;
}

function ellipsize(s, max, px, em) {
  if (width(s, px, em) <= max) return s;
  let cut = s;
  while (cut.length > 1 && width(`${cut}…`, px, em) > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function twoLines(s, max, px, em) {
  if (width(s, px, em) <= max) return [s];
  const words = s.split(/\s+/);
  let first = '';
  while (words.length && width(first ? `${first} ${words[0]}` : words[0], px, em) <= max) first = first ? `${first} ${words.shift()}` : words.shift();
  if (!first) return [ellipsize(s, max, px, em)];
  const rest = words.join(' ');
  return rest ? [first, ellipsize(rest, max, px, em)] : [first];
}

function bestGrid(n, w, h, gap) {
  let best = { cols: 1, rows: 1, size: 0 };
  for (let rows = 1; rows <= 3; rows++) {
    const cols = Math.ceil(n / rows);
    const size = Math.min((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows, 200);
    if (size > best.size + 0.5) best = { cols, rows, size };
  }
  return best;
}

function numericPrice(price) {
  const parts = String(price ?? '').toLowerCase().replace(/,/g, '').match(/\d+(?:\.\d+)?\s*[km]?/g);
  if (!parts) return 0;
  const nums = parts.slice(0, 2).map((p) => {
    const n = parseFloat(p);
    return p.includes('m') ? n * 1e6 : p.includes('k') ? n * 1e3 : n;
  });
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function compact(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '')}k`;
  return String(Math.round(n));
}

// Same as Utils.formatPrice on the site: 120000+ → 120k+, 1500000 → 1.5M.
function formatPrice(price) {
  const parse = (str) => {
    str = str.trim().toLowerCase();
    const n = parseFloat(str);
    if (isNaN(n)) return null;
    return str.endsWith('m') ? n * 1e6 : str.endsWith('k') ? n * 1e3 : n;
  };
  const fmt = (n) => {
    if (n === null || isNaN(n)) return null;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return n.toLocaleString('en-US');
  };
  const str = String(price);
  const plus = str.includes('+') ? '+' : '';
  const clean = str.replace('+', '').trim();
  if (/\d+\s*-\s*\d+/.test(clean)) {
    const parts = clean.split('-').map((p) => fmt(parse(p)));
    if (parts.every((v) => v !== null)) return parts.join('-') + plus;
  }
  return (fmt(parse(clean)) ?? str.replace('+', '')) + plus;
}

function hasPrice(price) {
  const t = String(price ?? '').trim();
  if (!t || /^(n\/?a|none|null|undefined|-)$/i.test(t)) return false;
  return !/^0+(\.0+)?$/.test(t.replace(/,/g, ''));
}

/* ── Bytes ──────────────────────────────────────────────────────────────── */

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** RGBA pixels → PNG (zlib via the built-in CompressionStream). */
async function encodePng(rgba, w, h) {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // no filter
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const zipped = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    const td = new Uint8Array(4 + data.length);
    td.set(new TextEncoder().encode(type), 0);
    td.set(data, 4);
    out.set(td, 4);
    view.setUint32(8 + data.length, crc32(td));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, w);
  iv.setUint32(4, h);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zipped), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((a, p) => a + p.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { png.set(p, o); o += p.length; }
  return png;
}
