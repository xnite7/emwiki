/* Item map (PC only): every item in the current list on one big canvas.

   Scroll to zoom (around the cursor), drag to fly, and let go to glide.
   How much you see depends on the zoom:
     far   – items are coloured dots that merge into islands, with big labels
     mid   – just the pictures, packed tight, glowing under the cursor
     close – little cards with name and price; click one to open the real card

   Three layouts, and switching between them flies every item to its new spot:
     Islands – one cluster per category
     Rainbow – everything in colour order, a gradient wall from far away
     Value   – cheapest on the left, priciest on the right

   Typing in the search box dims everything else and flies to the matches
   (Enter steps through them). A minimap sits in the corner; double-click
   zooms in on a spot. Esc closes. */

const CATEGORY_COLORS = {
    gears: [91, 254, 106],
    deaths: [255, 122, 94],
    effects: [255, 177, 53],
    titles: [201, 96, 254],
    pets: [55, 122, 250]
};
const PENDING_COLOR = [70, 70, 78]; // until an item's real colour is known
const CATEGORY_LABELS = { gears: 'Gears', pets: 'Pets', effects: 'Effects', titles: 'Titles', deaths: 'Deaths' };
const CATEGORY_ORDER = ['gears', 'pets', 'effects', 'titles', 'deaths'];

const CELL = 100;            // world units per grid step
const TILE = 88;             // drawn tile size inside a cell
// Zoomed all the way out, items are the coloured squares (see `far` in draw()).
const MIN_SCALE = 13 / 88;
const MAX_SCALE = 1.7;       // one step past real size, for a closer look
const FLY_MS = 1100;         // layout change
const CAM_MS = 650;          // camera moves (fit, search, minimap, double-click)

/* Easter egg: now and then the Babadook hides far out in the dark, off in a
   random direction. An arrow on the screen edge only starts pointing at him
   once you've flown most of the way there. Clicking him spins the page and
   turns all its text into Chinese (refresh to undo). */
const SECRET_SIZE = CELL * 2.2;
const SECRET_CHANCE = 1 / 25;
const SECRET_IMG = '/imgs/Babadook.png';

const LAYOUTS = [
    { id: 'islands', label: 'Islands', key: '1' },
    { id: 'rainbow', label: 'Rainbow', key: '2' },
    { id: 'value', label: 'Value', key: '3' }
];

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rgb = (c, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;

export class ItemMap {
    static supported() {
        return window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1024px)').matches;
    }

    constructor(catalog) {
        this.catalog = catalog;
        this.items = [];          // { item, x, y, fx, fy, tx, ty, delay, color, cat }
        this.layout = 'islands';
        this.labels = [];         // world-space labels for the current layout
        this.axis = [];           // Value layout price markers
        this.bounds = { x: 0, y: 0, w: 1, h: 1 };
        this.cam = { x: 0, y: 0, s: 0.2 };
        this.camAnim = null;
        this.flyStart = 0;
        this.vel = { x: 0, y: 0 };
        this.hover = null;
        this.query = '';
        this.matches = [];
        this.matchIndex = -1;
        this.images = new Map();  // item -> { img, ok }
        this.loading = 0;
        this.loadQueue = [];
        this.dirty = true;
        this.raf = 0;
        this.isOpen = false;
        this.build();
    }

    /* ── DOM ─────────────────────────────────────────────────────────── */

    build() {
        const el = document.createElement('div');
        el.className = 'item-map';
        el.hidden = true;
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-label', 'Item map');
        el.setAttribute('aria-modal', 'true');
        el.tabIndex = -1;
        el.innerHTML = `
            <canvas class="item-map-canvas"></canvas>
            <div class="item-map-bar">
                <div class="item-map-title">Item Map <span class="item-map-count"></span></div>
                <div class="item-map-layouts" role="tablist" aria-label="Layout">
                    ${LAYOUTS.map(l => `<button type="button" role="tab" data-layout="${l.id}">${l.label}</button>`).join('')}
                </div>
                <div class="item-map-search">
                    <input type="text" placeholder="Search the map…" aria-label="Search the map. Enter goes to the next match, Ctrl+Enter opens it." title="Enter: next match · Ctrl+Enter: open it" spellcheck="false">
                    <span class="item-map-hits"></span>
                </div>
                <button type="button" class="item-map-close" aria-label="Close map">✕</button>
            </div>
            <canvas class="item-map-mini" aria-label="Minimap: click or drag to move"></canvas>
            <div class="item-map-hint">Scroll to zoom · Drag to fly · Double-click to zoom in · 1 2 3 switch layouts · Esc to close</div>`;
        document.body.appendChild(el);
        this.el = el;
        this.canvas = el.querySelector('.item-map-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.mini = el.querySelector('.item-map-mini');
        this.mctx = this.mini.getContext('2d');
        this.searchInput = el.querySelector('.item-map-search input');
        this.hitsEl = el.querySelector('.item-map-hits');
        this.countEl = el.querySelector('.item-map-count');
        this.hintEl = el.querySelector('.item-map-hint');

        el.querySelector('.item-map-close').addEventListener('click', () => this.close());
        el.querySelectorAll('[data-layout]').forEach(b => b.addEventListener('click', () => this.setLayout(b.dataset.layout)));
        this.searchInput.addEventListener('input', () => this.search(this.searchInput.value));
        this.searchInput.addEventListener('keydown', (e) => {
            if (e.isComposing || e.keyCode === 229) return; // typing with an IME
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.openMatch(); return; }
            if (e.key === 'Enter') { e.preventDefault(); this.nextMatch(e.shiftKey ? -1 : 1); }
            if (e.key === 'Escape') { e.stopPropagation(); if (this.searchInput.value) { this.searchInput.value = ''; this.search(''); } else this.searchInput.blur(); }
        });

        const c = this.canvas;
        c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        c.addEventListener('pointerdown', (e) => this.onDown(e));
        c.addEventListener('pointermove', (e) => this.onMove(e));
        c.addEventListener('pointerup', (e) => this.onUp(e));
        c.addEventListener('pointercancel', (e) => this.onUp(e));
        c.addEventListener('pointerleave', () => { if (!this.drag) this.setHover(null); });
        c.addEventListener('dblclick', (e) => {
            const p = this.toWorld(e.offsetX, e.offsetY);
            this.flyCamera(p.x, p.y, clamp(this.cam.s * 2.6, MIN_SCALE, MAX_SCALE));
        });

        const m = this.mini;
        const miniGo = (e) => {
            const p = this.miniToWorld(e.offsetX, e.offsetY);
            if (p) { this.camAnim = null; this.zoomTo = null; this.cam.x = p.x; this.cam.y = p.y; this.vel.x = this.vel.y = 0; this.invalidate(); }
        };
        m.addEventListener('pointerdown', (e) => { m.setPointerCapture(e.pointerId); this.miniDrag = true; miniGo(e); });
        m.addEventListener('pointermove', (e) => { if (this.miniDrag) miniGo(e); });
        m.addEventListener('pointerup', () => { this.miniDrag = false; });
        m.addEventListener('pointercancel', () => { this.miniDrag = false; });

        // Capture phase, so the map sees keys before the page does (the page
        // has its own "/" and Esc). While the item card is open the keys are
        // the card's.
        this.onKey = (e) => {
            if (!this.isOpen || this.catalog.modal?.isOpen) return;
            if (e.key === 'Tab') { this.trapTab(e); return; }
            if (e.target === this.searchInput) return;
            let handled = true;
            const l = LAYOUTS.find(x => x.key === e.key);
            if (e.key === 'Escape') this.close();
            else if (l) this.setLayout(l.id);
            else if (e.key === '+' || e.key === '=') this.zoomBy(1.6);
            else if (e.key === '-' || e.key === '_') this.zoomBy(1 / 1.6);
            else if (e.key === '0') this.fit();
            else if (e.key === '/' || (e.key === 'f' && (e.ctrlKey || e.metaKey))) this.searchInput.focus();
            else handled = false;
            if (handled) { e.preventDefault(); e.stopPropagation(); }
        };
        document.addEventListener('keydown', this.onKey, true);
        this.onResize = () => { if (this.isOpen) { this.resize(); this.invalidate(); } };
        window.addEventListener('resize', this.onResize);
    }

    /* ── Open / close ────────────────────────────────────────────────── */

    /* Tab stays inside the map while it's open. */
    trapTab(e) {
        const f = [...this.el.querySelectorAll('button, input')].filter(x => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }

    get calm() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    async open() {
        if (this.isOpen) return;
        this.isOpen = true;
        this.returnFocus = document.activeElement;
        this.el.hidden = false;
        document.documentElement.classList.add('item-map-open');
        requestAnimationFrame(() => this.el.classList.add('show'));
        this.resize();

        // The list the grid shows right now (an empty search stays empty).
        const list = this.catalog.filtered ?? this.catalog.allItems ?? [];
        this.items = list.map(item => {
            const cat = CATEGORY_COLORS[item.category] ? item.category : 'gears';
            return { item, cat, x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, delay: 0, color: item.color || PENDING_COLOR };
        });
        this.loadCategoryIcons();
        this.countEl.textContent = `· ${this.items.length.toLocaleString()} items`;
        this.searchInput.value = '';
        this.query = '';
        this.matches = [];
        this.hitsEl.textContent = '';

        this.applyLayout(this.layout, false);
        this.fit(false);
        this.hideSecret();
        this.invalidate();
        this.el.focus({ preventScroll: true });

        // Real item colours (the same ones the Colour sort uses). Islands are
        // tinted by them and Rainbow depends on them, so lay out again once
        // they're in.
        if (!this.catalog._colorsExtracted && this.catalog.extractAllColors) {
            // Colours fill in as they're read (most come from a ready-made
            // list in one go), rather than all at once at the very end.
            const refresh = () => { for (const n of this.items) n.color = n.item.color || PENDING_COLOR; this.invalidate(); };
            const tick = setInterval(refresh, 300);
            try { await this.catalog.extractAllColors(); } catch (e) { /* keep what we have */ }
            clearInterval(tick);
            if (!this.isOpen) return;
            refresh();
            if (this.layout === 'rainbow') this.applyLayout(this.layout, true);
        }
    }

    /* The same category pictures the catalog's tabs use, for the island labels. */
    loadCategoryIcons() {
        if (this.catIcons) return;
        this.catIcons = {};
        for (const c of this.catalog.categories || []) {
            if (!c.img || c.id === 'all') continue;
            const img = new Image();
            img.onload = () => { this.catIcons[c.id] = this.tint(img, CATEGORY_COLORS[c.id]); this.invalidate(); };
            img.src = c.img;
        }
    }

    /* The icon in the category's own colour (keeps its shape, swaps the colour). */
    tint(img, color) {
        if (!color) return img;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 64;
        c.height = img.naturalHeight || 64;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0, c.width, c.height);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = rgb(color);
        x.fillRect(0, 0, c.width, c.height);
        return c;
    }

    close() {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.zoomTo = null; // a half-finished scroll zoom doesn't carry into the next open
        this.el.classList.remove('show');
        document.documentElement.classList.remove('item-map-open');
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        setTimeout(() => { if (!this.isOpen) this.el.hidden = true; }, 220);
        this.returnFocus?.focus?.({ preventScroll: true });
    }

    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.dpr = dpr;
        this.w = window.innerWidth;
        this.h = window.innerHeight;
        this.canvas.width = Math.round(this.w * dpr);
        this.canvas.height = Math.round(this.h * dpr);
        const mw = 220, mh = 150;
        this.mini.width = mw * dpr;
        this.mini.height = mh * dpr;
        this.mini.style.width = `${mw}px`;
        this.mini.style.height = `${mh}px`;
        this.mw = mw; this.mh = mh;
    }

    /* ── Layouts ─────────────────────────────────────────────────────── */

    setLayout(id) {
        if (!LAYOUTS.some(l => l.id === id)) return;
        this.applyLayout(id, true);
    }

    applyLayout(id, animate) {
        this.layout = id;
        this.el.querySelectorAll('[data-layout]').forEach(b => {
            const on = b.dataset.layout === id;
            b.classList.toggle('active', on);
            b.setAttribute('aria-selected', String(on));
        });
        this.labels = [];
        this.axis = [];
        if (id === 'islands') this.layoutIslands();
        else if (id === 'rainbow') this.layoutRainbow();
        else this.layoutValue();
        this.prevBounds = this.bounds;
        this.computeBounds();
        this.placeSecret();

        const now = performance.now();
        if (animate && !this.calm) {
            // Everything leaves from where it is now; a little stagger by
            // distance to travel makes the move read as a swarm, not a jump.
            for (const n of this.items) {
                n.fx = n.x; n.fy = n.y;
                n.delay = Math.random() * 260;
            }
            this.flyStart = now;
            this.flying = true;
            this.fit(true);
        } else {
            for (const n of this.items) { n.x = n.fx = n.tx; n.y = n.fy = n.ty; }
            this.flying = false;
            if (animate) this.fit(false);
        }
        if (this.query) this.search(this.query, false);
        this.invalidate();
    }

    colorKey(n) {
        if (this.catalog.colorSortKey) return this.catalog.colorSortKey(n.item.color || n.color);
        return [0, 0];
    }

    byColor(a, b) {
        const ka = this.colorKey(a), kb = this.colorKey(b);
        return (ka[0] - kb[0]) || (ka[1] - kb[1]) || a.item.name.localeCompare(b.item.name);
    }

    /* One cluster per category, roughly square, A to Z inside, set out in
       rows with room between them. */
    layoutIslands() {
        const groups = new Map(CATEGORY_ORDER.map(c => [c, []]));
        for (const n of this.items) groups.get(n.cat)?.push(n);
        const sortFn = (a, b) => (a.item.name || '').localeCompare(b.item.name || '', undefined, { sensitivity: 'base', numeric: true });
        const islands = [];
        for (const cat of CATEGORY_ORDER) {
            const list = groups.get(cat);
            if (!list.length) continue;
            list.sort(sortFn);
            const cols = Math.max(1, Math.ceil(Math.sqrt(list.length * 1.25)));
            const rows = Math.ceil(list.length / cols);
            islands.push({ cat, list, cols, rows });
        }
        // Two rows of islands when there are many, so the whole map stays
        // closer to the screen's shape.
        const gap = CELL * 6;
        const totalW = islands.reduce((s, i) => s + i.cols * CELL + gap, -gap);
        const perRow = islands.length > 3 && totalW > 0 ? Math.ceil(islands.length / 2) : islands.length;
        let y = 0;
        for (let r = 0; r * perRow < islands.length; r++) {
            const row = islands.slice(r * perRow, r * perRow + perRow);
            const rowW = row.reduce((s, i) => s + i.cols * CELL + gap, -gap);
            const rowH = Math.max(...row.map(i => i.rows * CELL));
            let x = -rowW / 2;
            for (const isl of row) {
                const ox = x, oy = y + (rowH - isl.rows * CELL) / 2;
                isl.list.forEach((n, i) => {
                    n.tx = ox + (i % isl.cols) * CELL;
                    n.ty = oy + Math.floor(i / isl.cols) * CELL;
                });
                this.labels.push({
                    text: CATEGORY_LABELS[isl.cat],
                    icon: isl.cat,
                    sub: `${isl.list.length.toLocaleString()} items`,
                    x: ox + (isl.cols * CELL) / 2,
                    y: oy - CELL * 0.9,
                    color: CATEGORY_COLORS[isl.cat],
                    box: { x: ox - CELL * 0.6, y: oy - CELL * 0.6, w: isl.cols * CELL + CELL * 1.2 - (CELL - TILE), h: isl.rows * CELL + CELL * 1.2 - (CELL - TILE) }
                });
                x += isl.cols * CELL + gap;
            }
            y += rowH + gap * 1.2;
        }
    }

    /* Everything in colour order. Filled column by column (top to bottom),
       so the hues run left to right across a wide wall. */
    layoutRainbow() {
        const list = [...this.items].sort((a, b) => this.byColor(a, b));
        const rows = Math.max(1, Math.round(Math.sqrt(list.length / 2.2)));
        list.forEach((n, i) => {
            const col = Math.floor(i / rows);
            const row = col % 2 === 0 ? i % rows : rows - 1 - (i % rows); // snake keeps neighbours touching
            n.tx = col * CELL;
            n.ty = row * CELL;
        });
        const cols = Math.ceil(list.length / rows);
        this.labels.push({ text: 'Rainbow', sub: 'every item in colour order', x: (cols * CELL) / 2, y: -CELL * 1.4, color: [255, 255, 255] });
    }

    /* Cheapest on the left, priciest on the right. Columns of equal height
       in price order; a price ruler underneath. Items with no price sit in a
       separate block at the end. */
    layoutValue() {
        const price = (n) => {
            const v = this.catalog.parsePrice ? this.catalog.parsePrice(n.item.price) : parseFloat(n.item.price);
            return Number.isFinite(v) && v < Number.MAX_SAFE_INTEGER ? v : null;
        };
        const priced = [], unpriced = [];
        for (const n of this.items) {
            const p = price(n);
            if (p === null || p <= 0) unpriced.push(n);
            else { n._p = p; priced.push(n); }
        }
        priced.sort((a, b) => (a._p - b._p) || a.item.name.localeCompare(b.item.name));
        unpriced.sort((a, b) => this.byColor(a, b));
        const rows = Math.max(1, Math.round(Math.sqrt(this.items.length / 2.6)));
        priced.forEach((n, i) => {
            n.tx = Math.floor(i / rows) * CELL;
            n.ty = (rows - 1 - (i % rows)) * CELL; // stack from the floor up
        });
        const pricedCols = Math.ceil(priced.length / rows);
        // Ruler: a marker every few columns with that column's price.
        const every = Math.max(1, Math.round(pricedCols / 12));
        for (let col = 0; col < pricedCols; col += every) {
            const n = priced[col * rows];
            if (n) this.axis.push({ x: col * CELL + TILE / 2, text: this.formatPrice(n._p) });
        }
        const last = priced[priced.length - 1];
        if (last && pricedCols > 1) this.axis.push({ x: (pricedCols - 1) * CELL + TILE / 2, text: this.formatPrice(last._p) });
        this.axisY = rows * CELL + CELL * 0.5;
        const ox = pricedCols * CELL + CELL * 5;
        const ucols = Math.max(1, Math.ceil(unpriced.length / rows));
        unpriced.forEach((n, i) => {
            n.tx = ox + Math.floor(i / rows) * CELL;
            n.ty = (i % rows) * CELL;
        });
        if (priced.length) this.labels.push({ text: 'Cheap → Pricey', sub: `${priced.length.toLocaleString()} priced items`, x: (pricedCols * CELL) / 2, y: -CELL * 1.4, color: [255, 214, 92] });
        if (unpriced.length) this.labels.push({ text: 'No price', sub: `${unpriced.length.toLocaleString()} items`, x: ox + (ucols * CELL) / 2, y: -CELL * 1.4, color: [170, 170, 180] });
    }

    formatPrice(v) {
        if (v >= 1e6) return `${+(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}m`;
        if (v >= 1e3) return `${+(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`;
        return `${Math.round(v)}`;
    }

    computeBounds() {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const n of this.items) {
            x0 = Math.min(x0, n.tx); y0 = Math.min(y0, n.ty);
            x1 = Math.max(x1, n.tx + TILE); y1 = Math.max(y1, n.ty + TILE);
        }
        for (const l of this.labels) { y0 = Math.min(y0, l.y - CELL * 1.2); }
        if (this.axis.length) y1 = Math.max(y1, this.axisY + CELL);
        if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }
        this.bounds = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    /* ── Camera ──────────────────────────────────────────────────────── */

    fitScale(b = this.bounds, pad = 120) {
        return clamp(Math.min((this.w - pad * 2) / b.w, (this.h - pad * 2 - 60) / b.h), MIN_SCALE, MAX_SCALE);
    }

    fit(animate = true) {
        const b = this.bounds;
        const s = this.fitScale(b);
        const x = b.x + b.w / 2, y = b.y + b.h / 2 - 30 / s;
        if (animate) this.flyCamera(x, y, s);
        else { this.cam = { x, y, s }; this.camAnim = null; }
    }

    flyCamera(x, y, s) {
        this.vel.x = this.vel.y = 0;
        this.zoomTo = null;
        if (this.calm) { this.cam = { x, y, s }; this.camAnim = null; this.invalidate(); return; }
        this.camAnim = { from: { ...this.cam }, to: { x, y, s }, t0: performance.now() };
        this.invalidate();
    }

    zoomBy(f, sx = this.w / 2, sy = this.h / 2) {
        const before = this.toWorld(sx, sy);
        const s = clamp(this.cam.s * f, MIN_SCALE, MAX_SCALE);
        // Keep the point under the cursor still.
        const x = before.x - (sx - this.w / 2) / s;
        const y = before.y - (sy - this.h / 2) / s;
        this.flyCamera(x, y, s);
    }

    /* Move the zoom part of the way to its target, keeping the point under
       the cursor still. k = 1 jumps straight there. */
    stepZoom(k) {
        const z = this.zoomTo;
        if (!z) return false;
        const before = this.toWorld(z.sx, z.sy);
        const ls = Math.log(this.cam.s), lt = Math.log(z.s);
        const next = Math.abs(lt - ls) < 0.002 ? lt : ls + (lt - ls) * k;
        this.cam.s = Math.exp(next);
        const after = this.toWorld(z.sx, z.sy);
        this.cam.x += before.x - after.x;
        this.cam.y += before.y - after.y;
        if (next === lt) { this.zoomTo = null; return false; }
        return true;
    }

    toWorld(sx, sy) {
        return { x: this.cam.x + (sx - this.w / 2) / this.cam.s, y: this.cam.y + (sy - this.h / 2) / this.cam.s };
    }

    toScreen(wx, wy) {
        return { x: (wx - this.cam.x) * this.cam.s + this.w / 2, y: (wy - this.cam.y) * this.cam.s + this.h / 2 };
    }

    /* ── Input ───────────────────────────────────────────────────────── */

    onWheel(e) {
        e.preventDefault();
        this.camAnim = null;
        this.vel.x = this.vel.y = 0;
        // Scrolling zooms (around the cursor); a sideways two-finger swipe
        // pans left and right.
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            this.cam.x += e.deltaX / this.cam.s;
            this.invalidate();
            return;
        }
        const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        const f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018));
        // Each notch moves a target; the camera glides to it every frame, so
        // zooming feels smooth instead of stepping. Notches in a row add up.
        const from = this.zoomTo ? this.zoomTo.s : this.cam.s;
        this.zoomTo = { s: clamp(from * f, MIN_SCALE, MAX_SCALE), sx: e.offsetX, sy: e.offsetY };
        if (this.calm) this.stepZoom(1);
        this.hintEl.classList.add('gone');
        this.invalidate();
    }

    onDown(e) {
        if (e.button !== 0) return;
        this.canvas.setPointerCapture(e.pointerId);
        this.camAnim = null;
        this.zoomTo = null;
        this.vel.x = this.vel.y = 0;
        this.drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, samples: [] };
        this.canvas.classList.add('grabbing');
    }

    onMove(e) {
        if (this.drag) {
            const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
            this.drag.moved += Math.abs(dx) + Math.abs(dy);
            this.cam.x -= dx / this.cam.s;
            this.cam.y -= dy / this.cam.s;
            const now = performance.now();
            this.drag.samples.push({ dx, dy, t: now });
            this.drag.samples = this.drag.samples.filter(s => now - s.t < 90);
            this.drag.x = e.clientX; this.drag.y = e.clientY;
            if (this.drag.moved > 6) { this.setHover(null); this.hintEl.classList.add('gone'); }
            this.invalidate();
            return;
        }
        const onSecret = this.hitSecret(e.offsetX, e.offsetY);
        this.setHover(onSecret ? null : this.hitTest(e.offsetX, e.offsetY));
        if (onSecret) this.canvas.classList.add('pointing');
    }

    onUp(e) {
        if (!this.drag) return;
        const d = this.drag;
        this.drag = null;
        this.canvas.classList.remove('grabbing');
        if (d.moved <= 6) {
            if (this.hitSecret(e.offsetX, e.offsetY)) { this.clickSecret(); return; }
            const hit = this.hitTest(e.offsetX, e.offsetY);
            if (hit) this.openCard(hit);
            return;
        }
        // Glide on with the speed of the last few moves.
        const s = d.samples;
        if (s.length >= 2 && !this.calm) {
            const span = Math.max(16, s[s.length - 1].t - s[0].t);
            const sx = s.reduce((a, b) => a + b.dx, 0), sy = s.reduce((a, b) => a + b.dy, 0);
            this.vel.x = (-sx / span) * 16 / this.cam.s;
            this.vel.y = (-sy / span) * 16 / this.cam.s;
            this.invalidate();
        }
    }

    hitTest(sx, sy) {
        const p = this.toWorld(sx, sy);
        // Small tiles get a little extra reach so they're easy to hover.
        const slack = this.cam.s * TILE < 12 ? (CELL - TILE) / 2 : 0;
        let best = null;
        for (const n of this.items) {
            if (p.x >= n.x - slack && p.x <= n.x + TILE + slack && p.y >= n.y - slack && p.y <= n.y + TILE + slack) {
                if (this.query && !n.match) continue;
                best = n;
            }
        }
        return best;
    }

    setHover(n) {
        if (n === this.hover) return;
        this.hover = n;
        this.canvas.classList.toggle('pointing', !!n);
        this.invalidate();
    }

    openCard(n) {
        const ordered = this.orderedItems();
        this.catalog.modal?.open(n.item, null, ordered);
    }

    /* Reading order of the current layout (row by row, top to bottom) so
       the card's Prev/Next walk the map the way it looks. */
    orderedItems() {
        const list = this.query ? this.items.filter(n => n.match) : this.items;
        return [...list].sort((a, b) => (a.ty - b.ty) || (a.tx - b.tx)).map(n => n.item);
    }

    /* ── Search ──────────────────────────────────────────────────────── */

    search(q, fly = true) {
        this.query = q.trim().toLowerCase();
        this.matches = [];
        for (const n of this.items) {
            const it = n.item;
            n.match = !!this.query && (
                it.name?.toLowerCase().includes(this.query) ||
                (typeof it.alias === 'string' && it.alias.toLowerCase().includes(this.query))
            );
            if (n.match) this.matches.push(n);
        }
        // Exact and starts-with matches first.
        const q2 = this.query;
        const rank = (n) => (n.item.name.toLowerCase() === q2 ? 0 : n.item.name.toLowerCase().startsWith(q2) ? 1 : 2);
        this.matches.sort((a, b) => rank(a) - rank(b) || a.item.name.localeCompare(b.item.name));
        this.matchIndex = this.matches.length ? 0 : -1;
        this.hitsEl.textContent = !this.query ? '' : this.matches.length ? `${this.matches.length} found` : 'none';
        if (fly && this.matches.length) this.flyToMatches();
        this.invalidate();
    }

    flyToMatches() {
        const m = this.matches;
        if (m.length === 1 || m.length > 60) return this.flyToMatch(0);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const n of m) { x0 = Math.min(x0, n.tx); y0 = Math.min(y0, n.ty); x1 = Math.max(x1, n.tx + TILE); y1 = Math.max(y1, n.ty + TILE); }
        const b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        const s = Math.min(this.fitScale(b, 200), MAX_SCALE);
        this.flyCamera(b.x + b.w / 2, b.y + b.h / 2, s);
    }

    flyToMatch(i) {
        const n = this.matches[i];
        if (!n) return;
        this.matchIndex = i;
        this.hitsEl.textContent = `${i + 1} / ${this.matches.length}`;
        this.flyCamera(n.tx + TILE / 2, n.ty + TILE / 2, clamp(Math.max(this.cam.s, 1.1), MIN_SCALE, MAX_SCALE));
    }

    openMatch() {
        const n = this.matches[this.matchIndex] || this.matches[0];
        if (n) this.openCard(n);
    }

    nextMatch(dir) {
        if (!this.matches.length) return;
        const i = (this.matchIndex + dir + this.matches.length) % this.matches.length;
        this.flyToMatch(i);
    }

    /* ── Images ──────────────────────────────────────────────────────── */

    imageFor(n, wanted) {
        let rec = this.images.get(n.item);
        if (!rec && wanted) {
            rec = { img: null, ok: false, queued: true };
            this.images.set(n.item, rec);
            this.loadQueue.push(n);
            this.pumpLoads();
        }
        return rec?.ok ? rec.img : null;
    }

    pumpLoads() {
        while (this.loading < 16 && this.loadQueue.length) {
            const n = this.loadQueue.pop(); // newest first: what's on screen now
            const rec = this.images.get(n.item);
            const it = n.item;
            const img = new Image();
            img.decoding = 'async';
            let url = null;
            if (it.img) {
                url = (window.Utils?.getOptimizedImage?.(it.img, { width: 192, height: 192, format: 'webp', fit: 'scale-down' })) || it.img;
            } else if (it.svg) {
                // An SVG drawn as a picture can't fetch anything, so its
                // pictures and fonts are packed into it first (see inlineSvg).
                this.loading++;
                this.inlineSvg(it.svg).then((svg) => {
                    const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
                    rec.blob = blobUrl;
                    img.onload = () => {
                        this.loading--;
                        // SVGs (titles) are re-rendered by the browser on every draw,
                        // which made panning over them stutter. Paint each one once to
                        // a small bitmap and draw that instead.
                        rec.img = this.rasterize(img, 360);
                        URL.revokeObjectURL(blobUrl); rec.blob = null;
                        rec.ok = true;
                        this.invalidate();
                        this.pumpLoads();
                    };
                    img.onerror = () => { this.loading--; URL.revokeObjectURL(blobUrl); rec.ok = false; this.pumpLoads(); };
                    img.src = blobUrl;
                });
                continue;
            }
            if (!url) { rec.ok = false; continue; }
            this.loading++;
            img.onload = () => {
                this.loading--;
                rec.img = img;
                rec.ok = true;
                this.invalidate();
                this.pumpLoads();
            };
            img.onerror = () => { this.loading--; rec.ok = false; this.pumpLoads(); };
            img.src = url;
        }
    }

    /* ── Easter egg ──────────────────────────────────────────────────── */

    /* Only there sometimes: about 1 in 25 times the map is opened. */
    hideSecret() {
        this.secret = Math.random() < SECRET_CHANCE ? { angle: Math.random() * Math.PI * 2, state: 'hiding' } : null;
        this.placeSecret();
    }

    /* Well outside the map, in the same direction each time it's re-laid out. */
    placeSecret() {
        const z = this.secret;
        if (!z || z.state === 'gone') return;
        const b = this.bounds;
        const r = Math.max(b.w, b.h) * 1.5 + CELL * 90;
        z.x = b.x + b.w / 2 + Math.cos(z.angle) * r;
        z.y = b.y + b.h / 2 + Math.sin(z.angle) * r;
    }

    secretOnScreen(margin = 0) {
        const z = this.secret;
        if (!z || z.state === 'gone') return false;
        const p = this.toScreen(z.x, z.y), r = (SECRET_SIZE / 2) * this.cam.s;
        return p.x + r > margin && p.x - r < this.w - margin && p.y + r > margin && p.y - r < this.h - margin;
    }

    /* The arrow only shows once you've flown clear of the map. */
    farOut() {
        const b = this.bounds, pad = CELL * 3;
        const v0 = this.toWorld(0, 0), v1 = this.toWorld(this.w, this.h);
        return v1.x < b.x - pad || v0.x > b.x + b.w + pad || v1.y < b.y - pad || v0.y > b.y + b.h + pad;
    }

    hitSecret(sx, sy) {
        const z = this.secret;
        if (!z || z.state !== 'hiding') return false;
        const p = this.toWorld(sx, sy);
        return Math.hypot(p.x - z.x, p.y - z.y) <= SECRET_SIZE / 2;
    }

    /* Every frame. Returns true while the arrow or the Babadook needs animating. */
    updateSecret() {
        const z = this.secret;
        if (!z || z.state === 'gone') return false;
        return this.secretOnScreen() || this.farOut();
    }

    secretImage() {
        if (!this._secretImg) {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => { this._secretImg = this.rasterize(img, 256); this.invalidate(); };
            img.src = SECRET_IMG;
            this._secretImg = 'loading';
        }
        return this._secretImg === 'loading' ? null : this._secretImg;
    }

    async clickSecret() {
        const z = this.secret;
        z.state = 'gone';
        this.close();
        // The page spins and every bit of text turns into Chinese.
        try { await window.Auth?.triggerJumpScare?.(2); } catch (e) { /* nothing to undo */ }
    }

    drawSecret(ctx, now, font) {
        const z = this.secret;
        if (!z || z.state === 'gone') return;
        const s = this.cam.s;
        const p = this.toScreen(z.x, z.y);
        const r = Math.max(10, (SECRET_SIZE / 2) * s);
        // Test against his real size, so if he's off screen the arrow shows instead.
        const g = r * 0.8;
        const onScreen = p.x + g > 0 && p.x - g < this.w && p.y + g > 0 && p.y - g < this.h;

        if (onScreen) {
            // The Babadook, drifting in the dark.
            const img = this.secretImage();
            const bob = Math.sin(now / 400) * r * 0.06;
            ctx.save();
            ctx.globalAlpha = 0.85 + Math.sin(now / 700) * 0.15;
            ctx.globalCompositeOperation = 'screen'; // his black backdrop melts into the dark
            if (img) this.drawContain(ctx, img, p.x - r, p.y - r + bob, r * 2, r * 2);
            ctx.restore();
            return;
        }

        if (!this.farOut()) return;
        // The arrow only shows once he's within a couple of screens.
        const near = Math.hypot(p.x - this.w / 2, p.y - this.h / 2) < Math.max(this.w, this.h) * 2.2;
        if (!near) return;
        // An arrow on the screen edge pointing the way.
        const cx = this.w / 2, cy = this.h / 2;
        const a = Math.atan2(p.y - cy, p.x - cx);
        const m = 46;
        const k = Math.min(Math.abs((cx - m) / Math.cos(a)), Math.abs((cy - m) / Math.sin(a)));
        const ax = cx + Math.cos(a) * k, ay = cy + Math.sin(a) * k;
        const pulse = 1 + Math.sin(now / 220) * 0.12;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(a);
        ctx.scale(pulse, pulse);
        ctx.shadowColor = 'rgb(255 214 77 / .9)';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#ffd84d';
        ctx.beginPath();
        ctx.moveTo(18, 0); ctx.lineTo(-12, -14); ctx.lineTo(-6, 0); ctx.lineTo(-12, 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }


    /* ── SVG titles: pack pictures and fonts inside ─────────────────────
       The browser draws an SVG picture in a sealed box: no outside images,
       no page fonts. So each <image> link becomes a data: URL, and every
       site font the title names gets its @font-face copied in, with the
       font file itself as a data: URL. Both are fetched once and shared. */

    async inlineSvg(svg) {
        try {
            const [withImages, fontCss] = await Promise.all([this.inlineSvgImages(svg), this.fontCssFor(svg)]);
            if (!fontCss) return withImages;
            return withImages.replace(/<svg\b[^>]*>/i, (open) => `${open}<defs><style>${fontCss}</style></defs>`);
        } catch (e) {
            return svg;
        }
    }

    async inlineSvgImages(svg) {
        const re = /(\s(?:xlink:)?href\s*=\s*)(["'])(https?:\/\/[^"']+)\2/gi;
        const urls = [...new Set([...svg.matchAll(re)].map((m) => m[3]))];
        if (!urls.length) return svg;
        const data = new Map();
        await Promise.all(urls.map(async (u) => { const d = await this.dataUrl(u); if (d) data.set(u, d); }));
        return svg.replace(re, (all, attr, q, u) => (data.has(u) ? `${attr}${q}${data.get(u)}${q}` : all));
    }

    dataUrl(url) {
        ItemMap._dataUrls ||= new Map();
        if (!ItemMap._dataUrls.has(url)) {
            ItemMap._dataUrls.set(url, fetch(url, { mode: 'cors' })
                .then((r) => (r.ok ? r.blob() : null))
                .then((b) => b && new Promise((res) => {
                    const fr = new FileReader();
                    fr.onload = () => res(fr.result);
                    fr.onerror = () => res(null);
                    fr.readAsDataURL(b);
                }))
                .catch(() => null));
        }
        return ItemMap._dataUrls.get(url);
    }

    // Every @font-face on the page, by family name (lower case, no quotes).
    fontFaces() {
        if (ItemMap._faces) return ItemMap._faces;
        const faces = new Map();
        const walk = (rules) => {
            for (const r of rules || []) {
                if (r.styleSheet) { try { walk(r.styleSheet.cssRules); } catch (e) { /* other origin */ } }
                else if (r.cssRules && !(r instanceof CSSFontFaceRule)) walk(r.cssRules);
                if (r instanceof CSSFontFaceRule) {
                    const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase();
                    if (!fam) continue;
                    if (!faces.has(fam)) faces.set(fam, []);
                    faces.get(fam).push(r);
                }
            }
        };
        for (const sheet of document.styleSheets) {
            try { walk(sheet.cssRules); } catch (e) { /* other origin */ }
        }
        ItemMap._faces = faces;
        return faces;
    }

    async fontCssFor(svg) {
        const lower = svg.toLowerCase();
        const faces = this.fontFaces();
        const used = [...faces.keys()].filter((fam) => lower.includes(fam));
        if (!used.length) return '';
        ItemMap._faceCss ||= new Map();
        const parts = await Promise.all(used.flatMap((fam) => faces.get(fam)
            // Latin glyphs are all titles need; skip the other language slices.
            .filter((r) => {
                const range = r.style.getPropertyValue('unicode-range');
                return !range || /U\+0000-00FF/i.test(range);
            })
            .map((r) => {
                if (!ItemMap._faceCss.has(r)) {
                    const src = r.style.getPropertyValue('src');
                    const m = src.match(/url\((["']?)([^"')]+)\1\)/);
                    ItemMap._faceCss.set(r, (async () => {
                        if (!m) return '';
                        const abs = new URL(m[2], r.parentStyleSheet?.href || location.href).href;
                        const data = await this.dataUrl(abs);
                        if (!data) return '';
                        const weight = r.style.getPropertyValue('font-weight') || 'normal';
                        const style = r.style.getPropertyValue('font-style') || 'normal';
                        return `@font-face{font-family:'${r.style.getPropertyValue('font-family').replace(/["']/g, '').trim()}';font-weight:${weight};font-style:${style};src:url(${data});}`;
                    })());
                }
                return ItemMap._faceCss.get(r);
            })));
        return parts.join('');
    }

    rasterize(img, max = 192) {
        const iw = img.naturalWidth || 300, ih = img.naturalHeight || 150;
        const k = max / Math.max(iw, ih);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(iw * k));
        c.height = Math.max(1, Math.round(ih * k));
        try { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); } catch (e) { return img; }
        return c;
    }

    /* ── Drawing ─────────────────────────────────────────────────────── */

    invalidate() {
        this.dirty = true;
        if (!this.raf && this.isOpen) this.raf = requestAnimationFrame((t) => this.frame(t));
    }

    frame(now) {
        this.raf = 0;
        if (!this.isOpen) return;
        let moving = false;

        const dt = Math.min(64, now - (this.lastFrame || now));
        this.lastFrame = now;
        if (this.zoomTo && !this.camAnim) {
            if (this.stepZoom(1 - Math.pow(1 - 0.2, dt / 16.7))) moving = true;
        }

        if (this.camAnim) {
            const a = this.camAnim;
            const t = clamp((now - a.t0) / CAM_MS, 0, 1);
            const k = easeInOut(t);
            // Zoom eases in log space so the speed feels even.
            const ls = Math.log(a.from.s) + (Math.log(a.to.s) - Math.log(a.from.s)) * k;
            this.cam.s = Math.exp(ls);
            this.cam.x = a.from.x + (a.to.x - a.from.x) * k;
            this.cam.y = a.from.y + (a.to.y - a.from.y) * k;
            if (t >= 1) this.camAnim = null; else moving = true;
        } else if (Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.02 / this.cam.s) {
            this.cam.x += this.vel.x;
            this.cam.y += this.vel.y;
            this.vel.x *= 0.93;
            this.vel.y *= 0.93;
            moving = true;
        } else {
            this.vel.x = this.vel.y = 0;
        }

        if (this.flying) {
            let done = true;
            for (const n of this.items) {
                const t = clamp((now - this.flyStart - n.delay) / FLY_MS, 0, 1);
                const k = easeInOut(t);
                n.x = n.fx + (n.tx - n.fx) * k;
                n.y = n.fy + (n.ty - n.fy) * k;
                if (t < 1) done = false;
            }
            if (done) this.flying = false; else moving = true;
        }

        if (this.updateSecret()) moving = true;
        this.draw(now);
        this.drawMini();
        this.dirty = false;
        if (moving || this.loading) this.raf = requestAnimationFrame((t) => this.frame(t));
        else this.lastFrame = 0;
    }

    draw(now) {
        const ctx = this.ctx, dpr = this.dpr, s = this.cam.s;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, this.w, this.h);

        const px = TILE * s; // tile size on screen
        const far = px < 14;
        const close = px >= 64;
        const font = this.font ||= (getComputedStyle(document.body).fontFamily || 'sans-serif');

        // Visible world rect, with a tile of margin.
        const v0 = this.toWorld(-TILE * s, -TILE * s), v1 = this.toWorld(this.w, this.h);

        ctx.save();
        ctx.translate(this.w / 2, this.h / 2);
        ctx.scale(s, s);
        ctx.translate(-this.cam.x, -this.cam.y);

        // Island grounds (only once they've landed, or they'd hang in space).
        if (this.layout === 'islands' && !this.flying) {
            for (const l of this.labels) {
                if (!l.box) continue;
                ctx.fillStyle = rgb(l.color, far ? 0.16 : 0.08);
                this.roundRect(ctx, l.box.x, l.box.y, l.box.w, l.box.h, CELL * 0.8);
                ctx.fill();
            }
        }

        const dim = !!this.query;
        const visible = [];
        for (const n of this.items) {
            if (n.x + TILE < v0.x || n.x > v1.x || n.y + TILE < v0.y || n.y > v1.y) continue;
            visible.push(n);
        }

        for (const n of visible) {
            const a = dim && !n.match ? 0.12 : 1;
            ctx.globalAlpha = a;
            if (far) {
                ctx.fillStyle = rgb(n.color);
                ctx.fillRect(n.x, n.y, TILE, TILE);
                continue;
            }
            const img = this.imageFor(n, a === 1 || px > 30);
            if (close) {
                // A little card: category colour, picture, name, price.
                // Titles skip the name: the picture already is the name.
                const isTitle = n.cat === 'titles';
                ctx.save();
                ctx.fillStyle = rgb(CATEGORY_COLORS[n.cat]);
                this.roundRect(ctx, n.x, n.y, TILE, TILE, 12);
                ctx.fill();
                ctx.clip(); // nothing spills past the card's edge
                if (img) {
                    if (isTitle) this.drawContain(ctx, img, n.x + 6, n.y + 8, TILE - 12, TILE - 28);
                    else this.drawContain(ctx, img, n.x + 10, n.y + 20, TILE - 20, TILE - 40);
                } else { ctx.fillStyle = rgb(n.color, 0.6); ctx.fillRect(n.x + 30, n.y + 34, TILE - 60, TILE - 68); }
                ctx.fillStyle = '#fff';
                ctx.strokeStyle = 'rgb(0 0 0 / .55)';
                ctx.lineWidth = 2.4;
                ctx.lineJoin = 'round';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                if (!isTitle) {
                    ctx.font = `800 10px ${font}`;
                    const name = this.fitText(ctx, n.item.name || '', TILE - 8);
                    ctx.strokeText(name, n.x + TILE / 2, n.y + 10);
                    ctx.fillText(name, n.x + TILE / 2, n.y + 10);
                }
                const p = this.priceText(n.item);
                if (p) {
                    ctx.font = `700 9px ${font}`;
                    ctx.fillStyle = 'rgb(0 0 0 / .35)';
                    const w = Math.min(TILE - 12, ctx.measureText(p).width + 12);
                    this.roundRect(ctx, n.x + (TILE - w) / 2, n.y + TILE - 16, w, 12, 6);
                    ctx.fill();
                    ctx.fillStyle = '#fff';
                    ctx.fillText(this.fitText(ctx, p, TILE - 16), n.x + TILE / 2, n.y + TILE - 9.5);
                }
                ctx.restore();
            } else {
                if (img) {
                    if (n.cat === 'titles') this.drawContain(ctx, img, n.x + 4, n.y + 4, TILE - 8, TILE - 8);
                    else this.drawContain(ctx, img, n.x, n.y, TILE, TILE);
                } else {
                    ctx.fillStyle = rgb(n.color, 0.85);
                    this.roundRect(ctx, n.x + 8, n.y + 8, TILE - 16, TILE - 16, 14);
                    ctx.fill();
                }
            }
        }
        ctx.globalAlpha = 1;

        // Hover glow (and search hits get a ring).
        const ring = (n, color, width) => {
            ctx.save();
            ctx.shadowColor = color;
            ctx.shadowBlur = Math.max(18, 10 / s) * s; // blur is in screen pixels already scaled
            ctx.strokeStyle = color;
            ctx.lineWidth = width / s;
            this.roundRect(ctx, n.x - 3 / s, n.y - 3 / s, TILE + 6 / s, TILE + 6 / s, close ? 14 : 10);
            ctx.stroke();
            ctx.restore();
        };
        if (dim && this.matches.length <= 200) {
            for (const n of this.matches) ring(n, 'rgb(255 236 120 / .95)', 2);
        }
        if (this.hover) ring(this.hover, rgb(this.hover.color.map(c => Math.min(255, c + 60))), 3);

        // Value ruler.
        if (this.layout === 'value' && this.axis.length && !this.flying) {
            ctx.strokeStyle = 'rgb(255 255 255 / .35)';
            ctx.lineWidth = 2 / s;
            const ax0 = this.axis[0].x - TILE / 2, ax1 = this.axis[this.axis.length - 1].x + TILE / 2;
            ctx.beginPath();
            ctx.moveTo(ax0, this.axisY); ctx.lineTo(ax1, this.axisY);
            ctx.stroke();
        }
        ctx.restore();

        // Screen-space text: island labels, ruler numbers, hover name.
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        if (!this.flying) {
            for (const l of this.labels) {
                const p = this.toScreen(l.x, l.y);
                const big = clamp(14 + Math.sqrt(s) * 40, 18, 46);
                if (p.x < -400 || p.x > this.w + 400 || p.y < -100 || p.y > this.h + 100) continue;
                ctx.font = `italic 900 ${big}px ${font}`;
                ctx.lineWidth = Math.max(4, big / 6);
                ctx.strokeStyle = 'rgb(0 0 0 / .8)';
                ctx.fillStyle = rgb(l.color);
                // Category picture in front of the name, the pair centred.
                const icon = l.icon && this.catIcons?.[l.icon];
                const is = big * 1.15, gap = big * 0.25;
                const tx = icon ? p.x + (is + gap) / 2 : p.x;
                if (icon) {
                    const tw = ctx.measureText(l.text).width;
                    ctx.save();
                    ctx.shadowColor = 'rgb(0 0 0 / .7)';
                    ctx.shadowBlur = 8;
                    this.drawContain(ctx, icon, tx - tw / 2 - gap - is, p.y - big * 0.92, is, is);
                    ctx.restore();
                }
                ctx.strokeText(l.text, tx, p.y);
                ctx.fillText(l.text, tx, p.y);
                if (l.sub) {
                    ctx.font = `600 ${Math.round(big * 0.38)}px ${font}`;
                    ctx.lineWidth = 3;
                    ctx.fillStyle = 'rgb(255 255 255 / .75)';
                    ctx.strokeText(l.sub, p.x, p.y + big * 0.55);
                    ctx.fillText(l.sub, p.x, p.y + big * 0.55);
                }
            }
            if (this.layout === 'value') {
                ctx.font = `700 12px ${font}`;
                ctx.fillStyle = 'rgb(255 255 255 / .8)';
                ctx.strokeStyle = 'rgb(0 0 0 / .7)';
                ctx.lineWidth = 3;
                let lastX = -Infinity;
                for (const a of this.axis) {
                    const p = this.toScreen(a.x, this.axisY);
                    if (p.x - lastX < 54) continue;
                    lastX = p.x;
                    ctx.fillRect(p.x - 1, p.y - 4, 2, 8);
                    ctx.strokeText(a.text, p.x, p.y + 20);
                    ctx.fillText(a.text, p.x, p.y + 20);
                }
            }
        }

        // Name tag under the cursor when the tiles are too small to read.
        if (this.hover && !close) {
            const n = this.hover;
            const p = this.toScreen(n.x + TILE / 2, n.y);
            const text = n.item.name + (this.priceText(n.item) ? `  ·  ${this.priceText(n.item)}` : '');
            ctx.font = `800 13px ${font}`;
            const w = ctx.measureText(text).width + 22;
            const x = clamp(p.x - w / 2, 8, this.w - w - 8), y = Math.max(70, p.y - 34);
            ctx.fillStyle = 'rgb(16 16 20 / .92)';
            this.roundRect(ctx, x, y, w, 26, 13);
            ctx.fill();
            ctx.fillStyle = rgb(CATEGORY_COLORS[n.cat]);
            ctx.beginPath(); ctx.arc(x + 12, y + 13, 3.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, x + 20, y + 13.5);
        }

        this.drawSecret(ctx, now, font);
    }

    drawMini() {
        const ctx = this.mctx, dpr = this.dpr, W = this.mw, H = this.mh;
        let b = this.bounds;
        // While items fly between layouts, frame both so none leave the box.
        if (this.flying && this.prevBounds) {
            const p = this.prevBounds;
            const x0 = Math.min(b.x, p.x), y0 = Math.min(b.y, p.y);
            b = { x: x0, y: y0, w: Math.max(b.x + b.w, p.x + p.w) - x0, h: Math.max(b.y + b.h, p.y + p.h) - y0 };
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const pad = 8;
        const k = Math.min((W - pad * 2) / b.w, (H - pad * 2) / b.h);
        const ox = pad + ((W - pad * 2) - b.w * k) / 2 - b.x * k;
        const oy = pad + ((H - pad * 2) - b.h * k) / 2 - b.y * k;
        this.miniMap = { k, ox, oy };
        const d = Math.max(1, TILE * k);
        const dim = !!this.query;
        for (const n of this.items) {
            ctx.fillStyle = rgb(n.color, dim && !n.match ? 0.15 : 1);
            ctx.fillRect(ox + n.x * k, oy + n.y * k, d, d);
        }
        if (dim) {
            ctx.fillStyle = '#ffec78';
            for (const n of this.matches) ctx.fillRect(ox + n.x * k - 1, oy + n.y * k - 1, d + 2, d + 2);
        }
        // Viewport box.
        const v0 = this.toWorld(0, 0), v1 = this.toWorld(this.w, this.h);
        ctx.strokeStyle = 'rgb(255 255 255 / .9)';
        ctx.lineWidth = 1.5;
        const rx = ox + v0.x * k, ry = oy + v0.y * k, rw = (v1.x - v0.x) * k, rh = (v1.y - v0.y) * k;
        ctx.fillStyle = 'rgb(255 255 255 / .08)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
    }

    miniToWorld(mx, my) {
        const m = this.miniMap;
        if (!m) return null;
        return { x: (mx - m.ox) / m.k, y: (my - m.oy) / m.k };
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
        else ctx.rect(x, y, w, h);
    }

    drawContain(ctx, img, x, y, w, h) {
        const iw = img.naturalWidth || img.width || w, ih = img.naturalHeight || img.height || h;
        if (!iw || !ih) return;
        const k = Math.min(w / iw, h / ih);
        const dw = iw * k, dh = ih * k;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    fitText(ctx, text, max) {
        if (ctx.measureText(text).width <= max) return text;
        let t = text;
        while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
        return `${t}…`;
    }

    priceText(item) {
        const raw = item?.price;
        if (raw === undefined || raw === null || String(raw).trim() === '' || String(raw).trim() === '0') return '';
        try { return this.catalog.convertPrice ? String(this.catalog.convertPrice(window.Utils?.formatPrice ? window.Utils.formatPrice(raw) : raw)) : String(raw); }
        catch (e) { return String(raw); }
    }
}
