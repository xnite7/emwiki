/* Admin panel, part 14 of 16: Canvas arrow and draggable panels.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Canvas Arrow Animation
        // ============================
        const CanvasArrow = {
            canvas: null,
            ctx: null,
            mouse: { x: null, y: null },
            target: null,
            enabled: true,

            init() {
                this.canvas = DOM.get('overlay');
                this.ctx = this.canvas.getContext('2d');
                this.updateSize();

                window.addEventListener('mousemove', (e) => {
                    this.mouse.x = e.clientX;
                    this.mouse.y = e.clientY;
                });

                this.animate();
            },

            updateSize() {
                this.canvas.width = window.innerWidth;
                this.canvas.height = window.innerHeight;
            },

            animate() {
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

                if (this.enabled && this.target && this.mouse.x && this.mouse.y) {
                    this.drawArrow();
                }

                requestAnimationFrame(() => this.animate());
            },

            drawArrow() {
                const rect = this.target.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;

                const angle = Math.atan2(cy - this.mouse.y, cx - this.mouse.x);
                const x1 = cx - Math.cos(angle) * (rect.width / 2 + 12);
                const y1 = cy - Math.sin(angle) * (rect.height / 2 + 12);

                const midX = (this.mouse.x + x1) / 2;
                const midY = (this.mouse.y + y1) / 2;
                const offset = Math.min(200, Math.hypot(x1 - this.mouse.x, y1 - this.mouse.y) * 0.5);
                const t = Math.max(-1, Math.min(1, (this.mouse.y - y1) / 200));
                const controlX = midX;
                const controlY = midY + offset * t;

                const distance = Math.sqrt((x1 - this.mouse.x) ** 2 + (y1 - this.mouse.y) ** 2);
                const opacity = Math.min(0.75, (distance - Math.max(rect.width, rect.height) / 4) / 750);

                this.ctx.strokeStyle = `rgba(255,255,255,${opacity})`;
                this.ctx.lineWidth = 1;

                // Draw curve
                this.ctx.save();
                this.ctx.beginPath();
                this.ctx.moveTo(this.mouse.x, this.mouse.y);
                this.ctx.quadraticCurveTo(controlX, controlY, x1, y1);
                this.ctx.setLineDash([10, 4]);
                this.ctx.stroke();
                this.ctx.restore();

                // Draw arrowhead
                const headAngle = Math.atan2(y1 - controlY, x1 - controlX);
                const headLength = 10;
                this.ctx.beginPath();
                this.ctx.moveTo(x1, y1);
                this.ctx.lineTo(
                    x1 - headLength * Math.cos(headAngle - Math.PI / 6),
                    y1 - headLength * Math.sin(headAngle - Math.PI / 6)
                );
                this.ctx.moveTo(x1, y1);
                this.ctx.lineTo(
                    x1 - headLength * Math.cos(headAngle + Math.PI / 6),
                    y1 - headLength * Math.sin(headAngle + Math.PI / 6)
                );
                this.ctx.stroke();
            }
        };

        // ============================
        // Draggable Panel Manager
        // ============================
        // Replaces a 650-line hand-rolled sticky+drag state machine with:
        //   - native CSS `position: sticky` for sidebar mode (see #quick-editor-content.mode-sidebar in admin.css)
        //   - interact.js for the free-floating modal drag
        //   - a CSS media-query rule for mobile full-screen
        // Public API (init, show, hide, refreshOverflow, state.isInitialized,
        // state.isMobile) is preserved so existing call sites keep working.
        const DraggablePanelManager = {
            config: {
                WIDTH_THRESHOLD: 1300,
                MOBILE_THRESHOLD: 768,
                SNAP_MARGIN: 12,
                SIDEBAR_TOP: 96
            },

            state: {
                isInitialized: false,
                currentMode: null,
                isMobile: false,
                interactable: null,
                modalObserver: null
            },

            elements: {
                modal: null,
                panel: null,
                closeBtn: null,
                mainEl: null,
                spacer: null
            },

            init() {
                if (this.state.isInitialized) return true;
                this.cacheElements();
                if (!this.elements.modal || !this.elements.panel) {
                    console.warn('Draggable panel elements not found');
                    return false;
                }
                this.setupEventListeners();
                this.handleResize();
                this.state.isInitialized = true;
                return true;
            },

            cacheElements() {
                this.elements.modal = DOM.get('quick-editor-modal');
                this.elements.panel = DOM.get('quick-editor-content');
                this.elements.closeBtn = DOM.get('quick-editor-close');
                this.elements.mainEl = DOM.query('main');
                this.elements.spacer = DOM.get('quick-editor-spacer');
            },

            setupEventListeners() {
                this.elements.closeBtn?.addEventListener('click', () => this.hide());

                const debouncedResize = (typeof Utils !== 'undefined' && Utils.debounce)
                    ? Utils.debounce(() => this.handleResize(), 150)
                    : (() => {
                        let t;
                        return () => { clearTimeout(t); t = setTimeout(() => this.handleResize(), 150); };
                    })();
                window.addEventListener('resize', debouncedResize);

                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && this.isVisible()) this.hide();
                });

                // Re-apply mode whenever the host modal toggles visibility.
                this.state.modalObserver = new MutationObserver(() => {
                    if (this.isVisible()) requestAnimationFrame(() => this.handleResize());
                });
                this.state.modalObserver.observe(this.elements.modal, {
                    attributes: true,
                    attributeFilter: ['class']
                });
            },

            handleResize() {
                this.state.isMobile = window.innerWidth <= this.config.MOBILE_THRESHOLD
                    && 'ontouchstart' in window
                    && navigator.maxTouchPoints > 0;

                if (this.state.isMobile) return this.applyMode('mobile');
                if (window.innerWidth > this.config.WIDTH_THRESHOLD) return this.applyMode('sidebar');
                return this.applyMode('modal');
            },

            applyMode(mode) {
                if (this.state.currentMode === mode) return;
                const { panel, modal, mainEl, spacer, closeBtn } = this.elements;
                if (!panel || !modal || !mainEl || !spacer) return;

                // Clear previous mode's inline styles + class.
                panel.classList.remove('mode-sidebar', 'mode-modal', 'mode-mobile');
                panel.style.cssText = '';

                // Tear down drag if leaving modal mode.
                if (this.state.currentMode === 'modal' && this.state.interactable) {
                    this.state.interactable.unset();
                    this.state.interactable = null;
                }

                if (mode === 'sidebar') {
                    if (!mainEl.contains(panel)) {
                        mainEl.insertBefore(panel, mainEl.firstChild);
                    }
                    spacer.style.display = 'none';
                    if (closeBtn) closeBtn.style.display = 'none';
                    panel.classList.add('mode-sidebar');
                } else if (mode === 'modal') {
                    if (!modal.contains(panel)) modal.appendChild(panel);
                    spacer.style.display = 'none';
                    if (closeBtn) closeBtn.style.display = '';
                    panel.classList.add('mode-modal');
                    this.centerPanel();
                    this.enableDrag();
                } else if (mode === 'mobile') {
                    if (!modal.contains(panel)) modal.appendChild(panel);
                    spacer.style.display = 'none';
                    if (closeBtn) closeBtn.style.display = '';
                    panel.classList.add('mode-mobile');
                }

                this.state.currentMode = mode;
            },

            centerPanel() {
                const { panel } = this.elements;
                if (!panel) return;
                // Defer to next frame so offsetWidth/Height reflect mode-modal styles.
                requestAnimationFrame(() => {
                    const w = panel.offsetWidth;
                    panel.style.left = Math.max(this.config.SNAP_MARGIN, Math.round((window.innerWidth - w) / 2)) + 'px';
                    panel.style.top = Math.max(this.config.SNAP_MARGIN, Math.round(window.innerHeight * 0.1)) + 'px';
                });
            },

            enableDrag() {
                if (typeof interact === 'undefined') {
                    console.warn('interact.js not loaded - draggable mode disabled');
                    return;
                }
                const { panel } = this.elements;
                const margin = this.config.SNAP_MARGIN;

                this.state.interactable = interact(panel).draggable({
                    inertia: true,
                    modifiers: [
                        interact.modifiers.restrictRect({
                            restriction: () => ({
                                left: margin,
                                top: margin,
                                right: window.innerWidth - margin,
                                bottom: window.innerHeight - margin
                            }),
                            endOnly: false
                        })
                    ],
                    allowFrom: '#quick-editor-title, #quick-editor-img, #tutorial',
                    ignoreFrom: 'input, textarea, button, select, [contenteditable]',
                    listeners: {
                        start: () => panel.classList.add('dragging'),
                        move: (event) => {
                            const left = parseFloat(panel.style.left) || 0;
                            const top = parseFloat(panel.style.top) || 0;
                            panel.style.left = (left + event.dx) + 'px';
                            panel.style.top = (top + event.dy) + 'px';
                        },
                        end: () => {
                            panel.classList.remove('dragging');
                            // Edge snap to nearest horizontal edge.
                            const rect = panel.getBoundingClientRect();
                            const leftDist = rect.left;
                            const rightDist = window.innerWidth - rect.right;
                            const snapLeft = leftDist < rightDist
                                ? margin
                                : window.innerWidth - rect.width - margin;
                            panel.style.left = snapLeft + 'px';
                        }
                    }
                });
            },

            show() {
                const { modal } = this.elements;
                if (!modal) return;
                modal.classList.remove('hidden');
                modal.classList.add('show');
                requestAnimationFrame(() => this.handleResize());
            },

            hide() {
                const { modal } = this.elements;
                if (!modal) return;
                modal.classList.add('hidden');
                modal.classList.remove('show');
            },

            isVisible() {
                return this.elements.modal && !this.elements.modal.classList.contains('hidden');
            },

            // Kept as a no-op for backward compatibility with existing call sites.
            // Native `position: sticky` handles what this used to compute.
            refreshOverflow() {},

            destroy() {
                if (this.state.interactable) {
                    this.state.interactable.unset();
                    this.state.interactable = null;
                }
                if (this.state.modalObserver) {
                    this.state.modalObserver.disconnect();
                    this.state.modalObserver = null;
                }
                this.state.isInitialized = false;
                this.state.currentMode = null;
            }
        };
