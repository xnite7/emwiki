/* =============================================================================
   bridge.js — the single page entry that replaced js/script.js.

   Wires the split core modules together and exposes the pre-module globals
   that legacy classic scripts (trading.js, forum-v2.js, gallery.js…), inline
   page modules and inline onclick= handlers still resolve at runtime.

   The bridge (and each window.* assignment in it) is deleted once no page
   references that global — tracked per page phase of the frontend revamp.
   ========================================================================== */

/* First-load cover (style.css): lift it once the page has loaded, fonts are
   in and the first data has had a moment to render; never wait past 3.5s. */
(() => {
    const root = document.documentElement;
    if (root.classList.contains('em-ready')) return;
    const loaded = document.readyState === 'complete'
        ? Promise.resolve()
        : new Promise(r => window.addEventListener('load', r, { once: true }));
    const settled = Promise.all([loaded, document.fonts?.ready]).then(() => new Promise(r => setTimeout(r, 300)));
    Promise.race([settled, new Promise(r => setTimeout(r, 3500))]).then(() => {
        root.classList.add('em-ready');
        try { sessionStorage.setItem('emLoaded', '1'); } catch { /* private mode */ }
    });
})();

import './vendor.js';
import './ask.js?v=1'; // window.emAsk: the site's confirm / prompt dialog
import { Layout } from './layout.js?v=17';
import { Utils } from './utils.js';
import { BaseApp } from './base-app.js?v=34';
import { PriceGraph, ItemModal } from '../components/item-modal.js?v=20';
import { Auth } from './auth.js?v=8';
import { CountdownManager } from './countdown.js';
import { Confetti } from './confetti.js';
import { PopoverManager } from './popover-manager.js';
import { api, ApiError } from './api.js';
import { renderItemCard, addItemBadges, tradeItemHTML, itemVisualHTML, fitItemName } from '../components/item-card.js?v=7';
import { openSurface } from '../components/surface.js';
import { Menu } from './menu.js';
import * as ValueTiers from './valueTiers.js';
import './role-icons.js';
import { startSeasonal } from './seasonal.js?v=4';

// Popups hide the page's scrollbar (see the "page behind a popup stays put"
// rule in style.css). On PC that made everything jump sideways by the
// scrollbar's width, so that space is kept while a popup is open.
// The width comes from a hidden probe, not from the page itself, so it is
// right even when a page loads with a card already open (a shared ?item=
// link): measuring the page then saw no scrollbar and kept 0px, and every
// card after that made the page jump. Phones have no scrollbar: 0px.
function measureScrollbar() {
    const root = document.documentElement;
    // Exact when the page has its scrollbar showing right now.
    if (getComputedStyle(root).overflowY !== 'hidden' && root.scrollHeight > window.innerHeight + 1) {
        const w = window.innerWidth - root.clientWidth;
        if (w > 0) { root.style.setProperty('--scrollbar-w', `${w}px`); return; }
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
    document.body.appendChild(probe);
    root.style.setProperty('--scrollbar-w', `${Math.max(0, probe.offsetWidth - probe.clientWidth)}px`);
    probe.remove();
}

// Only keep the space when the page is tall enough to have a scrollbar.
function markPageScrolls() {
    const root = document.documentElement;
    root.toggleAttribute('data-page-scrolls', root.scrollHeight > window.innerHeight + 1);
    measureScrollbar();
}

if (document.body) measureScrollbar();
else document.addEventListener('DOMContentLoaded', measureScrollbar, { once: true });
window.addEventListener('resize', () => { measureScrollbar(); markPageScrolls(); });
document.addEventListener('DOMContentLoaded', () => {
    markPageScrolls();
    if ('ResizeObserver' in window) new ResizeObserver(markPageScrolls).observe(document.body);
}, { once: true });
if (document.readyState !== 'loading') markPageScrolls();

// Globals first, so everything that runs later (inline page modules, classic
// page scripts, DOMContentLoaded handlers, onclick=) can resolve them.
window.Utils = Utils;
window.Layout = Layout;
window.BaseApp = BaseApp;
window.PriceGraph = PriceGraph;
window.ItemModal = ItemModal;
window.CountdownManager = CountdownManager;
window.api = api;
window.ApiError = ApiError;
window.ItemCard = { renderItemCard, addItemBadges, tradeItemHTML, itemVisualHTML, fitItemName };
window.openSurface = openSurface;
window.Menu = Menu;
// Value-tier system (single source of truth for tier labels/tooltips/legend).
window.ValueTiers = ValueTiers;

/* Page-agnostic global preferences (theme, price visibility, tax mode).
   These live in the shared profile-dropdown (rendered by Auth) whose buttons
   call `catalog.*`. On BaseApp pages `catalog` is that app; on pages without
   one (e.g. Trading) this object is installed as the `catalog` fallback so the
   same controls work everywhere, and it applies saved prefs on every page. */
const TAX_LABELS = { nt: 'Flat', gp: 'Gamepass', wt: 'Shop Stand' };
const appSettings = {
    applyOnLoad() {
        const theme = localStorage.getItem('theme') || 'dark';
        document.body.classList.toggle('light-theme', theme === 'light');
        document.body.classList.toggle('dark-theme', theme !== 'light');
        document.body.classList.toggle('hide-prices', !Utils.loadFromStorage('showPrices', true));
        this.reflectUI();
    },
    toggleTheme() {
        const isLight = document.body.classList.toggle('light-theme');
        document.body.classList.toggle('dark-theme', !isLight);
        localStorage.setItem('theme', isLight ? 'light' : 'dark');
    },
    togglePrice() {
        const showPrices = !Utils.loadFromStorage('showPrices', true);
        Utils.saveToStorage('showPrices', showPrices);
        document.body.classList.toggle('hide-prices', !showPrices);
        document.querySelector('.price-toggle')?.classList.toggle('active', !showPrices);
    },
    async selectTax(mode) {
        if (window.Auth?.user) await Utils.saveToAccount('taxMode', mode);
        else Utils.saveToStorage('taxMode', mode);
        document.querySelectorAll('.tax-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.tax === mode));
        const label = document.getElementById('tax-label');
        if (label) label.textContent = TAX_LABELS[mode] || TAX_LABELS.nt;
        // Let a live page react (e.g. a value calculator) if it wants to.
        window.tradingHub?.onTaxChanged?.(mode);
    },
    openStats() {
        // "My Lists" is the catalog favorites/wishlist view — only meaningful there.
        Utils.showToast?.('My Lists', 'Open your favorites & wishlist from the Catalog page.', 'info');
    },
    // Sync the dropdown toggle/tax buttons to the stored prefs (call after the
    // dropdown renders — its markup defaults to Flat/prices-on).
    reflectUI() {
        document.querySelector('.price-toggle')?.classList.toggle('active', !Utils.loadFromStorage('showPrices', true));
        const mode = Utils.loadFromStorage('taxMode', 'nt');
        document.querySelectorAll('.tax-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.tax === mode));
    }
};
window.appSettings = appSettings;

function initScript() {
    // Render header/footer first so Auth can find <header>
    Layout.init();
    // Snow + Christmas lights in December, hearts for Valentine's — every page.
    startSeasonal();

    // Apply saved theme / price prefs on every page (BaseApp pages also do this;
    // it's idempotent). Fixes prefs not persisting on non-BaseApp pages.
    appSettings.applyOnLoad();
    // Hero titles: copy the text for the clean-outline gradient layer (style.css)
    document.querySelectorAll('.hero-epic').forEach(el => {
        if (!el.children.length) el.dataset.text = el.textContent;
    });
    // Seasonal logo (Christmas face/colours etc.) on every page, not just BaseApp ones
    try { BaseApp.prototype.loadTheme.call(null); } catch { /* logo stays default */ }
    // Fallback so the shared settings menu (catalog.*) works on pages that don't
    // have a BaseApp `catalog` (Trading). BaseApp pages overwrite this on load.
    if (!window.catalog) window.catalog = appSettings;

    // Ensure toast container exists for Utils.showToast (used by forum, auth, etc.)
    if (!document.getElementById('toast-container')) {
        document.body.insertAdjacentHTML('beforeend', '<div class="toast-container" id="toast-container" popover="manual"></div>');
    }

    window.popoverManager = new PopoverManager();
    window.confetti = new Confetti();
    const auth = new Auth();
    window.auth = auth;
    // Donator name colours, site-wide: any element with data-uid="<userId>",
    // and the name inside a link to that user's profile, gets their colour.
    window.emNameColors = (() => {
        let map = null;
        const KEY = 'emNameColors';
        const NAME_SEL = '.post-author-name, .thread-author-name, .comment-author-name, .detail-trader-name, .pl-name-text, .profile-pill-name';
        const apply = () => {
            let css = '';
            for (const [id, c] of Object.entries(map || {})) {
                if (!/^\d+$/.test(id) || !/^#[0-9a-f]{6}$/i.test(c)) continue;
                const link = `a[href$="/profile/${id}"]`;
                css += `[data-uid="${id}"], ${NAME_SEL.split(', ').map((n) => `${link} ${n}`).join(', ')}, a.gslide-user[href$="/profile/${id}"] { color: ${c} !important; -webkit-text-fill-color: ${c} !important; }\n`;
            }
            let tag = document.getElementById('em-name-colors');
            if (!tag) { tag = document.createElement('style'); tag.id = 'em-name-colors'; document.head.appendChild(tag); }
            tag.textContent = css;
        };
        const load = async (fresh = false) => {
            if (!fresh) {
                try {
                    const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
                    if (c && Date.now() - c.t < 5 * 60 * 1000) { map = c.m; apply(); return map; }
                } catch {}
            }
            try {
                const r = await fetch('/api/name-colors', fresh ? { cache: 'no-store' } : undefined);
                map = (await r.json()).colors || {};
                try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), m: map })); } catch {}
                apply();
            } catch {}
            return map || {};
        };
        const setLocal = (id, c) => {
            map = { ...(map || {}) };
            if (c) map[id] = c; else delete map[id];
            try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), m: map })); } catch {}
            apply();
        };
        load();
        return { load, setLocal };
    })();

    // The site owner (xnite) sees when players were last online; nobody else does.
    auth.addEventListener('sessionReady', () => {
        document.documentElement.classList.toggle('is-site-owner', String(auth.user?.userId || '').replace(/\.0+$/, '') === '4399446295');
    });
    // Legacy alias: window.Auth is the *instance* (Utils.saveToAccount and
    // page scripts call window.Auth.waitForSession()).
    window.Auth = auth;

    // Footer "Admin Portal" link: shown to staff only, once the session is known.
    Promise.resolve(auth.waitForSession?.())
        .then(() => Layout.revealStaffLinks(auth.user))
        .catch(() => {});

    // Initialize caches on load
    Utils.initRobloxCache();
    Utils.initBadgeCache();
    Utils.initGroupCache();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initScript);
} else {
    initScript();
}

/* Roblox pictures blocked on this network (school/office Wi-Fi)? Load them
   through our own domain instead. Image errors don't bubble, so listen in capture. */
document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || img.dataset.px) return;
    try {
        if (/\.rbxcdn\.com$/i.test(new URL(img.src).hostname)) {
            img.dataset.px = '1';
            img.src = '/api/avatar?u=' + encodeURIComponent(img.src);
        }
    } catch { /* not a Roblox picture */ }
}, true);
