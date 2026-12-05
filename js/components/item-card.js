/* =============================================================================
   item-card.js — THE item renderers.

   renderItemCard(item, ctx)  → catalog card element (grid cards on catalog,
                                home rows, profile wishlist, stats dashboard).
                                DOM-built, template-cloned buttons, no per-card
                                listeners (document-level delegation in BaseApp).
   addItemBadges(el, item)    → the badge strip (premium/removed/staff/…).
   tradeItemHTML(item)        → the compact line-item used inside trade/offer
                                cards (string, composed into template literals
                                by trading.js).
   ========================================================================== */

import { Utils } from '../core/utils.js';
import { UNSTABLE_TOOLTIP } from '../core/valueTiers.js';

// Wishlist ⭐ and heart ❤ button SVGs, parsed once and cloned per card
// (cloneNode) instead of re-parsing the same markup ~100×/batch.
const _wishlistBtnTemplate = (() => {
    const t = document.createElement('template');
    t.innerHTML = '<svg class="wishlist-button" stroke="#000" stroke-width="3" viewBox="-1 0 39 37" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="wishlistact" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="yellow"/><stop offset="50%" stop-color="gold"/><stop offset="100%" stop-color="orange"/></linearGradient></defs><path d="M19.5 2.5c.466.226.843.596 1.073 1.054l3.977 7.898 8.874 1.276c1.294.186 2.19 1.368 2 2.64a2.3 2.3 0 0 1-.688 1.327l-6.416 6.157 1.507 8.687c.22 1.267-.647 2.47-1.936 2.685a2.4 2.4 0 0 1-1.499-.233l-7.942-4.093-7.942 4.093c-1.159.597-2.59.159-3.198-.98a2.3 2.3 0 0 1-.238-1.472l1.508-8.687-6.416-6.157a2.3 2.3 0 0 1-.04-3.29 2.4 2.4 0 0 1 1.352-.677l8.874-1.276 3.977-7.898c.58-1.152 2-1.624 3.173-1.054"/></svg>';
    return t.content.firstElementChild;
})();

const _heartBtnTemplate = (() => {
    const t = document.createElement('template');
    t.innerHTML = '<svg class="heart-button" stroke="#000" paint-order="stroke" stroke-width="3" viewBox="-1 0.5 18 16" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="favred" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="red"/><stop offset="100%" stop-color="maroon"/></linearGradient></defs><path d="M12 2S9 2 8 5C7 2 4 2 4 2 1.8 2 0 3.8 0 6c0 4.1 8 9 8 9s8-5 8-9c0-2.2-1.8-4-4-4"/></svg>';
    return t.content.firstElementChild;
})();

const CATEGORY_IDS = {
    gears: 'gear',
    deaths: 'death',
    pets: 'pet',
    effects: 'effect',
    titles: 'title'
};

// Category → background class for trade/offer thumbnails, so trade items carry
// the same colour coding as catalog cards. Accepts both the plural catalog
// category ("gears") and the singular id ("gear").
const CATEGORY_BG_CLASS = {
    gears: 'cat-gear', gear: 'cat-gear',
    deaths: 'cat-death', death: 'cat-death',
    pets: 'cat-pet', pet: 'cat-pet',
    effects: 'cat-effect', effect: 'cat-effect',
    titles: 'cat-title', title: 'cat-title'
};

function categoryBgClass(category) {
    if (!category) return '';
    return CATEGORY_BG_CLASS[String(category).toLowerCase()] || '';
}

// Card names sit above an absolutely-centered image, so a long name that wraps
// to three-plus lines ends up covering the picture. Shrink the font of longer
// names so they stay within the top strip instead of overlapping the artwork.
// Short names (up to NAME_FIT_THRESHOLD chars) render at their normal size.
const NAME_FIT_THRESHOLD = 14;
const NAME_FIT_BASE_PX = 12.5;
const NAME_FIT_MIN_PX = 8.5;

export function fitItemName(nameEl, name, baseSize = NAME_FIT_BASE_PX) {
    if (!nameEl) return;
    const len = (name || '').length;
    if (len <= NAME_FIT_THRESHOLD) return;
    const size = Math.max(NAME_FIT_MIN_PX, baseSize * NAME_FIT_THRESHOLD / len);
    nameEl.style.fontSize = `${Math.round(size * 10) / 10}px`;
    // The same shrink as a ratio, for grids whose stylesheet sets the name size.
    nameEl.style.setProperty('--name-fit', String(Math.round(NAME_FIT_THRESHOLD / len * 1000) / 1000));
}

/**
 * Build a catalog item card.
 * @param {object} item
 * @param {object} ctx
 * @param {string[]} [ctx.wishlist]        names on the wishlist
 * @param {string[]} [ctx.favorites]       names favorited
 * @param {(price:string)=>string} [ctx.convertPrice]  tax/display conversion
 * @param {string}  [ctx.category]         item category (defaults item.category)
 */
export function renderItemCard(item, ctx = {}) {
    const { wishlist = [], favorites = [], convertPrice = (p) => p, priceTooltip = () => null } = ctx;

    const div = document.createElement('div');
    div.className = 'item';

    const category = ctx.category ?? item.category;
    if (category) {
        div.id = CATEGORY_IDS[category] || '';
    }

    // Name
    const name = document.createElement('small');
    name.className = 'item-name';
    name.textContent = item.name;
    fitItemName(name, item.name);
    div.appendChild(name);

    // Image/SVG — native lazy-loaded <img> with fixed dimensions: avoids the
    // per-item canvas paint and post-load reflow; fetches near the viewport.
    if (item.img) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.className = 'itemimg';
        img.alt = item.name || '';
        img.src = Utils.getOptimizedImage(item.img, { width: 70, height: 70, format: 'webp', fit: 'scale-down' }) || item.img;
        Utils.protectImage(img);
        // Shimmer on the tile until the picture arrives, then fade it in.
        if (!img.complete) {
            div.classList.add('img-loading');
            const shown = () => div.classList.remove('img-loading');
            img.addEventListener('load', shown, { once: true });
            img.addEventListener('error', shown, { once: true });
        }
        div.appendChild(img);
    } else if (item.svg) {
        div.insertAdjacentHTML('beforeend', item.svg);
    }

    // Price
    const price = document.createElement('div');
    price.className = 'item-price';
    price.textContent = convertPrice(Utils.formatPrice(item.price));

    if (item.unstable) {
        price.classList.add('unstable');
        price.title = UNSTABLE_TOOLTIP;
        const mark = document.createElement('span');
        mark.className = 'unstable-mark';
        mark.textContent = '!';
        price.appendChild(mark);
    } else {
        // "+" / Owner's Choice explanation. Native title covers desktop
        // hover and mobile long-press; the dotted underline hints it's tappable
        // (tapping the card opens the modal, which has a tap-to-reveal tooltip).
        const tip = priceTooltip(item.price);
        if (tip) {
            price.title = tip;
            price.classList.add('has-tier-tooltip');
        }
    }

    div.appendChild(price);

    if (item.price == '0') {
        price.style.opacity = '0';
        price.style.height = '16px';
    }

    addItemBadges(div, item);

    // Wishlist + heart buttons: clone the shared templates (cheap).
    const wishlistBtn = _wishlistBtnTemplate.cloneNode(true);
    if (wishlist.includes(item.name)) wishlistBtn.classList.add('active');
    wishlistBtn.title = 'Add to Wishlist';
    div.appendChild(wishlistBtn);

    const heart = _heartBtnTemplate.cloneNode(true);
    if (favorites.includes(item.name)) heart.classList.add('red');
    heart.title = 'Add to Favorites';
    div.appendChild(heart);

    // No per-card listeners: stash the item; document-level delegation
    // (BaseApp.setupItemDelegation) handles clicks, ⭐/❤ and long-press.
    div._item = item;

    return div;
}

/* Staff / Unreleased: the item says it's unreleased, or it's a staff-only
   item that lists a staff member (Developer, Head Moderator titles).
   "Given by @TypicalType" only says who handed it out (Mini Typical at
   gamenights), so that phrase doesn't count. */
export function isStaffItem(item) {
    const from = (item?.from || '').toLowerCase();
    if (from.includes('unreleased')) return true;
    const rest = from.replace(/given(?: out)? by @\w+/g, '');
    return rest.includes('@zarabelle') || rest.includes('@typicaltype');
}

export function addItemBadges(element, item) {
    if (item.premium) {
        const badge = document.createElement('img');
        badge.className = 'badge plus';
        badge.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='white' width='32' height='32'%3E%3Cpath d='M13.855 2.56a4.382 4.382 0 014.29 0l8.71 4.908A4.17 4.17 0 0129 11.093v9.814a4.169 4.169 0 01-2.145 3.625l-8.71 4.907-.252.131a4.385 4.385 0 01-3.786 0l-.252-.13-2.837-1.6A2.001 2.001 0 0110 26.099V12a2 2 0 012-2h8a2 2 0 012 2v7a2 2 0 01-2 2h-4a1 1 0 010-2h4v-7h-8v14.098l2.837 1.598a2.382 2.382 0 002.326 0l8.711-4.908A2.168 2.168 0 0027 20.907v-9.814c0-.756-.414-1.48-1.126-1.882l-8.71-4.908a2.383 2.383 0 00-2.327 0L6.126 9.21A2.169 2.169 0 005 11.093v9.814c0 .757.414 1.48 1.126 1.882l.364.205a1.001 1.001 0 01-.981 1.743l-.364-.205A4.169 4.169 0 013 20.907v-9.814a4.16 4.16 0 011.901-3.478l.244-.147 8.71-4.907z'/%3E%3C/svg%3E";
        badge.title = 'Roblox Plus';
        element.appendChild(badge);
    }

    if (item.removed) {
        const badge = document.createElement('div');
        badge.className = 'badge removed';
        badge.innerText = 'Removed';
        element.appendChild(badge);
    }

    if (item.typicalgroup) {
        const badge = document.createElement('img');
        badge.className = 'badge typicalgroup';
        badge.src = '/imgs/tggroup.png';
        badge.title = 'Typical Games Roblox Group';
        element.appendChild(badge);
    }

    if (isStaffItem(item)) {
        const badge = document.createElement('div');
        badge.className = 'badge staff';
        badge.title = 'Staff/Unreleased';
        badge.innerHTML = '<svg viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg"><path stroke="#000" stroke-width="1.5" fill="#3a3a3c" d="M31.25 7.4a44 44 0 0 1-6.62-2.35 45 45 0 0 1-6.08-3.21L18 1.5l-.54.35a45 45 0 0 1-6.08 3.21A44 44 0 0 1 4.75 7.4L4 7.59v8.34c0 13.39 13.53 18.4 13.66 18.45l.34.12.34-.12c.14 0 13.66-5.05 13.66-18.45V7.59Z"/></svg>';
        element.appendChild(badge);
    }

    if (!item.tradable) {
        const badge = document.createElement('img');
        badge.className = 'badge untradable';
        badge.title = 'Untradable';
        badge.src = 'data:image/svg+xml,%3Csvg%20viewBox%3D%22-1%200%2077%2077%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20fill%3D%22%23fff%22%20d%3D%22M14%2022v11h26v4l27-10-27-9v4zm47%2032V43H35v-4L8%2049l27%209v-4z%22%2F%3E%3Cpath%20fill%3D%22red%22%20d%3D%22M37.5%208.5c6.7%200%2012.85%202.25%2017.85%206L13.6%2056.25c-3.75-5-6-11.15-6-17.85C7.6%2021.95%2021%208.55%2037.5%208.5m0%2059.75c-6.7%200-12.85-2.25-17.85-6L61.4%2020.5c3.75%205%206%2011.15%206%2017.85C67.4%2054.8%2054%2068.2%2037.55%2068.2m38.4-29.85c0-21.2-17.2-38.4-38.4-38.4s-38.4%2017.2-38.4%2038.4%2017.2%2038.4%2038.4%2038.4%2038.4-17.2%2038.4-38.4%22%2F%3E%3C%2Fsvg%3E';
        element.appendChild(badge);
    }

    if (item.new) {
        const badge = document.createElement('img');
        badge.src = '/imgs/new.png';
        badge.alt = 'New';
        badge.className = 'badge new';
        element.appendChild(badge);
    }

    if (item.retired) {
        const badge = document.createElement('small');
        badge.className = 'badge retired';
        badge.textContent = 'RETIRED';
        element.appendChild(badge);
    }
}

/**
 * Visual for a trade/offer item: its image when it has one, otherwise the
 * catalog SVG (titles are pure SVG text — without this they'd all show the
 * placeholder), and the placeholder only as a last resort.
 * Returns an HTML string; `className` mirrors whatever the <img> in that
 * context would carry so existing sizing rules apply.
 */
export function itemVisualHTML(imgSrc, svg, name, className = '') {
    const esc = Utils.escapeHtml;
    // Lazy + async-decoded: a browse page is ~24 trades with a row of thumbnails
    // each, so eager loading meant a couple hundred requests and as many
    // main-thread decodes up front. The thumbnail box is a fixed size in CSS, so
    // deferring the load can't shift layout (or confuse Masonry's measurements).
    const loadAttrs = 'loading="lazy" decoding="async"';
    if (imgSrc) {
        return `<img class="${className}" src="${imgSrc}" alt="${esc(name)}" ${loadAttrs} onerror="this.src='./imgs/placeholder.png'">`;
    }
    if (svg) {
        return `<span class="${className} item-svg-thumb" role="img" aria-label="${esc(name)}">${svg}</span>`;
    }
    return `<img class="${className}" src="./imgs/placeholder.png" alt="${esc(name)}" ${loadAttrs}>`;
}

/**
 * Compact line-item markup for trade/offer cards (returns an HTML string —
 * trading.js composes cards from template literals). Handles the three trade
 * item shapes: catalog item, Robux amount, other-game item.
 * variant 'card' (default) → .trade-item in card lists;
 * variant 'detail'         → .detail-item in the trade detail modal.
 * opts.svg — catalog SVG markup for imageless items (titles).
 */
export function tradeItemHTML(item, { variant = 'card', svg = null, category = null, price = null } = {}) {
    const esc = Utils.escapeHtml;
    const qty = item.qty && item.qty > 1 ? `<span class="item-qty-badge">×${item.qty}</span>` : '';

    if (item.type === 'robux') {
        return `<div class="trade-item-robux">${item.amount}${qty}</div>`;
    }
    if (item.type === 'other-game') {
        return `<div class="trade-item-other">${esc(item.game_name)}: ${esc(item.item_name)}${qty}</div>`;
    }
    const catClass = categoryBgClass(category ?? item.category);
    if (variant === 'detail') {
        return `
            <div class="detail-item">
                ${itemVisualHTML(item.item_image, svg, item.item_name, catClass)}
                <span>${esc(item.item_name)}${qty}</span>
            </div>
        `;
    }
    const imgClass = catClass ? `trade-item-img ${catClass}` : 'trade-item-img';
    // Quantity sits in a corner badge on the thumbnail (always visible) rather
    // than inside the hover-only name, so ×N reads at a glance without hovering.
    const qtyCorner = item.qty && item.qty > 1 ? `<span class="trade-item-qty">×${item.qty}</span>` : '';
    // The item's name and value ride on data attributes and surface through a
    // single cursor-following tooltip (TradingHub.setupItemTooltip) instead of an
    // inline label, so hovering any thumbnail names it at the pointer with its
    // price underneath. The tooltip is pointer-only and stays off on touch/mobile.
    const priceAttr = price ? ` data-item-price="${esc(price)}"` : '';
    return `
        <div class="trade-item" data-item-name="${esc(item.item_name)}"${priceAttr}>
            ${itemVisualHTML(item.item_image, svg, item.item_name, imgClass)}
            ${qtyCorner}
        </div>
    `;
}
