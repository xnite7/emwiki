/* Split out of the old js/script.js (see git history). Loaded via js/core/bridge.js. */
import { Utils } from './utils.js';
import { ItemModal } from '../components/item-modal.js?v=23';
import { renderItemCard, addItemBadges, fitItemName } from '../components/item-card.js?v=8';
import { tooltipForPrice, UNSTABLE_TOOLTIP } from './valueTiers.js';

// ==================== BASE APP CLASS ====================
class BaseApp {
    constructor() {
        this.domCache = {
            searchBar: null,
            searchResults: null,
            catalog: null
        };

        this.currentListMode = 'wishlist';
        this.categories = ['gears', 'deaths', 'pets', 'effects', 'titles'];
        this.allItems = [];
        this.searchFuse = null;
        this.showPrices = true;
        this.isLoggedIn = !!localStorage.getItem('auth_token');

        // These will be loaded async
        this.taxMode = 'nt';
        this.favorites = [];
        this.wishlist = [];
        // Your own lists (signed in), from /api/lists
        this.customLists = [];
        this.recentlyViewed = [];

        this.modal = new ItemModal(this);

        this.particleCanvas = document.createElement('canvas');
        this.particleCanvas.id = 'particle-canvas';
        document.body.appendChild(this.particleCanvas);

        this.loadTheme();
        this.particleSystem = new ParticleSystem(this.particleCanvas);
        this.initializeSearch();
        this.setupItemDelegation();


        document.body.insertAdjacentHTML('beforeend', `
                    <div class="toast-container" id="toast-container" popover="manual"></div>
                    <div popover id="donation-progress-card">

                        <div class="donation-progress-header">
                            <h3>Support EM Wiki</h3>
                            <p class="donation-progress-subtitle">Become a Donator and unlock exclusive perks!</p>
                            </div>
                        <div class="donation-stat">
                            <div class="donation-stat-value" id="total-donated">0</div>
                            <div class="strike"></div>
                            <div class="donation-stat-value">500</div>
                            <div class="donation-stat-label">Until Donator</div>
                        </div>
                        <div class="progress-bar-container">
                            <div class="progress-bar" id="donation-progress-bar">
                                <div class="progress-bar-fill"></div>
                                <div class="progress-bar-shine"></div>
                            </div>
                            <div class="progress-percentage" id="progress-percentage">0%</div>
                        </div>

                        <div class="donation-perks">
                            <h4><svg viewBox="19 18 38 40" stroke="#000" fill="#fff" style="width:19px;translate:-2px 1px;fill:gold"><path d="M34 28h8v29h-8zm-15 0h14v9H19zm24 0h14v9H43zM21 38h12v19H21zm22 0h12v19H43zm-5.25-11.006C35.336 26.945 25 25.533 25 22c0-4 3-4 4-4 .973 0 5.967 4.535 9 4.741C41.033 22.535 46.027 18 47 18c1 0 4 0 4 4 0 3.533-10.336 4.945-12.75 4.994zM40.5 24.5s8-1.25 8-3.25-8 3.25-8 3.25m-5 0s-8-5.25-8-3.25 8 3.25 8 3.25"/></svg> Unlock at <svg style="width: 15px;transform: translateY(2px);margin-left: 4px;"
                                    xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16.6 18">
                                    <path
                                        d="M6.251 6.993v3.999h4.025V6.99Zm-.156-4.689c1.917-1.213 2.507-1.154 4.484.034l3.37 2.027c.648.43 1.255.949 1.157 2.077v4.444c.009 1.578-.127 2.032-1.065 2.656l-3.492 2.052c-2.118 1.195-2.219 1.353-4.55.001l-3.28-1.913c-.886-.562-1.373-1.115-1.315-2.45V6.733c-.025-1.63.458-1.874 1.242-2.405Zm.395 1.298c1.287-.804 1.855-1.088 3.612.034l2.777 1.641c.568.423.954.838.96 1.652v3.952c-.007.705-.271 1.405-.9 1.77l-2.813 1.684c-1.786.942-1.799 1.004-3.127.287l-3.22-1.835c-.658-.474-1.038-.651-1.006-2.009V7.131c.005-1.044.193-1.432.991-1.952ZM5.605.944C7.71-.331 8.871-.345 11.011.985l4.062 2.444c.646.363 1.512 1.515 1.528 2.588v5.847c.003 1.055-.645 2.014-1.424 2.63l-4.178 2.501c-1.843 1.087-3.052 1.56-5.486.002l-3.928-2.348C.71 14.043-.006 13.267 0 11.695V6.272c.033-1.551.668-2.233 1.498-2.899Z"
                                        fill="#ffd700" fill-rule="evenodd"></path>
                                </svg> 500:</h4>
                            <div class="perk-list">
                                <div class="perk-item">
                                    <span class="perk-icon">✨</span>
                                    <span>Donator Role Badge</span>
                                </div>
                                <div class="perk-item">
                                    <span class="perk-icon">🎨</span>
                                    <span>Custom Profile Colors</span>
                                </div>
                                <div class="perk-item">
                                    <span class="perk-icon">🏆</span>
                                    <span>Public Donators List</span>
                                </div>
                            </div>
                        </div>

                        <button class="donate-now-btn" onclick="auth.joinGame()">
                            Donate!
                        </button>
                    </div>
            

                <div popover id="donator-celebration-card">
                    <div class="achievement-badge">
                        <div class="achievement-glow"></div>
                        <div class="achievement-icon">
                            <img style="width: 110px;" src="/imgs/Epic.png" alt="Donation Icon">
                        </div>
                    </div>

                    <h2 class="achievement-title">DONATOR UNLOCKED!</h2>
                    <p class="achievement-message">Thank you for supporting EM Wiki! You've unlocked exclusive features.
                    </p>

                    <div class="unlocked-features">
                        <h3>✨ Your New Perks</h3>
                        <div class="feature-grid">
                            <div class="feature-card">
                                <div class="feature-icon">💎</div>
                                <div class="feature-name">Donator Role</div>
                                <div class="feature-desc">Special badge on your profile</div>
                            </div>
                            <div class="feature-card">
                                <div class="feature-icon">🎨</div>
                                <div class="feature-name">Custom Colors</div>
                                <div class="feature-desc">Personalize your profile</div>
                            </div>
                            <div class="feature-card">
                                <div class="feature-icon">🏆</div>
                                <div class="feature-name">Hall of Fame</div>
                                <div class="feature-desc">Featured on donators list</div>
                            </div>
                        </div>
                    </div>

                    <button class="achievement-close-btn" popovertargetaction="hide" popovertarget="donator-celebration-card">
                    Epic!</button>
                </div>

            
            
            <div id="stats-dashboard" class="stats-dashboard">
                <div class="stats-content ml" data-view="list">
                    <aside class="ml-side">
                        <div class="ml-side-head">
                            <h1>My Lists</h1>
                            <button type="button" class="ml-icon-btn ml-close" onclick="catalog.closeStats()" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
                        </div>
                        <nav class="ml-nav" id="ml-nav" aria-label="Your lists"></nav>
                        <div class="recent-section">
                            <h3>Recently viewed</h3>
                            <div id="recent-viewed-items" class="catalog-grid"></div>
                        </div>
                    </aside>
                    <section class="ml-main">
                        <div class="ml-head" id="ml-head"></div>
                        <div id="wishlist-items" class="catalog-grid"></div>
                        <div class="ml-foot">
                            <span id="ml-count"></span>
                            <button id="view-all-btn" class="ml-view-all" onclick="catalog.viewAllInCatalog()">View all in Catalog</button>
                            <span class="ml-total"><svg class="list-total-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16.6 18" aria-hidden="true"><path d="M6.251 6.993v3.999h4.025V6.99Zm-.156-4.689c1.917-1.213 2.507-1.154 4.484.034l3.37 2.027c.648.43 1.255.949 1.157 2.077v4.444c.009 1.578-.127 2.032-1.065 2.656l-3.492 2.052c-2.118 1.195-2.219 1.353-4.55.001l-3.28-1.913c-.886-.562-1.373-1.115-1.315-2.45V6.733c-.025-1.63.458-1.874 1.242-2.405Zm.395 1.298c1.287-.804 1.855-1.088 3.612.034l2.777 1.641c.568.423.954.838.96 1.652v3.952c-.007.705-.271 1.405-.9 1.77l-2.813 1.684c-1.786.942-1.799 1.004-3.127.287l-3.22-1.835c-.658-.474-1.038-.651-1.006-2.009V7.131c.005-1.044.193-1.432.991-1.952ZM5.605.944C7.71-.331 8.871-.345 11.011.985l4.062 2.444c.646.363 1.512 1.515 1.528 2.588v5.847c.003 1.055-.645 2.014-1.424 2.63l-4.178 2.501c-1.843 1.087-3.052 1.56-5.486.002l-3.928-2.348C.71 14.043-.006 13.267 0 11.695V6.272c.033-1.551.668-2.233 1.498-2.899Z" fill-rule="evenodd"></path></svg><span id="wishlist-value">0</span></span>
                        </div>
                    </section>
                </div>
            </div>
            	<!-- Back to Top Button -->
            <button class="back-to-top" id="backToTop" aria-label="Back to top">
                <img src="/imgs/uparrow.png" alt="Back to top">
            </button>
            `
        );


        setTimeout(() => this.updateStatsIfOpen(), 1500);
        this.setupScrollEffects();


    }


    setupScrollEffects() {
        // Back to top button
        const backToTop = document.getElementById('backToTop');

        // Throttle to one update per animation frame (passive) so the scroll
        // thread isn't blocked and we don't toggle the class on every pixel.
        let backToTopTicking = false;
        window.addEventListener('scroll', () => {
            if (backToTopTicking) return;
            backToTopTicking = true;
            requestAnimationFrame(() => {
                backToTop.classList.toggle('show', window.pageYOffset > 300);
                backToTopTicking = false;
            });
        }, { passive: true });

        backToTop.addEventListener('click', () => {
            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });

        // Scroll-triggered animations
        const observerOptions = {
            threshold: 0.1,
            rootMargin: '0px 0px -50px 0px'
        };

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                }
            });
        }, observerOptions);

        // Observe content sections
        document.querySelectorAll('.content-section, .info-card').forEach(el => {
            el.classList.add('fade-in-up');
            observer.observe(el);
        });
    }

    async loadPreferences() {
        if (this.isLoggedIn) {
            // Fetch all preferences in one API call instead of 4 separate calls
            const prefs = await Utils.loadAllFromAccount({
                favorites: [],
                wishlist: [],
                recentlyViewed: [],
                taxMode: 'nt',
                wishStars: false
            });
            this.setWishStars(prefs.wishStars === true, { persist: false });
            this.favorites = prefs.favorites;
            this.wishlist = prefs.wishlist;
            this.recentlyViewed = prefs.recentlyViewed;
            this.taxMode = prefs.taxMode;
        } else {
            this.favorites = Utils.loadFromStorage('favorites', []);
            this.wishlist = Utils.loadFromStorage('wishlist', []);
            this.recentlyViewed = Utils.loadFromStorage('recentlyViewed', []);
            this.taxMode = Utils.loadFromStorage('taxMode', 'nt');
            this.setWishStars(Utils.loadFromStorage('wishStars', false) === true, { persist: false });
        }

        this.showPrices = Utils.loadFromStorage('showPrices', true);
        this.LoadPrice();

        // Apply the loaded mode without saving it back: if the load above
        // failed and fell back to the default, saving would overwrite the
        // user's real choice.
        await this.selectTax(this.taxMode, { persist: false });
        // Your own lists load alongside; cards light up when they arrive.
        this.loadCustomLists();
        // Don't await here - let it update async in background
        this.updateStatsIfOpen();
    }

    /* ---------- Your own lists ---------- */

    async listsApi(path = '', { method = 'GET', body } = {}) {
        const token = localStorage.getItem('auth_token');
        const res = await fetch(`/api/lists${path}`, {
            method,
            headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': body instanceof Blob ? body.type : 'application/json' } : {}) },
            body: body ? (body instanceof Blob ? body : JSON.stringify(body)) : undefined,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Something went wrong');
        return data;
    }

    async loadCustomLists() {
        if (!this.isLoggedIn) { this.customLists = []; return; }
        try {
            const { lists } = await this.listsApi();
            const before = this.savedNames();
            this.customLists = lists || [];
            const after = this.savedNames();
            for (const n of new Set([...before, ...after])) {
                if (before.has(n) !== after.has(n)) this.updateCatalogItemButtons(n);
            }
            this.renderListChips?.();
            // A "List name" search typed before the lists arrived: run it again now
            if (/^\s*"/.test(this.filters?.search || '')) this.applyFilters?.();
        } catch { /* lists stay empty; the rest of the page works */ }
    }

    /* Everything saved somewhere: the Wishlist plus your own lists. The save
       button on a card lights up for any of them. */
    savedNames() {
        const set = new Set(this.wishlist);
        for (const l of this.customLists) for (const n of l.items) set.add(n);
        return set;
    }

    isSaved(name) {
        return this.wishlist.includes(name) || this.customLists.some(l => l.items.includes(name));
    }

    async toggleCustomList(listId, name) {
        const list = this.customLists.find(l => l.id === listId);
        if (!list) return;
        const on = !list.items.includes(name);
        const before = list.items.slice();
        list.items = on ? [...list.items, name] : list.items.filter(n => n !== name);
        this.updateCatalogItemButtons(name);
        try {
            const { list: saved } = await this.listsApi(`/${listId}/items`, { method: 'POST', body: { item: name, on } });
            Object.assign(list, saved);
        } catch (e) {
            list.items = before;
            Utils.showToast?.('Not saved', e.message || "Couldn't update the list.", 'error');
        }
        this.updateCatalogItemButtons(name);
        this.updateStatsIfOpen();
    }

    async createCustomList(name, firstItem) {
        if (!this.isLoggedIn) {
            Utils.showToast?.('Sign in first', 'Sign in with Roblox to make your own lists.', 'info');
            return null;
        }
        try {
            const { list } = await this.listsApi('', { method: 'POST', body: { name, items: firstItem ? [firstItem] : [] } });
            this.customLists.push(list);
            if (firstItem) this.updateCatalogItemButtons(firstItem);
            this.renderListChips?.();
            return list;
        } catch (e) {
            Utils.showToast?.('Not made', e.message || "Couldn't make the list.", 'error');
            return null;
        }
    }

    async loadData() {
        try {
            // Check localStorage cache first
            const cached = Utils.loadFromStorage('itemsCache', null);
            const cacheTime = Utils.loadFromStorage('itemsCacheTime', 0);
            const CACHE_TTL = 10 * 1000; //5 * 60 * 1000; // 1 hour cache

            if (cached && (Date.now() - cacheTime) < CACHE_TTL) {
                this.allItems = Utils.fixLegacyUrls(cached);
                return this.allItems;
            }

            // Fetch every item (no category filter). One request covers the
            // catalog today; keep asking while a page comes back full, so
            // nothing is cut off once the catalog passes the page size.
            const PAGE = 2000;
            const all = [];
            for (let offset = 0; offset < 20 * PAGE; offset += PAGE) {
                const url = new URL('/api/items', window.location.origin);
                url.searchParams.set('limit', String(PAGE));
                if (offset > 0) url.searchParams.set('offset', String(offset));

                const res = await fetch(url.toString());
                if (!res.ok) throw new Error('Failed to fetch items');

                const page = (await res.json()).items || [];
                all.push(...page);
                if (page.length < PAGE) break;
            }
            this.allItems = Utils.fixLegacyUrls(all);

            // Cache in localStorage
            Utils.saveToStorage('itemsCache', this.allItems);
            Utils.saveToStorage('itemsCacheTime', Date.now());

            return this.allItems;
        } catch (error) {
            console.error('Failed to load data:', error);
            Utils.showToast('Error', 'Failed to load items', 'error');
            return null;
        }
    }

    /**
     * Ensures items are loaded for "My Lists" functionality.
     * Only fetches if we have wishlist/favorites items that aren't in allItems.
     */
    async ensureItemsLoaded() {
        const itemsToShow = this.modeItems();

        // Check if all needed items are already loaded
        const allItemsSet = new Set(this.allItems.map(i => i.name));
        const missingItems = itemsToShow.filter(name => !allItemsSet.has(name));
        
        if (missingItems.length === 0) return; // All items already loaded
        
        // Need to load items - fetch from API
        await this.loadData();
    }

    async togglePrice() {
        this.showPrices = !this.showPrices;

        // Save preference
        Utils.saveToStorage('showPrices', this.showPrices);
        this.LoadPrice();
    }

    LoadPrice() {
        document.body.classList.toggle('hide-prices', !this.showPrices);

        // Update toggle button state
        const toggleBtn = document.querySelector('.price-toggle');
        if (!toggleBtn) return;

        toggleBtn.classList.toggle('active', !this.showPrices);
    }

    toggleTheme() {
        document.body.classList.toggle('light-theme');
        document.body.classList.toggle('dark-theme');
        const isLight = document.body.classList.contains('light-theme');
        localStorage.setItem('theme', isLight ? 'light' : 'dark');
    }

    loadTheme() {
        const theme = localStorage.getItem('theme') || 'dark';
        if (theme === 'light') {
            document.body.classList.add('light-theme');
        } else {
            document.body.classList.add('dark-theme');
        }

        function pickRandom(rarities) {
            // Calculate chances for common
            var filler = 100 - rarities.map(r => r.chance).reduce((sum, current) => sum + current);

            if (filler <= 0) {
                return;
            }

            // Create an array of 100 elements, based on the chances field
            var probability = rarities.map((r, i) => Array(r.chance === 0 ? filler : r.chance).fill(i)).reduce((c, v) => c.concat(v), []);

            // Pick one
            var pIndex = Math.floor(Math.random() * 100);
            var rarity = rarities[probability[pIndex]];

            return rarity.type;
        }

        //if halloween
        const now = new Date();

        var rarities = [{
            type: "/imgs/epicfaces/tran.webp",
            chance: 10
        }, {
            type: "/imgs/epicfaces/3d.png",
            chance: 2
        }, {
            type: "/imgs/epicfaces/Epic_Banana.webp",
            chance: 8
        }, {
            type: "/imgs/epicfaces/XRmpB1c.png",
            chance: 0
        }, {
            type: "/imgs/burrito.png",
            chance: 3
        }];

        var titleColors = [
            ['#24ff5d', '#ff0']
        ];

        if (now.getMonth() === 9) { // if october

            rarities = [{
                type: "/imgs/epicfaces/kitta.png",
                chance: 15
            }, {
                type: "/imgs/epicfaces/devlil.png",
                chance: 15
            }, {
                type: "/imgs/epicfaces/Ghost_Epic_Face.webp",
                chance: 15
            }, {
                type: "/imgs/epicfaces/pmupkin.png",
                chance: 0
            }, {
                type: "/imgs/epicfaces/Uncanny_Epic_Face.webp",
                chance: 3
            }];


            titleColors = [
                ['#ff7518', '#000000']
            ];

        } else if (now.getMonth() === 1) { // if february

            rarities = [{
                type: "/imgs/epicfaces/loveface.png",
                chance: 20
            }, {
                type: "/imgs/epicfaces/o7IJiwl.png",
                chance: 20
            }, {
                type: "/imgs/epicfaces/loveface.png",
                chance: 0
            }];

            titleColors = [
                ['#ff4d6d', '#ff8fab']
            ];

        } else if (now.getMonth() === 11) { // if december

            rarities = [{
                type: "/imgs/epicfaces/xmas.png",
                chance: 20
            }, {
                type: "/imgs/epicfaces/rudolf.png",
                chance: 20
            }, {
                type: "/imgs/epicfaces/santa.png",
                chance: 0
            }];

            titleColors = [
                ['red', 'white']
            ];

        }

        // Logo already themed this page load (bridge.js does it on every page)
        if (document.documentElement.dataset.logoSet) return;
        document.documentElement.dataset.logoSet = '1';

        // Get the gradient stops by their IDs
        const grad1Stops = document.querySelectorAll('#eppp1 stop');
        const grad2Stops = document.querySelectorAll('#eppp2 stop');

        // Update gradient 1
        if (grad1Stops.length >= 2) {
            grad1Stops[0].setAttribute('style', `stop-color: ${titleColors[0][1]}`);
            grad1Stops[1].setAttribute('style', `stop-color: ${titleColors[0][0]}`);
        }

        // Update gradient 2
        if (grad2Stops.length >= 2) {
            grad2Stops[0].setAttribute('style', `stop-color: ${titleColors[0][1]}`);
            grad2Stops[1].setAttribute('style', `stop-color: ${titleColors[0][0]}`);
        }

        const epicImage = document.getElementById('epic-image');
        if (epicImage) {
            epicImage.setAttribute('href', pickRandom(rarities));
        }
    }

    getItemCategory(item) {
        return item.category;
    }

    /* Wishlist stars: a gold star on every card that's on your Wishlist
       (switched on/off from the Wishlist header). */
    setWishStars(on, { persist = true } = {}) {
        this.wishStars = !!on;
        document.documentElement.classList.toggle('show-wish-stars', this.wishStars);
        if (!persist) return;
        if (this.isLoggedIn) Utils.saveToAccount('wishStars', this.wishStars);
        else Utils.saveToStorage('wishStars', this.wishStars);
    }

    createItemElement(item) {
        this.modal.pageList.push(item);
        const card = this.renderCard(item);
        // The classic gold star with the black outline.
        if (!BaseApp._wishStar) {
            const t = document.createElement('template');
            t.innerHTML = '<svg class="wish-star" aria-hidden="true" stroke="#000" stroke-width="3" viewBox="-1 0 39 37" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="wishlistact" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="yellow"/><stop offset="50%" stop-color="gold"/><stop offset="100%" stop-color="orange"/></linearGradient></defs><path d="M19.5 2.5c.466.226.843.596 1.073 1.054l3.977 7.898 8.874 1.276c1.294.186 2.19 1.368 2 2.64a2.3 2.3 0 0 1-.688 1.327l-6.416 6.157 1.507 8.687c.22 1.267-.647 2.47-1.936 2.685a2.4 2.4 0 0 1-1.499-.233l-7.942-4.093-7.942 4.093c-1.159.597-2.59.159-3.198-.98a2.3 2.3 0 0 1-.238-1.472l1.508-8.687-6.416-6.157a2.3 2.3 0 0 1-.04-3.29 2.4 2.4 0 0 1 1.352-.677l8.874-1.276 3.977-7.898c.58-1.152 2-1.624 3.173-1.054"/></svg>';
            BaseApp._wishStar = t.content.firstChild;
        }
        const star = BaseApp._wishStar.cloneNode(true);
        star.setAttribute('role', 'button');
        star.removeAttribute('aria-hidden');
        star.setAttribute('aria-label', 'Wishlist');
        card.appendChild(star);
        card.classList.toggle('is-wished', this.wishlist.includes(item.name));
        return card;
    }

    renderCard(item) {
        return renderItemCard(item, {
            wishlist: this.customLists.length ? [...this.savedNames()] : this.wishlist,
            favorites: this.favorites,
            convertPrice: (p) => this.convertPrice(p),
            priceTooltip: (p) => this.priceTooltip(p),
            category: this.getItemCategory(item)
        });
    }

    setupItemDelegation() {
        // One set of document-level listeners for every card built by createItemElement, instead of
        // ~6 listeners per card (300+ per catalog batch). Cards set `el._item`; profile's read-only
        // cards don't, so they're ignored here and keep their own click handler.
        document.addEventListener('click', (e) => {
            const card = e.target.closest('.item');
            if (!card || !card._item) return;
            const item = card._item;

            // Save ⭐ button: pick which lists the item goes in
            const saveBtn = e.target.closest('.wishlist-button');
            if (saveBtn) {
                const r = saveBtn.getBoundingClientRect();
                this.showContextMenu(r.left + r.width / 2, r.top + r.height / 2, item);
                return;
            }

            // Wishlist ⭐ (only there while the Wishlist-stars toggle is on)
            const wishStar = e.target.closest('.wish-star');
            if (wishStar) {
                const rect = wishStar.getBoundingClientRect();
                const wasOn = this.wishlist.includes(item.name);
                this.toggleWishlist(item.name);
                if (!wasOn && this.particleSystem) {
                    this.particleSystem.createParticles(rect.left + rect.width / 2, rect.top + rect.height / 2);
                }
                return;
            }

            // Favorite ❤ button (with particle burst on add)
            const heartBtn = e.target.closest('.heart-button');
            if (heartBtn) {
                const rect = heartBtn.getBoundingClientRect();
                const wasFavorite = heartBtn.classList.contains('red');
                this.toggleFavorite(item.name);
                if (!wasFavorite && this.particleSystem) {
                    this.particleSystem.createParticles(rect.left + rect.width / 2, rect.top + rect.height / 2);
                }
                return;
            }

            // Anywhere else on the card opens the modal, growing out of the tile
            this.modal.open(item, card);
        });

        // Mobile long-press → context menu, delegated once (mirrors the old per-card 500 ms timer).
        let pressTimer = null;
        let startX = 0, startY = 0, hasMoved = false, pressItem = null;

        const endPress = () => {
            if (pressTimer !== null) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };

        document.addEventListener('touchstart', (e) => {
            const card = e.target.closest('.item');
            if (!card || !card._item) return;
            pressItem = card._item;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            hasMoved = false;
            endPress();
            pressTimer = setTimeout(() => {
                pressTimer = null;
                if (!hasMoved) {
                    this.showContextMenu(startX, startY, pressItem);
                }
            }, 500);
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (pressTimer === null) return;
            const moveX = Math.abs(e.touches[0].clientX - startX);
            const moveY = Math.abs(e.touches[0].clientY - startY);
            if (moveX > 10 || moveY > 10) {
                hasMoved = true;
                endPress();
            }
        }, { passive: true });

        document.addEventListener('touchend', endPress);
        document.addEventListener('touchcancel', endPress);

        // Right-click a card on PC: the same menu.
        document.addEventListener('contextmenu', (e) => {
            const card = e.target.closest('.item');
            if (!card || !card._item || e.pointerType === 'touch') return;
            if (matchMedia('(pointer: coarse)').matches) return; // phones use long-press
            e.preventDefault();
            this.showContextMenu(e.clientX, e.clientY, card._item);
        });
    }

    /* Long-press menu for a tile: a small sheet that grows out of the spot that
       was pressed, over a dimmed page. Tap outside (or press Escape) to close. */
    showContextMenu(x, y, item) {
        document.querySelector('.item-menu-backdrop')?.remove();

        const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.528a6 6 0 0 0-8.243 8.715l6.829 6.828a2 2 0 0 0 2.828 0l6.829-6.828A6 6 0 0 0 12 4.528"/></svg>';
        const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.1 3.2a1 1 0 0 1 1.8 0l2.3 4.9 5.3.7a1 1 0 0 1 .6 1.7l-3.9 3.7 1 5.3a1 1 0 0 1-1.5 1.1L12 18l-4.7 2.6a1 1 0 0 1-1.5-1.1l1-5.3-3.9-3.7a1 1 0 0 1 .6-1.7l5.3-.7z"/></svg>';
        const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg>';
        const bookmark = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.4L5 21V4.5A1.5 1.5 0 0 1 6.5 3z"/></svg>';
        const check = '<svg class="context-menu-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

        const backdrop = document.createElement('div');
        backdrop.className = 'item-menu-backdrop';
        const menu = document.createElement('div');
        menu.className = 'item-context-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', item.name);

        const title = document.createElement('div');
        title.className = 'context-menu-title';
        title.textContent = item.name;
        menu.appendChild(title);

        const row = (action, on, icon, label, extra = {}, parent = menu) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `context-menu-item${on ? ' active' : ''}`;
            button.dataset.action = action;
            Object.assign(button.dataset, extra);
            button.setAttribute('role', 'menuitemcheckbox');
            button.setAttribute('aria-checked', String(!!on));
            button.innerHTML = `<span class="context-menu-icon">${icon}</span><span class="context-menu-label"></span>${check}`;
            button.querySelector('.context-menu-label').textContent = label;
            parent.appendChild(button);
            return button;
        };
        row('favorite', this.favorites.includes(item.name), heart, 'Liked');
        const lists = document.createElement('div');
        lists.className = 'context-menu-lists';
        menu.appendChild(lists);
        const addRows = () => {
            lists.replaceChildren();
            row('wishlist', this.wishlist.includes(item.name), star, 'Wishlist', {}, lists);
            for (const l of this.customLists) {
                row('list', l.items.includes(item.name), bookmark, l.name, { list: l.id }, lists);
            }
        };
        addRows();
        const newBtn = document.createElement('button');
        newBtn.type = 'button';
        newBtn.className = 'context-menu-item context-menu-new';
        newBtn.dataset.action = 'new';
        newBtn.innerHTML = `<span class="context-menu-icon">${plus}</span><span class="context-menu-label">New list</span>`;
        menu.appendChild(newBtn);

        backdrop.appendChild(menu);
        document.body.appendChild(backdrop);

        // Open toward whichever side has room, and grow out of the pressed spot.
        // offsetWidth/Height, not getBoundingClientRect: the menu is mid
        // scale-in animation here, which would report it ~60% of its real size.
        const rect = { width: menu.offsetWidth, height: menu.offsetHeight };
        const margin = 10;
        const openLeft = x + rect.width + margin > window.innerWidth;
        const openUp = y + rect.height + margin > window.innerHeight;
        const left = Math.max(margin, Math.min(openLeft ? x - rect.width : x, window.innerWidth - rect.width - margin));
        const top = Math.max(margin, Math.min(openUp ? y - rect.height : y, window.innerHeight - rect.height - margin));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
        menu.style.transformOrigin = `${openLeft ? 'right' : 'left'} ${openUp ? 'bottom' : 'top'}`;
        Utils.haptic();

        let closing = false;
        const close = () => {
            if (closing) return;
            closing = true;
            document.removeEventListener('keydown', onKey);
            backdrop.classList.add('closing');
            setTimeout(() => backdrop.remove(), 160);
        };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);

        // Ticks flip in place, so one item can go in several lists; tap
        // outside (or Escape) when done.
        const flip = (button) => {
            const on = !button.classList.contains('active');
            button.classList.toggle('active', on);
            button.setAttribute('aria-checked', String(on));
        };
        menu.addEventListener('click', async (e) => {
            const button = e.target.closest('.context-menu-item');
            if (!button || closing) return;
            const action = button.dataset.action;
            Utils.haptic();
            if (action === 'favorite') { flip(button); this.toggleFavorite(item.name); return; }
            if (action === 'wishlist') { flip(button); this.toggleWishlist(item.name); return; }
            if (action === 'list') { flip(button); this.toggleCustomList(button.dataset.list, item.name); return; }
            if (action === 'new') {
                if (!this.isLoggedIn) {
                    Utils.showToast?.('Sign in first', 'Sign in with Roblox to make your own lists.', 'info');
                    return;
                }
                // The button turns into a name box; Enter makes the list with this item in it.
                const form = document.createElement('form');
                form.className = 'context-menu-newform';
                form.innerHTML = '<input type="text" maxlength="40" placeholder="List name" aria-label="New list name" required><button type="submit">Add</button>';
                button.replaceWith(form);
                const input = form.querySelector('input');
                input.focus();
                form.addEventListener('submit', async (ev) => {
                    ev.preventDefault();
                    const name = input.value.trim();
                    if (!name) return;
                    form.querySelector('button').disabled = true;
                    const made = await this.createCustomList(name, item.name);
                    if (made) {
                        addRows();
                        form.replaceWith(newBtn);
                    } else {
                        form.querySelector('button').disabled = false;
                    }
                });
            }
        });

        // The finger that opened the menu is still down. Only a fresh press on
        // the dimmed page closes it; letting go of the long-press doesn't.
        backdrop.addEventListener('pointerdown', (e) => {
            if (e.target !== backdrop) return;
            // Closing must not also press whatever sits under the finger: the
            // backdrop is gone by the time the tap's click arrives, so that
            // one click is swallowed here.
            const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
            document.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => document.removeEventListener('click', swallow, true), 700);
            close();
        });
        backdrop.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    addBadges(element, item) {
        addItemBadges(element, item);
    }

    initializeSearch() {
        this.domCache.searchBar = document.getElementById('search-bar');
        this.domCache.searchResults = document.getElementById('search-results');
        if (!this.domCache.searchBar || !this.domCache.searchResults) return;

        // Initialize Fuse.js with allItems (will be populated after loadData)
        // Use API search for better performance when items are loaded
        this.searchFuse = null;
        this.searchTimeout = null;

        this.domCache.searchBar.addEventListener('input', async (e) => {
            const query = e.target.value.trim();
            if (!query) {
                this.domCache.searchResults.style.display = 'none';
                return;
            }

            // Clear previous timeout
            if (this.searchTimeout) {
                clearTimeout(this.searchTimeout);
            }

            // Debounce search
            this.searchTimeout = setTimeout(async () => {
                // Use API search endpoint for better performance
                try {
                    const url = new URL('/api/items/search', window.location.origin);
                    url.searchParams.set('q', query);
                    url.searchParams.set('limit', '6');
                    
                    const res = await fetch(url.toString());
                    if (!res.ok) throw new Error('Search failed');
                    
                    const data = await res.json();
                    const items = Utils.fixLegacyUrls(data.items || []);
                    
                    // Format results for displaySearchResults
                    const results = items.map(item => ({ item }));
                    this.displaySearchResults(results);
                } catch (error) {
                    console.error('Search error:', error);
                    // Fallback to Fuse.js if API fails
                    if (this.allItems.length > 0 && !this.searchFuse) {
                        this.searchFuse = new Fuse(this.allItems, {
                            keys: ['name'],
                            threshold: 0.3
                        });
                    }
                    if (this.searchFuse) {
                        const results = this.searchFuse.search(query).slice(0, 6);
                        this.displaySearchResults(results);
                    }
                }
            }, 200);
        });

        document.addEventListener('click', (e) => {
            if (!this.domCache.searchBar.contains(e.target) && !this.domCache.searchResults.contains(e.target)) {
                this.domCache.searchResults.style.display = 'none';
            }
        });
    }

    displaySearchResults(results) {
        const searchResults = document.getElementById('search-results');
        searchResults.innerHTML = '';

        if (results.length === 0) {
            searchResults.style.display = 'none';
            return;
        }

        results.forEach(result => {
            const item = result.item;
            const div = document.createElement('div');
            div.className = 'search-result-item';
            // Picture, name and category, and the value on the right.
            const thumb = document.createElement('span');
            thumb.className = 'search-result-thumb';
            if (item.img) {
                const img = document.createElement('img');
                img.src = item.img;
                img.alt = '';
                img.loading = 'lazy';
                img.decoding = 'async';
                thumb.appendChild(img);
            } else {
                // Titles have no picture, only drawn artwork.
                const art = item.svg || this.allItems.find(i => i.name === item.name)?.svg;
                if (art) {
                    thumb.classList.add('is-art');
                    thumb.innerHTML = art;
                }
            }
            const text = document.createElement('span');
            text.className = 'search-result-text';
            const name = document.createElement('strong');
            name.textContent = item.name;
            text.appendChild(name);
            if (item.category) {
                const cat = document.createElement('small');
                cat.textContent = String(item.category).replace(/s$/, '');
                text.appendChild(cat);
            }
            div.append(thumb, text);
            const priced = Number(item.price) > 0 || (typeof item.price === 'string' && /\d/.test(item.price) && !/^0+$/.test(item.price));
            if (priced) {
                const price = document.createElement('span');
                price.className = 'search-result-price';
                price.textContent = this.convertPrice(Utils.formatPrice(item.price));
                div.appendChild(price);
            }
            div.onclick = () => {
                this.modal.open(item);
                searchResults.style.display = 'none';
            };
            searchResults.appendChild(div);
        });

        searchResults.style.display = 'block';
    }

    updateCatalogItemButtons(itemName) {
        // Update all catalog items with this name
        const items = document.querySelectorAll('.item');
        items.forEach(itemEl => {
            const nameEl = itemEl.querySelector('.item-name');
            if (nameEl && nameEl.textContent === itemName) {
                // Update heart button
                const heart = itemEl.querySelector('.heart-button');
                if (heart) {
                    const isFavorite = this.favorites.includes(itemName);
                    if (isFavorite) {
                        heart.classList.add('red');
                    } else {
                        heart.classList.remove('red');
                    }
                }

                itemEl.classList.toggle('is-wished', this.wishlist.includes(itemName));
                // Update wishlist button
                const wishlistBtn = itemEl.querySelector('.wishlist-button');
                if (wishlistBtn) {
                    const isWishlisted = this.isSaved(itemName);
                    if (isWishlisted) {
                        wishlistBtn.classList.add('active');
                    } else {
                        wishlistBtn.classList.remove('active');
                    }
                }
            }
        });

        // Update modal buttons if modal is open and showing this item
        if (this.modal && this.modal.isOpen && this.modal.currentItem && this.modal.currentItem.name === itemName) {
            this.modal.updateActionButtons();
        }
    }

    async toggleFavorite(name) {
        await this.toggleListItem('favorites', name);
    }

    async toggleWishlist(name) {
        await this.toggleListItem('wishlist', name);
    }

    /* Heart (favorites) / star (wishlist) one item.
       Signed in: the change is sent as "add/remove this one item" and the
       server's resulting list replaces ours — never the other way round — so a
       list that failed to load can't overwrite the saved one. If it doesn't
       save, the button goes back and the user is told. */
    async toggleListItem(key, name) {
        const list = this[key];
        const wasOn = list.includes(name);
        const setLocal = (on) => {
            const index = list.indexOf(name);
            if (on && index === -1) list.push(name);
            if (!on && index > -1) list.splice(index, 1);
        };

        // Show the change straight away.
        setLocal(!wasOn);
        this.updateCatalogItemButtons(name);

        if (this.isLoggedIn) {
            // Fast taps: saves go out one after another, and only the answer to
            // the newest tap is applied. (Answers used to land out of order and
            // an older one would switch the heart or star back on.)
            this._listSeq ??= { favorites: 0, wishlist: 0 };
            this._listQueue ??= { favorites: Promise.resolve(), wishlist: Promise.resolve() };
            const seq = ++this._listSeq[key];
            const send = this._listQueue[key].then(() => Utils.toggleAccountListItem(key, name, !wasOn));
            this._listQueue[key] = send.catch(() => null);
            const saved = await send.catch(() => null);
            if (seq !== this._listSeq[key]) {
                // A newer tap is still on its way; its answer decides.
                return;
            }
            if (saved) {
                // The server's list can differ from ours by more than this one
                // item (ours may have failed to load, or be stale). Redraw the
                // buttons of everything that changed, or a restored item would
                // still look un-hearted and the next tap would remove it.
                const before = new Set(list);
                const after = new Set(saved);
                // Same array object: cards and the item window hold a reference.
                list.splice(0, list.length, ...saved);
                for (const other of new Set([...before, ...after])) {
                    if (other !== name && before.has(other) !== after.has(other)) {
                        this.updateCatalogItemButtons(other);
                    }
                }
            } else {
                setLocal(wasOn);
                Utils.showToast?.(
                    'Not saved',
                    `Couldn't update your ${key === 'favorites' ? 'favorites' : 'wishlist'}. Check your connection and try again.`,
                    'error'
                );
            }
        } else {
            Utils.saveToStorage(key, list);
        }

        this.updateStatsIfOpen();
        this.updateCatalogItemButtons(name);
    }

    showRecentItems() {
        if (this.recentlyViewed.length === 0) return;

        const recentDiv = document.getElementById('recent-items');
        recentDiv.innerHTML = '';

        const recent = this.recentlyViewed.slice(0, 5);
        recent.forEach(itemName => {
            const item = this.allItems.find(i => i.name === itemName);
            if (item) {
                const div = document.createElement('div');
                div.className = 'recent-item';
                div.innerHTML = `
                            ${item.img ? `<img src="${item.img}" alt="${item.name}">` : '<div style="width:30px;height:30px;background:#666;border-radius:5px;"></div>'}
                            <span>${item.name}</span>
                        `;
                div.onclick = () => {
                    document.getElementById('search-bar').value = item.name;
                    this.filters.search = item.name.toLowerCase();
                    this.applyFilters();
                    recentDiv.classList.remove('show');
                };
                recentDiv.appendChild(div);
            }
        });

        recentDiv.classList.add('show');
    }

    async addToRecentlyViewed(name) {
        const index = this.recentlyViewed.indexOf(name);
        if (index > -1) {
            this.recentlyViewed.splice(index, 1);
        }
        this.recentlyViewed.unshift(name);
        this.recentlyViewed = this.recentlyViewed.slice(0, 8);

        if (this.isLoggedIn) {
            await Utils.saveToStorage('recentlyViewed', this.recentlyViewed);
        } else {
            Utils.saveToStorage('recentlyViewed', this.recentlyViewed);
        }
    }

    async openStats({ view } = {}) {
        const panel = document.querySelector('.stats-content.ml');
        // Phones start on the covers; PC opens straight onto a list.
        if (panel) panel.dataset.view = view || (this.mlPhone() ? 'grid' : 'list');
        const dash = document.getElementById('stats-dashboard');
        dash.classList.add('show');
        if (!dash.dataset.outside) {
            dash.dataset.outside = '1';
            dash.addEventListener('pointerdown', (e) => { if (e.target === dash) this.closeStats(); });
        }
        if (panel && !panel.dataset.pull) { panel.dataset.pull = '1'; this.setupPullToClose(panel); }
        await this.updateStatsIfOpen();
        document.getElementById('profile-dropdown')?.hidePopover();
    }

    /* Phones: pull My Lists down from the top to close it, like a sheet. */
    setupPullToClose(panel) {
        let startY = 0, startT = 0, dy = 0, pulling = false;
        const reset = () => {
            panel.style.transition = 'transform .25s cubic-bezier(.2,.8,.2,1)';
            panel.style.transform = '';
            panel.parentElement.style.background = '';
        };
        panel.addEventListener('touchstart', (e) => {
            if (!this.mlPhone() || e.touches.length !== 1 || panel.scrollTop > 0) { pulling = false; return; }
            startY = e.touches[0].clientY; startT = performance.now(); dy = 0; pulling = true;
            panel.style.transition = 'none';
        }, { passive: true });
        panel.addEventListener('touchmove', (e) => {
            if (!pulling) return;
            dy = e.touches[0].clientY - startY;
            if (dy <= 0 || panel.scrollTop > 0) { panel.style.transform = ''; return; }
            e.preventDefault();
            panel.style.transform = `translateY(${dy}px)`;
            panel.parentElement.style.background = `rgba(0,0,0,${Math.max(0.2, 0.9 - dy / 600)})`;
        }, { passive: false });
        const end = () => {
            if (!pulling) return;
            pulling = false;
            const fast = dy > 50 && dy / Math.max(1, performance.now() - startT) > 0.6;
            if (dy > 140 || fast) {
                panel.style.transition = 'transform .22s ease-in';
                panel.style.transform = 'translateY(100%)';
                setTimeout(() => { this.closeStats(); panel.style.transition = 'none'; panel.style.transform = ''; panel.parentElement.style.background = ''; }, 220);
            } else reset();
        };
        panel.addEventListener('touchend', end);
        panel.addEventListener('touchcancel', end);
    }

    closeStats() {
        document.getElementById('stats-dashboard').classList.remove('show');
        this.toggleListEdit(false);
    }

    mlPhone() { return matchMedia('(max-width: 700px)').matches; }

    /* The bin button: while it is on, a tap on an item removes it. */
    toggleListEdit(on) {
        const panel = document.querySelector('.stats-content');
        if (!panel) return;
        const editing = typeof on === 'boolean' ? on : !panel.classList.contains('editing');
        panel.classList.toggle('editing', editing);
        const btn = document.querySelector('.ml-bin');
        if (btn) {
            btn.setAttribute('aria-pressed', String(editing));
            btn.setAttribute('aria-label', editing ? 'Done removing' : 'Remove items');
            btn.classList.toggle('on', editing);
        }
    }

    /* Share: Wishlist / Liked make the card + profile link; your own lists copy /list/<id>. */
    async shareMyList() {
        const user = window.Auth?.user;
        if (!user?.userId) {
            Utils.showToast('Sign in to share', 'Sign in with Roblox to share your lists.', 'info');
            return;
        }
        const custom = this.currentCustomList();
        if (custom) return this.shareCustomList(custom);
        const btn = document.querySelector('.ml-share');
        if (btn?.disabled) return;
        if (btn) btn.disabled = true;
        try {
            const list = this.currentListMode === 'favorites' ? 'favorites' : 'wishlist';
            const names = list === 'favorites' ? this.favorites : this.wishlist;
            await this.ensureItemsLoaded();
            const items = names.map(name => this.allItems.find(i => i.name === name)).filter(Boolean);
            const { shareWishlist } = await import('/js/components/wishlist-card.js?v=5');
            await shareWishlist({
                user: {
                    userId: user.userId,
                    displayName: user.displayName,
                    username: user.username,
                    avatarUrl: user.avatarUrl,
                },
                items,
                totalCount: names.length,
                list,
                isOwner: true,
                formatPrice: (p) => this.convertPrice(p),
                token: localStorage.getItem('auth_token'),
            });
        } catch (e) {
            console.error('Share wishlist failed:', e);
            Utils.showToast('Could not share', 'Something went wrong. Try again.', 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async switchListMode(mode, { open = true } = {}) {
        this.currentListMode = mode;
        this.toggleListEdit(false);
        const panel = document.querySelector('.stats-content.ml');
        if (panel && open) panel.dataset.view = 'list';
        await this.updateStatsIfOpen();
        panel?.querySelector('.ml-main')?.scrollTo?.({ top: 0 });
        if (panel && this.mlPhone()) panel.scrollTo({ top: 0 });
        const list = document.getElementById('wishlist-items');
        if (list) {
            list.classList.remove('list-in-left', 'list-in-right');
            void list.offsetWidth;
            list.classList.add('list-in-right');
        }
    }

    /* ---------- My Lists ---------- */

    modeItems() {
        if (this.currentListMode === 'wishlist') return this.wishlist;
        if (this.currentListMode === 'favorites') return this.favorites;
        return this.currentCustomList()?.items || [];
    }

    currentCustomList() {
        if (!this.currentListMode.startsWith('list:')) return null;
        const id = this.currentListMode.slice(5);
        return this.customLists.find(l => l.id === id) || null;
    }

    mlEsc(t) {
        return String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    /* A list's picture: the one they uploaded, or its first 4 items. */
    listCoverHTML(list, cls = '', size = 120) {
        const esc = (t) => this.mlEsc(t);
        if (list.image) return `<span class="ml-cover ${cls}"><img class="ml-cover-own" src="${esc(list.image)}" alt="" loading="lazy"></span>`;
        // Nothing in it yet: a soft icon instead of four blank squares
        const soft = {
            wishlist: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z',
            favorites: 'M12 20s-7.5-4.6-9-9.2C1.9 7.300 4 4.500 7 4.500c2 0 3.700 1.100 5 3 1.300-1.900 3-3 5-3 3 0 5.100 2.800 4 6.300-1.500 4.600-9 9.200-9 9.200z',
        }[list.kind];
        if (soft && !(list.items || []).length) return `<span class="ml-cover ml-cover-empty ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${soft}"/></svg></span>`;
        if (list.id && !(list.items || []).length) return `<span class="ml-cover ml-cover-empty ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.4L5 21V4.5A1.5 1.5 0 0 1 6.5 3z"/><path d="M12 7.3v6.4M8.8 10.5h6.4"/></svg></span>`;
        const cells = (list.items || []).slice(0, 4).map(n => {
            const it = this.allItems.find(i => i.name === n);
            const src = it?.img ? (Utils.getOptimizedImage(it.img, { width: size, height: size, format: 'webp', fit: 'scale-down' }) || it.img) : '';
            // Titles have no picture, just their own art (an SVG).
            // Its gradients etc. get their own ids, or a second copy of the same
            // title on the page would point at the first one's and draw black.
            const art = src ? `<img src="${esc(src)}" alt="" loading="lazy">` : (it?.svg && /^\s*<svg[\s>]/i.test(it.svg) ? this.uniqueSvgIds(it.svg) : '');
            return `<i${it ? ` title="${esc(it.name)}"` : ''}>${art}</i>`;
        });
        while (cells.length < 4) cells.push('<i></i>');
        return `<span class="ml-cover ml-collage ${cls}">${cells.join('')}</span>`;
    }

    uniqueSvgIds(svg) {
        const p = `c${(this._svgIdN = (this._svgIdN || 0) + 1)}-`;
        return svg.replace(/\bid="([^"]+)"/g, (m, id) => `id="${p}${id}"`)
            .replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${p}${id})`)
            .replace(/href="#([^"]+)"/g, (m, id) => `href="#${p}${id}"`);
    }

    listTotal(names) {
        let total = 0;
        for (const n of names) {
            const it = this.allItems.find(i => i.name === n);
            if (it && it.price && it.price !== '0') total += this.parsePriceValue(it.price) || 0;
        }
        return total;
    }

    mlRobux(n) {
        return `<span class="ml-rbx"><svg viewBox="0 0 16.6 18" aria-hidden="true"><use href="#ml-rbx"/></svg>${Number(n).toLocaleString()}</span>`;
    }

    /* The lists: Inventory (soon), Wishlist, Liked, yours, New list.
       Rows down the side on PC, a grid of covers on phones. */
    renderListChips() {
        const nav = document.getElementById('ml-nav');
        if (!nav) return;
        const esc = (t) => this.mlEsc(t);
        const n = (c) => `${c} item${c === 1 ? '' : 's'}`;
        const cur = this.currentListMode;
        const STAR = '<svg viewBox="0 0 24 24" class="ml-glyph ml-star" aria-hidden="true"><path d="M22 9.81a1 1 0 0 0-.83-.69l-5.7-.78-2.59-4.81a1 1 0 0 0-1.76 0L8.57 8.34l-5.7.78a1 1 0 0 0-.82.69 1 1 0 0 0 .28 1l4.09 3.73-1 5.24a1 1 0 0 0 1.46 1.12L12 18.38l5.12 2.52a1 1 0 0 0 .44.1 1 1 0 0 0 1-1.18l-1-5.24 4.09-3.73A1 1 0 0 0 22 9.81"/></svg>';
        const HEART = '<svg viewBox="0 -1 34 31" class="ml-glyph ml-heart" aria-hidden="true"><path d="M31.272 2C27.936-1.643 21.067-.087 17.099 5.555 12.074-.505 6.071-1.643 2.726 2c-9.312 10.141 10.62 24.717 14.234 26.356l.084.048v-.048C20.655 26.717 40.584 12.141 31.272 2"/></svg>';
        const BOX = '<i class="ml-bag" aria-hidden="true"></i>';
        const row = (mode, cover, name, sub, extra = '') => `
            <button type="button" class="ml-row${cur === mode ? ' active' : ''}" data-mode="${esc(mode)}"${extra}>
                ${cover}
                <span class="ml-row-text"><span class="ml-row-name">${name}</span><span class="ml-row-sub">${sub}</span></span>
            </button>`;
        const defaults = [
            ['wishlist', 'Wishlist', STAR, this.wishlist],
            ['favorites', 'Liked', HEART, this.favorites],
        ].map(([mode, name, glyph, names]) => row(mode,
            `<span class="ml-tile">${glyph}</span>${this.listCoverHTML({ items: names, kind: mode }, 'ml-phone-only')}`,
            `<span class="ml-phone-only">${glyph}</span>${name}`,
            !names.length ? 'Empty' : `${n(names.length)}<span class="ml-phone-only"> · ${this.mlRobux(this.listTotal(names))}</span>`));
        const mine = this.customLists.map(l => row(`list:${l.id}`,
            this.listCoverHTML(l),
            `${esc(l.name)}${l.is_public ? '<span class="ml-dot" title="Public"></span>' : ''}`,
            `${l.items.length ? n(l.items.length) : 'Empty'}${l.is_public ? '<span class="ml-pc-only ml-pub"> · Public</span>' : ''}${l.show_value && l.items.length ? `<span class="ml-phone-only"> · ${this.mlRobux(this.listTotal(l.items))}</span>` : ''}`));
        nav.innerHTML = `
            <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><path id="ml-rbx" fill="currentColor" fill-rule="evenodd" d="M6.251 6.993v3.999h4.025V6.99Zm-.156-4.689c1.917-1.213 2.507-1.154 4.484.034l3.37 2.027c.648.43 1.255.949 1.157 2.077v4.444c.009 1.578-.127 2.032-1.065 2.656l-3.492 2.052c-2.118 1.195-2.219 1.353-4.55.001l-3.28-1.913c-.886-.562-1.373-1.115-1.315-2.45V6.733c-.025-1.63.458-1.874 1.242-2.405Zm.395 1.298c1.287-.804 1.855-1.088 3.612.034l2.777 1.641c.568.423.954.838.96 1.652v3.952c-.007.705-.271 1.405-.9 1.77l-2.813 1.684c-1.786.942-1.799 1.004-3.127.287l-3.22-1.835c-.658-.474-1.038-.651-1.006-2.009V7.131c.005-1.044.193-1.432.991-1.952ZM5.605.944C7.71-.331 8.871-.345 11.011.985l4.062 2.444c.646.363 1.512 1.515 1.528 2.588v5.847c.003 1.055-.645 2.014-1.424 2.63l-4.178 2.501c-1.843 1.087-3.052 1.56-5.486.002l-3.928-2.348C.71 14.043-.006 13.267 0 11.695V6.272c.033-1.551.668-2.233 1.498-2.899Z"/></defs></svg>
            ${row('inventory', `<span class="ml-tile ml-tile-soon">${BOX}</span>`, 'Inventory <span class="ml-soon">SOON</span>', 'Your Roblox items', ' disabled aria-disabled="true"')}
            <hr class="ml-sep">
            ${defaults.join('')}
            ${mine.join('')}
            <button type="button" class="ml-row ml-new" data-new="1">
                <span class="ml-tile ml-tile-new"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span>
                <span class="ml-row-text"><span class="ml-row-name">New list</span></span>
            </button>`;
        nav.onclick = (e) => {
            const b = e.target.closest('.ml-row');
            if (!b || b.disabled) return;
            if (b.dataset.new) return this.newListFromPanel();
            this.switchListMode(b.dataset.mode);
        };
    }

    async newListFromPanel() {
        if (!this.isLoggedIn) {
            Utils.showToast?.('Sign in first', 'Sign in with Roblox to make your own lists.', 'info');
            return;
        }
        const made = await this.editCustomList(null);
        if (made) this.switchListMode(`list:${made.id}`);
    }

    /* Above the items: cover, name, description, who can see it, Share / bin / edit. */
    renderCustomHead(custom) {
        const head = document.getElementById('ml-head');
        if (!head) return;
        const esc = (t) => this.mlEsc(t);
        const mode = this.currentListMode;
        const names = this.modeItems();
        let cover, name, desc = '', status = '';
        if (custom) {
            cover = this.listCoverHTML(custom, 'ml-head-cover', 160);
            name = esc(custom.name);
            desc = custom.description ? `<p class="ml-desc">${esc(custom.description)}</p>` : '';
            status = custom.is_public
                ? '<span class="ml-status is-public">Public</span>'
                : '<span class="ml-status">Private · only you</span>';
        } else {
            cover = this.listCoverHTML({ items: names, kind: mode }, 'ml-head-cover', 160);
            name = mode === 'favorites' ? 'Liked' : 'Wishlist';
            status = mode === 'favorites'
                ? '<span class="ml-status">Items you hearted</span>'
                : '<span class="ml-status">Shows on your profile</span>';
        }
        head.innerHTML = `
            <button type="button" class="ml-icon-btn ml-back" aria-label="All lists"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
            ${cover}
            <div class="ml-head-text"><h2>${name}</h2>${desc}${status}</div>
            <div class="ml-actions">
                <button type="button" class="ml-share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>Share</button>
                <button type="button" class="ml-icon-btn ml-bin" aria-pressed="false" aria-label="Remove items" title="Remove items"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg></button>
                ${mode === 'wishlist' ? `<button type="button" class="ml-icon-btn ml-stars" aria-pressed="${this.wishStars ? 'true' : 'false'}" aria-label="Stars on wishlist items" title="Show a star on wishlist items around the site"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg></button>` : ''}
                ${custom ? '<button type="button" class="ml-icon-btn ml-more" aria-label="Edit list" title="Edit list"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button>' : ''}
                <button type="button" class="ml-icon-btn ml-close ml-pc-only" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
            </div>`;
        head.querySelector('.ml-back').onclick = () => {
            this.toggleListEdit(false);
            document.querySelector('.stats-content.ml').dataset.view = 'grid';
        };
        head.querySelector('.ml-share').onclick = () => this.shareMyList();
        head.querySelector('.ml-bin').onclick = () => this.toggleListEdit();
        head.querySelector('.ml-close').onclick = () => this.closeStats();
        head.querySelector('.ml-stars')?.addEventListener('click', (e) => {
            this.setWishStars(!this.wishStars);
            e.currentTarget.setAttribute('aria-pressed', this.wishStars ? 'true' : 'false');
            Utils.showToast(this.wishStars ? 'Stars on ⭐' : 'Stars off', this.wishStars ? 'Wishlist items now show a star.' : 'Wishlist stars hidden.', 'info');
        });
        head.querySelector('.ml-more')?.addEventListener('click', () => this.editCustomList(custom));
    }

    /* Shrinks a picked picture to a 512px square-ish WebP before it goes up. */
    async shrinkCover(file) {
        const bmp = await createImageBitmap(file);
        const max = 512, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        return await new Promise(r => c.toBlob(r, 'image/webp', 0.86));
    }

    /* Make or edit a list: name, description, picture, total on/off, public/private. */
    editCustomList(list) {
        return new Promise((resolve) => {
            document.querySelector('.list-editor-backdrop')?.remove();
            const esc = (t) => this.mlEsc(t);
            const wrap = document.createElement('div');
            wrap.className = 'list-editor-backdrop';
            const collage = this.listCoverHTML({ items: list ? list.items : [] }, '', 100);
            wrap.innerHTML = `
                <form class="list-editor" role="dialog" aria-modal="true" aria-label="${list ? 'Edit list' : 'New list'}">
                    <h2>${list ? 'Edit list' : 'New list'}</h2>
                    <div class="le-top">
                        <div class="le-pic${list?.image ? ' has-own' : ''}">
                            <button type="button" class="le-pic-btn" aria-label="Change picture">
                                <span class="le-pic-art">${list?.image ? `<img class="le-own" src="${esc(list.image)}" alt="">` : collage}</span>
                                <span class="le-pic-pen" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg></span>
                            </button>
                            <button type="button" class="le-pic-reset" aria-label="Use the first 4 items"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
                            <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
                        </div>
                        <label class="le-field le-name"><span>Name</span><input name="name" maxlength="40" required value="${esc(list?.name)}" placeholder="e.g. Pets I want" autocomplete="off"></label>
                    </div>
                    <label class="le-field"><span>Description <small>(optional)</small></span><textarea name="description" maxlength="200" rows="2" placeholder="What's this list for?">${esc(list?.description)}</textarea></label>
                    <label class="le-switch"><span class="le-switch-text"><strong>Show total value</strong></span>
                        <input type="checkbox" name="show_value" ${!list || list.show_value ? 'checked' : ''}><i aria-hidden="true"></i></label>
                    <label class="le-switch le-switch--public"><span class="le-switch-text"><strong>Public</strong><small>Shows on your account, and anyone with the link can see it. Off = only you.</small></span>
                        <input type="checkbox" name="is_public" ${list?.is_public ? 'checked' : ''}><i aria-hidden="true"></i></label>
                    <div class="list-editor-actions">
                        ${list ? '<button type="button" class="list-editor-delete">Delete</button>' : ''}
                        <button type="button" class="list-editor-cancel">Cancel</button>
                        <button type="submit" class="list-editor-save">${list ? 'Save' : 'Make list'}</button>
                    </div>
                </form>`;
            document.body.appendChild(wrap);
            const form = wrap.querySelector('form');
            if (!this.mlPhone()) form.querySelector('input[name="name"]').focus();
            // undefined = leave the picture alone, null = back to the 4 items, Blob = new upload
            let pic;
            const picBox = form.querySelector('.le-pic');
            const art = picBox.querySelector('.le-pic-art');
            const fileIn = picBox.querySelector('input[type="file"]');
            picBox.querySelector('.le-pic-btn').onclick = () => fileIn.click();
            picBox.querySelector('.le-pic-reset').onclick = () => {
                pic = null;
                art.innerHTML = collage;
                picBox.classList.remove('has-own');
            };
            fileIn.onchange = async () => {
                const f = fileIn.files?.[0];
                if (!f) return;
                try {
                    const blob = await this.shrinkCover(f);
                    if (!blob) throw new Error();
                    pic = blob;
                    art.innerHTML = `<img class="le-own" src="${URL.createObjectURL(blob)}" alt="">`;
                    picBox.classList.add('has-own');
                } catch { Utils.showToast?.("Couldn't use that picture", 'Try a PNG, JPG or WebP.', 'error'); }
                fileIn.value = '';
            };
            const done = (val) => { wrap.classList.add('closing'); setTimeout(() => wrap.remove(), 160); document.removeEventListener('keydown', onKey); resolve(val); };
            const onKey = (e) => { if (e.key === 'Escape') done(null); };
            document.addEventListener('keydown', onKey);
            wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) done(null); });
            form.querySelector('.list-editor-cancel').onclick = () => done(null);
            form.querySelector('.list-editor-delete')?.addEventListener('click', async () => {
                if (!(await window.emAsk({ title: `Delete "${list.name}"?`, message: "This can't be undone.", ok: 'Delete', danger: true }))) return;
                try {
                    await this.listsApi(`/${list.id}`, { method: 'DELETE' });
                    const names = list.items.slice();
                    this.customLists = this.customLists.filter(l => l.id !== list.id);
                    names.forEach(n => this.updateCatalogItemButtons(n));
                    done(null);
                    this.switchListMode('wishlist', { open: !this.mlPhone() });
                    if (this.mlPhone()) document.querySelector('.stats-content.ml').dataset.view = 'grid';
                } catch (err) { Utils.showToast?.('Not deleted', err.message, 'error'); }
            });
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const fd = new FormData(form);
                const body = {
                    name: String(fd.get('name') || '').trim(),
                    description: String(fd.get('description') || '').trim(),
                    show_value: fd.get('show_value') === 'on',
                    is_public: fd.get('is_public') === 'on',
                };
                const save = form.querySelector('.list-editor-save');
                save.disabled = true;
                try {
                    let saved;
                    if (list) ({ list: saved } = await this.listsApi(`/${list.id}`, { method: 'PATCH', body }));
                    else {
                        ({ list: saved } = await this.listsApi('', { method: 'POST', body }));
                        this.customLists.push(saved);
                    }
                    // The list is saved by now; a picture that fails doesn't undo it
                    // (or the next tap would make a second list).
                    try {
                        if (pic instanceof Blob) ({ list: saved } = await this.listsApi(`/${saved.id}/cover`, { method: 'PUT', body: pic }));
                        else if (pic === null && list?.image) ({ list: saved } = await this.listsApi(`/${saved.id}/cover`, { method: 'DELETE' }));
                    } catch (err) {
                        Utils.showToast?.('Picture not saved', err.message, 'error');
                    }
                    const target = this.customLists.find(l => l.id === saved.id);
                    Object.assign(target, saved);
                    done(target);
                    if (list) this.switchListMode(`list:${target.id}`);
                } catch (err) {
                    save.disabled = false;
                    Utils.showToast?.('Not saved', err.message, 'error');
                }
            });
        });
    }

    async shareCustomList(list) {
        if (!list.is_public) {
            Utils.showToast?.('This list is private', 'Turn on "Public" to share it.', 'info');
            return this.editCustomList(list);
        }
        const url = `${location.origin}/list/${list.id}`;
        try {
            if (navigator.share && matchMedia('(pointer: coarse)').matches) {
                await navigator.share({ title: list.name, url });
            } else {
                await navigator.clipboard.writeText(url);
                Utils.showToast?.('Link copied', url, 'success');
            }
        } catch { /* share sheet closed */ }
    }

    viewAllInCatalog() {
        // Your own lists open as a "List name" search, so you can sort and filter them
        const custom = this.currentListMode.startsWith('list:') ? this.currentCustomList() : null;
        if (custom) {
            const q = `"${custom.name}"`;
            const bar = document.getElementById('search-bar');
            if (bar && typeof this.applyFilters === 'function' && location.pathname.startsWith('/catalog')) {
                this.closeStats?.();
                this.pickedListId = custom.id;
                bar.value = q;
                this.filters.search = q.toLowerCase();
                this.applyFilters();
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            window.location.href = `/catalog?q=${encodeURIComponent(q)}&list=${encodeURIComponent(custom.id)}`;
            return;
        }
        // Wishlist / Liked: the catalog's own filter
        window.location.href = `/catalog?filter=${this.currentListMode}`;
    }

    async updateStatsIfOpen() {
        if (!document.getElementById('stats-dashboard').classList.contains('show')) return;

        const wishlistDiv = document.getElementById('wishlist-items');
        // Switching tabs while a list is still loading starts a second run of
        // this function. Only the newest run may draw, or the first one would
        // finish later and put the wrong list under the tab.
        const run = this._statsRun = (this._statsRun || 0) + 1;
        const itemsToShow = this.modeItems();
        const custom = this.currentCustomList();
        if (this.currentListMode.startsWith('list:') && !custom) { this.switchListMode('wishlist'); return; }
        // Covers and totals need the item list, so it loads first.
        const allItemsSet = new Set(this.allItems.map(i => i.name));
        const everyList = [this.wishlist, this.favorites, ...this.customLists.map(l => l.items)].flat();
        if (everyList.some(name => !allItemsSet.has(name))) {
            wishlistDiv.innerHTML = '<div class="ml-loading">Loading items…</div>';
            await this.ensureItemsLoaded();
            if (run !== this._statsRun) return;
        }
        this.renderListChips();
        this.renderCustomHead(custom);

        // Update wishlist or favorites based on mode
        wishlistDiv.innerHTML = '';
        let totalValue = 0;

        itemsToShow.forEach(itemName => {
            const item = this.allItems.find(i => i.name === itemName);
            if (item) {
                const div = document.createElement('div');
                div.className = 'item';
                div.title = item.name;
                div.innerHTML = `
                    <small class="item-name">${item.name}</small>
                    <button type="button" class="remove-wishlist">×</button>
                `;
                fitItemName(div.querySelector('.item-name'), item.name);

                if (item.img) {
                    const img = document.createElement('img');
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    img.className = 'itemimg';

                    img.alt = item.name || '';
                    // Use optimized image for wishlist items (thumbnail size)
                    img.src = Utils.getOptimizedImage(item.img, { width: 70, height: 70, format: 'webp', fit: 'scale-down' }) || item.img;
                    Utils.protectImage(img);
                    div.appendChild(img);
                } else if (item.svg) {
                    div.insertAdjacentHTML('beforeend', this.uniqueSvgIds(item.svg));
                }

                div.insertAdjacentHTML('beforeend', this.itemPriceHTML(item));

                div.querySelector('.remove-wishlist').setAttribute('aria-label', `Remove ${item.name}`);
                const removeFromList = () => {
                    if (custom) this.toggleCustomList(custom.id, item.name);
                    else if (this.currentListMode === 'wishlist') this.toggleWishlist(item.name);
                    else this.toggleFavorite(item.name);
                };
                div.querySelector('.remove-wishlist').onclick = (e) => {
                    e.stopPropagation();
                    removeFromList();
                };
                div.onclick = () => {
                    // While the bin is on, a tap anywhere on the item removes it.
                    if (div.closest('.stats-content.editing')) {
                        removeFromList();
                        return;
                    }
                    // Swiping stays inside this list (it used to jump to the
                    // page's own rows, like New Items on Home).
                    const listItems = itemsToShow.map(n => this.allItems.find(i => i.name === n)).filter(Boolean);
                    this.modal.open(item, null, listItems);
                };
                wishlistDiv.appendChild(div);

                if (item.price !== '0') {
                    totalValue += this.parsePriceValue(item.price);
                }
            }
        });

        if (itemsToShow.length === 0) {
            const isWish = this.currentListMode === 'wishlist';
            const head = custom ? 'This list is empty' : `Your ${isWish ? 'wishlist' : 'liked items'} is empty`;
            const touch = matchMedia('(pointer: coarse)').matches;
            const tip = custom || isWish
                ? (touch ? 'Tap the save button on any item, or long-press it, to pick a list.'
                         : 'Click the save button on any item, or right-click it, to pick a list.')
                : `${touch ? 'Tap' : 'Click'} the heart on any item to keep the ones you like here.`;
            wishlistDiv.innerHTML = `<div class="empty list-empty">
                <strong>${head}</strong>
                <span>${tip}</span>
                <a class="list-empty-cta" href="/catalog">Browse the Catalog</a>
            </div>`;
        }

        document.getElementById('wishlist-value').textContent = totalValue.toLocaleString();
        const count = document.getElementById('ml-count');
        if (count) count.textContent = `${itemsToShow.length} item${itemsToShow.length === 1 ? '' : 's'}`;
        const foot = document.querySelector('.ml-foot');
        if (foot) {
            // Your own lists can hide their total; View all is for Wishlist / Liked.
            foot.classList.toggle('no-value', !!custom && !custom.show_value);
            foot.classList.toggle('is-custom', !!custom);
        }

        // Update recently viewed
        const recentDiv = document.getElementById('recent-viewed-items');
        recentDiv.innerHTML = '';

        this.recentlyViewed.slice(0, 3).forEach(itemName => {
            const item = this.allItems.find(i => i.name === itemName);
            if (item) {
                const div = document.createElement('div');
                div.className = 'item';
                div.title = item.name;
                div.innerHTML = `<small class="item-name" style="z-index:2;font-size:10px;margin-top:5px;">${item.name}</small>`;
                fitItemName(div.querySelector('.item-name'), item.name, 10);
                if (item.img) {
                    const img = document.createElement('img');
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    img.className = 'itemimg';

                    img.alt = item.name || '';
                    // Use optimized image for favorites list (thumbnail size)
                    img.src = Utils.getOptimizedImage(item.img, { width: 70, height: 70, format: 'webp', fit: 'scale-down' }) || item.img;
                    Utils.protectImage(img);
                    div.appendChild(img);
                } else if (item.svg) {
                    div.insertAdjacentHTML('beforeend', this.uniqueSvgIds(item.svg));
                }

                div.insertAdjacentHTML('beforeend', this.itemPriceHTML(item));


                div.onclick = () => {
                    this.modal.open(item);
                };
                recentDiv.appendChild(div);
            }
        });
    }

    async selectTax(taxMode, { persist = true } = {}) {
        this.taxMode = taxMode;

        if (persist) {
            if (this.isLoggedIn) {
                await Utils.saveToAccount('taxMode', taxMode);
            } else {
                Utils.saveToStorage('taxMode', taxMode);
            }
        }

        document.querySelectorAll('.tax-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tax === taxMode);
        });

        const labels = { 'nt': 'Flat', 'gp': 'Gamepass', 'wt': 'Shop Stand' };
        const taxLabel = document.getElementById('tax-label');
        if (taxLabel) taxLabel.textContent = labels[taxMode];

        // Re-render all displayed items
        const items = Array.from(document.querySelectorAll('.item'));
        items.forEach(el => {
            const itemName = el.querySelector('.item-name')?.textContent;
            const item = this.allItems.find(i => i.name === itemName);
            if (item) {
                const priceEl = el.querySelector('.item-price');
                if (priceEl && Utils.hasPrice(item.price)) {
                    priceEl.textContent = this.convertPrice(item.price);
                    if (!item.unstable) {
                        const tip = this.priceTooltip(item.price);
                        priceEl.classList.toggle('has-tier-tooltip', !!tip);
                        if (tip) priceEl.title = tip; else priceEl.removeAttribute('title');
                    }
                }
            }
        });

        // Update modal if open
        if (this.modal.isOpen && this.modal.currentItem) {
            this.modal.updatePriceDisplay();
        }

        // Update stats if open
        this.updateStatsIfOpen();
    }

    convertPrice(price) {
        if (price == null || String(price).trim().toLowerCase() === 'null') return '';
        if (!price || price.toLowerCase() === 'o/c') return price;

        // Items show their ACTUAL stored value — flats stay flat (a 20K item
        // is "20k", never a "20-25K" band), ranges are the rater-assigned
        // range, and a trailing "+" is preserved (its meaning is explained by
        // the valueTiers.js tooltip / legend page).
        const str = String(price);
        const hasPlus = str.includes('+');
        const cleanStr = str.replace('+', '');

        const parseAndConvert = (priceStr) => {
            if (priceStr.includes('-')) {
                const parts = priceStr.split('-').map(p => {
                    const num = this.parsePriceValue(p.trim());
                    return this.applyTax(num);
                });
                return parts.map(n => this.formatPriceValue(n)).join('-');
            } else {
                const num = this.parsePriceValue(priceStr);
                const converted = this.applyTax(num);
                return this.formatPriceValue(converted);
            }
        };

        return parseAndConvert(cleanStr) + (hasPlus ? '+' : '');
    }

    // Tooltip text for a stored price: explains the trailing "+" when the
    // value has one, "Owner's Choice" for O/C, null otherwise.
    priceTooltip(price) {
        return tooltipForPrice(price, this.taxMode);
    }

    // Shared markup for an item's price chip (wishlist/list views). Renders the
    // value via convertPrice and attaches the "+"/O-C tooltip (or the unstable
    // warning, which takes precedence) as a native title.
    itemPriceHTML(item) {
        if (item.price === '' || item.price == null || String(item.price).toLowerCase() === 'null') return '';
        const hidden = item.price == '0' ? 'opacity: 0; height: 16px;' : '';
        let cls = 'item-price';
        let title = '';
        if (item.unstable) {
            cls += ' unstable';
            title = ` title="${UNSTABLE_TOOLTIP}"`;
        } else {
            const tip = this.priceTooltip(item.price);
            if (tip) { cls += ' has-tier-tooltip'; title = ` title="${tip}"`; }
        }
        const mark = item.unstable ? '<span class="unstable-mark">!</span>' : '';
        return `<div class="${cls}"${title} style="${hidden}">${this.convertPrice(Utils.formatPrice(item.price))}${mark}</div>`;
    }

    parsePriceValue(str) {
        str = str.toLowerCase();
        if (str.endsWith('k')) return parseFloat(str) * 1000;
        if (str.endsWith('m')) return parseFloat(str) * 1_000_000;
        return parseFloat(str) || 0;
    }

    applyTax(num) {
        if (this.taxMode === 'wt') return Math.round(num / 0.6);
        if (this.taxMode === 'gp') return Math.round(num / 0.7);
        return num;
    }

    formatPriceValue(num) {
        if (num >= 1_000_000) {
            let val = (num / 1_000_000).toFixed(1);
            val = val.replace(/\.0$/, '');
            return val + 'M';
        } else if (num >= 1000) {
            let val = (num / 1000).toFixed(1);
            val = val.replace(/\.0$/, '');
            return val + 'k';
        }
        return num.toLocaleString();
    }

}

// ==================== PARTICLE SYSTEM ====================
class ParticleSystem {
    constructor(canvas) {
        this.canvas = canvas;

        if (!this.canvas) return;

        this.ctx = this.canvas.getContext('2d');
        this.particles = [];
        this.setupCanvas();
        this.animate();
    }

    setupCanvas() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        // ✅ Debounce resize
        let resizeTimeout;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                this.canvas.width = window.innerWidth;
                this.canvas.height = window.innerHeight;
            }, 150);
        });
    }

    createParticles(x, y, colors = ['#ff0000', '#ff4444', '#ff8888', '#ffaaaa']) {
        for (let i = 0; i < 20; i++) {
            this.particles.push({
                x: x,
                y: y,
                vx: (Math.random() - 0.5) * 8,
                vy: (Math.random() - 0.5) * 8,
                size: Math.random() * 3 + 2,
                color: colors[Math.floor(Math.random() * colors.length)],
                life: 1.0
            });
        }
        this.animate();
    }

    animate() {
        if (this.particles.length === 0) {
            return; // ✅ Stop animation when no particles
        }
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];

            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.2;
            p.life -= 0.03;

            if (p.life <= 0) {
                this.particles.splice(i, 1);
                continue;
            }

            this.ctx.globalAlpha = p.life;
            this.ctx.fillStyle = p.color;
            this.ctx.fillRect(p.x, p.y, p.size, p.size);
        }

        if (this.particles.length > 0) {
            this.animationFrame = requestAnimationFrame(() => this.animate());
        }
    }
}


export { BaseApp, ParticleSystem };
