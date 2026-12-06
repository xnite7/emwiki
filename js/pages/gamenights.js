/* Gamenight prizes: every item whose "from" mentions a Gamenight, grouped by
   the month it was handed out, handed to the past-gamenights list
   (gamenight-live.js) which shows them under that month. Cards and the item
   window are the shared catalog ones (BaseApp). */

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
            try {
                await this.loadData();
                if (!this.allItems.length) throw new Error('No items came back');
            } catch (error) {
                console.error('Gamenights: failed to load items', error);
                return;
            }

            // Saved hearts / wishlist stars must be known before cards are built.
            try {
                await this.loadPreferences?.();
            } catch (error) {
                console.warn('Gamenights: preferences unavailable', error);
            }
            const nights = groupByGamenight(this.allItems);
            // The past-gamenights list (gamenight-live.js) shows each month's
            // prizes under that month's gamenights.
            window.gnPrizes = nights.filter((n) => n.year !== null);
            window.dispatchEvent(new CustomEvent('gn-prizes', { detail: window.gnPrizes }));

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

    }

    const start = () => { window.catalog = new Gamenights(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}
