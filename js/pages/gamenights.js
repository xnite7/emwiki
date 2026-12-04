/* Gamenight Prizes page: every item whose "from" mentions a Gamenight, grouped
   by the month it was handed out. Cards and the item window are the shared
   catalog ones (BaseApp). */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

// "Sept." / "sep" / "September" → 8. Returns -1 when it isn't a month.
function monthIndex(text) {
    const key = String(text).trim().replace(/\./g, '').slice(0, 3).toLowerCase();
    return MONTHS.findIndex((m) => m.toLowerCase() === key);
}

/* An item's "from" is lines joined by <br>, e.g.
     "Code (Nov. 2019)<br>Gamenight (Feb., Nov. 2022)<br>x2 Gamenight (Apr. 2026)"
   Only the Gamenight lines count. Inside the brackets the months share the year
   written after the last one. Returns [{ year, month }] — or [{ year: null }]
   for a Gamenight with no readable date ("Gamenight (??)"). */
export function gamenightDates(from) {
    const dates = [];
    for (const line of String(from || '').split(/<br\s*\/?>/i)) {
        if (!/gamenight/i.test(line)) continue;
        const inside = /\(([^)]*)\)/.exec(line)?.[1] ?? '';
        const year = /\b(20\d{2})\b/.exec(inside)?.[1];
        const months = inside.split(',')
            .map((part) => monthIndex(part.replace(/\b20\d{2}\b/, '')))
            .filter((m) => m >= 0);
        if (!year || months.length === 0) {
            dates.push({ year: null, month: null });
            continue;
        }
        for (const month of months) dates.push({ year: Number(year), month });
    }
    return dates;
}

// → [{ key, year, month, items }] newest first, undated last.
export function groupByGamenight(items) {
    const nights = new Map();
    for (const item of items) {
        const seen = new Set();
        for (const { year, month } of gamenightDates(item.from)) {
            const key = year === null ? 'unknown' : `${year}-${String(month).padStart(2, '0')}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (!nights.has(key)) nights.set(key, { key, year, month, items: [] });
            nights.get(key).items.push(item);
        }
    }
    const list = [...nights.values()];
    for (const night of list) night.items.sort((a, b) => a.name.localeCompare(b.name));
    return list.sort((a, b) => {
        if (a.year === null) return 1;
        if (b.year === null) return -1;
        return b.year - a.year || b.month - a.month;
    });
}

if (typeof document !== 'undefined') {
    class Gamenights extends window.BaseApp {
        constructor() {
            super();
            this.init();
        }

        async init() {
            const summary = document.getElementById('gn-summary');
            const list = document.getElementById('gn-list');
            try {
                await this.loadData();
                if (!this.allItems.length) throw new Error('No items came back');
            } catch (error) {
                console.error('Gamenights: failed to load items', error);
                summary.textContent = '';
                list.innerHTML = `<div class="gn-empty">Couldn't load the Gamenight prizes.<br>
                    <button class="btn btn-primary" type="button" id="gn-retry">Try again</button></div>`;
                document.getElementById('gn-retry').addEventListener('click', () => location.reload());
                return;
            }

            // Saved hearts / wishlist stars must be known before cards are built.
            try {
                await this.loadPreferences?.();
            } catch (error) {
                console.warn('Gamenights: preferences unavailable', error);
            }
            const nights = groupByGamenight(this.allItems);
            this.render(nights, summary, list);

            // Prev/Next in the item window walks each prize once, in page order.
            // (createItemElement pushed one entry per card, repeats included.)
            this.modal.maxDisplayed = Infinity;
            this.modal.displayed = [...new Set(nights.flatMap((n) => n.items))];

            await this.modal.handleURLParams();

            // A ?item= link can open the window before the list above exists;
            // point it at that prize's place in the list so Prev/Next work.
            const open = this.modal.currentItem;
            if (open) {
                this.modal.currentIndex = this.modal.displayed.findIndex((i) => i.name === open.name);
                this.modal.updateNavButtons();
                // It may also have opened before saved hearts/wishlist loaded.
                this.modal.updateActionButtons();
            }
        }

        /* On PC the month cards are stacked the way trade cards are: each one
           drops into the shortest column, so a short month never leaves a hole
           beside a long one. Year headings span the full width. */
        stackMonths(list) {
            const wide = window.matchMedia('(min-width: 900px)');
            const apply = () => {
                this._stack?.destroy();
                this._stack = null;
                list.classList.toggle('is-stacked', wide.matches && !!window.Masonry);
                if (!wide.matches || !window.Masonry || !list.querySelector('.gn-night')) return;
                this._stack = new window.Masonry(list, {
                    itemSelector: '.gn-year, .gn-night',
                    columnWidth: '.gn-night',
                    gutter: 18,
                    percentPosition: true,
                    transitionDuration: 0
                });
            };
            apply();
            if (!this._stackWatch) {
                this._stackWatch = true;
                wide.addEventListener('change', apply);
                window.addEventListener('load', () => this._stack?.layout(), { once: true });
            }
        }

        render(nights, summary, list) {
            const dated = nights.filter((n) => n.year !== null);
            const prizes = new Set(nights.flatMap((n) => n.items.map((i) => i.name)));

            if (!nights.length) {
                summary.textContent = '';
                list.innerHTML = '<div class="gn-empty">No Gamenight prizes are listed yet.</div>';
                return;
            }
            summary.textContent = `${prizes.size} prizes across ${dated.length} Gamenight months`;

            const years = [...new Set(dated.map((n) => n.year))];
            document.getElementById('gn-years').replaceChildren(...years.map((year) => {
                const a = document.createElement('a');
                a.href = `#gn-${year}`;
                a.textContent = year;
                return a;
            }));

            const frag = document.createDocumentFragment();
            let currentYear;
            for (const night of nights) {
                if (night.year !== currentYear) {
                    currentYear = night.year;
                    const h2 = document.createElement('h2');
                    h2.className = 'gn-year';
                    h2.id = night.year === null ? 'gn-unknown' : `gn-${night.year}`;
                    h2.textContent = night.year === null ? 'Date unknown' : night.year;
                    frag.appendChild(h2);
                }

                const section = document.createElement('section');
                section.className = 'gn-night';
                const head = document.createElement('div');
                head.className = 'gn-night-head';
                const h3 = document.createElement('h3');
                h3.textContent = night.year === null ? 'Unknown Gamenight' : MONTH_NAMES[night.month];
                const count = document.createElement('span');
                count.textContent = `${night.items.length} ${night.items.length === 1 ? 'prize' : 'prizes'}`;
                head.append(h3, count);

                const grid = document.createElement('div');
                grid.className = 'items-grid';
                for (const item of night.items) grid.appendChild(this.createItemElement(item));

                section.append(head, grid);
                frag.appendChild(section);
            }
            list.replaceChildren(frag);
            this.stackMonths(list);
        }
    }

    const start = () => { window.catalog = new Gamenights(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}
