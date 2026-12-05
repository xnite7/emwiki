/* Catalogue minimap (PC only): a slim strip down the left of the screen, like
   the code minimap in VS Code. Every item in the current list is one thin band
   in that item's colour (its real colour once the Colour sort has measured it,
   otherwise its category colour), so the Colour sort shows as a rainbow.

   A lit box marks the part of the list on screen. Click anywhere on the strip
   to jump there, or drag to scrub through the whole list. Items further down
   than the page has loaded are loaded on the way. Hovering shows the item at
   that spot. */

const CATEGORY_COLORS = {
    gears: [91, 254, 106],
    deaths: [255, 122, 94],
    effects: [255, 177, 53],
    titles: [201, 96, 254],
    pets: [55, 122, 250]
};

export class CatalogMinimap {
    constructor(catalog) {
        this.catalog = catalog;
        this.grid = document.getElementById('catalog');
        if (!this.grid) return;
        this.media = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1100px)');

        this.el = document.createElement('div');
        this.el.className = 'catalog-minimap';
        this.el.setAttribute('role', 'scrollbar');
        this.el.setAttribute('aria-label', 'Item map: click or drag to jump through the list');
        this.el.setAttribute('aria-orientation', 'vertical');
        this.el.innerHTML = `
            <canvas class="minimap-canvas"></canvas>
            <div class="minimap-view" aria-hidden="true"></div>
            <div class="minimap-tip" aria-hidden="true"><i></i><span></span></div>`;
        document.body.appendChild(this.el);
        this.canvas = this.el.querySelector('canvas');
        this.view = this.el.querySelector('.minimap-view');
        this.tip = this.el.querySelector('.minimap-tip');

        this.dragging = false;
        this.pendingIndex = null;

        this.el.addEventListener('pointerdown', (e) => this.onDown(e));
        this.el.addEventListener('pointermove', (e) => this.onMove(e));
        this.el.addEventListener('pointerup', (e) => this.onUp(e));
        this.el.addEventListener('pointercancel', (e) => this.onUp(e));
        this.el.addEventListener('pointerleave', () => { if (!this.dragging) this.tip.classList.remove('show'); });

        let queued = false;
        const schedule = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; if (this.layout()) this.drawBands(); this.updateView(); });
        };
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', () => { this.redraw(); schedule(); });
        this.media.addEventListener?.('change', () => this.redraw());
        // New tiles (infinite scroll) change where the view box sits.
        new MutationObserver(schedule).observe(this.grid, { childList: true });
    }

    get items() {
        return this.catalog.filtered || [];
    }

    colorOf(item) {
        return Array.isArray(item.color) && item.color.length === 3
            ? item.color
            : CATEGORY_COLORS[item.category] || [128, 128, 128];
    }

    /* Fit the strip into the free space on the left: it starts below the
       search/sort controls (or at the top once they've scrolled away) and
       stops above the footer, so it never slides behind the page's UI.
       Returns true when its height changed and the bands need redrawing. */
    layout() {
        const margin = 16;
        const gridTop = this.grid.getBoundingClientRect().top;
        const footer = document.querySelector('footer');
        const footerTop = footer ? footer.getBoundingClientRect().top : Infinity;
        const top = Math.max(margin, gridTop);
        const bottom = Math.min(window.innerHeight - margin, footerTop - margin);
        const height = Math.round(bottom - top);
        const fits = height >= 80;
        this.el.classList.toggle('squeezed-out', !fits);
        if (!fits) return false;
        this.el.style.top = `${Math.round(top)}px`;
        this.el.style.height = `${height}px`;
        const changed = Math.abs(height - (this._height || 0)) > 1;
        this._height = height;
        return changed;
    }

    /* Draw one band per item. Call after the list or its colours change. */
    redraw() {
        if (!this.el) return;
        const items = this.items;
        const show = this.media.matches && items.length > 30;
        this.el.classList.toggle('show', show);
        if (!show) return;
        this.layout();
        this.drawBands();
        this.updateView();
    }

    drawBands() {
        const items = this.items;
        if (!items.length) return;
        const rect = this.el.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        this.canvas.width = w;
        this.canvas.height = h;
        const ctx = this.canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        const band = h / items.length;
        for (let i = 0; i < items.length; i++) {
            const [r, g, b] = this.colorOf(items[i]);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            // Overlap a hair so thin bands don't leave seams.
            ctx.fillRect(0, Math.floor(i * band), w, Math.ceil(band) + 1);
        }
    }

    /* Tiles are a regular grid: work out which list positions are on screen. */
    visibleRange() {
        const tiles = this.grid.children;
        if (!tiles.length) return null;
        const first = tiles[0].getBoundingClientRect();
        let cols = 1;
        while (cols < tiles.length && Math.abs(tiles[cols].getBoundingClientRect().top - first.top) < 2) cols++;
        const rowH = tiles.length > cols ? tiles[cols].getBoundingClientRect().top - first.top : first.height;
        if (rowH <= 0) return null;
        const topRow = Math.max(0, Math.floor((0 - first.top) / rowH));
        const rows = Math.ceil(window.innerHeight / rowH);
        return { start: topRow * cols, count: rows * cols, cols, rowH };
    }

    updateView() {
        if (!this.el?.classList.contains('show')) return;
        const n = this.items.length;
        const range = this.visibleRange();
        if (!n || !range) { this.view.style.opacity = '0'; return; }
        const h = this.el.clientHeight;
        const top = Math.min(1, range.start / n) * h;
        const height = Math.max(10, Math.min(1, range.count / n) * h);
        this.view.style.opacity = '';
        this.view.style.transform = `translateY(${Math.min(top, h - height)}px)`;
        this.view.style.height = `${height}px`;
    }

    indexAt(clientY) {
        const rect = this.el.getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
        return Math.min(this.items.length - 1, Math.floor(f * this.items.length));
    }

    showTip(clientY, index) {
        const item = this.items[index];
        if (!item) return;
        const rect = this.el.getBoundingClientRect();
        const [r, g, b] = this.colorOf(item);
        this.tip.querySelector('i').style.background = `rgb(${r},${g},${b})`;
        this.tip.querySelector('span').textContent = item.name;
        this.tip.style.transform = `translateY(${clientY - rect.top}px)`;
        this.tip.classList.add('show');
    }

    onDown(e) {
        if (e.button !== 0) return;
        e.preventDefault();
        this.dragging = true;
        this.el.setPointerCapture?.(e.pointerId);
        this.el.classList.add('dragging');
        const index = this.indexAt(e.clientY);
        this.showTip(e.clientY, index);
        this.jumpTo(index, 'smooth');
    }

    onMove(e) {
        const index = this.indexAt(e.clientY);
        this.showTip(e.clientY, index);
        if (this.dragging) this.jumpTo(index, 'auto');
    }

    onUp(e) {
        if (!this.dragging) return;
        this.dragging = false;
        this.el.releasePointerCapture?.(e.pointerId);
        this.el.classList.remove('dragging');
        if (!this.el.matches(':hover')) this.tip.classList.remove('show');
    }

    /* Load batches until the item at `index` is on the page, then bring it to
       the middle of the screen. While a drag is loading, only the latest
       position counts. */
    async jumpTo(index, behavior) {
        this.pendingIndex = index;
        if (this.busy) return;
        this.busy = true;
        try {
            while (this.pendingIndex !== null) {
                const target = this.pendingIndex;
                this.pendingIndex = null;
                await this.ensureLoaded(target);
                const tile = this.grid.children[target];
                if (!tile) continue;
                const rect = tile.getBoundingClientRect();
                const delta = rect.top - window.innerHeight / 2 + rect.height / 2;
                // Short hops glide; long jumps land at once (a smooth scroll
                // across thousands of pixels just makes you wait).
                const far = Math.abs(delta) > window.innerHeight * 2;
                window.scrollTo({
                    top: window.scrollY + delta,
                    behavior: this.pendingIndex === null && !far ? behavior : 'instant'
                });
            }
        } finally {
            this.busy = false;
        }
        // Landing next to the end of what's loaded may not count as a new
        // scroll for infinite loading, so start the next batch here.
        requestAnimationFrame(() => {
            const c = this.catalog;
            if (!c.loading && c.isSentinelNear?.() && this.grid.children.length < this.items.length) c.loadBatch();
        });
    }

    async ensureLoaded(index) {
        let guard = 120;
        while (this.grid.children.length <= index && guard-- > 0) {
            if (this.grid.children.length >= this.items.length) break;
            // Build everything up to the target at once; if a normal batch is
            // still rendering, wait a frame for it to finish first.
            if (!this.catalog.fillTo(index + 1)) await new Promise(r => requestAnimationFrame(r));
        }
    }
}
