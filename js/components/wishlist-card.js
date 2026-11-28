/* =============================================================================
   wishlist-card.js — the shareable wishlist card.

   A wishlist link (emwiki.net/wishlist/<userId>) unfurls in Discord as a big
   image of the actual items with their values. Workers can't rasterise an
   image cheaply, so the card is drawn here, in the owner's browser, on a
   <canvas>, then uploaded (POST /api/wishlist/card). The server stores the
   image URL and functions/wishlist/[userId].js hands it to link-preview bots.

     renderWishlistCard({ user, items, totalCount, formatPrice })  → Promise<HTMLCanvasElement>
     shareWishlist({ user, items, totalCount, isOwner, formatPrice, token })
         owner:   draw → upload → show a dialog with the preview + copy link
         visitor: just copy the link (the owner's last card is what unfurls)
   ========================================================================== */

import { openSurface } from './surface.js';
import { Utils } from '../core/utils.js';

const W = 1200;
const H = 630;
const MAX_TILES = 14; // 7 × 2
const COLS = 7;

// Same colour coding as catalog cards (css/trading.css .cat-*).
const CATEGORY_COLOR = {
    gears: '#5bfe6a', deaths: '#ff7a5e', effects: '#ffb135', titles: '#c960fe', pets: '#377afa',
};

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

async function renderWishlistCard({ user, items, totalCount, formatPrice }) {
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

    // `items` may be only the first page of a long wishlist; totalCount is the real size.
    const count = Math.max(totalCount || 0, items.length);
    const shown = items.slice(0, count > MAX_TILES ? MAX_TILES - 1 : MAX_TILES);
    const extra = count - shown.length;

    const [avatar, ...images] = await Promise.all([
        loadImage(user.avatarUrl),
        ...shown.map((it) => loadImage(
            it.img ? Utils.getOptimizedImage(it.img, { width: 220, height: 220, fit: 'scale-down', format: 'png' }) : null
        )),
    ]);

    // ── Background: true black, like the site ──
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // ── Header ──
    const pad = 48;
    const avatarSize = 84;
    ctx.save();
    roundRect(ctx, pad, pad, avatarSize, avatarSize, 18);
    ctx.clip();
    ctx.fillStyle = '#17181a';
    ctx.fillRect(pad, pad, avatarSize, avatarSize);
    if (avatar) ctx.drawImage(avatar, pad, pad, avatarSize, avatarSize);
    ctx.restore();

    const name = user.displayName || user.username || 'Someone';
    const titleX = pad + avatarSize + 22;
    const titleMax = W - titleX - pad - 190;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e9ecf1';
    fitText(ctx, `${name}'s wishlist`, titleMax, 46, 26, display);
    ctx.fillText(ellipsize(ctx, `${name}'s wishlist`, titleMax), titleX, pad + 46);

    // Only quote a total when every item is loaded, otherwise it would undercount.
    const total = items.length === count ? items.reduce((sum, it) => sum + numericPrice(it.price), 0) : 0;
    ctx.font = body(22, 500);
    ctx.fillStyle = '#9aa3b2';
    const countText = `${count} item${count === 1 ? '' : 's'}`;
    ctx.fillText(total > 0 ? `${countText}, worth about ${compact(total)}` : countText, titleX, pad + 80);

    // Wordmark, top right
    ctx.textAlign = 'right';
    ctx.font = display(34);
    ctx.fillStyle = '#24ff5a';
    ctx.fillText('EM wiki', W - pad, pad + 40);
    ctx.font = body(18, 500);
    ctx.fillStyle = '#667080';
    ctx.fillText('emwiki.net', W - pad, pad + 70);
    ctx.textAlign = 'left';

    // ── Item grid ──
    const gridTop = pad + avatarSize + 40;
    const gap = 16;
    const rows = Math.ceil((shown.length + (extra > 0 ? 1 : 0)) / COLS) || 1;
    const tileW = (W - pad * 2 - gap * (COLS - 1)) / COLS;
    const tileH = Math.min(tileW * 1.28, (H - gridTop - pad - gap * (rows - 1)) / rows);

    const tileAt = (i) => ({
        x: pad + (i % COLS) * (tileW + gap),
        y: gridTop + Math.floor(i / COLS) * (tileH + gap),
    });

    shown.forEach((item, i) => {
        const { x, y } = tileAt(i);
        const color = CATEGORY_COLOR[String(item.category || '').toLowerCase()] || '#3a4250';

        ctx.save();
        roundRect(ctx, x, y, tileW, tileH, 16);
        ctx.clip();
        ctx.fillStyle = color;
        ctx.fillRect(x, y, tileW, tileH);

        const img = images[i];
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.fillStyle = '#fff';

        // No artwork (titles are just text): the name IS the picture.
        let lines = [];
        if (!img) {
            ctx.font = display(22);
            const big = wrapTwoLines(ctx, item.name || '', tileW - 16);
            ctx.lineWidth = 5;
            const mid = y + (tileH - 34) / 2;
            big.forEach((line, li) => {
                const ly = mid + 8 + (li - (big.length - 1) / 2) * 26;
                ctx.strokeText(line, x + tileW / 2, ly);
                ctx.fillText(line, x + tileW / 2, ly);
            });
        } else {
            // Name strip (top), white with a dark outline like the catalog cards
            ctx.font = num(15);
            lines = wrapTwoLines(ctx, item.name || '', tileW - 14);
            ctx.lineWidth = 4;
            lines.forEach((line, li) => {
                ctx.strokeText(line, x + tileW / 2, y + 22 + li * 17);
                ctx.fillText(line, x + tileW / 2, y + 22 + li * 17);
            });
        }

        // Artwork
        const artTop = y + 12 + lines.length * 17;
        const artBottom = y + tileH - 40;
        const box = Math.min(tileW - 26, artBottom - artTop);
        if (img && box > 20) {
            const scale = Math.min(box / img.width, box / img.height);
            const dw = img.width * scale;
            const dh = img.height * scale;
            ctx.drawImage(img, x + (tileW - dw) / 2, artTop + (artBottom - artTop - dh) / 2, dw, dh);
        }

        // Value pill (bottom)
        const priceText = item.price ? (formatPrice ? formatPrice(String(item.price)) : String(item.price)) : '';
        if (priceText && priceText !== 'N/A') {
            ctx.font = num(16);
            const pw = Math.min(tileW - 16, ctx.measureText(priceText).width + 22);
            const px = x + (tileW - pw) / 2;
            const py = y + tileH - 34;
            ctx.fillStyle = 'rgba(0,0,0,.72)';
            roundRect(ctx, px, py, pw, 26, 13);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.fillText(ellipsize(ctx, priceText, pw - 14), x + tileW / 2, py + 19);
        }
        ctx.restore();
    });

    if (extra > 0) {
        const { x, y } = tileAt(shown.length);
        ctx.fillStyle = '#17181a';
        roundRect(ctx, x, y, tileW, tileH, 16);
        ctx.fill();
        ctx.strokeStyle = '#2c313a';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e9ecf1';
        ctx.font = num(34);
        ctx.fillText(`+${extra}`, x + tileW / 2, y + tileH / 2 + 4);
        ctx.font = body(16, 500);
        ctx.fillStyle = '#9aa3b2';
        ctx.fillText('more', x + tileW / 2, y + tileH / 2 + 28);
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

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

/**
 * Owner: draw the card, upload it, then show the preview with the link.
 * Visitor: copy the link.
 */
async function shareWishlist({ user, items, totalCount, isOwner, formatPrice, token }) {
    const link = wishlistUrl(user.userId);

    if (!isOwner) {
        const ok = await copyText(link);
        Utils.showToast(ok ? 'Link copied' : 'Wishlist link', ok ? 'Paste it in Discord to show this wishlist.' : link, ok ? 'success' : 'info');
        return;
    }

    if (!items?.length) {
        Utils.showToast('Nothing to share yet', 'Add items to your wishlist first.', 'info');
        return;
    }

    const content = document.createElement('div');
    content.className = 'wishlist-share';
    content.innerHTML = `
        <div class="wishlist-share-preview" aria-busy="true"><span class="wishlist-share-status">Drawing your card…</span></div>
        <label class="wishlist-share-label" for="wishlist-share-link">Link</label>
        <div class="wishlist-share-row">
            <input id="wishlist-share-link" class="wishlist-share-link" type="text" readonly>
            <button type="button" class="btn btn-primary" data-act="copy" disabled>Copy link</button>
        </div>
        <p class="wishlist-share-hint">Paste the link in Discord and it shows this card. Share again after you change your wishlist to update the picture.</p>
        <button type="button" class="btn btn-ghost btn-sm" data-act="download" disabled>Download image</button>`;
    content.querySelector('.wishlist-share-link').value = link;

    const preview = content.querySelector('.wishlist-share-preview');
    const status = content.querySelector('.wishlist-share-status');
    const copyBtn = content.querySelector('[data-act="copy"]');
    const downloadBtn = content.querySelector('[data-act="download"]');

    openSurface({ title: 'Share your wishlist', content, size: 'md' });

    let blob;
    try {
        const canvas = await renderWishlistCard({ user, items, totalCount, formatPrice });
        blob = await canvasToBlob(canvas);
        const img = new Image();
        img.alt = `${user.displayName || user.username}'s wishlist card`;
        img.src = URL.createObjectURL(blob);
        preview.replaceChildren(img);
        preview.removeAttribute('aria-busy');
    } catch (e) {
        console.error('Wishlist card render failed:', e);
        status.textContent = 'Could not draw the card. The link still works, without a picture.';
        copyBtn.disabled = false;
    }

    copyBtn.addEventListener('click', async () => {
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
        a.download = 'wishlist.png';
        a.click();
    });

    if (!blob) return;
    downloadBtn.disabled = false;

    // Upload so the link has a picture. The link is usable either way.
    const note = document.createElement('span');
    note.className = 'wishlist-share-status wishlist-share-status--over';
    note.textContent = 'Saving…';
    preview.appendChild(note);
    try {
        const form = new FormData();
        form.append('file', blob, 'wishlist.png');
        form.append('count', String(Math.max(totalCount || 0, items.length)));
        const res = await fetch('/api/wishlist/card', {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: form,
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || `Upload failed (${res.status})`);
        }
        note.remove();
    } catch (e) {
        console.error('Wishlist card upload failed:', e);
        note.textContent = `Picture not saved: ${e.message}. The link still works.`;
    }
    copyBtn.disabled = false;
}

export { renderWishlistCard, shareWishlist, wishlistUrl };
