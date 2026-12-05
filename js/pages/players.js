/* Players page (/players): every member of the site, 24 at a time.
   Scrolling near the bottom loads the next 24. Search, the filter chips and
   the sort all live in the URL (?q=&filter=&sort=) so a view can be shared.
   Data: GET /api/players (functions/api/players.js). */

import { roleIconHTML } from '../core/role-icons.js';

const PAGE = 24;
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
        this.next = 0;
        this.loading = false;
        this.generation = 0;

        this.input.value = this.q;
        this.sortSelect.value = this.sort;
        this.syncChips();
        this.bindEvents();
        this.reset();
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
            if (e.target.closest('.pl-retry')) this.loadNext();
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
        const qs = p.toString();
        history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}`);
    }

    // Start over from the first 24 (new search, filter or sort).
    reset() {
        this.generation++;
        this.next = 0;
        this.loading = false;
        this.total = null;
        this.syncUrl();
        this.grid.innerHTML = this.skeletons(12);
        this.grid.setAttribute('aria-busy', 'true');
        this.more.innerHTML = '';
        this.count.textContent = '';
        // Back to the list's top if we're far down it.
        const top = this.bar.offsetTop;
        if (scrollY > top) scrollTo(0, top);
        this.loadNext();
    }

    async loadNext() {
        if (this.loading || this.next === null) return;
        this.loading = true;
        const generation = this.generation;
        const first = this.next === 0;
        if (!first) this.more.innerHTML = '<span class="pl-spinner" aria-hidden="true"></span><span>Loading more players…</span>';

        const params = new URLSearchParams({ offset: String(this.next), limit: String(PAGE), sort: this.sort, filter: this.filter });
        if (this.q) params.set('q', this.q);

        try {
            const res = await fetch(`/api/players?${params}`);
            if (!res.ok) throw new Error(`players ${res.status}`);
            const data = await res.json();
            if (generation !== this.generation) return;

            if (first) {
                this.grid.innerHTML = '';
                this.grid.removeAttribute('aria-busy');
                if (data.summary) this.renderStats(data.summary);
            }
            this.total = data.total;
            this.next = data.next;

            const frag = document.createDocumentFragment();
            const start = this.grid.children.length;
            data.players.forEach((p, i) => frag.appendChild(this.card(p, start + i)));
            this.grid.appendChild(frag);

            this.renderCount();
            if (!data.total) {
                this.grid.innerHTML = `<div class="pl-empty"><b>No players found</b><span>${this.q ? `Nobody matches “${esc(this.q)}”.` : 'Try another filter.'}</span></div>`;
                this.more.innerHTML = '';
            } else if (this.next === null) {
                this.more.innerHTML = data.total > PAGE ? '<span class="pl-end">That’s everyone</span>' : '';
            } else {
                this.more.innerHTML = '';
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
                    if (this.next !== null && this.more.getBoundingClientRect().top < innerHeight + 1000) this.loadNext();
                });
            }
        }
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
