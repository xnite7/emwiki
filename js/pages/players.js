/* Players page (/players): 24 players per page. A page's players come in
   12 at a time as you scroll; once all 24 are in, the page buttons show.
   Search, filter chips, sort and page live in the URL
   (?q=&filter=&sort=&page=) so a view can be shared.
   Data: GET /api/players (functions/api/players.js). */

import { roleIconHTML } from '../core/role-icons.js';

const PAGE = 24;   // players per page
const BATCH = 12;  // loaded at a time while scrolling a page
const ROLE_ORDER = ['admin', 'moderator', 'mod', 'vip', 'donator'];
const FILTERS = ['all', 'online', 'staff', 'vip', 'donator', 'traders'];
const SORTS = ['newest', 'online', 'rating', 'trades', 'name'];

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.79L12 17.77l-5.2 2.73.99-5.79-4.21-4.1 5.82-.85z"/></svg>';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ago(ms) {
    const s = Math.max(0, (Date.now() - Number(ms)) / 1000);
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    if (s < 86400 * 30) return `${Math.round(s / 86400)}d`;
    if (s < 86400 * 365) return `${Math.round(s / (86400 * 30))}mo`;
    return `${Math.round(s / (86400 * 365))}y`;
}

function rolesOf(role) {
    let r = role;
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = [r]; } }
    return Array.isArray(r) ? r : [];
}

export class PlayerDirectory {
    constructor() {
        this.grid = document.getElementById('pl-grid');
        this.more = document.getElementById('pl-more');
        this.count = document.getElementById('pl-count');
        this.input = document.getElementById('pl-search');
        this.sortSelect = document.getElementById('pl-sort');
        this.chips = document.getElementById('pl-filters');
        this.bar = document.getElementById('pl-bar');

        const params = new URLSearchParams(location.search);
        this.q = (params.get('q') || '').slice(0, 40);
        this.filter = FILTERS.includes(params.get('filter')) ? params.get('filter') : 'all';
        this.sort = SORTS.includes(params.get('sort')) ? params.get('sort') : 'newest';
        this.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
        this.pageLoaded = 0;
        this.total = null;
        this.loading = false;
        this.generation = 0;

        this.input.value = this.q;
        this.sortSelect.value = this.sort;
        this.syncChips();
        this.bindEvents();
        this.showPage();
    }

    bindEvents() {
        let timer;
        this.input.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                const q = this.input.value.trim();
                if (q === this.q) return;
                this.q = q;
                this.reset();
            }, 250);
        });

        this.chips.addEventListener('click', (e) => {
            const chip = e.target.closest('[data-filter]');
            if (!chip || chip.dataset.filter === this.filter) return;
            this.filter = chip.dataset.filter;
            this.syncChips();
            this.reset();
        });

        this.sortSelect.addEventListener('change', () => {
            this.sort = this.sortSelect.value;
            this.reset();
        });

        this.more.addEventListener('click', (e) => {
            if (e.target.closest('.pl-retry')) return this.loadNext();
            const btn = e.target.closest('[data-page]');
            if (btn && !btn.disabled) this.goToPage(Number(btn.dataset.page));
        });

        // The next 24 start loading well before you hit the bottom.
        this.observer = new IntersectionObserver((entries) => {
            if (entries.some((en) => en.isIntersecting)) this.loadNext();
        }, { rootMargin: '0px 0px 1000px 0px' });
        this.observer.observe(this.more);

        // The bar slides away while scrolling down and comes back on the way up.
        let lastY = scrollY;
        addEventListener('scroll', () => {
            const y = scrollY;
            const stuck = this.bar.getBoundingClientRect().top <= 0.5;
            this.bar.classList.toggle('is-stuck', stuck);
            if (Math.abs(y - lastY) > 6) {
                this.bar.classList.toggle('is-hidden', stuck && y > lastY && y > 400 && document.activeElement !== this.input);
                lastY = y;
            }
        }, { passive: true });
    }

    syncChips() {
        this.chips.querySelectorAll('[data-filter]').forEach((c) => {
            c.setAttribute('aria-pressed', String(c.dataset.filter === this.filter));
        });
    }

    syncUrl() {
        const p = new URLSearchParams();
        if (this.q) p.set('q', this.q);
        if (this.filter !== 'all') p.set('filter', this.filter);
        if (this.sort !== 'newest') p.set('sort', this.sort);
        if (this.page > 1) p.set('page', String(this.page));
        const qs = p.toString();
        history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}`);
    }

    // New search, filter or sort: back to page 1.
    reset() {
        this.page = 1;
        this.showPage();
    }

    goToPage(n) {
        const pages = this.pageCount();
        if (n < 1 || n > pages || n === this.page) return;
        this.page = n;
        this.showPage();
    }

    pageCount() {
        return Math.max(1, Math.ceil((this.total || 0) / PAGE));
    }

    // More of this page still to load (under 24 shown, and players left).
    pageHasMore() {
        return this.pageLoaded < PAGE && (this.total === null || (this.page - 1) * PAGE + this.pageLoaded < this.total);
    }

    showPage() {
        this.generation++;
        this.pageLoaded = 0;
        this.loading = false;
        this.total = null;
        this.syncUrl();
        this.grid.innerHTML = this.skeletons(12);
        this.grid.setAttribute('aria-busy', 'true');
        this.more.innerHTML = '';
        this.count.textContent = '';
        // Back to the top of the list if we're further down it.
        const top = this.count.getBoundingClientRect().top + scrollY - this.bar.offsetHeight - 8;
        if (scrollY > top) scrollTo(0, top);
        this.loadNext();
    }

    async loadNext() {
        if (this.loading || !this.pageHasMore()) return;
        this.loading = true;
        const generation = this.generation;
        const first = this.pageLoaded === 0;
        if (!first) this.more.innerHTML = '<span class="pl-spinner" aria-hidden="true"></span><span>Loading more players…</span>';

        const offset = (this.page - 1) * PAGE + this.pageLoaded;
        const limit = Math.min(BATCH, PAGE - this.pageLoaded);
        const params = new URLSearchParams({ offset: String(offset), limit: String(limit), sort: this.sort, filter: this.filter });
        if (this.q) params.set('q', this.q);
        if (!this.statsShown) params.set('summary', '1');

        try {
            const res = await fetch(`/api/players?${params}`);
            if (!res.ok) throw new Error(`players ${res.status}`);
            const data = await res.json();
            if (generation !== this.generation) return;

            if (first) {
                this.grid.innerHTML = '';
                this.grid.removeAttribute('aria-busy');
                if (data.summary) { this.renderStats(data.summary); this.statsShown = true; }
            }
            // A shared link past the last page: jump to the last one.
            if (first && !data.players.length && this.page > 1 && data.total) {
                this.loading = false;
                this.page = Math.max(1, Math.ceil(data.total / PAGE));
                return this.showPage();
            }
            this.total = data.total;
            this.pageLoaded += data.players.length;
            if (data.players.length < limit) this.total = offset + data.players.length;

            const frag = document.createDocumentFragment();
            const start = this.grid.children.length;
            data.players.forEach((p, i) => frag.appendChild(this.card(p, start + i)));
            this.grid.appendChild(frag);

            this.renderCount();
            if (!data.total) {
                this.grid.innerHTML = `<div class="pl-empty"><b>No players found</b><span>${this.q ? `Nobody matches “${esc(this.q)}”.` : 'Try another filter.'}</span></div>`;
                this.more.innerHTML = '';
            } else if (this.pageHasMore()) {
                this.more.innerHTML = '';
            } else {
                this.more.innerHTML = this.pagerHTML();
            }
        } catch (err) {
            console.error('Players failed to load:', err);
            if (generation !== this.generation) return;
            if (first) this.grid.innerHTML = '';
            this.more.innerHTML = '<button type="button" class="pl-retry">Couldn’t load players. Try again</button>';
        } finally {
            if (generation === this.generation) {
                this.loading = false;
                // A tall screen can still show the bottom after one batch.
                requestAnimationFrame(() => {
                    if (this.pageHasMore() && this.more.getBoundingClientRect().top < innerHeight + 1000) this.loadNext();
                });
            }
        }
    }

    // ‹ 1 … 4 [5] 6 … 108 ›
    pagerHTML() {
        const pages = this.pageCount();
        if (pages <= 1) return '';
        const cur = this.page;
        const want = new Set([1, pages, cur - 1, cur, cur + 1]);
        const parts = [];
        let prev = 0;
        for (let p = 1; p <= pages; p++) {
            if (!want.has(p)) continue;
            if (prev && p - prev > 1) parts.push('<span class="pl-page-gap">…</span>');
            parts.push(`<button type="button" class="pl-page${p === cur ? ' is-current' : ''}" data-page="${p}"${p === cur ? ' aria-current="page"' : ''}>${p}</button>`);
            prev = p;
        }
        return `<nav class="pl-pager" aria-label="Pages">
            <button type="button" class="pl-page pl-page--nav" data-page="${cur - 1}"${cur <= 1 ? ' disabled' : ''} aria-label="Previous page">‹</button>
            ${parts.join('')}
            <button type="button" class="pl-page pl-page--nav" data-page="${cur + 1}"${cur >= pages ? ' disabled' : ''} aria-label="Next page">›</button>
        </nav>`;
    }

    renderStats(s) {
        const set = (k, v) => {
            const el = document.querySelector(`#pl-stats [data-stat="${k}"]`);
            if (el) el.textContent = Number(v || 0).toLocaleString();
        };
        set('players', s.players);
        set('online', s.online);
        set('staff', s.staff);
    }

    renderCount() {
        const n = Number(this.total || 0).toLocaleString();
        const what = { all: 'players', online: 'online now', staff: 'staff', vip: 'VIPs', donator: 'donators', traders: 'traders' }[this.filter];
        this.count.textContent = this.q ? `${n} result${this.total === 1 ? '' : 's'} for “${this.q}”` : `${n} ${what}`;
    }

    skeletons(n) {
        return Array.from({ length: n }, () => '<div class="pl-card pl-card--skeleton" aria-hidden="true"><span class="pl-avatar"></span><span class="pl-line"></span><span class="pl-line pl-line--short"></span></div>').join('');
    }

    card(p, index) {
        const roles = rolesOf(p.role);
        const top = ROLE_ORDER.find((r) => roles.includes(r));
        const tier = top === 'mod' ? 'moderator' : top;
        const name = p.display_name || p.username;
        const rating = Number(p.average_rating) || 0;
        const trades = Number(p.total_trades) || 0;
        const posts = Number(p.posts) || 0;
        const avatar = p.avatar_url && p.avatar_url !== 'x' ? p.avatar_url : '/imgs/placeholder.png';

        const a = document.createElement('a');
        a.className = `pl-card${tier ? ` pl-card--${tier}` : ''}${p.online ? ' is-online' : ''}`;
        a.href = `/profile/${p.user_id}`;
        a.style.setProperty('--i', String(index % PAGE));
        a.innerHTML = `
            <span class="pl-avatar">
                <img src="${esc(avatar)}" alt="" loading="lazy" decoding="async" onerror="this.src='/imgs/placeholder.png'">
                ${p.online ? '<i class="pl-online" title="Online now"></i>' : ''}
            </span>
            <span class="pl-name"><span class="pl-name-text">${esc(name)}</span>${roleIconHTML(roles)}</span>
            <span class="pl-user">@${esc(p.username)}</span>
            <span class="pl-facts">
                <span class="pl-fact" title="${rating ? `${rating.toFixed(2)} from ${p.total_reviews || 0} review${p.total_reviews === 1 ? '' : 's'}` : 'No reviews yet'}">
                    <b class="pl-rating${rating ? '' : ' is-none'}">${STAR}${rating ? rating.toFixed(1) : '–'}</b><small>Rating</small>
                </span>
                <span class="pl-fact"><b>${trades.toLocaleString()}</b><small>${trades === 1 ? 'Trade' : 'Trades'}</small></span>
                <span class="pl-fact"><b>${posts.toLocaleString()}</b><small>${posts === 1 ? 'Post' : 'Posts'}</small></span>
            </span>
            <span class="pl-seen">${p.online ? '<span class="pl-seen-on">Online now</span>' : `Seen ${ago(p.last_online)} ago`}</span>`;
        return a;
    }
}
