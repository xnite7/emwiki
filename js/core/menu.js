/* =============================================================================
   menu.js — one positioning helper for every floating menu on the site.

   Why this exists: the menus used to be positioned three different ways
   (CSS anchor() with no anchor, `position: fixed; top: 50%`, hard-coded
   pixel offsets), so they opened in the top-left corner or over the header.
   Everything now goes through here:

     Menu.track(panel, trigger, opts)   in-flow panels (catalog sort/filters)
     Menu.anchorPopover(popover, btn)   top-layer [popover] menus (account)

   Both keep the panel glued to its trigger on scroll/resize and clamp it to
   the viewport (above the mobile dock).
   ========================================================================== */

const EDGE = 8; // minimum gap to the viewport edge
const SHEET_MAX_WIDTH = 560; // at or below this, panels open as bottom sheets

const tracked = new Map(); // panel -> { trigger, opts }
let frame = 0;

function viewport() {
    const vw = document.documentElement.clientWidth;
    let vh = window.innerHeight;
    // Don't slide menus underneath the mobile dock.
    const dock = document.querySelector('.dock');
    if (dock && getComputedStyle(dock).display !== 'none') {
        vh = Math.min(vh, dock.getBoundingClientRect().top);
    }
    return { vw, vh };
}

function isShown(el) {
    return el.isConnected && el.getClientRects().length > 0;
}

/** Position `panel` next to `trigger`. align: 'start' | 'end' | 'center'. */
function place(panel, trigger, opts = {}) {
    const { align = 'start', gap = 8 } = opts;
    const { vw, vh } = viewport();
    const s = panel.style;

    s.position = 'fixed';
    s.inset = 'auto';
    s.margin = '0';

    // Phones: there's no good place to hang a panel off a button in the middle
    // of the screen, so it becomes a bottom sheet sitting just above the dock.
    const sheet = opts.sheet !== false && vw <= SHEET_MAX_WIDTH;
    panel.classList.toggle('is-sheet', sheet);
    if (sheet) {
        s.left = `${EDGE}px`;
        s.right = `${EDGE}px`;
        s.bottom = `${Math.round(window.innerHeight - vh + EDGE)}px`;
        s.width = 'auto';
        s.maxWidth = 'none';
        s.maxHeight = `${Math.floor(Math.min(vh * 0.7, vh - EDGE * 2))}px`;
        return;
    }
    s.width = '';
    s.maxWidth = `${vw - EDGE * 2}px`;
    // Measuring needs the height cap lifted for a moment, which would snap a
    // scrolled panel back to the top — remember where it was.
    const scrolled = panel.scrollTop;
    s.maxHeight = 'none';

    // offsetWidth/Height ignore transforms, so an open animation can't skew this.
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const t = trigger.getBoundingClientRect();

    let left = align === 'end' ? t.right - w
        : align === 'center' ? t.left + t.width / 2 - w / 2
        : t.left;
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));

    const below = vh - t.bottom - gap - EDGE;
    const above = t.top - gap - EDGE;
    let top, maxH;
    // Open downwards whenever there's a usable amount of room (the panel
    // scrolls); only flip above the trigger when below is genuinely cramped.
    if (h <= below || below >= Math.min(h, 300) || below >= above) {
        top = t.bottom + gap;
        maxH = below;
    } else {
        maxH = above;
        top = t.top - gap - Math.min(h, above);
    }
    // Tiny viewport (or trigger near an edge): just use the whole screen.
    if (maxH < 200) {
        maxH = vh - EDGE * 2;
        top = Math.max(EDGE, Math.min(top, vh - EDGE - Math.min(h, maxH)));
    }

    s.left = `${Math.round(left)}px`;
    s.top = `${Math.round(top)}px`;
    s.maxHeight = `${Math.max(120, Math.floor(maxH))}px`;
    if (scrolled) panel.scrollTop = scrolled;
}

function refresh() {
    frame = 0;
    for (const [panel, { trigger, opts }] of tracked) {
        if (!isShown(panel) || !trigger.isConnected) {
            tracked.delete(panel);
            continue;
        }
        place(panel, trigger, opts);
    }
    for (const fn of popovers) fn();
}

function schedule(e) {
    // Scrolling INSIDE a menu must not re-place it: the page hasn't moved, and
    // re-placing reset the panel's scroll position (long menus like Chests and
    // Made by could not be scrolled at all).
    const t = e?.target;
    if (e?.type === 'scroll' && t instanceof Element && t.closest('.dropdown-content, [popover]')) return;
    if (!frame) frame = requestAnimationFrame(refresh);
}

/** Place `panel` now and keep it placed until it is hidden. */
function track(panel, trigger, opts = {}) {
    if (!panel || !trigger) return;
    tracked.set(panel, { trigger, opts });
    place(panel, trigger, opts);
}

function untrack(panel) {
    tracked.delete(panel);
}

/* ── Top-layer popovers ──────────────────────────────────────────────────────
   A [popover] can't be measured before it opens, so instead of left/width math
   we hand CSS two numbers — where the trigger's bottom and right edges are —
   and the stylesheet does `top: var(--menu-top); right: var(--menu-right)`.
   No measuring means no flash in the corner on the first frame. */
const popovers = new Set();

function anchorPopover(popover, trigger, opts = {}) {
    if (!popover || !trigger) return;
    const { gap = 8 } = opts;

    const sync = () => {
        if (!trigger.isConnected) return;
        const t = trigger.getBoundingClientRect();
        // Trigger scrolled off screen → the menu has nothing to hang from.
        if (t.bottom < 0 || t.top > window.innerHeight) {
            if (popover.matches(':popover-open')) popover.hidePopover();
            return;
        }
        const { vw, vh } = viewport();
        const top = Math.max(EDGE, t.bottom + gap);
        popover.style.setProperty('--menu-top', `${Math.round(top)}px`);
        popover.style.setProperty('--menu-right', `${Math.max(EDGE, Math.round(vw - t.right))}px`);
        popover.style.setProperty('--menu-max-h', `${Math.max(160, Math.floor(vh - top - EDGE))}px`);
    };

    const whileOpen = () => {
        if (popover.matches(':popover-open')) sync();
    };

    // The click listener runs before the popovertarget default action, so the
    // coordinates are in place by the time the popover is first painted.
    trigger.addEventListener('pointerdown', sync);
    trigger.addEventListener('click', sync);
    popover.addEventListener('beforetoggle', (e) => {
        if (e.newState === 'open') sync();
    });
    popover.addEventListener('toggle', (e) => {
        trigger.setAttribute('aria-expanded', e.newState === 'open' ? 'true' : 'false');
        if (e.newState === 'open') popovers.add(whileOpen);
        else popovers.delete(whileOpen);
    });
    sync();
}

window.addEventListener('scroll', schedule, { passive: true, capture: true });
window.addEventListener('resize', schedule, { passive: true });
window.visualViewport?.addEventListener('resize', schedule, { passive: true });

const Menu = { place, track, untrack, anchorPopover, refresh: () => schedule() };

export { Menu };
