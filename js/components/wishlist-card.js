/* =============================================================================
   wishlist-card.js — the shareable wishlist card.

   A wishlist link (emwiki.net/wishlist/<userId>) unfurls in Discord as a big
   image of the actual items with their values. Workers can't rasterise an
   image cheaply, so the card is drawn here, in the owner's browser, on a
   <canvas>, then uploaded (POST /api/wishlist/card). The server stores the
   image URL and functions/wishlist/[userId].js hands it to link-preview bots.

     renderWishlistCard({ user, items, totalCount, formatPrice, theme, listName })  → Promise<HTMLCanvasElement>
     shareWishlist({ user, items, totalCount, isOwner, formatPrice, token, list })
         owner:   draw → upload → show a dialog with the preview + copy link
         visitor: just copy the link (the owner's last card is what unfurls)
   ========================================================================== */

import { openSurface } from './surface.js';
import { Utils } from '../core/utils.js';

const W = 1200;
const H = 630;
const MAX_TILES = 27; // 9 × 3 at the smallest tile size

// Same colour coding as catalog cards (css/trading.css .cat-*).
const CATEGORY_COLOR = {
    gears: '#5bfe6a', deaths: '#ff7a5e', effects: '#ffb135', titles: '#c960fe', pets: '#377afa',
};

/* Looks for the card. `bg` is a list of gradient stops (top-left to
   bottom-right); `tile` is how an item square is filled: the item's category
   colour ('category'), or one flat colour with the category as a ring. */
const THEMES = {
    slate:    { label: 'Default',  bg: ['#14171d', '#1c212b'], text: '#e9ecf1', sub: '#9aa3b2', brand: '#6ea8ea', faint: '#667080', tile: 'category', more: '#252b36', moreLine: '#3a4250' },
    snow:     { label: 'Snow',     bg: ['#f4f7fb', '#dfe7f2'], text: '#161a21', sub: '#566072', brand: '#1f7a45', faint: '#7a8496', tile: 'category', more: '#ffffff', moreLine: '#c5cedb' },
    midnight: { label: 'AMOLED',   bg: ['#000000', '#000000'], text: '#e9ecf1', sub: '#9aa3b2', brand: '#24ff5a', faint: '#667080', tile: 'category', more: '#17181a', moreLine: '#2c313a' },
};
const DEFAULT_THEME = 'slate';

const ROBUX_ICON = new Path2D('M6.251 6.993v3.999h4.025V6.99Zm-.156-4.689c1.917-1.213 2.507-1.154 4.484.034l3.37 2.027c.648.43 1.255.949 1.157 2.077v4.444c.009 1.578-.127 2.032-1.065 2.656l-3.492 2.052c-2.118 1.195-2.219 1.353-4.55.001l-3.28-1.913c-.886-.562-1.373-1.115-1.315-2.45V6.733c-.025-1.63.458-1.874 1.242-2.405Zm.395 1.298c1.287-.804 1.855-1.088 3.612.034l2.777 1.641c.568.423.954.838.96 1.652v3.952c-.007.705-.271 1.405-.9 1.77l-2.813 1.684c-1.786.942-1.799 1.004-3.127.287l-3.22-1.835c-.658-.474-1.038-.651-1.006-2.009V7.131c.005-1.044.193-1.432.991-1.952ZM5.605.944C7.71-.331 8.871-.345 11.011.985l4.062 2.444c.646.363 1.512 1.515 1.528 2.588v5.847c.003 1.055-.645 2.014-1.424 2.63l-4.178 2.501c-1.843 1.087-3.052 1.56-5.486.002l-3.928-2.348C.71 14.043-.006 13.267 0 11.695V6.272c.033-1.551.668-2.233 1.498-2.899Z');

/* ── Title art ───────────────────────────────────────────────────────────
   A title has no picture: its art is a small SVG of styled text (its own
   typeface, gradients, outline). Drawn onto a canvas through an <img>, an
   SVG can't see the page's web fonts, so the typeface's @font-face rules are
   copied into the SVG with the font files inlined. */
const fontCssCache = new Map();

function fontFaceRules(family) {
    const found = [];
    const walk = (sheet) => {
        let rules;
        try { rules = sheet.cssRules; } catch { return; } // cross-origin sheet
        for (const rule of rules) {
            if (rule.type === CSSRule.IMPORT_RULE && rule.styleSheet) walk(rule.styleSheet);
            else if (rule.type === CSSRule.FONT_FACE_RULE) {
                const name = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
                if (name.toLowerCase() !== family.toLowerCase()) continue;
                const range = rule.style.getPropertyValue('unicode-range');
                // Basic Latin is all a title uses; skip the other script subsets.
                if (range && !/U\+0{0,3}0?0-0{0,2}FF|U\+0020/i.test(range)) continue;
                found.push({ rule, base: sheet.href || location.href });
            }
        }
    };
    for (const sheet of document.styleSheets) walk(sheet);
    return found;
}

async function toDataUrl(url) {
    // A stalled font must not hold the whole card up: give up after a few
    // seconds and let that text fall back to a system font.
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 6000);
    let blob;
    try {
        const res = await fetch(url, { mode: 'cors', signal: stop.signal });
        if (!res.ok) throw new Error(`font ${res.status}`);
        blob = await res.blob();
    } finally {
        clearTimeout(timer);
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function inlineFontCss(family) {
    if (!fontCssCache.has(family)) {
        fontCssCache.set(family, (async () => {
            const parts = [];
            for (const { rule, base } of fontFaceRules(family).slice(0, 4)) {
                const src = rule.style.getPropertyValue('src');
                const match = /url\((["']?)([^"')]+)\1\)\s*(format\([^)]*\))?/.exec(src);
                if (!match) continue;
                try {
                    const data = await toDataUrl(new URL(match[2], base).href);
                    const weight = rule.style.getPropertyValue('font-weight') || 'normal';
                    const style = rule.style.getPropertyValue('font-style') || 'normal';
                    parts.push(`@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url(${data}) ${match[3] || ''};}`);
                } catch { /* that face falls back to a system font */ }
            }
            return parts.join('');
        })());
    }
    return fontCssCache.get(family);
}

function svgFontFamilies(svg) {
    const names = new Set();
    const add = (list) => String(list).split(',').forEach((n) => {
        const name = n.replace(/["']/g, '').trim();
        if (name && !/^(twemoji|sans-serif|serif|monospace|system-ui|inherit)$/i.test(name)) names.add(name);
    });
    for (const m of svg.matchAll(/font-family\s*[:=]\s*["']?([^;"'>]+)/gi)) add(m[1]);
    // The font shorthand: "font:10 18px Audiowide" → everything after the size.
    for (const m of svg.matchAll(/font\s*:\s*[^;"']*?\d+(?:\.\d+)?px(?:\/[\d.]+)?\s+([^;"']+)/gi)) add(m[1]);
    return [...names].slice(0, 3);
}

/** Crop a picture to the pixels that are actually drawn. */
function trimTransparent(img) {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    let data;
    try {
        data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    } catch {
        return img; // can't read it back: use it untrimmed
    }
    let top = canvas.height, left = canvas.width, right = -1, bottom = -1;
    for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
            if (data[(y * canvas.width + x) * 4 + 3] > 8) {
                if (x < left) left = x;
                if (x > right) right = x;
                if (y < top) top = y;
                if (y > bottom) bottom = y;
            }
        }
    }
    if (right < left || bottom < top) return null; // nothing drawn
    const out = document.createElement('canvas');
    out.width = right - left + 1;
    out.height = bottom - top + 1;
    out.getContext('2d').drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
    return out;
}

async function loadTitleArt(svg) {
    if (!svg || typeof svg !== 'string' || !svg.includes('<svg')) return null;
    try {
        const css = (await Promise.all(svgFontFamilies(svg).map(inlineFontCss))).join('');
        let markup = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        // Some titles are a picture on another site (<image href="https://…">).
        // An SVG drawn as an image can't load anything, so put it in as data.
        for (const u of new Set([...markup.matchAll(/<image\b[^>]*?\bhref\s*=\s*"(https?:[^"]+)"/gi)].map((m) => m[1]))) {
            try { markup = markup.split(`"${u}"`).join(`"${await toDataUrl(new URL(u).origin === location.origin ? u : `/api/title-art?u=${encodeURIComponent(u)}`)}"`); } catch { /* that picture stays out */ }
        }
        if (css) markup = markup.replace(/<svg([^>]*)>/, (all, attrs) => `<svg${attrs}><style>${css}</style>`);
        // The site shows these with overflow visible, and the text often runs
        // past its viewBox. Rasterise a much roomier box, large, then trim the
        // empty margin so the art can be centred and scaled by what is drawn.
        markup = markup.replace(/<svg([^>]*)>/, (all, attrs) => {
            const box = /viewBox="([^"]+)"/.exec(attrs);
            if (!box) return all;
            const [bx, by, w, h] = box[1].trim().split(/[\s,]+/).map(Number);
            if (!(w > 0 && h > 0)) return all;
            const roomW = w * 3;
            const roomH = h * 2.4;
            const scale = 900 / roomW;
            const sized = attrs.replace(/\s(width|height|viewBox)="[^"]*"/g, '');
            return `<svg${sized} viewBox="${bx - (roomW - w) / 2} ${by - (roomH - h) / 2} ${roomW} ${roomH}" width="${Math.round(roomW * scale)}" height="${Math.round(roomH * scale)}" overflow="visible">`;
        });
        const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
        return img ? trimTransparent(img) : null;
    } catch {
        return null;
    }
}

function loadImage(src) {
    return new Promise((resolve) => {
        if (!src) return resolve(null);
        const img = new Image();
        img.crossOrigin = 'anonymous'; // imagedelivery.net sends ACAO: *
        img.decoding = 'async';
        // Never let one stalled image hold up the whole card.
        const done = (result) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(result); };
        const timer = setTimeout(() => done(null), 8000);
        img.onload = () => done(img);
        img.onerror = () => done(null);
        img.src = src;
    });
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

/** Shrink text until it fits `maxWidth`; returns the font size used. */
function fitText(ctx, text, maxWidth, startPx, minPx, font) {
    let size = startPx;
    do {
        ctx.font = font(size);
        if (ctx.measureText(text).width <= maxWidth) break;
        size -= 1;
    } while (size > minPx);
    return size;
}

function ellipsize(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t.trimEnd() + '…';
}

/** Split a name over at most two lines that each fit `maxWidth`. */
function wrapTwoLines(ctx, text, maxWidth) {
    const words = String(text).split(/\s+/);
    const lines = [''];
    for (const word of words) {
        const candidate = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth || !lines[lines.length - 1]) {
            lines[lines.length - 1] = candidate;
        } else if (lines.length < 2) {
            lines.push(word);
        } else {
            lines[1] = ellipsize(ctx, `${lines[1]} ${word}`, maxWidth);
            break;
        }
    }
    return lines.map((l) => ellipsize(ctx, l, maxWidth));
}

function numericPrice(price) {
    // "20k", "1.5M", "20k-25k" (range → midpoint), "17k+", "1,200". O/C and text → 0.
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

/** No price tag for a value of nothing: 0, empty, N/A. */
function hasPrice(price) {
    const text = String(price ?? '').trim();
    if (!text || /^(n\/?a|none|null|undefined|-)$/i.test(text)) return false;
    return !/^0+(\.0+)?$/.test(text.replace(/,/g, ''));
}

/** The grid with the biggest square tiles that still shows `n` of them. */
function bestGrid(n, width, height, gap) {
    let best = { cols: 1, rows: 1, size: 0 };
    for (let rows = 1; rows <= 3; rows++) {
        const cols = Math.ceil(n / rows);
        const size = Math.min((width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows, 200);
        if (size > best.size + 0.5) best = { cols, rows, size };
    }
    return best;
}

async function renderWishlistCard({ user, items, totalCount, formatPrice, theme = DEFAULT_THEME, listName = 'wishlist' }) {
    const look = THEMES[theme] || THEMES[DEFAULT_THEME];
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Site fonts (already loaded by fonts.css; make sure they're ready to draw).
    try {
        await Promise.all([
            document.fonts.load('46px Slapstick'),
            document.fonts.load('700 20px BuilderSans'),
            document.fonts.load('600 20px Inter'),
        ]);
    } catch { /* fall back to system fonts */ }
    const display = (px) => `${px}px Slapstick, Inter, system-ui, sans-serif`;
    const body = (px, weight = 600) => `${weight} ${px}px Inter, system-ui, sans-serif`;
    const num = (px, weight = 700) => `${weight} ${px}px BuilderSans, Inter, system-ui, sans-serif`;

    // `items` may be only the first page of a long list; totalCount is the real size.
    const count = Math.max(totalCount || 0, items.length);
    const shown = items.slice(0, count > MAX_TILES ? MAX_TILES - 1 : MAX_TILES);
    const extra = count - shown.length;

    const [avatar, ...images] = await Promise.all([
        loadImage(user.avatarUrl),
        ...shown.map((it) => (it.img && it.img !== 'None'
            ? loadImage(Utils.getOptimizedImage(it.img, { width: 220, height: 220, fit: 'scale-down', format: 'png' }))
            : loadTitleArt(it.svg))),
    ]);

    // ── Background ──
    const wash = ctx.createLinearGradient(0, 0, W, H);
    look.bg.forEach((stop, i) => wash.addColorStop(look.bg.length === 1 ? 0 : i / (look.bg.length - 1), stop));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);

    // ── Header ──
    const pad = 44;
    const avatarSize = 76;
    ctx.save();
    roundRect(ctx, pad, pad, avatarSize, avatarSize, 18);
    ctx.clip();
    ctx.fillStyle = '#17181a';
    ctx.fillRect(pad, pad, avatarSize, avatarSize);
    if (avatar) ctx.drawImage(avatar, pad, pad, avatarSize, avatarSize);
    ctx.restore();

    const name = user.displayName || user.username || 'Someone';
    const heading = `${name}'s ${listName === 'favorites' ? 'liked items' : listName}`;
    const titleX = pad + avatarSize + 20;
    const titleMax = W - titleX - pad - 190;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = look.text;
    fitText(ctx, heading, titleMax, 44, 26, display);
    ctx.fillText(ellipsize(ctx, heading, titleMax), titleX, pad + 42);

    // Only quote a total when every item is loaded, otherwise it would undercount.
    const total = items.length === count ? items.reduce((sum, it) => sum + numericPrice(it.price), 0) : 0;
    ctx.font = body(21, 500);
    ctx.fillStyle = look.sub;
    const countText = `${count} item${count === 1 ? '' : 's'}`;
    ctx.fillText(total > 0 ? `${countText}, worth about ${compact(total)}` : countText, titleX, pad + 72);

    // Wordmark, top right
    ctx.textAlign = 'right';
    ctx.font = display(32);
    ctx.fillStyle = look.brand;
    ctx.fillText('EM wiki', W - pad, pad + 38);
    ctx.font = body(17, 500);
    ctx.fillStyle = look.faint;
    ctx.fillText('emwiki.net', W - pad, pad + 66);
    ctx.textAlign = 'left';

    // ── Item grid: square tiles, as large as the count allows ──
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
    const k = size / 140; // text and pill sizes follow the tile
    const radius = Math.max(10, 18 * k);

    const tileAt = (i) => ({
        x: originX + (i % cols) * (size + gap),
        y: originY + Math.floor(i / cols) * (size + gap),
    });

    shown.forEach((item, i) => {
        const { x, y } = tileAt(i);
        const color = CATEGORY_COLOR[String(item.category || '').toLowerCase()] || '#3a4250';
        const img = images[i];
        const isTitle = !(item.img && item.img !== 'None');
        const priced = hasPrice(item.price);

        ctx.save();
        roundRect(ctx, x, y, size, size, radius);
        ctx.clip();
        ctx.fillStyle = look.tile === 'category' ? color : look.tile;
        ctx.fillRect(x, y, size, size);
        if (look.tile !== 'category') {
            // Flat tiles keep the category as a coloured band along the top.
            ctx.fillStyle = color;
            ctx.fillRect(x, y, size, Math.max(4, 6 * k));
        }

        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.fillStyle = '#fff';

        const pillH = Math.max(18, 26 * k);
        const pillY = y + size - pillH - Math.max(6, 9 * k);
        const bottom = priced ? pillY - 4 * k : y + size - 10 * k;

        if (isTitle) {
            // A title's own art is the picture: no name over it.
            const top = y + 12 * k;
            const boxW = size - 16 * k;
            const boxH = bottom - top;
            if (img && boxH > 12) {
                const scale = Math.min(boxW / img.width, boxH / img.height);
                const dw = img.width * scale;
                const dh = img.height * scale;
                ctx.drawImage(img, x + (size - dw) / 2, top + (boxH - dh) / 2, dw, dh);
            } else {
                // The art could not be drawn: fall back to the plain name.
                ctx.font = display(Math.max(13, 20 * k));
                const big = wrapTwoLines(ctx, item.name || '', size - 14 * k);
                ctx.lineWidth = Math.max(3, 5 * k);
                const mid = top + boxH / 2;
                big.forEach((line, li) => {
                    const ly = mid + 7 * k + (li - (big.length - 1) / 2) * 24 * k;
                    ctx.strokeText(line, x + size / 2, ly);
                    ctx.fillText(line, x + size / 2, ly);
                });
            }
        } else {
            // Name strip (top), white with a dark outline like the catalog tiles
            const namePx = Math.max(11, 15 * k);
            ctx.font = num(namePx);
            const lines = wrapTwoLines(ctx, item.name || '', size - 12 * k);
            ctx.lineWidth = Math.max(3, 4 * k);
            lines.forEach((line, li) => {
                const ly = y + namePx + 7 * k + li * (namePx + 2);
                ctx.strokeText(line, x + size / 2, ly);
                ctx.fillText(line, x + size / 2, ly);
            });

            const artTop = y + namePx + 6 * k + (lines.length - 1) * (namePx + 2) + 6 * k;
            const box = Math.min(size - 24 * k, bottom - artTop);
            if (img && box > 16) {
                const scale = Math.min(box / img.width, box / img.height);
                const dw = img.width * scale;
                const dh = img.height * scale;
                ctx.drawImage(img, x + (size - dw) / 2, artTop + (bottom - artTop - dh) / 2, dw, dh);
            }
        }

        // Value pill (bottom): Robux mark, then the value. None for a value of 0.
        if (priced) {
            const priceText = formatPrice ? formatPrice(String(item.price)) : String(item.price);
            const fontPx = Math.max(12, 16 * k);
            ctx.font = num(fontPx);
            const icon = fontPx * 0.95;
            const inner = icon + 4 * k + ctx.measureText(priceText).width;
            const pw = Math.min(size - 12 * k, inner + 18 * k);
            const px = x + (size - pw) / 2;
            ctx.fillStyle = 'rgba(0,0,0,.72)';
            roundRect(ctx, px, pillY, pw, pillH, pillH / 2);
            ctx.fill();
            ctx.fillStyle = '#fff';
            const startX = px + (pw - inner) / 2;
            ctx.save();
            ctx.translate(startX, pillY + (pillH - icon) / 2);
            ctx.scale(icon / 18, icon / 18);
            ctx.fill(ROBUX_ICON, 'evenodd');
            ctx.restore();
            ctx.textAlign = 'left';
            ctx.fillText(ellipsize(ctx, priceText, pw - icon - 16 * k), startX + icon + 4 * k, pillY + pillH / 2 + fontPx * 0.36);
        }
        ctx.restore();
    });

    if (extra > 0) {
        const { x, y } = tileAt(shown.length);
        ctx.fillStyle = look.more;
        roundRect(ctx, x, y, size, size, radius);
        ctx.fill();
        ctx.strokeStyle = look.moreLine;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = look.text;
        ctx.font = num(Math.max(20, 34 * k));
        ctx.fillText(`+${extra}`, x + size / 2, y + size / 2 + 4 * k);
        ctx.font = body(Math.max(12, 16 * k), 500);
        ctx.fillStyle = look.sub;
        ctx.fillText('more', x + size / 2, y + size / 2 + 28 * k);
    }
    ctx.textAlign = 'left';

    return canvas;
}

function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
        try {
            canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png');
        } catch (e) {
            reject(e); // tainted canvas
        }
    });
}

function wishlistUrl(userId) {
    return `${location.origin}/wishlist/${encodeURIComponent(userId)}`;
}

function favoritesUrl(userId) {
    return `${location.origin}/favorites/${encodeURIComponent(userId)}`;
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

const THEME_KEY = 'emwiki.shareCardTheme';

function savedTheme() {
    try {
        const name = localStorage.getItem(THEME_KEY);
        return THEMES[name] ? name : DEFAULT_THEME;
    } catch {
        return DEFAULT_THEME;
    }
}

/**
 * Owner: draw the card, upload it, then show the preview with the link.
 * Visitor: copy the link.
 *
 * `list` is 'wishlist' (default) or 'favorites'. Only the wishlist has a
 * public link, so a favorites card is a picture to save or send: nothing is
 * uploaded and the wishlist's own link preview is left alone.
 */
// Card uploads go one at a time across every share sheet, so the picture that
// ends up public is always the last one picked.
let saving = Promise.resolve();
let openSheet = 0;

async function shareWishlist({ user, items, totalCount, isOwner, formatPrice, token, list = 'wishlist' }) {
    // Both have a link now: /wishlist/<id> and /favorites/<id> (Liked).
    const hasLink = true;
    const link = list === 'favorites' ? favoritesUrl(user.userId) : wishlistUrl(user.userId);
    const what = list === 'favorites' ? 'liked items' : 'wishlist';

    if (!isOwner) {
        const ok = await copyText(link);
        Utils.showToast(ok ? 'Link copied' : 'Link', ok ? `Paste it in Discord to show these ${what}.` : link, ok ? 'success' : 'info');
        return;
    }

    if (!items?.length) {
        Utils.showToast('Nothing to share yet', `Add items to your ${list} first.`, 'info');
        return;
    }

    const content = document.createElement('div');
    content.className = 'wishlist-share';
    content.innerHTML = `
        <div class="wishlist-share-preview" aria-busy="true"><span class="wishlist-share-status">Drawing your card…</span></div>
        <div class="wishlist-share-themes" role="radiogroup" aria-label="Card style"></div>
        ${hasLink ? `
        <label class="wishlist-share-label" for="wishlist-share-link">Link</label>
        <div class="wishlist-share-row">
            <input id="wishlist-share-link" class="wishlist-share-link" type="text" readonly>
            <button type="button" class="btn btn-primary" data-act="copy" disabled>Copy link</button>
        </div>
        <p class="wishlist-share-hint">Paste the link in Discord and it shows this card. Share again after you change your ${what} to update the picture.</p>` : ''}
        <div class="wishlist-share-row">
            <button type="button" class="btn btn-primary" data-act="send" disabled hidden>Share image</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="download" disabled>Download image</button>
        </div>`;
    if (hasLink) content.querySelector('.wishlist-share-link').value = link;

    const preview = content.querySelector('.wishlist-share-preview');
    const themes = content.querySelector('.wishlist-share-themes');
    const copyBtn = content.querySelector('[data-act="copy"]');
    const downloadBtn = content.querySelector('[data-act="download"]');
    const sendBtn = content.querySelector('[data-act="send"]');
    const fileName = `${list}.png`;

    let theme = savedTheme();
    let blob = null;
    let drawing = 0; // newest draw wins when themes are tapped quickly
    // A newer wishlist sheet retires this one's uploads. Favorites never
    // uploads, so opening it must not cancel a wishlist save still queued.
    const sheet = hasLink ? ++openSheet : openSheet;

    for (const [name, look] of Object.entries(THEMES)) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'wishlist-share-theme';
        chip.dataset.theme = name;
        chip.setAttribute('role', 'radio');
        chip.setAttribute('aria-checked', String(name === theme));
        chip.style.setProperty('--swatch', `linear-gradient(135deg, ${look.bg.join(', ')})`);
        chip.style.setProperty('--swatch-ink', look.brand);
        chip.textContent = look.label;
        themes.appendChild(chip);
    }

    openSurface({ title: `Share your ${what}`, content, size: 'md' });

    const upload = async (image, ticket) => {
        const note = document.createElement('span');
        note.className = 'wishlist-share-status wishlist-share-status--over';
        note.textContent = 'Saving…';
        preview.appendChild(note);
        try {
            const form = new FormData();
            form.append('file', image, `${list}.png`);
            form.append('list', list);
            form.append('count', String(Math.max(totalCount || 0, items.length)));
            // A stalled upload must not hold up the ones queued behind it.
            const res = await fetch('/api/wishlist/card', {
                method: 'POST',
                headers: token ? { Authorization: `Bearer ${token}` } : {},
                body: form,
                signal: AbortSignal.timeout(20000),
            });
            if (res.status === 429 && ticket === drawing) {
                // Saved too often: wait quietly, then save the latest pick.
                note.textContent = 'Saving in a moment…';
                await new Promise((r) => setTimeout(r, 20000));
                note.remove();
                if (ticket === drawing && sheet === openSheet) return upload(image, ticket);
                return;
            }
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || `Upload failed (${res.status})`);
            }
            note.remove();
        } catch (e) {
            console.error('Wishlist card upload failed:', e);
            if (ticket === drawing) note.textContent = `Picture not saved: ${e.message}. The link still works.`;
            else note.remove();
        }
    };

    const draw = async () => {
        const ticket = ++drawing;
        preview.setAttribute('aria-busy', 'true');
        downloadBtn.disabled = true;
        sendBtn.disabled = true;
        try {
            const canvas = await renderWishlistCard({ user, items, totalCount, formatPrice, theme, listName: list });
            const image = await canvasToBlob(canvas);
            if (ticket !== drawing) return;
            blob = image;
            const img = new Image();
            img.alt = `${user.displayName || user.username}'s ${list} card`;
            img.src = URL.createObjectURL(image);
            preview.replaceChildren(img);
            downloadBtn.disabled = false;
            // Phones can hand the picture straight to another app.
            const file = new File([image], fileName, { type: 'image/png' });
            if (navigator.canShare?.({ files: [file] })) {
                sendBtn.hidden = false;
                sendBtn.disabled = false;
            }
            if (hasLink) {
                // Wait for any earlier upload first, and skip this one if a newer
                // theme was picked meanwhile, so the last pick is what stays public.
                // Tapping through themes only saves the one you stop on.
                await new Promise((r) => setTimeout(r, 1200));
                if (ticket !== drawing) return;
                saving = saving.then(() => (ticket === drawing && sheet === openSheet ? upload(image, ticket) : null));
                await saving;
                if (ticket === drawing && copyBtn) copyBtn.disabled = false;
            }
        } catch (e) {
            if (ticket !== drawing) return;
            console.error('Share card render failed:', e);
            const status = document.createElement('span');
            status.className = 'wishlist-share-status';
            status.textContent = hasLink
                ? 'Could not draw the card. The link still works, without a picture.'
                : 'Could not draw the card. Try again.';
            preview.replaceChildren(status);
            if (copyBtn) copyBtn.disabled = false;
        } finally {
            if (ticket === drawing) preview.removeAttribute('aria-busy');
        }
    };

    themes.addEventListener('click', (e) => {
        const chip = e.target.closest('.wishlist-share-theme');
        if (!chip || chip.dataset.theme === theme) return;
        theme = chip.dataset.theme;
        try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode */ }
        themes.querySelectorAll('.wishlist-share-theme').forEach((c) => c.setAttribute('aria-checked', String(c === chip)));
        draw();
    });

    copyBtn?.addEventListener('click', async () => {
        const ok = await copyText(link);
        if (ok) {
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1600);
        } else {
            content.querySelector('.wishlist-share-link').select();
        }
    });
    downloadBtn.addEventListener('click', () => {
        if (!blob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
    });
    sendBtn.addEventListener('click', async () => {
        if (!blob) return;
        try {
            await navigator.share({ files: [new File([blob], fileName, { type: 'image/png' })] });
        } catch { /* closed the share sheet */ }
    });

    await draw();
}

export { renderWishlistCard, shareWishlist, wishlistUrl };
