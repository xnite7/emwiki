/* ==========================================================================
   trade-card.js — the picture a trade link shows in Discord.

   Drawn on a canvas in the trader's own browser, uploaded once, and served to
   link-preview bots by functions/trade/[id].js.

     renderTradeCard(trade)          → canvas (1200×630)
     saveTradeCard(trade, token)     → draws and uploads it; true when saved
     tradeUrl(id)                    → the shareable link
   ========================================================================== */

const W = 1200;
const H = 630;
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif";

// Card backgrounds, matched to the listing's theme on the site.
const THEMES = {
    default: ['#141824', '#1d2740', '#141824'],
    ocean: ['#071f38', '#0a3252', '#0b4a5e'],
    sunset: ['#1d1040', '#7a2f68', '#d96a45'],
    forest: ['#0c2b17', '#14532d', '#123726'],
    foody: ['#3a2618', '#4a3220', '#2f2014'],
    galaxy: ['#12082e', '#2a1466', '#150a3a'],
    candy: ['#b0246e', '#d6457f', '#7a3fc0'],
    arcade: ['#0b0520', '#1a0b3d', '#2a0f4a'],
    frost: ['#0b2a4a', '#14507e', '#0d3558'],
};

const CATEGORY_TINT = {
    gears: '#3b82f6', gear: '#3b82f6',
    deaths: '#f97316', death: '#f97316',
    pets: '#22c55e', pet: '#22c55e',
    effects: '#f59e0b', effect: '#f59e0b',
    titles: '#a855f7', title: '#a855f7',
};

function loadImage(src) {
    return new Promise((resolve) => {
        if (!src) return resolve(null);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        // Never let one stalled image hold up the whole card.
        const done = (result) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(result); };
        const timer = setTimeout(() => done(null), 8000);
        img.onload = () => done(img);
        img.onerror = () => done(null);
        img.src = src;
    });
}

function box(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
    return `${out}…`;
}

function contain(ctx, img, x, y, size) {
    const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
}

/* One tray: a label and up to twelve item tiles. Robux amounts and
   items from other games have no picture, so they are drawn as text tiles. */
async function drawTray(ctx, { x, y, w, h, label, tint, items, emptyText }) {
    box(ctx, x, y, w, h, 28);
    ctx.fillStyle = 'rgb(0 0 0 / .30)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgb(255 255 255 / .14)';
    ctx.stroke();

    ctx.fillStyle = tint;
    ctx.font = `800 24px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x + 28, y + 48);

    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) {
        ctx.fillStyle = 'rgb(255 255 255 / .85)';
        ctx.font = `700 34px ${FONT}`;
        ctx.fillText(emptyText, x + 28, y + h / 2 + 20);
        return;
    }

    // Few items get big tiles (3 × 2); more than six switch to a 4 × 3 grid.
    const gap = 14;
    const cols = list.length <= 6 ? 3 : 4;
    const rows = list.length <= 6 ? 2 : 3;
    const tile = Math.floor(Math.min((w - 56 - gap * (cols - 1)) / cols, (h - 70 - 24 - gap * (rows - 1)) / rows));
    const cap = cols * rows;
    const shown = list.slice(0, list.length > cap ? cap - 1 : cap);
    const pictures = await Promise.all(shown.map((item) => (item.type === 'game-item' || !item.type ? loadImage(item.item_image) : null)));

    shown.forEach((item, i) => {
        const tx = x + 28 + (i % cols) * (tile + gap);
        const ty = y + 70 + Math.floor(i / cols) * (tile + gap);
        box(ctx, tx, ty, tile, tile, 20);
        ctx.fillStyle = CATEGORY_TINT[String(item.category || '').toLowerCase()] || 'rgb(255 255 255 / .14)';
        ctx.fill();

        const picture = pictures[i];
        if (picture) {
            contain(ctx, picture, tx + 10, ty + 10, tile - 20);
        } else {
            const text = item.type === 'robux' ? `R$ ${item.amount}` : String(item.item_name || '?');
            ctx.fillStyle = '#fff';
            ctx.font = `800 ${item.type === 'robux' ? 24 : 18}px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.fillText(fitText(ctx, text, tile - 16), tx + tile / 2, ty + tile / 2 + 8);
            ctx.textAlign = 'left';
        }

        if (item.qty > 1) {
            ctx.font = `800 20px ${FONT}`;
            const tag = `×${item.qty}`;
            const tw = ctx.measureText(tag).width + 16;
            box(ctx, tx + tile - tw - 6, ty + tile - 34, tw, 28, 14);
            ctx.fillStyle = 'rgb(0 0 0 / .7)';
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.fillText(tag, tx + tile - tw + 2, ty + tile - 13);
        }
    });

    if (list.length > shown.length) {
        const i = shown.length;
        const tx = x + 28 + (i % cols) * (tile + gap);
        const ty = y + 70 + Math.floor(i / cols) * (tile + gap);
        box(ctx, tx, ty, tile, tile, 20);
        ctx.fillStyle = 'rgb(255 255 255 / .12)';
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `800 34px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(`+${list.length - shown.length}`, tx + tile / 2, ty + tile / 2 + 12);
        ctx.textAlign = 'left';
    }
}

async function renderTradeCard(trade) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const stops = THEMES[trade.theme] || THEMES.default;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    stops.forEach((colour, i) => bg.addColorStop(i / (stops.length - 1), colour));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, 520);
    glow.addColorStop(0, 'rgb(255 255 255 / .16)');
    glow.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Trader
    const name = trade.user?.username || 'Someone';
    const avatar = await loadImage(trade.user?.avatar_url);
    ctx.save();
    ctx.beginPath();
    ctx.arc(88, 84, 44, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(255 255 255 / .16)';
    ctx.fill();
    ctx.clip();
    if (avatar) ctx.drawImage(avatar, 44, 40, 88, 88);
    ctx.restore();
    if (!avatar) {
        ctx.fillStyle = '#fff';
        ctx.font = `800 44px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(name.slice(0, 1).toUpperCase(), 88, 100);
        ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#fff';
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(fitText(ctx, name, 640), 152, 82);
    ctx.fillStyle = 'rgb(255 255 255 / .72)';
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText('wants to trade on EM Wiki', 152, 120);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgb(255 255 255 / .9)';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText('emwiki.net', W - 48, 96);
    ctx.textAlign = 'left';

    // Trays
    const top = 164;
    const height = H - top - 44;
    const width = 520;
    await drawTray(ctx, { x: 48, y: top, w: width, h: height, label: 'OFFERING', tint: '#6ee7b7', items: trade.offering_items, emptyText: 'Nothing listed' });
    await drawTray(ctx, { x: W - 48 - width, y: top, w: width, h: height, label: 'LOOKING FOR', tint: '#fde68a', items: trade.seeking_items, emptyText: 'Open to offers' });

    // Swap badge
    const cx = W / 2;
    const cy = top + height / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 7); ctx.lineTo(cx + 12, cy - 7); ctx.lineTo(cx + 5, cy - 14);
    ctx.moveTo(cx + 14, cy + 7); ctx.lineTo(cx - 12, cy + 7); ctx.lineTo(cx - 5, cy + 14);
    ctx.stroke();

    return canvas;
}

function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
        try {
            canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png');
        } catch (e) {
            reject(e); // a picture without sharing permission tainted the canvas
        }
    });
}

function tradeUrl(id) {
    return `${location.origin}/trade/${encodeURIComponent(id)}`;
}

/* Draw and upload the card. Only the listing's owner may save one (the server
   checks). Returns true when it was saved; failures are logged and return false
   so the link is still shared, just with a text-only preview. */
async function saveTradeCard(trade, token) {
    try {
        const blob = await canvasToBlob(await renderTradeCard(trade));
        const form = new FormData();
        form.append('file', blob, 'trade.png');
        form.append('listing_id', String(trade.id));
        const res = await fetch('/api/trades/card', {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: form,
            signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        return true;
    } catch (e) {
        console.warn('Trade card not saved:', e);
        return false;
    }
}

export { renderTradeCard, saveTradeCard, tradeUrl };
