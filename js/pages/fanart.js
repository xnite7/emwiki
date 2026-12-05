/* Fan Art page: a mosaic per year and event, a full-size viewer, and (for
   admins and mods) an upload panel right on the page.
   API: functions/api/fanart/[[path]].js */

const EVENT_ORDER = ['Christmas', 'Halloween', 'Thanksgiving', 'Summer', 'Easter', "Valentine's", 'Anniversary', 'Art Contest'];
const list = document.getElementById('fa-list');
const status = document.getElementById('fa-status');
const yearsNav = document.getElementById('fa-years');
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

function eventRank(name) {
    const i = EVENT_ORDER.findIndex(e => e.toLowerCase() === name.toLowerCase());
    return i === -1 ? EVENT_ORDER.length : i;
}

function render() {
    list.textContent = '';
    yearsNav.textContent = '';
    order = [];
    if (!pieces.length) {
        status.textContent = canUpload
            ? 'No fan art yet. Use “Add fan art” to put the first pieces up.'
            : 'Fan art is on its way. Check back soon!';
        return;
    }
    const artists = new Set(pieces.map(p => p.artist.toLowerCase())).size;
    status.textContent = `${pieces.length} piece${pieces.length === 1 ? '' : 's'} by ${artists} artist${artists === 1 ? '' : 's'}`;

    const byYear = new Map();
    for (const p of pieces) {
        if (!byYear.has(p.year)) byYear.set(p.year, new Map());
        const events = byYear.get(p.year);
        if (!events.has(p.event)) events.set(p.event, []);
        events.get(p.event).push(p);
    }

    const years = [...byYear.keys()].sort((a, b) => b - a);
    for (const year of years) {
        const a = document.createElement('a');
        a.href = `#y${year}`;
        a.textContent = year;
        yearsNav.appendChild(a);

        const section = document.createElement('section');
        section.className = 'fa-year';
        section.id = `y${year}`;
        section.innerHTML = `<h2>${year}</h2>`;
        const events = [...byYear.get(year).entries()].sort((x, y) => eventRank(x[0]) - eventRank(y[0]) || x[0].localeCompare(y[0]));
        for (const [event, group] of events) {
            const block = document.createElement('div');
            block.className = 'fa-event';
            block.innerHTML = `<h3>${esc(event)} <span>${group.length}</span></h3>`;
            const mosaic = document.createElement('div');
            mosaic.className = 'fa-mosaic';
            for (const p of group) {
                const index = order.push(p) - 1;
                const tile = document.createElement('button');
                tile.type = 'button';
                tile.className = 'fa-tile';
                tile.setAttribute('aria-label', `${p.title || 'Fan art'} by ${p.artist}`);
                const ratio = p.width && p.height ? `aspect-ratio:${p.width}/${p.height}` : '';
                tile.innerHTML = `<img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async" style="${ratio}"><span class="fa-tile-by">${esc(p.artist)}</span>`;
                tile.addEventListener('click', () => openViewer(index));
                mosaic.appendChild(tile);
            }
            block.appendChild(mosaic);
            section.appendChild(block);
        }
        list.appendChild(section);
    }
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
    if (!p || !confirm(`Remove this piece by ${p.artist}? This can't be undone.`)) return;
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
        render();
        note.textContent = `${added} added.`;
    }
    if (!queue.some(q => q.state === 'error')) setTimeout(() => { if (!busy) { dialog.close(); } }, 700);
});

load();
