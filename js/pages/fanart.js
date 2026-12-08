/* Fan Art page: a mosaic per year and event, a full-size viewer, and (for
   admins and mods) an upload panel right on the page.
   API: functions/api/fanart/[[path]].js */

const EVENT_ORDER = ['Winter', 'Christmas', 'Autumn', 'Halloween', 'Thanksgiving', 'Summer', 'Spring', 'Easter', "Valentine's", 'Anniversary', 'Art Contest'];
const list = document.getElementById('fa-list');
const status = document.getElementById('fa-status');
const uploadBtn = document.getElementById('fa-upload-btn');

let pieces = [];
let canUpload = false;
let order = []; // pieces in the order they appear on the page (for the viewer)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = () => localStorage.getItem('auth_token');
const toast = (t, m, k = 'info') => window.Utils?.showToast?.(t, m, k);

async function load() {
    try {
        await window.Auth?.waitForSession?.();
    } catch { /* signed out is fine */ }
    try {
        const headers = token() ? { Authorization: `Bearer ${token()}` } : {};
        const res = await fetch('/api/fanart', { headers });
        if (!res.ok) throw new Error(res.status);
        const data = await res.json();
        pieces = data.pieces || [];
        canUpload = !!data.canUpload;
    } catch (e) {
        status.textContent = "Couldn't load the fan art. Try again in a bit.";
        return;
    }
    uploadBtn.hidden = !canUpload;
    render();
}

/* Where an event falls in the year, so the newest category comes first. */
const EVENT_MONTH = {
    "valentine's": 2, valentines: 2, easter: 4, spring: 4, anniversary: 6,
    summer: 7, 'art contest': 8, autumn: 9, fall: 9, halloween: 10,
    thanksgiving: 11, christmas: 12, winter: 12
};
const eventMonth = (name) => EVENT_MONTH[String(name).toLowerCase()] ?? 6;
// One key per (year, event) group, readable in the URL and never shared by two groups.
const eventKey = (e) => String(e).trim().toLowerCase();
const catKey = (c) => `${c.year}-${encodeURIComponent(eventKey(c.event)).replace(/%20/g, '+')}`;
const matchesHash = (c) => { try { return catKey(c) === decodeURIComponent(location.hash.slice(1)) || `#${catKey(c)}` === location.hash; } catch { return false; } };

let cats = [];   // [{ year, event, pieces }] oldest → newest
let catIndex = -1;

/* ── Season bar: ‹ 2026 Autumn › ───────────────────────────────────── */

const bar = document.getElementById('fa-bar');
const barLabel = document.getElementById('fa-cat');
const barPrev = document.getElementById('fa-cat-prev');
const barNext = document.getElementById('fa-cat-next');
const barCount = document.getElementById('fa-cat-count');

barPrev.addEventListener('click', () => showCat(catIndex - 1, true));
barNext.addEventListener('click', () => showCat(catIndex + 1, true));
window.addEventListener('hashchange', () => {
    const i = cats.findIndex(matchesHash);
    if (i !== -1 && i !== catIndex) showCat(i, false);
});

/* Hide on the way down, back on the way up. At rest it sits under the hero. */
(() => {
    const anchor = document.createElement('div');
    bar.before(anchor);
    let lastY = window.scrollY;
    let ticking = false;
    const update = () => {
        ticking = false;
        const y = window.scrollY;
        const stuck = anchor.getBoundingClientRect().top < 0;
        bar.classList.toggle('is-stuck', stuck);
        if (!stuck) bar.classList.remove('is-hidden');
        else if (y > lastY + 4) bar.classList.add('is-hidden');
        else if (y < lastY - 4) bar.classList.remove('is-hidden');
        if (Math.abs(y - lastY) > 4) lastY = y;
    };
    window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    bar.addEventListener('focusin', () => bar.classList.remove('is-hidden'));
})();

function render() {
    list.textContent = '';
    order = [];
    if (!pieces.length) {
        cats = [];
        bar.classList.add('is-empty');
        status.hidden = false;
        status.textContent = canUpload
            ? 'No fan art yet. Use “Add fan art” to put the first pieces up.'
            : 'Fan art is on its way. Check back soon!';
        setHeroArt(null);
        return;
    }
    bar.classList.remove('is-empty');
    status.hidden = true;

    const byKey = new Map();
    for (const p of pieces) {
        const k = `${p.year}|${eventKey(p.event)}`;
        if (!byKey.has(k)) byKey.set(k, { year: p.year, event: p.event, pieces: [] });
        byKey.get(k).pieces.push(p);
    }
    const prevKey = cats[catIndex] ? catKey(cats[catIndex]) : null;
    cats = [...byKey.values()].sort((a, b) =>
        (a.year - b.year) || (eventMonth(a.event) - eventMonth(b.event)) || a.event.localeCompare(b.event));

    // Open the link's category, else the one already open, else the newest.
    let i = cats.findIndex(matchesHash);
    if (i === -1 && prevKey) i = cats.findIndex(c => catKey(c) === prevKey);
    if (i === -1) i = cats.length - 1;
    catIndex = -1;
    showCat(i, false);

    const newest = cats[cats.length - 1].pieces;
    setHeroArt(newest[0]);
}

function showCat(i, fromArrow) {
    if (i < 0 || i >= cats.length) return;
    const changed = i !== catIndex;
    catIndex = i;
    const cat = cats[i];
    barLabel.textContent = `${cat.year} ${cat.event}`;
    barCount.textContent = `${cat.pieces.length} piece${cat.pieces.length === 1 ? '' : 's'}`;
    barPrev.disabled = i === 0;
    barNext.disabled = i === cats.length - 1;
    barPrev.setAttribute('aria-label', i > 0 ? `Previous: ${cats[i - 1].year} ${cats[i - 1].event}` : 'Previous');
    barNext.setAttribute('aria-label', i < cats.length - 1 ? `Next: ${cats[i + 1].year} ${cats[i + 1].event}` : 'Next');
    const hash = `#${catKey(cat)}`;
    if (fromArrow && location.hash !== hash) history.replaceState(null, '', hash);
    if (!changed && list.firstChild) return;

    // The viewer belongs to the old category; close it so Remove can't hit another piece.
    if (!viewer.hidden) closeViewer();
    order = cat.pieces.slice();
    const mosaic = document.createElement('div');
    mosaic.className = 'fa-mosaic';
    order.forEach((p, index) => mosaic.appendChild(tileFor(p, index)));
    list.replaceChildren(mosaic);
    list.classList.remove('fa-swap');
    void list.offsetWidth;
    list.classList.add('fa-swap');

    // Keep the bar in view when switching from far down the page.
    if (fromArrow && bar.classList.contains('is-stuck')) {
        const top = list.getBoundingClientRect().top + window.scrollY - bar.offsetHeight - 8;
        window.scrollTo({ top, behavior: 'smooth' });
    }
}

/* Photography-site grid: wide pieces span two columns, tall ones two rows,
   and a few square-ish ones go big (2×2) so the grid has rhythm. */
function tileFor(p, index) {
    const ratio = p.width && p.height ? p.width / p.height : 1;
    let shape = '';
    if (ratio >= 1.6) shape = 'fa-tile--wide';
    else if (ratio <= 0.72) shape = 'fa-tile--tall';
    else if (index % 7 === 0) shape = 'fa-tile--big';
    else if (ratio >= 1.25 && index % 3 === 1) shape = 'fa-tile--wide';
    else if (ratio <= 0.85 && index % 3 === 2) shape = 'fa-tile--tall';

    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `fa-tile ${shape}`.trim();
    tile.style.setProperty('--i', Math.min(index, 18));
    tile.setAttribute('aria-label', `${p.title || 'Fan art'} by ${p.artist}`);
    tile.innerHTML = `<img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async">
        <span class="fa-tile-by">${p.title ? `<b>${esc(p.title)}</b>` : ''}${esc(p.artist)}</span>`;
    tile.addEventListener('click', () => openViewer(index));
    return tile;
}

/* Hero backdrop: the newest piece, blurred and dimmed. */
function setHeroArt(p) {
    const hero = document.querySelector('.fa-hero');
    if (!hero) return;
    if (!p) { hero.style.removeProperty('--fa-hero-art'); hero.classList.remove('has-art'); return; }
    hero.style.setProperty('--fa-hero-art', `url("${p.thumb.replace(/"/g, '%22')}")`);
    hero.classList.add('has-art');
}

/* ── Full-size viewer ───────────────────────────────────────────────── */

const viewer = document.getElementById('fa-viewer');
const vImg = viewer.querySelector('img');
let current = -1;
let lastFocus = null;

function openViewer(i) {
    current = i;
    const p = order[i];
    if (!p) return;
    vImg.src = p.url;
    vImg.alt = p.title ? `${p.title} by ${p.artist}` : `Fan art by ${p.artist}`;
    viewer.querySelector('.fa-viewer-title').textContent = p.title || '';
    const by = viewer.querySelector('.fa-viewer-by');
    by.innerHTML = p.artistLink
        ? `by <a href="${esc(p.artistLink)}" target="_blank" rel="noopener noreferrer nofollow">${esc(p.artist)}</a>`
        : `by ${esc(p.artist)}`;
    viewer.querySelector('.fa-viewer-where').textContent = `${p.event} ${p.year}`;
    viewer.querySelector('.fa-viewer-delete').hidden = !canUpload;
    viewer.querySelector('.fa-prev').hidden = i <= 0;
    viewer.querySelector('.fa-next').hidden = i >= order.length - 1;
    if (viewer.hidden) {
        lastFocus = document.activeElement;
        viewer.hidden = false;
        document.documentElement.classList.add('fa-viewing');
        viewer.querySelector('.fa-viewer-close').focus({ preventScroll: true });
    }
}

function closeViewer() {
    viewer.hidden = true;
    vImg.removeAttribute('src');
    document.documentElement.classList.remove('fa-viewing');
    lastFocus?.focus?.({ preventScroll: true });
}

viewer.addEventListener('click', (e) => { if (e.target === viewer) closeViewer(); });
viewer.querySelector('.fa-viewer-close').addEventListener('click', closeViewer);
viewer.querySelector('.fa-prev').addEventListener('click', () => openViewer(current - 1));
viewer.querySelector('.fa-next').addEventListener('click', () => openViewer(current + 1));
document.addEventListener('keydown', (e) => {
    if (viewer.hidden) return;
    if (e.key === 'Escape') closeViewer();
    if (e.key === 'Tab') {
        const f = [...viewer.querySelectorAll('button, a[href]')].filter(el => !el.hidden && el.offsetParent !== null);
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    }
    if (e.key === 'ArrowLeft' && current > 0) openViewer(current - 1);
    if (e.key === 'ArrowRight' && current < order.length - 1) openViewer(current + 1);
});

viewer.querySelector('.fa-viewer-delete').addEventListener('click', async () => {
    const p = order[current];
    if (!p || !(await window.emAsk({ title: `Remove this piece by ${p.artist}?`, message: "This can't be undone.", ok: 'Remove', danger: true }))) return;
    const res = await fetch(`/api/fanart/${p.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token()}` } });
    if (!res.ok) { toast('Couldn’t remove it', (await res.json().catch(() => ({}))).error || 'Try again.', 'error'); return; }
    pieces = pieces.filter(x => x.id !== p.id);
    closeViewer();
    render();
    toast('Removed', `The piece by ${p.artist} is gone.`, 'success');
});

/* ── Admin upload ───────────────────────────────────────────────────── */

const dialog = document.getElementById('fa-upload');
const form = dialog.querySelector('form');
const drop = document.getElementById('fa-drop');
const fileInput = drop.querySelector('input[type=file]');
const queueEl = document.getElementById('fa-queue');
const sendBtn = document.getElementById('fa-send');
const note = document.getElementById('fa-upload-note');
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
let queue = []; // { file, preview, title, artist, state }

uploadBtn.addEventListener('click', () => {
    if (!form.year.value) form.year.value = new Date().getFullYear();
    const events = new Set([...EVENT_ORDER, ...pieces.map(p => p.event)]);
    document.getElementById('fa-events').innerHTML = [...events].map(e => `<option value="${esc(e)}">`).join('');
    dialog.showModal();
});
dialog.querySelector('.fa-upload-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { if (!busy) clearQueue(); });

function clearQueue() {
    queue.forEach(q => URL.revokeObjectURL(q.preview));
    queue = [];
    drawQueue();
}

function addFiles(files) {
    for (const file of files) {
        if (!TYPES.includes(file.type)) { toast('Skipped a file', `${file.name} isn’t a JPG, PNG, WebP or GIF.`, 'warning'); continue; }
        if (file.size > 15 * 1024 * 1024) { toast('Skipped a file', `${file.name} is over 15 MB.`, 'warning'); continue; }
        queue.push({ file, preview: URL.createObjectURL(file), title: '', artist: '', state: 'ready' });
    }
    drawQueue();
}

function drawQueue() {
    queueEl.innerHTML = queue.map((q, i) => `
        <li class="fa-q fa-q--${q.state}">
            <img src="${q.preview}" alt="">
            <input type="text" data-i="${i}" data-k="title" maxlength="80" placeholder="Title (optional)" value="${esc(q.title)}">
            <input type="text" data-i="${i}" data-k="artist" maxlength="60" placeholder="Artist (if different)" value="${esc(q.artist)}">
            <span class="fa-q-state">${{ ready: '', sending: 'Uploading…', done: '✓ Added', error: '✕ ' + esc(q.error || 'Failed') }[q.state]}</span>
            ${!busy && (q.state === 'ready' || q.state === 'error') ? `<button type="button" data-remove="${i}" aria-label="Remove">✕</button>` : ''}
        </li>`).join('');
    const ready = queue.filter(q => q.state === 'ready' || q.state === 'error').length;
    sendBtn.disabled = busy || !ready;
    sendBtn.textContent = ready ? `Upload ${ready}` : 'Upload';
}

queueEl.addEventListener('input', (e) => {
    const { i, k } = e.target.dataset;
    if (i !== undefined) queue[i][k] = e.target.value;
});
queueEl.addEventListener('click', (e) => {
    const i = e.target.dataset.remove;
    if (i === undefined || busy) return; // the list can't change while it's uploading
    URL.revokeObjectURL(queue[i].preview);
    queue.splice(Number(i), 1);
    drawQueue();
});
fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

/* A small webp thumbnail for the mosaic, made here so the server never has to. */
async function makeThumb(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.85));
    return { blob, width: bmp.width, height: bmp.height };
}

let busy = false;
sendBtn.addEventListener('click', async () => {
    if (!form.reportValidity()) return;
    busy = true;
    note.textContent = '';
    let added = 0;
    let lastAdded = null;
    // Read the shared fields once, so editing them mid-batch can't split it.
    const shared = {
        year: form.year.value,
        event: form.event.value,
        artist: form.artist.value,
        link: form.artist_link.value
    };
    form.querySelectorAll('.fa-fields input').forEach(el => { el.disabled = true; });
    for (const q of queue) {
        if (q.state !== 'ready' && q.state !== 'error') continue;
        q.state = 'sending';
        drawQueue();
        try {
            const fd = new FormData();
            fd.append('file', q.file);
            try {
                const t = await makeThumb(q.file);
                if (t.blob) fd.append('thumb', t.blob, 'thumb.webp');
                fd.append('width', t.width);
                fd.append('height', t.height);
            } catch { /* full picture is used as its own thumbnail */ }
            fd.append('year', shared.year);
            fd.append('event', shared.event);
            fd.append('artist', q.artist.trim() || shared.artist);
            fd.append('artist_link', q.artist.trim() ? '' : shared.link);
            fd.append('title', q.title);
            const res = await fetch('/api/fanart', { method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
            pieces.unshift(data.piece);
            lastAdded = data.piece;
            q.state = 'done';
            added++;
        } catch (e) {
            q.state = 'error';
            q.error = e.message;
        }
        drawQueue();
    }
    busy = false;
    form.querySelectorAll('.fa-fields input').forEach(el => { el.disabled = false; });
    drawQueue();
    if (added) {
        pieces.sort((a, b) => (b.year - a.year) || (b.createdAt - a.createdAt));
        // Show the category the new pieces went into.
        if (lastAdded) history.replaceState(null, '', `#${catKey(lastAdded)}`);
        render();
        note.textContent = `${added} added.`;
    }
    if (!queue.some(q => q.state === 'error')) setTimeout(() => { if (!busy) { dialog.close(); } }, 700);
});

load();
