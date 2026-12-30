/* Split out of the old js/script.js (see git history). Loaded via js/core/bridge.js. */
import { Utils } from '../core/utils.js';
import { tooltipForPrice, UNSTABLE_TOOLTIP } from '../core/valueTiers.js';
import { isStaffItem } from './item-card.js?v=8';

// ==================== PRICE GRAPH ====================
const PriceGraph = {
    createGraph(priceHistory, canvasId) {
        if (!priceHistory || priceHistory.length < 2) return null;

        // Filter out entries with 0 price (initial entries)
        priceHistory = priceHistory.filter(h => h.price !== 0 && h.price !== '0');

        // Re-check if we still have enough data points after filtering
        if (priceHistory.length < 2) return null;

        const canvas = document.createElement('canvas');
        canvas.id = canvasId;
        canvas.style.cssText = 'width: 100%; height: 200px;';

        requestAnimationFrame(() => {
            const ctx = canvas.getContext('2d');

            new Chart(ctx, {
                type: 'line',
                data: {
                    labels: priceHistory.map(h => new Date(h.timestamp)),
                    datasets: [{
                        label: 'Price',
                        data: priceHistory.map(h => h.price),
                        borderColor: '#3b82f6',
                        backgroundColor: 'rgba(59, 130, 246, 0.2)',
                        borderWidth: 3,
                        tension: 0.4,
                        fill: true,
                        pointRadius: 5,
                        pointHoverRadius: 7,
                        pointBackgroundColor: '#3b82f6',
                        pointBorderColor: '#fff',
                        pointBorderWidth: 2,
                        pointHoverBackgroundColor: '#fff',
                        pointHoverBorderColor: '#3b82f6'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: 'rgba(0, 0, 0, 0.8)',
                            padding: 12,
                            titleColor: '#ffffffa1',
                            bodyColor: '#fff',
                            displayColors: false,
                            callbacks: {
                                title: (items) => {
                                    const date = new Date(items[0].parsed.x);
                                    return date.toLocaleDateString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric'
                                    });
                                },
                                label: (context) => {
                                    const item = priceHistory[context.dataIndex];
                                    return [
                                        `Price: ${Utils.formatPrice(item.price)}`, 
                                        ''//item.admin ? `Changed by: ${item.admin}` : ''
                                    ].filter(Boolean);
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            type: 'time',
                            time: {
                                unit: 'day',
                                displayFormats: { day: 'MMM d' }
                            },
                            grid: { color: 'rgba(255, 255, 255, 0.25)' },
                            ticks: { color: 'rgba(255, 255, 255, 0.7)' }
                        },
                        y: {
                            beginAtZero: true,
                            grid: { color: 'rgba(255, 255, 255, 0.25)' },
                            ticks: {
                                color: 'rgba(255, 255, 255, 0.7)',
                                callback: (value) => Utils.formatPrice(value)
                            }
                        }
                    },
                    interaction: {
                        intersect: false,
                        mode: 'index'
                    }
                }
            });
        });

        return canvas;
    }
};

class ItemModal {
    constructor(catalog) {
        this.catalog = catalog;
        this.isOpen = false;
        this.currentItem = null;
        this.currentIndex = -1;

        this.displayed = [];
        this.elements = {};
        this.init();
    }

    init() {
        this.createModal();
        this.setupEventListeners();
    }

    createModal() {
        // Create modal HTML
        const modalHTML = `
        <div id="item-modal" class="item-modal">
            <div class="modal-overlay"></div>
            <button class="modal-nav modal-prev"></button>
            <button class="modal-nav modal-next"></button>

            <div class="modal-peek" aria-hidden="true"></div>

            <div class="modal-container">
                <div class="modal-glare" aria-hidden="true"></div>
                <div class="modal-dim" aria-hidden="true"></div>
                <!-- Credits displayed vertically on the right -->
                
                <div class="modal-content-wrapper">
                    <!-- Front Side -->
                    <div class="modal-content modal-front">
                    <div class="modal-credits-clip" aria-hidden="true"><div class="modal-credits" id="modal-credits"></div></div>
                        <div class="modal-header">
                            <div class="modal-title-wrapper">
                                <h1 class="modal-title"></h1>
                                <div class="modal-alias" id="modal-alias-front" style="display:none;"></div>
                            <div class="modal-quantity" id="modal-quantity" style="display:none;"></div>
                                </div>
                            <div class="modal-price"></div>
                        </div>

                        <canvas class="modal-image" style="display:none;"></canvas>
                        <div class="modal-svg" style="display:none;"></div>

                        <div class="modal-description"></div>
                        
                        <div class="modal-details"></div>
                        <div class="modal-stamps" aria-hidden="true"></div>
                        <div class="modal-updated" hidden></div>
                        <div class="modal-ribbon" aria-hidden="true" hidden><span>NEW</span></div>
                        <div class="modal-ribbon modal-ribbon--removed" aria-hidden="true" hidden><span>REMOVED</span></div>
                        <div class="modal-tags"></div>
                        
                        
                    </div>

                    <!-- Back Side (Graph & Metadata) -->
                    <div class="modal-content modal-back">
                        <div class="modal-back-header">
                            <h3>Additional Info</h3>
                        </div>


                        <div class="modal-graph-section">
                            <h4>Price History</h4>
                            <div class="modal-graph-container"></div>
                            <div class="modal-last-admin"></div>
                        </div>
                        
                        <div class="modal-metadata-section" style="display:none;">
                            <div class="metadata-item" id="modal-author" style="display:none;">
                                <strong>Author:</strong> <span></span>
                            </div>
                        </div>
                        
                        <div class="modal-lore-section" id="modal-lore-section" style="display:none;">
                            
                            <div class="modal-lore-content" id="modal-lore-content"></div>
                        </div>
                        <div></div>
                    </div>
                </div>

                <!-- Buttons that stay put while the card flips: this layer turns
                     back by exactly as much as the card turns (see modal.css). -->
                <div class="modal-chrome">
                <!-- Flip Button (only shown when back content exists) -->
                <button class="modal-flip-btn hidden">
                    <svg class="flip-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
                    <span class="flip-text">More Info</span>
                </button>
                <div class="modal-actions">
                    <div class="modal-action-wrapper">
                        <button class="modal-action-btn modal-favorite-btn" title="Add to Favorites">
                        </button>
                        <span class="modal-action-count modal-favorite-count">0</span>
                    </div>
                    <div class="modal-action-wrapper">
                        <button class="modal-action-btn modal-wishlist-btn" title="Save to a list">
                        </button>
                    </div>
                </div>
                </div>
            </div>
        </div>
    `;

        document.body.insertAdjacentHTML('beforeend', modalHTML);

        // Cache elements
        this.elements = {
            modal: document.getElementById('item-modal'),
            overlay: document.querySelector('.modal-overlay'),
            container: document.querySelector('.modal-container'),
            contentWrapper: document.querySelector('.modal-content-wrapper'),
            frontContent: document.querySelector('.modal-front'),
            backContent: document.querySelector('.modal-back'),
            title: document.querySelector('.modal-title'),
            price: document.querySelector('.modal-price'),
            image: (() => {
                const canvas = document.querySelector('.modal-image');
                if (canvas) Utils.protectCanvas(canvas);
                return canvas;
            })(),
            svg: document.querySelector('.modal-svg'),
            description: document.querySelector('.modal-description'),
            details: document.querySelector('.modal-details'),
            updated: document.querySelector('.modal-updated'),
            flipBtn: document.querySelector('.modal-flip-btn'),
            prevBtn: document.querySelector('.modal-prev'),
            nextBtn: document.querySelector('.modal-next'),
            wishlistBtn: document.querySelector('.modal-wishlist-btn'),
            favoriteBtn: document.querySelector('.modal-favorite-btn'),
            favoriteCount: document.querySelector('.modal-favorite-count'),
            graphSection: document.querySelector('.modal-graph-section'),
            graphContainer: document.querySelector('.modal-graph-container'),
            lastAdmin: document.querySelector('.modal-last-admin'),
            metadataSection: document.querySelector('.modal-metadata-section'),
            loreSection: document.getElementById('modal-lore-section'),
            loreContent: document.getElementById('modal-lore-content'),
            stamps: document.querySelector('.modal-stamps'),
            tags: document.querySelector('.modal-tags'),
            peek: document.querySelector('.modal-peek'),
            glare: document.querySelector('.modal-glare'),
            dim: document.querySelector('.modal-dim'),
            ribbon: document.querySelector('.modal-ribbon:not(.modal-ribbon--removed)'),
            removedRibbon: document.querySelector('.modal-ribbon--removed'),
            actions: document.querySelector('.modal-actions'),
            quantity: document.getElementById('modal-quantity')
        };
    }

    setupEventListeners() {

        window.addEventListener('popstate', () => {
            this.handleURLParams(true);
        });
        this.handleURLParams();

        // Close events
        this.elements.overlay.addEventListener('click', () => this.close());

        // Navigation
        this.elements.prevBtn.addEventListener('click', () => this.navigate(-1));
        this.elements.nextBtn.addEventListener('click', () => this.navigate(1));

        // Flip button
        this.elements.flipBtn.addEventListener('click', () => {
            // Flip easing goes on first (with .flip-blur), so the turn starts
            // on it rather than on the tilt's easing.
            this.blurWhileFlipping();
            const isFlipped = this.elements.contentWrapper.classList.toggle('flipped');
            // Hand the transform back to the stylesheet so the flip animates,
            // and keep the hover tilt out of its way until it lands.
            this.elements.container.classList.remove('tilting');
            this.elements.container.style.transform = '';
            this._tiltPausedUntil = performance.now() + 750;
            Utils.haptic();
            // The button hides while the card turns and comes back, with its
            // new label, once the turn has landed.
            const btn = this.elements.flipBtn;
            btn.classList.add('flip-busy');
            this.syncFaces(isFlipped);
            clearTimeout(this._flipBtnTimer);
            this._flipBtnTimer = setTimeout(() => {
                this.updateFlipButton(this.elements.contentWrapper.classList.contains('flipped'));
                btn.classList.remove('flip-busy');
            }, 600);
        });

        // Wishlist and Favorite buttons
        // Save ⭐: pick which lists (Wishlist or your own) the item goes in
        this.elements.wishlistBtn.addEventListener('click', () => {
            if (this.currentItem) {
                const r = this.elements.wishlistBtn.getBoundingClientRect();
                this.catalog.showContextMenu(r.left + r.width / 2, r.top + r.height / 2, this.currentItem);
                this.popButton(this.elements.wishlistBtn);
            }
        });

        this.elements.favoriteBtn.addEventListener('click', () => {
            if (this.currentItem) {
                const rect = this.elements.favoriteBtn.getBoundingClientRect();
                const wasFavorite = this.catalog.favorites.includes(this.currentItem.name);
                this.catalog.toggleFavorite(this.currentItem.name);
                this.updateActionButtons();
                this.popButton(this.elements.favoriteBtn);
                Utils.haptic();
                if (!wasFavorite && this.catalog.particleSystem) {
                    this.catalog.particleSystem.createParticles(rect.left + rect.width / 2, rect.top + rect.height / 2);
                }
            }
        });

        // Keyboard
        document.addEventListener('keydown', (e) => {
            if (!this.isOpen) return;
            // Typing in a field inside the card keeps its own arrow keys.
            if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;

            switch (e.key) {
                case 'Escape': this.close(); break;
                case 'ArrowLeft': e.preventDefault(); this.navigate(-1); break;
                case 'ArrowRight': e.preventDefault(); this.navigate(1); break;
                // The page behind the card shouldn't scroll while it's open.
                case 'ArrowUp': case 'ArrowDown': case 'PageUp': case 'PageDown': case ' ':
                    if (!e.target.closest?.('button, a')) e.preventDefault();
                    break;
            }
        });



        this.setupSwipe();
        this.setupScrollLock();
        this.setupTilt();
        this.setupDoubleTap();
    }

    /* Motion blur for the flip: the faces blur while the card turns and sharpen
       as it lands. The blur goes on the two faces, not the card — a filter on
       the card itself would flatten its 3D and break the flip. */
    blurWhileFlipping() {
        const container = this.elements.container;
        container.classList.remove('flip-blur');
        void container.offsetWidth; // restart the animation on a quick double tap
        container.classList.add('flip-blur');
        clearTimeout(this._flipBlurTimer);
        this._flipBlurTimer = setTimeout(() => container.classList.remove('flip-blur'), 760);
    }

    /* Nothing behind the card scrolls while it's open. `overflow: hidden` on the
       body isn't enough on iOS, so touch moves and wheel turns are swallowed
       unless they happen inside something on the card that really scrolls
       (the back face). */
    setupScrollLock() {
        const scrollableAncestor = (node) => {
            for (let el = node; el && el !== this.elements.modal; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 1) {
                    const overflowY = getComputedStyle(el).overflowY;
                    if (overflowY === 'auto' || overflowY === 'scroll') return el;
                }
            }
            return null;
        };
        const block = (e) => {
            if (!this.isOpen) return;
            if (e.type === 'touchmove' && e.touches.length > 1) return; // pinch-zoom stays
            if (!scrollableAncestor(e.target)) e.preventDefault();
        };
        this.elements.modal.addEventListener('touchmove', block, { passive: false });
        this.elements.modal.addEventListener('wheel', block, { passive: false });
    }

    /* Local-pixel numbers for moving the card. The card is zoomed on phones, so
       a translate of 1px isn't 1px on screen; `scale` converts between them. */
    cardMetrics() {
        // Measuring forces layout three times, so it's done once per screen
        // size rather than at the start of every swipe (that was a hitch).
        const key = `${window.innerWidth}x${window.innerHeight}`;
        if (this._metrics && this._metrics.key === key) return this._metrics;
        const container = this.elements.container;
        // Measured, not computed: browsers disagree on whether a zoomed
        // element reports its width before or after the zoom (on Safari the
        // computed figure made the card trail behind the finger). Nudge the
        // card 100px with no animation and see how far it really moved.
        const before = { transform: container.style.transform, transition: container.style.transition };
        container.style.transition = 'none';
        container.style.transform = 'translateX(0px)';
        const rect = container.getBoundingClientRect();
        const zero = rect.left;
        container.style.transform = 'translateX(100px)';
        const moved = container.getBoundingClientRect().left - zero;
        container.style.transform = before.transform;
        void container.offsetWidth;
        container.style.transition = before.transition;
        const scale = moved > 1 ? moved / 100 : 1;
        const metrics = {
            key,
            scale,
            // Far enough that a resting neighbour sits just past the screen edge.
            spacing: (window.innerWidth / 2 + rect.width / 2 + 14) / scale
        };
        // A card that isn't laid out yet measures as nothing: don't keep that.
        if (rect.width > 0 && moved > 1) this._metrics = metrics;
        return metrics;
    }

    flipPart() {
        return this.elements.contentWrapper.classList.contains('flipped') ? ' rotateY(180deg)' : '';
    }

    /* The neighbour that peeks in from the screen edge while you drag: a light
       stand-in (colour, name, picture) in the real card's box. The real card
       takes over from it the moment the swipe commits. */
    fillPeek(item) {
        const peek = this.elements.peek;
        if (this._peekItem === item) return;
        this._peekItem = item;
        const colors = { gears: '#37cd44', deaths: '#dd592e', titles: '#9a2dd1', pets: '#2766dd', effects: '#f3a425' };
        const style = getComputedStyle(this.elements.container);
        peek.style.width = style.width;
        peek.style.height = style.height;
        peek.style.zoom = style.zoom || '';
        peek.style.backgroundColor = colors[item.category] || '#333';
        peek.textContent = '';
        const inner = document.createElement('div');
        inner.className = 'modal-peek-inner';
        const name = document.createElement('div');
        name.className = 'modal-peek-name';
        name.textContent = item.name;
        inner.appendChild(name);
        if (item.img) {
            const img = document.createElement('img');
            img.alt = '';
            img.draggable = false;
            img.src = Utils.getOptimizedImage(item.img, { width: 800, quality: 90, format: 'webp', fit: 'scale-down' }) || item.img;
            inner.appendChild(img);
        } else if (item.svg) {
            inner.insertAdjacentHTML('beforeend', item.svg);
        }
        peek.appendChild(inner);
        // Shade over the neighbour: dark at the screen edge, clearing as it
        // comes toward the middle. (Its own element so only opacity changes.)
        const dim = document.createElement('div');
        dim.className = 'modal-peek-dim';
        peek.appendChild(dim);
        this._peekDim = dim;
    }

    /* How shaded a card is when it sits `distance` local px from the middle. */
    dimAt(distance, spacing) {
        return Math.max(0, Math.min(1, Math.abs(distance) / spacing)) * 0.62;
    }

    /* A card sitting `x` local px from the middle: slid there, and turned a
       little in depth so it faces the middle (flat once it arrives). */
    sideTransform(x, spacing) {
        const far = Math.max(-1, Math.min(1, x / spacing));
        return `perspective(900px) translateX(${x.toFixed(1)}px) rotateY(${(-far * 16).toFixed(2)}deg)`;
    }

    /* The white ring fades in over most of the way in. */
    ringAt(x, spacing) {
        const near = 1 - Math.min(1, Math.abs(x) / (spacing * 0.7));
        return `rgb(255 255 255 / ${near.toFixed(3)})`;
    }

    hidePeek() {
        this.elements.peek.classList.remove('visible');
        this.elements.peek.style.transform = '';
    }

    /* Touch on the card:
         sideways  → swipe through the deck. The card sticks to the finger and
                     the next one peeks in from the screen edge it will come from.
         downwards → pull the card away to close it.
       Let go early and it springs back. */
    setupSwipe() {
        const container = this.elements.container;
        const overlay = this.elements.overlay;
        const DISTANCE = 70;      // px of travel that commits a swipe
        const FLICK = 0.3;        // px/ms that commits it regardless of travel
        const CLOSE_DISTANCE = 110;
        let startX = 0, startY = 0, startTime = 0, dx = 0, dy = 0, shownX = 0;
        // Where the finger wants the card (targetX, dy) versus where it is drawn
        // (shownX, easedDy). The drawn position eases toward the finger every
        // frame, so quick or shaky movements arrive smoothed instead of jittery.
        let targetX = 0, easedDy = 0;
        let grabX = 0, grabY = 0;     // where the finger holds the card, from its centre
        let shownTransform = '';      // the card's transform as last drawn
        // The card hangs from the finger: its angle is a damped spring chasing
        // a target set by how far and how fast the finger is moving, so it
        // swings behind a quick drag and rocks to rest when the finger stops.
        let angle = 0, spin = 0, vx = 0, lastMoveX = 0, lastMoveT = 0, lastTick = 0, raf = 0, open = true;
        let metrics = { scale: 1, spacing: 400 };
        let mode = null;          // null (undecided) | 'swipe' | 'dismiss' | 'ignore'
        let peekSide = 1;         // which edge the neighbour is peeking from (+1 right, -1 left)

        const scrolledAncestor = (node) => {
            for (let el = node; el && el !== container; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return el;
            }
            return null;
        };

        const draw = () => {
            const shownY = (open ? easedDy : easedDy * 0.25) / metrics.scale;
            // Turning about a point p is turning about the centre plus a shift
            // of p − R(θ)p, which keeps that point of the card under the finger.
            const theta = angle * Math.PI / 180;
            const cos = Math.cos(theta), sin = Math.sin(theta);
            const tx = shownX + grabX - (grabX * cos - grabY * sin);
            const ty = shownY + grabY - (grabX * sin + grabY * cos);
            // A slight lean in depth toward where the card is being carried.
            const leanY = Math.max(-9, Math.min(9, shownX / 16));
            const leanX = Math.max(-6, Math.min(6, -shownY / 26));
            shownTransform = `perspective(900px) translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${angle.toFixed(2)}deg) rotateY(${leanY.toFixed(2)}deg) rotateX(${leanX.toFixed(2)}deg)`;
            container.style.transform = shownTransform + this.flipPart();
        };

        const tick = (now) => {
            raf = 0;
            if (mode !== 'swipe') return;
            const dt = Math.min(0.034, Math.max(0.004, (now - lastTick) / 1000));
            lastTick = now;
            // Ease toward the finger (about a twentieth of a second behind).
            const follow = 1 - Math.exp(-dt * 22);
            shownX += (targetX - shownX) * follow;
            easedDy += (dy - easedDy) * follow;
            carry();
            // Held near the top it swings one way, near the bottom the other.
            const lean = grabY > 0 ? -1 : 1;
            const target = Math.max(-24, Math.min(24, (shownX / 20 + vx * 16) * lean));
            spin += ((target - angle) * 210 - spin * 17) * dt;
            angle += spin * dt;
            // A finger that has stopped moving has no speed left to lean into.
            if (now - lastMoveT > 40) vx *= 0.8;
            draw();
            raf = requestAnimationFrame(tick);
        };

        // Everything that depends on where the card is drawn right now.
        const carry = () => {
            const direction = shownX < 0 ? 1 : -1;
            // The heart and star fade away as the card is carried off.
            this.elements.actions.style.opacity = String(Math.max(0, 1 - Math.abs(shownX) / 110));
            if (open) {
                peekSide = direction;
                this.fillPeek(this.displayed[this.currentIndex + direction]);
                this.elements.peek.classList.remove('settling');
                this.elements.peek.classList.add('visible');
                const peekX = shownX + direction * metrics.spacing;
                this.elements.peek.style.transform = this.sideTransform(peekX, metrics.spacing);
                this.elements.peek.style.outlineColor = this.ringAt(peekX, metrics.spacing);
                if (this._peekDim) this._peekDim.style.opacity = this.dimAt(peekX, metrics.spacing).toFixed(3);
            } else {
                this.hidePeek();
            }
        };

        const place = (x) => {
            const direction = x < 0 ? 1 : -1;
            // Dragging toward a side with no card behind it resists.
            open = this.canNavigate(direction);
            targetX = (open ? x : x * 0.25) / metrics.scale;
            if (!raf) {
                lastTick = performance.now();
                raf = requestAnimationFrame(tick);
            }
        };

        const pull = (y) => {
            const shown = Math.max(0, y) / metrics.scale;
            const progress = Math.min(shown / 420, 1);
            container.style.transform = `translateY(${shown}px) scale(${1 - progress * 0.18})${this.flipPart()}`;
            overlay.style.opacity = String(1 - progress * 0.75);
        };

        // A second finger anywhere on the modal (on the card or beside it) calls
        // the gesture off: the card goes back and nothing commits until every
        // finger is up and a new touch starts.
        const abort = () => {
            if (mode === 'swipe' || mode === 'dismiss') {
                container.classList.remove('dragging');
                overlay.classList.remove('dragging');
                settle();
            }
            mode = 'ignore';
        };
        this.elements.modal.addEventListener('touchstart', (e) => {
            if (e.touches.length > 1) abort();
        }, { passive: true, capture: true });

        container.addEventListener('touchstart', (e) => {
            // A card that's still gliding in can be caught straight away.
            if (e.touches.length === 1 && !this._closing) this.finishNavigation();
            if (e.touches.length !== 1 || this._closing) {
                abort();
                return;
            }
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            startTime = performance.now();
            dx = dy = shownX = targetX = easedDy = 0;
            angle = spin = vx = 0;
            lastMoveX = startX;
            lastMoveT = startTime;
            mode = null;
        }, { passive: true });

        container.addEventListener('touchmove', (e) => {
            if (mode === 'ignore' || e.touches.length !== 1) return;
            dx = e.touches[0].clientX - startX;
            dy = e.touches[0].clientY - startY;
            const moveT = performance.now();
            if (moveT > lastMoveT) {
                const speed = (e.touches[0].clientX - lastMoveX) / (moveT - lastMoveT);   // px/ms
                vx = vx * 0.55 + Math.max(-3, Math.min(3, speed)) * 0.45;
                lastMoveX = e.touches[0].clientX;
                lastMoveT = moveT;
            }
            if (mode === null) {
                if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
                if (Math.abs(dx) > Math.abs(dy)) mode = 'swipe';
                // Pulling down closes, unless that would scroll the back face up.
                else if (dy > 0 && !scrolledAncestor(e.target)) mode = 'dismiss';
                else mode = 'ignore';
                if (mode === 'ignore') return;
                metrics = this.cardMetrics();
                const box = container.getBoundingClientRect();
                grabX = (startX - (box.left + box.width / 2)) / metrics.scale;
                grabY = (startY - (box.top + box.height / 2)) / metrics.scale;
                clearTimeout(this._settleTimer);
                this.elements.peek.classList.remove('settling');
                container.classList.remove('tilting', 'settling');
                container.classList.add('dragging');
                if (mode === 'dismiss') overlay.classList.add('dragging');
            }
            if (e.cancelable) e.preventDefault();
            if (mode === 'swipe') place(dx); else pull(dy);
        }, { passive: false });

        const settle = () => {
            const peek = this.elements.peek;
            container.classList.add('settling');
            container.style.transform = '';
            this.elements.glare.style.opacity = '';
            this.elements.actions.style.opacity = '';
            overlay.style.opacity = '';
            // The neighbour slides back out to the edge it was peeking from.
            if (peek.classList.contains('visible')) {
                peek.classList.add('settling');
                if (this._peekDim) this._peekDim.style.opacity = this.dimAt(1, 1).toFixed(3);
                peek.style.transform = this.sideTransform(peekSide * metrics.spacing, metrics.spacing);
                peek.style.outlineColor = 'rgb(255 255 255 / 0)';
            }
            clearTimeout(this._settleTimer);
            this._settleTimer = setTimeout(() => {
                container.classList.remove('settling');
                peek.classList.remove('settling');
                this.hidePeek();
            }, 320);
        };

        const release = (e) => {
            // Another finger is still down somewhere (it may have landed off the
            // card, where this listener never saw it start): nothing commits.
            // Put the card back and stay ignored until every finger is up.
            if (e.touches.length > 0) {
                abort();
                return;
            }
            const was = mode;
            mode = null;
            if (was !== 'swipe' && was !== 'dismiss') return;
            container.classList.remove('dragging');
            overlay.classList.remove('dragging');
            const elapsed = Math.max(1, performance.now() - startTime);
            const cancelled = e.type === 'touchcancel';

            if (was === 'dismiss') {
                const committed = !cancelled && (dy > CLOSE_DISTANCE || (dy > 40 && dy / elapsed > FLICK));
                if (committed) {
                    Utils.haptic();
                    this.close({ pulled: true });
                } else {
                    settle();
                }
                return;
            }

            const direction = dx < 0 ? 1 : -1;
            // Far enough, quick enough overall, or still moving fast that way
            // when the finger lifted (a flick at the end of a slow drag).
            const flung = Math.abs(vx) > FLICK && Math.sign(vx) === Math.sign(dx) && performance.now() - lastMoveT < 80;
            const committed = !cancelled && (Math.abs(dx) > DISTANCE
                || (Math.abs(dx) > 14 && (Math.abs(dx) / elapsed > FLICK || flung)));
            if (committed && this.canNavigate(direction)) {
                Utils.haptic();
                this.navigate(direction, shownX, shownTransform);
            } else {
                settle();
            }
        };
        container.addEventListener('touchend', release);
        container.addEventListener('touchcancel', release);
    }

    canNavigate(direction) {
        const index = this.currentIndex + direction;
        return index >= 0 && index < this.displayed.length;
    }

    /* Mouse only: the card leans toward the pointer and a soft highlight
       follows it, like tilting a real card under a light. */
    setupTilt() {
        const container = this.elements.container;
        const glare = this.elements.glare;
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const MAX = 7; // degrees

        // Listened for on the whole popup, not the card: the tilted card's
        // edge moves out from under a pointer resting near it, which used to
        // fire leave → settle → enter → tilt over and over (the card shook and
        // looked like it was flipping). A small margin round the card keeps
        // the pointer "on" it until it's clearly off.
        const MARGIN = 14;
        const settle = () => {
            if (!container.classList.contains('tilting')) return;
            container.classList.remove('tilting');
            // A long, soft ease back to flat (its own class: 'settling' is the
            // quick springy return after a swipe).
            container.classList.add('untilting');
            // Same list of turns as the tilt, all at zero, so the browser eases
            // each angle back instead of blending whole matrices (which spun a
            // flipped card the long way round).
            container.style.transform = `rotateX(0deg) rotateY(0deg)${this.flipPart() || ' rotateY(0deg)'}`;
            glare.style.opacity = '';
            clearTimeout(this._settleTimer);
            this._settleTimer = setTimeout(() => {
                container.classList.remove('untilting');
                if (!container.classList.contains('tilting')) container.style.transform = '';
            }, 1550);
        };

        // The card's flat position, read once per hover. Reading it from the
        // tilted card every move made the angle feed back on itself (jitter).
        let rect = null;
        const flatRect = () => {
            if (!rect) {
                const saved = container.style.transform;
                container.style.transform = this.flipPart() || 'none';
                rect = container.getBoundingClientRect();
                container.style.transform = saved;
            }
            return rect;
        };
        window.addEventListener('resize', () => { rect = null; }, { passive: true });
        this._resetTiltRect = () => { rect = null; };

        // Angles ease toward the pointer each frame instead of jumping.
        const cur = { x: 0, y: 0 };
        const goal = { x: 0, y: 0 };
        let raf = 0;
        const step = () => {
            raf = 0;
            if (!container.classList.contains('tilting')) return;
            cur.x += (goal.x - cur.x) * 0.2;
            cur.y += (goal.y - cur.y) * 0.2;
            container.style.transform =
                `rotateX(${cur.x.toFixed(2)}deg) rotateY(${cur.y.toFixed(2)}deg)${this.flipPart() || ' rotateY(0deg)'}`;
            if (Math.abs(goal.x - cur.x) > 0.02 || Math.abs(goal.y - cur.y) > 0.02) raf = requestAnimationFrame(step);
        };

        this.elements.modal.addEventListener('mousemove', (e) => {
            if (this._navigating || this._closing || performance.now() < (this._tiltPausedUntil || 0)) return;
            if (container.classList.contains('card-opening') || container.classList.contains('dragging')) return;
            const r = flatRect();
            const inside = e.clientX >= r.left - MARGIN && e.clientX <= r.right + MARGIN &&
                e.clientY >= r.top - MARGIN && e.clientY <= r.bottom + MARGIN;
            if (!inside) { rect = null; return settle(); }
            const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
            const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
            const flipped = this.elements.contentWrapper.classList.contains('flipped');
            clearTimeout(this._settleTimer);
            if (!container.classList.contains('tilting') && !container.classList.contains('untilting')) {
                // Coming in from flat. (Coming back mid-ease keeps the last angles.)
                cur.x = 0; cur.y = 0;
            }
            container.classList.remove('settling', 'untilting');
            container.classList.add('tilting');
            goal.x = (0.5 - py) * 2 * MAX;
            goal.y = (px - 0.5) * 2 * MAX;
            if (!raf) raf = requestAnimationFrame(step);
            // The highlight is drawn on the card, so on the back it's mirrored.
            glare.style.setProperty('--gx', `${(flipped ? 1 - px : px) * 100}%`);
            glare.style.setProperty('--gy', `${py * 100}%`);
            glare.style.opacity = '0.3';
        });

        this.elements.modal.addEventListener('mouseleave', () => {
            rect = null;
            if (this._navigating || this._closing) return;
            settle();
        });
    }

    /* Double-tap (or double-click) the card to heart it. A second double-tap
       doesn't un-heart — that's what the heart button is for. */
    setupDoubleTap() {
        const front = this.elements.frontContent;
        const interactive = 'a, button, .modal-price, .modal-tag, .modal-quantity';
        let lastTap = 0, lastX = 0, lastY = 0, lastFired = 0;
        let downX = 0, downY = 0;
        front.addEventListener('touchstart', (e) => {
            downX = e.touches[0].clientX;
            downY = e.touches[0].clientY;
        }, { passive: true });

        const heart = (x, y) => {
            if (!this.currentItem || performance.now() - lastFired < 500) return;
            lastFired = performance.now();
            this.heartBurst(x, y);
            Utils.haptic();
            if (!this.catalog.favorites.includes(this.currentItem.name)) {
                this.catalog.toggleFavorite(this.currentItem.name);
                this.updateActionButtons();
                this.popButton(this.elements.favoriteBtn);
            }
        };

        front.addEventListener('touchend', (e) => {
            if (e.changedTouches.length !== 1 || e.target.closest(interactive)) return;
            if (this.elements.container.classList.contains('settling') || this._navigating) return;
            const t = e.changedTouches[0];
            // A finger that travelled was a swipe or a pull, not a tap.
            if (Math.hypot(t.clientX - downX, t.clientY - downY) > 10) { lastTap = 0; return; }
            const now = performance.now();
            const near = Math.hypot(t.clientX - lastX, t.clientY - lastY) < 36;
            if (now - lastTap < 320 && near) {
                lastTap = 0;
                heart(t.clientX, t.clientY);
            } else {
                lastTap = now; lastX = t.clientX; lastY = t.clientY;
            }
        });
        front.addEventListener('dblclick', (e) => {
            if (e.target.closest(interactive)) return;
            heart(e.clientX, e.clientY);
        });
    }

    heartBurst(x, y) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const heart = document.createElement('div');
        heart.className = 'modal-heart-burst';
        heart.style.left = `${x}px`;
        heart.style.top = `${y}px`;
        heart.style.setProperty('--tilt', `${(Math.random() * 30 - 15).toFixed(1)}deg`);
        document.body.appendChild(heart);
        setTimeout(() => heart.remove(), 800);
    }

    popButton(button) {
        button.classList.remove('pop');
        void button.offsetWidth;
        button.classList.add('pop');
        clearTimeout(button._popTimer);
        button._popTimer = setTimeout(() => button.classList.remove('pop'), 450);
    }

    /* Retired is stamped under the details; everything else uses the
       same icons the tiles (and the game) use. Tap or hover an icon for its name. */
    renderTags(item) {
        const { stamps, tags } = this.elements;
        stamps.textContent = '';
        tags.textContent = '';

        const stamp = (text, kind) => {
            const el = document.createElement('span');
            el.className = `modal-stamp modal-stamp--${kind}`;
            el.textContent = text;
            stamps.appendChild(el);
        };
        if (item.retired) stamp('Retired', 'retired');
        // Removed is a corner ribbon like New, top right (removed items have no price there).
        this.elements.removedRibbon.hidden = !item.removed;
        this.elements.frontContent?.classList.toggle('is-removed', !!item.removed);
        this.elements.frontContent?.classList.toggle('no-price', !!item.removed && !String(item.price || '').trim());
        // Screen readers get the words; the stamp itself is decoration.
        const spoken = [item.retired && 'Retired', item.removed && 'Removed', item.new && 'New'].filter(Boolean);

        const tag = (label, kind, html) => {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = `modal-tag modal-tag--${kind}`;
            el.setAttribute('aria-label', label);
            el.dataset.label = label;
            el.innerHTML = html;
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasOpen = el.classList.contains('show-label');
                tags.querySelectorAll('.show-label').forEach(t => t.classList.remove('show-label'));
                el.classList.toggle('show-label', !wasOpen);
            });
            tags.appendChild(el);
        };
        const from = (item.from || '').toLowerCase();
        if (item.premium) tag('Roblox Plus', 'plus', '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M13.855 2.56a4.382 4.382 0 014.29 0l8.71 4.908A4.17 4.17 0 0129 11.093v9.814a4.169 4.169 0 01-2.145 3.625l-8.71 4.907-.252.131a4.385 4.385 0 01-3.786 0l-.252-.13-2.837-1.6A2.001 2.001 0 0110 26.099V12a2 2 0 012-2h8a2 2 0 012 2v7a2 2 0 01-2 2h-4a1 1 0 010-2h4v-7h-8v14.098l2.837 1.598a2.382 2.382 0 002.326 0l8.711-4.908A2.168 2.168 0 0027 20.907v-9.814c0-.756-.414-1.48-1.126-1.882l-8.71-4.908a2.383 2.383 0 00-2.327 0L6.126 9.21A2.169 2.169 0 005 11.093v9.814c0 .757.414 1.48 1.126 1.882l.364.205a1.001 1.001 0 01-.981 1.743l-.364-.205A4.169 4.169 0 013 20.907v-9.814a4.16 4.16 0 011.901-3.478l.244-.147 8.71-4.907z"/></svg>');
        if (item.typicalgroup) tag('Typical Games group', 'group', '<img src="/imgs/tggroup.png" alt="">');
        if (isStaffItem(item)) {
            tag('Staff / Unreleased', 'staff', '<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M31.25 7.4a44 44 0 0 1-6.62-2.35 45 45 0 0 1-6.08-3.21L18 1.5l-.54.35a45 45 0 0 1-6.08 3.21A44 44 0 0 1 4.75 7.4L4 7.59v8.34c0 13.39 13.53 18.4 13.66 18.45l.34.12.34-.12c.14 0 13.66-5.05 13.66-18.45V7.59Z"/></svg>');
        }
        if (!item.tradable) tag('Untradable', 'untradable', '<svg viewBox="-1 0 77 77" aria-hidden="true"><path fill="#fff" d="M14 22v11h26v4l27-10-27-9v4zm47 32V43H35v-4L8 49l27 9v-4z"/><path fill="#ff3b3b" d="M37.5 8.5c6.7 0 12.85 2.25 17.85 6L13.6 56.25c-3.75-5-6-11.15-6-17.85C7.6 21.95 21 8.55 37.5 8.5m0 59.75c-6.7 0-12.85-2.25-17.85-6L61.4 20.5c3.75 5 6 11.15 6 17.85C67.4 54.8 54 68.2 37.55 68.2m38.4-29.85c0-21.2-17.2-38.4-38.4-38.4s-38.4 17.2-38.4 38.4 17.2 38.4 38.4 38.4 38.4-17.2 38.4-38.4"/></svg>');
        // New gets the tiles' yellow corner ribbon, on the bottom-left corner
        // here so it doesn't sit on the name.
        this.elements.ribbon.hidden = !item.new;

        if (spoken.length) {
            const sr = document.createElement('span');
            sr.className = 'visually-hidden';
            sr.textContent = spoken.join(', ');
            tags.appendChild(sr);
        }
    }

    /* Open: the card grows out of the tile that was tapped. */
    growFrom(origin) {
        const container = this.elements.container;
        container.classList.remove('card-opening');
        if (!origin || !origin.isConnected) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const from = origin.getBoundingClientRect();
        const to = container.getBoundingClientRect();
        if (!from.width || !to.width) return;
        const { scale } = this.cardMetrics();
        const dx = (from.left + from.width / 2 - (to.left + to.width / 2)) / scale;
        const dy = (from.top + from.height / 2 - (to.top + to.height / 2)) / scale;
        const size = Math.max(from.width / to.width, 0.12);

        container.classList.add('card-parked');
        container.style.transform = `translate(${dx}px, ${dy}px) scale(${size})`;
        container.style.opacity = '0.4';
        void container.offsetWidth;
        container.classList.remove('card-parked');
        container.classList.add('card-opening');
        container.style.transform = '';
        container.style.opacity = '';
        clearTimeout(this._openTimer);
        this._openTimer = setTimeout(() => container.classList.remove('card-opening'), 460);
    }

    /* The tile on the page for the card that's showing, if it's on screen. */
    tileFor(item) {
        if (!item) return null;
        for (const tile of document.querySelectorAll('.item')) {
            if (tile._item !== item && tile._item?.name !== item.name) continue;
            const rect = tile.getBoundingClientRect();
            if (rect.width && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth) {
                return tile;
            }
        }
        return null;
    }

    /* The value ticks up from zero when a card appears. Anything that isn't a
       plain number ("O/C", ranges) is left alone. */
    countUpPrice() {
        const el = this.elements.price.querySelector('.price-num');
        cancelAnimationFrame(this._countFrame);
        if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const final = el.textContent;
        const match = final.match(/^(\d[\d,]*)(\.\d+)?([a-zA-Z]?\+?)$/);
        if (!match) return;
        const grouped = match[1].includes(',');
        const decimals = match[2] ? match[2].length - 1 : 0;
        const target = parseFloat((match[1] + (match[2] || '')).replace(/,/g, ''));
        if (!Number.isFinite(target) || target === 0) return;
        const suffix = match[3];
        const start = performance.now();
        const DURATION = 520;
        const step = (now) => {
            const t = Math.min(1, (now - start) / DURATION);
            if (t >= 1 || !el.isConnected) { if (el.isConnected) el.textContent = final; return; }
            const value = target * (1 - Math.pow(1 - t, 3));
            const fixed = value.toFixed(decimals);
            el.textContent = (grouped ? Number(fixed).toLocaleString('en-US', { minimumFractionDigits: decimals }) : fixed) + suffix;
            this._countFrame = requestAnimationFrame(step);
        };
        el.style.minWidth = `${el.offsetWidth}px`;
        this._countFrame = requestAnimationFrame(step);
    }

    async handleURLParams(reset = false) {
        const url = new URL(window.location);
        const itemParam = url.searchParams.get('item');

        // Handle item modal
        if (itemParam) {
            const itemName = itemParam.replace(/-/g, ' ');
            
            // First try local cache
            let item = this.catalog.allItems.find(i =>
                i.name.toLowerCase() === itemName.toLowerCase()
            );
            
            // If not found locally, fetch from API
            if (!item) {
                try {
                    const searchUrl = new URL('/api/items/search', window.location.origin);
                    searchUrl.searchParams.set('q', itemName);
                    searchUrl.searchParams.set('limit', '10');
                    
                    const res = await fetch(searchUrl.toString());
                    if (res.ok) {
                        const data = await res.json();
                        // Find exact match from results
                        item = data.items?.find(i =>
                            i.name.toLowerCase() === itemName.toLowerCase()
                        );
                    }
                } catch (err) {
                    console.error('Failed to fetch item:', err);
                }
            }
            
            if (item && !this.isOpen) {
                this.open(item);
            }
        } else {
            if (this.isOpen) {
                this.elements.modal.classList.remove('active', 'closing');
                this.isOpen = false;
                this.resetCardMotion();
                document.body.style.overflow = '';
            }
        }
    }

    

    /* `origin` is the tile that was tapped, when there is one: the card grows
       out of it instead of just appearing. */
    /* `list` (optional): the items to swipe through for this opening, e.g. the
       wishlist in My Lists. Without it the page's own cards are used. */
    /* The page's own cards, even while a card opened with its own list
       (My Lists, the Item Map) is showing. Pages add and count rendered
       cards here, never in `displayed` directly. */
    get pageList() {
        return this._pageDisplayed ?? this.displayed;
    }

    resetPageList() {
        if (this._pageDisplayed) this._pageDisplayed = [];
        else this.displayed = [];
    }

    restorePageList() {
        if (this._pageDisplayed) {
            this.displayed = this._pageDisplayed;
            this._pageDisplayed = null;
        }
    }

    open(item, origin = null, list = null) {
        if (list && list.length) {
            this._pageDisplayed ??= this.displayed;
            this.displayed = list;
        } else if (this._pageDisplayed) {
            this.displayed = this._pageDisplayed;
            this._pageDisplayed = null;
        }
        this.currentItem = item;

        // Pages that re-render rows keep appending to `displayed`; cap it.
        // A page that shows a fixed list longer than this sets maxDisplayed
        // (Gamenights), otherwise Prev/Next would skip the trimmed cards.
        const cap = this.maxDisplayed ?? 100;
        if (this.displayed.length > cap) {
            this.displayed = this.displayed.slice(-cap);
        }
        // Find the card's place only after trimming, or Prev/Next land on the
        // wrong neighbour.
        this.currentIndex = this.displayed.findIndex(i => i.name === item.name);

        // Update content
        this.updateContent(item);

        // Check if item has back content
        const hasHistory = item.priceHistory && item.priceHistory.filter(h => h.price !== 0 && h.price !== '0').length >= 2;
        const hasMetadata = item.author;
        const hasLore = item.lore && item.lore.trim() !== '';
        const hasBackContent = hasHistory || hasMetadata || hasLore;

        // Show/hide flip button
        this.elements.flipBtn.classList.toggle('hidden', !hasBackContent);

        // Update back content if exists
        if (hasBackContent) {
            this.updateBackContent(item);
        }

        // Reset to front side
        this.elements.contentWrapper.classList.remove('flipped');
        this.updateFlipButton(false);

        // A card left mid-swipe by the last close starts centred again.
        this.resetCardMotion();

        // Show modal
        clearTimeout(this._closeTimer);
        this.elements.modal.classList.remove('closing');
        this.elements.modal.classList.add('active');
        this.isOpen = true;
        document.body.style.overflow = 'hidden';
        this.growFrom(origin);
        this.countUpPrice();

        // Update URL
        this.updateURL(item.name);

        // Update navigation buttons
        this.updateNavButtons();

        // Update action buttons (wishlist/favorite)
        this.updateActionButtons();

        this.elements.svg.addEventListener("click", () => {
            if (this.elements.svg.id === "wonkySvg") {
                const wonkySound = new Audio('/imgs/boing.wav');
                wonkySound.volume = 1.0;
                wonkySound.play();
            } else if (this.elements.svg.id === "alinz") {

                auth.triggerJumpScare(1);

            }
        });

        // Add to recently viewed
        this.catalog.addToRecentlyViewed(item.name);
        this.catalog.updateStatsIfOpen();
    }

    updateBackContent(item) {
        const hasHistory = item.priceHistory && item.priceHistory.length >= 2;
        const hasMetadata = item.author;
        const hasLore = item.lore && item.lore.trim() !== '';

        // Update graph section
        if (hasHistory) {
            this.elements.graphSection.style.display = 'block';
            this.elements.graphContainer.innerHTML = '';

            const graph = PriceGraph.createGraph(item.priceHistory, `graph-${Date.now()}`);
            if (graph) {
                this.elements.graphContainer.appendChild(graph);
            }

            // Show last admin
            const lastChange = item.priceHistory[item.priceHistory.length - 1];
            if (lastChange.admin) {
                //this.elements.lastAdmin.textContent = `Last updated by ${lastChange.admin}`;
                //this.elements.lastAdmin.style.display = 'block';
                this.elements.lastAdmin.style.display = 'none';
            } else {
                this.elements.lastAdmin.style.display = 'none';
            }
        } else {
            this.elements.graphSection.style.display = 'none';
        }

        // Update metadata section (for author)
        if (hasMetadata) {
            this.elements.metadataSection.style.display = 'block';
            const authorEl = document.getElementById('modal-author');
            if (item.author && authorEl) {
                authorEl.style.display = 'block';
                authorEl.querySelector('span').textContent = item.author;
            } else if (authorEl) {
                authorEl.style.display = 'none';
            }
        } else {
            this.elements.metadataSection.style.display = 'none';
        }

        // Update lore section
        if (hasLore) {
            this.elements.loreSection.style.display = 'block';
            this.elements.loreContent.textContent = item.lore;
        } else {
            this.elements.loreSection.style.display = 'none';
        }
    }

    /* The face you can't see shouldn't take keyboard focus or be read out. */
    syncFaces(isFlipped) {
        this.elements.frontContent.inert = isFlipped;
        this.elements.backContent.inert = !isFlipped;
    }

    updateFlipButton(isFlipped) {
        this.syncFaces(isFlipped);
        const flipText = this.elements.flipBtn.querySelector('.flip-text');
        const flipIcon = this.elements.flipBtn.querySelector('.flip-icon');

        if (isFlipped) {
            flipText.textContent = 'Back';
            flipIcon.style.transform = 'scaleX(1)';
        } else {
            flipText.textContent = 'More Info';
            flipIcon.style.transform = 'scaleX(-1)';
        }
    }

    updateContent(item) {
        // Basic info
        this.elements.title.textContent = item.name;

        // Scale the title down for long names so it wraps to fit the header
        // instead of squeezing the price/robux badge beside it.
        const nameLen = (item.name || '').length;
        let titleSize = nameLen <= 14
            ? 1.9
            : Math.max(1.15, 1.9 - (nameLen - 14) * 0.055);
        // A single long word must fit on one line rather than break mid-word.
        const longest = Math.max(0, ...(item.name || '').split(/\s+/).map(w => w.length));
        if (longest > 7) titleSize = Math.max(1, Math.min(titleSize, 1.9 * 7 / longest));
        this.elements.title.style.fontSize = titleSize.toFixed(3) + 'rem';

        // Alias (displayed under title with AKA prefix)
        const aliasEl = document.getElementById('modal-alias-front');
        if (item.alias && item.alias.trim() && aliasEl) {
            aliasEl.textContent = `AKA ${item.alias}`;
            aliasEl.style.display = 'block';
        } else if (aliasEl) {
            aliasEl.style.display = 'none';
        }
        
        this.elements.description.innerHTML = item.from || '';
        // Every source sits with its own price: one box per source, price on the right.
        const fromLines = String(item.from || '').split(/<br\s*\/?>/i).map(l => l.trim()).filter(Boolean);
        const priceLines = String(item['price/code/rarity'] || '').split('<br>').map(l => l.trim()).filter(Boolean);
        // One source owns every price; several are matched up by pairSources.
        const pairs = !fromLines.length ? null
            : fromLines.length === 1 ? [priceLines.filter(p => p !== '^' && p !== '-')]
            : ItemModal.pairSources(fromLines, priceLines)?.map(p => (p ? [p] : []));
        const paired = !!pairs;
        const rows = paired ? ItemModal.groupSources(fromLines, pairs) : [];
        this.elements.description.classList.toggle('is-paired', paired);
        this.elements.description.classList.toggle('is-single', rows.length === 1);
        if (paired) {
            this.elements.description.innerHTML = rows.map(({ head, tail, prices: own }) => {
                const text = `<span class="source-text"><span class="source-head">${head}</span>${tail ? `<span class="source-tail">(${tail})</span>` : ''}</span>`;
                // A link (badge, game, catalog page) makes the whole row the link, with an arrow
                const url = own.map(p => /https?:\/\/[^\s"<>]+/.exec(p)?.[0]).find(Boolean);
                const prices = own.filter(p => !/https?:/.test(p));
                const price = prices.map(p => this.formatDetail(p)).join('');
                const priceHtml = price ? `<span class="source-price">${price}</span>` : '';
                if (url) {
                    return `<a class="source-row is-link" data-fixed href="${url}" target="_blank" rel="noopener" title="${this.linkLabel(url)}">`
                        + `${text}${priceHtml}<svg class="source-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>`;
                }
                const under = prices.length > 1;
                return `<div class="source-row${under ? ' is-under' : ''}"${under ? ' data-fixed' : ''}>${text}${priceHtml}</div>`;
            }).join('');
            this.watchSources();
        }

        // Price
        if (Utils.hasPrice(item.price)) {
            this.updatePriceDisplay();
            this.elements.price.style.display = 'flex';
        } else {
            this.elements.price.style.display = 'none';
        }

        // Quantity (displayed on front, left bottom corner, tilted)
        // Can be static (string), dynamic (9+ digits badge ID for live count from Roblox), or 'group' for group member count
        // A demand-style hover pill (data-tooltip / data-tooltip-sub, see modal.css)
        // spells out what the number means — quantities only appear on items whose
        // owner count is confirmed or live-tracked.
        if (item.quantity && item.quantity.trim() !== '' && this.elements.quantity) {
            const quantityValue = item.quantity.trim();
            const setTooltip = (main, sub) => {
                this.elements.quantity.dataset.tooltip = main;
                this.elements.quantity.dataset.tooltipSub = sub;
            };

            // Check if quantity is a badge ID (9+ digits) for dynamic count
            if (Utils.isBadgeId(quantityValue)) {
                // Show loading state
                this.elements.quantity.textContent = 'x...';
                this.elements.quantity.style.display = 'block';
                setTooltip('Loading badge count...', 'Live owner count from Roblox');

                // Fetch badge data asynchronously
                Utils.getBadgeData(quantityValue).then(badgeData => {
                    if (this.currentItem !== item) return;   // a later card is showing now
                    if (badgeData && badgeData.awardedCount !== undefined) {
                        const count = Utils.formatNumber(badgeData.awardedCount);
                        this.elements.quantity.textContent = 'x' + count;
                        setTooltip(`${count} copies owned`, 'Live count from its Roblox badge');
                    } else {
                        // Badge fetch failed, hide quantity
                        this.elements.quantity.style.display = 'none';
                    }
                }).catch(() => {
                    // On error, hide quantity
                    if (this.currentItem === item) this.elements.quantity.style.display = 'none';
                });
            } else if (quantityValue === 'group') {
                // Show loading state
                this.elements.quantity.textContent = 'x...';
                this.elements.quantity.style.display = 'block';
                setTooltip('Loading group member count...', 'Live owner count from Roblox');

                // Fetch group data asynchronously
                Utils.getGroupData('2649054').then(groupData => {
                    if (this.currentItem !== item) return;
                    if (groupData && groupData.memberCount !== undefined) {
                        const count = Utils.formatNumber(groupData.memberCount);
                        this.elements.quantity.textContent = 'x' + count;
                        setTooltip(`${count} copies owned`, `Live member count of the ${groupData.name || 'Roblox'} group`);
                    } else {
                        // Group fetch failed, hide quantity
                        this.elements.quantity.style.display = 'none';
                    }
                }).catch(() => {
                    // On error, hide quantity
                    if (this.currentItem === item) this.elements.quantity.style.display = 'none';
                });
            } else {
                // Static quantity - a hand-confirmed total
                this.elements.quantity.textContent = 'x' + quantityValue;
                this.elements.quantity.style.display = 'block';
                const count = parseInt(quantityValue.replace(/,/g, ''), 10);
                const label = Number.isFinite(count)
                    ? (count === 1 ? 'Only 1 copy exists' : `${Utils.formatNumber(count)} total copies exist`)
                    : `${quantityValue} total copies exist`;
                setTooltip(label, 'Only shown for confirmed owner counts');
            }
        } else if (this.elements.quantity) {
            this.elements.quantity.style.display = 'none';
            delete this.elements.quantity.dataset.tooltip;
            delete this.elements.quantity.dataset.tooltipSub;
        }

        this.elements.image.classList.remove('is-loaded', 'is-failed');

        // Image/SVG
        if (item.img) {
            const ctx = this.elements.image.getContext('2d');
            // Wipe the last card's picture so the shimmer shows through until this one lands.
            ctx.clearRect(0, 0, this.elements.image.width, this.elements.image.height);
            const img = new Image();
            img.onerror = () => {
                if (this.currentItem === item) this.elements.image.classList.add('is-failed');
            };
            img.onload = function () {
                // A slow picture for a card that's already been swiped past.
                if (this.currentItem !== item) return;
                this.elements.image.width = img.width;
                this.elements.image.height = img.height;
                ctx.drawImage(img, 0, 0);
                this.elements.image.classList.add('is-loaded');
            }.bind(this);
            // Use optimized image for modal (higher quality, larger size)
            img.src = Utils.getOptimizedImage(item.img, { width: 800, quality: 90, format: 'webp', fit: 'scale-down' }) || item.img;
            Utils.protectCanvas(this.elements.image);

            
            this.elements.image.style.display = 'block';
            this.elements.svg.style.display = 'none';
            this.elements.title.style.opacity = 'unset';
            this.elements.title.style.lineHeight = '';

        } else if (item.svg) {
            this.elements.svg.outerHTML = item.svg;
            this.elements.svg = this.elements.container.querySelector('.modal-content>svg');
            
            this.elements.svg.classList.add('modal-svg');
            this.elements.svg.style.display = 'unset';
            this.elements.image.style.display = 'none';
            this.elements.title.style.opacity = '0';
            this.elements.title.style.lineHeight = '0';



        } else {
            this.elements.image.style.display = 'none';
            this.elements.svg.style.display = 'none';
        }

        // When staff last edited this item (value, demand, details).
        this.renderUpdated(item);

        // Additional details
        if (item['price/code/rarity'] && !paired) {
            const details = item['price/code/rarity'].split('<br>').map(d => d.trim()).filter(d => d && d !== '^' && d !== '-');
            const appendedDetails = new Set();
            this.elements.details.innerHTML = details.map(detail => {
                if (appendedDetails.has(detail)) return '';
                appendedDetails.add(detail);
                return this.formatDetail(detail);
            }).join('');
        } else {
            this.elements.details.innerHTML = '';
        }


        // Tags: a stamp for Retired / Removed, in-game icons for the rest
        this.renderTags(item);

        // Set theme color based on category
        const colors = {
            gears: '#37cd44',
            deaths: '#dd592e',
            titles: '#9a2dd1',
            pets: '#2766dd',
            effects: '#f3a425'
        };

        this.elements.container.style.backgroundColor = colors[item.category] || '#333';

        // Credits: "by NAME" above the card, top left
        const creditsEl = document.getElementById('modal-credits');
        if (item.credits && item.credits.trim() && creditsEl) {
            // Fetch username if it's a Roblox ID, otherwise use as-is
            Utils.getRobloxUsername(item.credits).then(username => {
                if (this.currentItem !== item) return;   // swiped on before this arrived
                creditsEl.textContent = username;
                creditsEl.style.display = 'block';
            });
            creditsEl.style.display = 'none';   // no bare "by" while the name loads
        } else if (creditsEl) {
            creditsEl.style.display = 'none';
        }
    }

    /* Fit each source next to its price. First that fits wins: all on one line,
     * the "(date)" on a second line, a slightly shortened source (tap it for the
     * full text), text wrapping beside the price, else the price underneath. Runs again when widths change. */
    fitSources() {
        const box = this.elements.description;
        const room = box.clientWidth;
        if (!room || !box.classList.contains('is-paired')) return;
        for (const row of box.querySelectorAll('.source-row:not([data-fixed])')) {
            const over = (...layout) => {
                row.className = ['source-row', 'is-measuring', ...layout].join(' ');
                return row.offsetWidth - room;
            };
            const head = row.querySelector('.source-head');
            const tail = row.querySelector('.source-tail');
            const price = row.querySelector('.source-price');
            let fit = 'is-under';
            if (over() <= 0) fit = '';
            else if (tail && over('is-two') <= 0) fit = 'is-two';
            else if (price && !tail && over() <= head.offsetWidth * 0.25) fit = 'is-cut';
            // Long text wraps beside a short price (or on its own)
            else if (!price || price.offsetWidth <= room * 0.4) fit = tail ? 'is-two is-wrap' : 'is-wrap';
            row.className = `source-row ${fit}`.trim();
        }
    }

    watchSources() {
        if (!this._sourceWatch) {
            const box = this.elements.description;
            let width = 0;
            this._sourceWatch = new ResizeObserver(() => {
                if (box.clientWidth === width) return;
                width = box.clientWidth;
                this.fitSources();
            });
            this._sourceWatch.observe(box);
            // The price fonts load on first use and change the widths
            document.fonts?.addEventListener?.('loadingdone', () => this.fitSources());
            box.addEventListener('click', (e) => {
                const row = e.target.closest('.source-row.is-cut');
                if (!row) return;
                e.stopPropagation();
                row.classList.replace('is-cut', 'is-under');
            });
        }
        this.fitSources();
    }

    /* Split "Weekly Star Shop (Season 7)" into name + date, and join neighbours that
     * are the same shop at the same price: "Weekly Star Shop (Seasons 7, 11, 15)".
     * Only neighbours, so the history still reads top to bottom. */
    static groupSources(sources, pairs) {
        const rows = [];
        sources.forEach((src, i) => {
            const m = /^(.*?)\s*\(([^()]*)\)$/.exec(src);
            const head = (m && m[1] ? m[1] : src).replace(/^Coin Shop['\u2019]s Weekly Rotation/i, 'Weekly Rotation');
            const tail = m && m[1] ? m[2].trim() : '';
            const last = rows[rows.length - 1];
            if (last && tail && last.tails.length && last.head === head && last.prices.join() === pairs[i].join()) last.tails.push(tail);
            else rows.push({ head, tails: tail ? [tail] : [], prices: pairs[i] });
        });
        return rows.map(({ head, tails, prices }) => {
            // Say a shared first word once: Season 7, Season 11 -> Seasons 7, 11
            const word = tails.length > 1 && /^([A-Za-z]{4,}) (?=\d)/.exec(tails[0])?.[1];
            const tail = word && tails.every(t => t.startsWith(`${word} `))
                ? `${word === 'Season' ? 'Seasons' : word} ${tails.map(t => t.slice(word.length + 1)).join(', ')}`
                // "Jul., Aug. 2023 · Apr. 2025": a dot when the dates have commas of their own
                : tails.join(tails.some(t => t.includes(',')) ? ' \u00b7 ' : ', ');
            return { head, tail, prices };
        });
    }

    /* Which price goes with which source. Same number of lines: line by line
     * ("^" = same as above, "-" = none). Otherwise each price goes to the sources
     * of its kind (Coins to a Coin Shop, Stars to a Star Shop, a code to "Code"...),
     * sources like Gamenights get none. Returns null when it can't tell for sure,
     * and the card keeps the old layout. */
    static pairSources(sources, prices) {
        if (sources.length === prices.length) {
            let last = '';
            return prices.map(p => (p === '^' ? last : p === '-' ? '' : (last = p)));
        }
        const kindOfPrice = (p) => {
            const l = p.toLowerCase();
            if (/\[(expired|active)\]/.test(l) || l.startsWith('"') || /\bcode\b/.test(l)) return 'code';
            for (const k of ['coins', 'stars', 'baubles', 'pumpkins', 'robux', 'eggs', 'opals', 'visors', 'tokens', 'candies', 'letters'])
                if (l.includes(k)) return k;
            if (l.includes('unobtainable')) return 'unob';
            if (l.includes('%')) return 'chance';
            if (l.includes('http')) return 'link';
            if (l.startsWith('rank')) return 'rank';
            return null;
        };
        const SOURCE_KINDS = {
            code: /\bcode\b/, coins: /coin shop|\bcoins?\b/, stars: /star shop|star progression|\bstars?\b/,
            baubles: /festive shop|endless sack|gift globe|prize present|bauble/, pumpkins: /halloween shop|pumpkin/,
            robux: /gamepass|robux|vip|premium shop|dev product|bundle/, eggs: /egg shop|egg hunt/, opals: /opal/,
            visors: /visor|sports bag/, tokens: /token/, candies: /cand(y|ies)|cauldron/, letters: /letter/, unob: /staff|unreleased|given to|translator/,
            chance: /chest|crate|case|spin|wheel|lucky|bag|soul|daily reward/, rank: /party reward|epic party|\brank\b/,
            link: /community|ugc|catalog|group|tradeable via/,
        };
        const out = new Array(sources.length).fill(null);
        const kinds = prices.map(kindOfPrice);
        for (let pi = 0; pi < prices.length; pi++) {
            const k = kinds[pi];
            if (!k) return null;
            const free = sources.map((s, i) => i).filter(i => out[i] === null && SOURCE_KINDS[k].test(sources[i].toLowerCase()));
            if (!free.length) return null;
            // The same kind comes again later (e.g. two Coin Shop prices): this one takes one source
            const take = kinds.slice(pi + 1).includes(k) ? free.slice(0, 1) : free;
            for (const i of take) out[i] = prices[pi];
        }
        return out.map(p => p || '');
    }

    // Say where a link goes: a game, a catalog item, a badge...
    linkLabel(url) {
        return !url.includes('roblox.com') ? 'Open Link'
            : /\/games\//.test(url) ? 'Play on Roblox'
            : /\/(catalog|bundles)\//.test(url) ? 'View in Catalog'
            : /\/badges\//.test(url) ? 'View Badge'
            : /\/game-pass\//.test(url) ? 'View Game Pass'
            : 'Open on Roblox';
    }

    formatDetail(detail) {
        // Codes: an icon in front says expired (crossed circle) or active (tick)
        const code = /^\s*\[(expired|active)\]\s*(.*)$/i.exec(detail);
        if (code) {
            const active = code[1].toLowerCase() === 'active';
            return `<div class="detail-item detail-code ${active ? 'is-active' : 'is-expired'}" title="${active ? 'Active' : 'Expired'} code">`
                + `<svg class="code-icon" viewBox="0 0 24 24" role="img" aria-label="${active ? 'Active' : 'Expired'}"><circle cx="12" cy="12" r="9"/><path d="${active ? 'm8 12.3 2.8 2.8L16 9.6' : 'm9 9 6 6m0-6-6 6'}"/></svg>`
                + `<span>${code[2].trim().replace(/^["“”]+|["“”]+$/g, '')}</span></div>`;
        }
        // Check if it's a URL first
        const urlPattern = /https?:\/\/[^\s]+/;
        if (urlPattern.test(detail)) {
            const url = detail.match(urlPattern)[0];
            const label = this.linkLabel(url);

            return `
            <a href="${url}" target="_blank" rel="noopener" class="detail-link-btn">
                <span>${label}</span>
                <span class="link-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M7 17 17 7M8 7h9v9"/>
                    </svg>
                </span>
            </a>
        `;
        }

        // Add icons for special currencies
        const icons = {
            unobtainable: "/imgs/Red_x.png",
            robux: "/imgs/cf8ZvY7.png",
            coins: "/imgs/Coin.webp",
            stars: "/imgs/WKeX5AS.png",
            visors: "/imgs/7IoLZCN.png",
            pumpkins: "/imgs/bHRBTrU.png",
            eggs: "/imgs/qMxjgQy.png",
            opals: "/imgs/wwMMAvr.png",
            baubles: "/imgs/bauble.png",
            tokens: "/imgs/Cy9r140.png",
            candies: "/imgs/candy.png"
        };
        const styles = {
            unobtainable: "filter: saturate(0) brightness(4.5);font-family: var(--font-body);color: #3d3d3d;",
            '%': "font-size: 18px;font-weight: 700;color: #f176ff;text-shadow: 0 0 4px #ab00ff;",
            rank: "font-variant: all-small-caps; font-weight: 600; color: #ffd700; text-shadow: 0 0 3px #ffae00;",
            expired: "text-shadow: 0 1px 6px #570000b0;font-weight: bold;color: #ff6464;font-family: inconsolata;",
            active: "font-weight: bold;color: #45ff45;font-family: inconsolata;",
            robux: "font: 1000 17px 'buildersans'",
            tokens: "text-shadow: -1.3px -1.3px 0 #ff00e7, 0 -1.3px 0 #ff00e7, 1.3px -1.3px 0 #ff00e7, 1.3px 0 0 #ff00e7, 1.3px 1.3px 0 #ff00e7, 0 1.3px 0 #ff00e7, -1.3px 1.3px 0 #ff00e7, -1.3px 0 0 #ff00e7"
        };
        const matchedKey = Object.keys(styles).find(key =>
            detail.toLowerCase().includes(key.toLowerCase())
        );

        let formatted = `<div class="detail-item" style="${matchedKey ? styles[matchedKey] : ''}">${detail}</div>`;

        Object.entries(icons).forEach(([key, src]) => {
            if (detail.toLowerCase().includes(key)) {
                formatted = `<div class="detail-item" style="${key in styles ? styles[key] : ''}"> <img src="${src}" title="${key.charAt(0).toUpperCase() + key.slice(1)}" class="detail-icon"> ${/\d+(?!\%)/.test(detail) ? detail.replace(new RegExp(key, 'i'), '').trim() : detail}</div>`;
            }
        });

        return formatted;
    }

    /* Go to the previous (-1) or next (+1) card. Both cards move together like
       a deck laid side by side: the current one slides off toward the side it
       was pushed to while the next arrives from the opposite screen edge.
       `fromX` is where the finger left the card (0 for buttons and keys). */
    navigate(direction, fromX = 0, fromTransform = '') {
        this._resetTiltRect?.();
        if (this._closing || !this.canNavigate(direction)) return;
        // Swiping again before the last card has landed is fine: that card
        // snaps into place and this swipe starts from there. (The one that was
        // thrown off keeps flying; it cleans itself up.)
        this.finishNavigation();

        const container = this.elements.container;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const { spacing } = this.cardMetrics();

        // A stand-in for the card that's leaving, so the real one can already
        // carry the next item. Inserted after it: lookups by id still find the real one.
        let leaving = null;
        if (!reduced) {
            leaving = container.cloneNode(true);
            const sourceCanvases = container.querySelectorAll('canvas');
            leaving.querySelectorAll('canvas').forEach((canvas, i) => {
                const source = sourceCanvases[i];
                if (!source || !source.width || !source.height) return;
                canvas.width = source.width;
                canvas.height = source.height;
                try { canvas.getContext('2d').drawImage(source, 0, 0); } catch { /* leave it blank */ }
            });
            const style = getComputedStyle(container);
            leaving.classList.remove('dragging', 'settling', 'untilting', 'tilting', 'card-opening', 'flip-blur');
            leaving.classList.add('card-ghost');
            leaving.setAttribute('aria-hidden', 'true');
            leaving.inert = true;
            leaving.style.width = style.width;
            leaving.style.height = style.height;
            leaving.style.transform = (fromTransform || `translateX(${fromX}px)`) + this.flipPart();
            container.after(leaving);
        }

        this.currentIndex += direction;
        this.currentItem = this.displayed[this.currentIndex];

        this.updateContent(this.currentItem);
        const hasHistory = this.currentItem.priceHistory && this.currentItem.priceHistory.filter(h => h.price !== 0 && h.price !== '0').length >= 2;
        const hasMetadata = this.currentItem.author;
        const hasLore = this.currentItem.lore && this.currentItem.lore.trim() !== '';
        const hasBackContent = hasHistory || hasMetadata || hasLore;
        this.elements.flipBtn.classList.toggle('hidden', !hasBackContent);
        // The back face (it draws the price graph) isn't visible yet: build it
        // once the card is already moving, so the throw starts without a hitch.
        clearTimeout(this._backTimer);
        if (hasBackContent) {
            const item = this.currentItem;
            const build = () => { if (this.currentItem === item) this.updateBackContent(item); };
            if (reduced) build(); else this._backTimer = setTimeout(build, 60);
        }

        // Reset to front side
        this.elements.contentWrapper.classList.remove('flipped');
        this.updateFlipButton(false);
        this.updateNavButtons();
        this.updateActionButtons();
        this.updateURL(this.currentItem.name);
        this.catalog.addToRecentlyViewed(this.currentItem.name);

        container.classList.remove('dragging', 'settling', 'untilting', 'tilting', 'card-opening');
        this.elements.glare.style.opacity = '';
        this.elements.actions.style.opacity = '';
        this.hidePeek();
        this._peekItem = null;

        if (reduced) {
            container.style.transform = '';
            return;
        }

        this._navigating = true;
        // The real card takes the peeking card's place, then both glide over.
        const dim = this.elements.dim;
        container.classList.add('card-parked');
        container.style.transform = this.sideTransform(fromX + direction * spacing, spacing);
        container.style.outlineColor = this.ringAt(fromX + direction * spacing, spacing);
        // It arrives as shaded as the peeking card was, and clears on the way in.
        dim.style.transition = 'none';
        dim.style.opacity = this.dimAt(fromX + direction * spacing, spacing).toFixed(3);
        void container.offsetWidth;
        container.classList.remove('card-parked');
        container.classList.add('card-entering');
        container.style.transform = '';
        container.style.outlineColor = '';
        dim.style.transition = '';
        dim.style.opacity = '0';
        // Thrown well clear of the screen (its corners swing out as it turns,
        // and the heart buttons hang below it), not just to the edge.
        leaving.style.transform = `translateX(${-direction * spacing * 1.9}px) rotate(${-direction * 20}deg)${leaving.querySelector('.flipped') ? ' rotateY(180deg)' : ''}`;
        this.countUpPrice();

        setTimeout(() => leaving.remove(), 460);
        clearTimeout(this._navTimer);
        this._navTimer = setTimeout(() => this.finishNavigation(), 440);
    }

    /* The arriving card is treated as landed: it can be grabbed or swiped again. */
    finishNavigation() {
        if (!this._navigating) return;
        clearTimeout(this._navTimer);
        this.elements.container.classList.remove('card-entering');
        this._navigating = false;
    }


    /* "Updated 12 Jun 2026" under the details. `updated_at` is unix seconds and
       is set by the server whenever staff save the item. */
    renderUpdated(item) {
        const el = this.elements.updated;
        if (!el) return;
        const seconds = Number(item.updated_at);
        if (!Number.isFinite(seconds) || seconds <= 0) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        const date = new Date(seconds * 1000);
        el.textContent = `Updated ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
        el.title = 'Last time staff updated this item';
        el.hidden = false;
    }

    updateNavButtons() {
        this.elements.prevBtn.disabled = this.currentIndex <= 0;
        this.elements.nextBtn.disabled = this.currentIndex >= this.displayed.length - 1;
    }

    async updateActionButtons() {
        if (!this.currentItem) return;
        const item = this.currentItem;

        const isFavorite = this.catalog.favorites.includes(this.currentItem.name);
        const isWishlisted = this.catalog.isSaved ? this.catalog.isSaved(this.currentItem.name) : this.catalog.wishlist.includes(this.currentItem.name);

        this.elements.favoriteBtn.classList.toggle('active', isFavorite);
        this.elements.favoriteBtn.title = isFavorite ? 'Remove from Favorites' : 'Add to Favorites';
        // Update wishlist button
        this.elements.wishlistBtn.classList.toggle('active', isWishlisted);
        this.elements.wishlistBtn.title = 'Save to a list';

    
        // Fetch and update favorite count
        await this.updateFavoriteCount();
        // Swiped on to another card while waiting: its count is not ours to bump.
        if (this.currentItem !== item) return;

        this.elements.favoriteCount.textContent = isFavorite ? parseInt(this.elements.favoriteCount.textContent) + 1 : this.elements.favoriteCount.textContent;

        this.elements.favoriteCount.textContent = isWishlisted ? parseInt(this.elements.favoriteCount.textContent) + 1 : this.elements.favoriteCount.textContent;
    }

    async updateFavoriteCount(zeed = true) {
        if (!this.currentItem || !this.elements.favoriteCount) return;
        // Cards can be swiped faster than this answers: only the card that is
        // still showing gets to write its count.
        const item = this.currentItem;
        const write = (text) => {
            if (this.currentItem === item) this.elements.favoriteCount.textContent = text;
        };
        try {
            const response = await fetch(`/api/auth/user/preferences/stats?item=${encodeURIComponent(item.name)}`);
            if (response.ok) {
                const data = await response.json();
                write(((data.favorites_count || 0) + (data.wishlist_count || 0)).toLocaleString());
            } else {
                write('0');
            }
        } catch (e) {
            console.error('Error fetching favorite count:', e);
            write('0');
        }
    }

    updateURL(itemName) {
        const slug = itemName.toLowerCase().replace(/\s+/g, '-');
        const url = new URL(window.location);
        url.searchParams.set('item', slug);
        history.pushState(null, '', url.toString());
    }

    resetCardMotion() {
        const container = this.elements.container;
        container.classList.remove('dragging', 'settling', 'untilting', 'tilting', 'card-leaving', 'card-parked', 'card-entering', 'card-opening', 'flip-blur');
        container.style.transform = '';
        container.style.opacity = '';
        this.elements.overlay.classList.remove('dragging');
        this.elements.overlay.style.opacity = '';
        this.elements.glare.style.opacity = '';
        this.elements.actions.style.opacity = '';
        this.elements.dim.style.opacity = '';
        this.elements.modal.querySelectorAll('.card-ghost').forEach(ghost => ghost.remove());
        this.hidePeek();
        this._peekItem = null;
        clearTimeout(this._navTimer);
        clearTimeout(this._settleTimer);
        this.elements.peek.classList.remove('settling');
        this._navigating = false;
        this._closing = false;
    }

    /* Close. The card shrinks back into its tile when that tile is on screen,
       or drops away when it was pulled down; otherwise it just fades. */
    close({ pulled = false } = {}) {
        if (!this.isOpen || this._closing) return;
        const { modal, container, overlay } = this.elements;
        const finish = () => {
            modal.classList.remove('active', 'closing');
            this.resetCardMotion();
        };

        this.isOpen = false;
        document.body.style.overflow = '';
        // A card opened with its own list (My Lists, the Item Map) hands the
        // page its own list back, so the grid's count of loaded cards is right.
        this.restorePageList();

        // Clear URL
        const url = new URL(window.location);
        url.searchParams.delete('item');
        history.pushState(null, '', url.toString());

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            finish();
            return;
        }

        this._closing = true;
        const tile = pulled ? null : this.tileFor(this.currentItem);
        container.classList.remove('dragging', 'settling', 'untilting', 'tilting', 'card-opening', 'card-entering');
        overlay.classList.remove('dragging');
        modal.classList.add('closing');
        container.classList.add('card-leaving');
        if (tile) {
            const flipped = this.flipPart();
            container.style.transform = flipped;      // measure from the resting spot
            container.classList.add('card-parked');
            const from = container.getBoundingClientRect();
            container.classList.remove('card-parked');
            const to = tile.getBoundingClientRect();
            const { scale } = this.cardMetrics();
            const dx = (to.left + to.width / 2 - (from.left + from.width / 2)) / scale;
            const dy = (to.top + to.height / 2 - (from.top + from.height / 2)) / scale;
            void container.offsetWidth;
            container.style.transform = `translate(${dx}px, ${dy}px) scale(${Math.max(to.width / from.width, 0.12)})${flipped}`;
        } else if (pulled) {
            container.style.transform = `translateY(${window.innerHeight}px) scale(0.8)${this.flipPart()}`;
        } else {
            container.style.transform = `scale(0.92)${this.flipPart()}`;
        }
        container.style.opacity = '0';
        overlay.style.opacity = '0';
        clearTimeout(this._closeTimer);
        this._closeTimer = setTimeout(finish, 240);
    }


    updatePriceDisplay() {
        const item = this.currentItem;
        if (!item || !Utils.hasPrice(item.price)) return;

        const convertedPrice = this.catalog.convertPrice(item.price);
        const taxLabels = {
            'nt': { short: 'Flat', full: 'What seller receives' },
            'gp': { short: 'Gamepass', full: 'What buyer pays via pass (30% tax)' },
            'wt': { short: 'Shop Stand', full: 'What buyer pays on stands (40% tax)' }
        };

        const currentTax = taxLabels[this.catalog.taxMode];

        const starSVG = `<svg class="demand-star" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
        </svg>`;

        const stars = [];
        for (let i = 0; i < 5; i++) {
            if (i < item.demand) {
                stars.push(starSVG);
            } else {
                stars.push(starSVG.replace('demand-star"', 'demand-star empty"'));
            }
        }

        // "+" / Owner's Choice explanation — same tap-to-reveal pattern as
        // the tax indicator, so it works on touch where hover doesn't exist.
        const tierTip = item.unstable ? null : tooltipForPrice(item.price, this.catalog.taxMode);

        this.elements.price.innerHTML = `
            <h2${item.unstable ? ` class="unstable" title="${UNSTABLE_TOOLTIP}"` : ''}${tierTip ? ' class="has-tier-tooltip" onclick="event.stopPropagation(); this.classList.toggle(\'show-tooltip\')"' : ''}><span class="price-num">${convertedPrice}</span>${item.unstable ? '<span class="unstable-mark">!</span>' : ''}${tierTip ? `<span class="tax-tooltip tier-tooltip">${tierTip}</span>` : ''}</h2>

            ${this.catalog.taxMode !== 'nt' ? `
                <span class="modal-tax-indicator" onclick="event.stopPropagation(); this.classList.toggle('show-tooltip')">
                    ${currentTax.short}
                    <span class="tax-tooltip">${currentTax.full}</span>
                </span>

            ` : ''}
            ${item.demand !== undefined && item.demand > 0 ? `<div class="modal-demand ${item.demand === 1 ? 'bad-demand' : item.demand === 2 ? 'okay-demand' : item.demand === 3 ? 'good-demand' : item.demand === 4 ? 'great-demand' : 'amazing-demand'}"><div class="demand-stars">${stars.join('')}</div></div>` : ''}
        `;

        // Remove old note if it exists
        const existingNote = this.elements.price.parentElement.querySelector('.modal-tax-note');
        if (existingNote) existingNote.remove();
    }
}

export { PriceGraph, ItemModal };
