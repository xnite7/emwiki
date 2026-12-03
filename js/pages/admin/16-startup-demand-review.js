/* Admin panel, part 16 of 16: Start-up on DOM ready, icon styles and demand review.
   The start-up block stays in the same file as initializeDemandReview(), which it
   calls before the declaration (function hoisting only works within one file).
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code is unchanged apart from the load check in startAdmin() and the
   ResizeObserver line moved in from part 4. */

        // ============================
        // Initialize on DOM ready
        // ============================
        // The panel is 16 scripts now. If one fails to download, the rest still
        // run, so check that every part defined what it should before starting —
        // a half-loaded panel must not sign in or show the workspace. (With the
        // old single file, a failed download simply started nothing.)
        function adminPartsMissing() {
            const parts = {
                '01-config-state': typeof CONFIG !== 'undefined' && typeof state !== 'undefined',
                '02-change-tracking': typeof ChangeTracker !== 'undefined' && typeof UndoRedoManager !== 'undefined',
                '03-item-adder': typeof ItemAdder !== 'undefined',
                '04-utils': typeof Utils !== 'undefined' && typeof DOM !== 'undefined' && typeof PerformanceMonitor !== 'undefined',
                '05-api': typeof API !== 'undefined',
                '06-ui': typeof UI !== 'undefined',
                '07-price-history-editor': typeof PriceHistoryEditor !== 'undefined',
                '08-quick-editor': typeof QuickEditor !== 'undefined',
                '09-history': typeof HistoryManager !== 'undefined',
                '10-json-import': typeof JSONImportManager !== 'undefined',
                '11-notes-panels': typeof NotesManager !== 'undefined' && typeof PanelsManager !== 'undefined',
                '12-publish': typeof PublishManager !== 'undefined',
                '13-app': typeof Auth !== 'undefined' && typeof App !== 'undefined' && typeof UpdateChecker !== 'undefined',
                '14-draggable-panels': typeof DraggablePanelManager !== 'undefined',
                '15-chests-gallery-users': typeof ChestManager !== 'undefined' && typeof GalleryMod !== 'undefined' && typeof UserManagement !== 'undefined'
            };
            return Object.keys(parts).filter((name) => !parts[name]);
        }

        function startAdmin() {
            const missing = adminPartsMissing();
            if (missing.length > 0) {
                console.error('[Admin Panel] Not starting: failed to load', missing);
                const notice = document.createElement('div');
                notice.setAttribute('role', 'alert');
                notice.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:#0e1116;color:#fff;font:16px system-ui,sans-serif;text-align:center';
                const message = document.createElement('p');
                message.textContent = "The admin panel didn't finish loading. Check your connection and reload.";
                const reload = document.createElement('button');
                reload.type = 'button';
                reload.textContent = 'Reload';
                reload.style.cssText = 'padding:10px 22px;border-radius:10px;border:0;background:#3574c4;color:#fff;font:inherit;font-weight:600;cursor:pointer';
                reload.addEventListener('click', () => location.reload());
                notice.append(message, reload);
                document.body.appendChild(notice);
                return;
            }
            Auth.init();
            initializeDemandReview();
        }

        // Moved here from part 4. Its callback calls UI.renderItems(), and a
        // ResizeObserver fires on its own schedule — with separate script files
        // that could be before part 6 (UI) had loaded. Starting it last keeps the
        // old guarantee that everything exists by the time it first fires.
        if (adminPartsMissing().length === 0) {
            new ResizeObserver(Utils.resizer).observe(DOM.get('lists-section'));
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startAdmin);
        } else {
            startAdmin();
        }

        // Initialize Demand Review when section becomes visible
        function initializeDemandReview() {
            const reviewSection = document.getElementById('demand-review-section');
            if (reviewSection) {
                const observer = new MutationObserver((mutations) => {
                    if (reviewSection.style.display !== 'none') {
                        // Reload items when section becomes visible (in case data was loaded after initial check)
                        DemandReview.init();
                    }
                });
                observer.observe(reviewSection, { attributes: true, attributeFilter: ['style'] });

                // Also try to init immediately if visible
                setTimeout(() => {
                    if (reviewSection.style.display !== 'none') {
                        DemandReview.init();
                    }
                }, 2000);
            }
        }

        // Get the accent color from root
        const root = document.documentElement;
        const rootStyles = getComputedStyle(root);
        const accentColor = rootStyles.getPropertyValue('--accent').trim();

        // Add transparency (66 in hex = 40% opacity)
        const accentTransparent = accentColor + '66';

        // Set the new transparent variable on root
        //root.style.setProperty('--accent-transparent', accentTransparent);

        // Add CSS for icons
        const style = document.createElement('style');
        style.textContent = `
        .icon {
            display: inline-block;
            width: 16px;
            height: 16px;
            background-color: currentColor;
            mask-size: contain;
            mask-repeat: no-repeat;
            mask-position: center;
        }
        .download-icon { mask-image: url('${CONFIG.ICONS.download}'); }
        .logout-icon { mask-image: url('${CONFIG.ICONS.logout}'); }
        .send-icon { mask-image: url('${CONFIG.ICONS.send}');rotate: 47deg;}
        .edit-icon { mask-image: url('${CONFIG.ICONS.edit}'); }
        .delete-icon { mask-image: url('${CONFIG.ICONS.delete}'); }
        .check-icon { mask-image: url('${CONFIG.ICONS.check}'); }
        .gamenight-icon { mask-image: url('${CONFIG.ICONS.gamenight}'); }
        .prices-icon { mask-image: url('${CONFIG.ICONS.prices}'); }
        .newest-icon { mask-image: url('${CONFIG.ICONS.newest}'); }

        .loading {
            text-align: center;
            padding: 20px;
            color: #888;
        }

        .error {
            text-align: center;
            padding: 20px;
            color: #f66;
        }

        /* Demand Rating Buttons */
        .demand-rating-btn {
            flex: 1;
            padding: 8px;
            border: 1px solid #6363637d;
            background: #63636347;
            color: white;
            border-radius: 4px;
            cursor: pointer;
            font-weight: 400;
            transition: all 0.2s;
            font-size: 14px;
        }

        .demand-rating-btn:hover {
            transform: translateY(-1px);
            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        }

        .demand-rating-section {
            background: #00000030;
            padding: 12px;
            border-radius: 8px;
            border: 1px solid #ffffff0d;
        }

    `;
        document.head.appendChild(style);
        // ============================
        // DEMAND REVIEW SYSTEM
        // ============================
        const DemandReview = {
            reviewItems: [],
            currentItems: [],
            currentPage: 1,
            itemsPerPage: 20,
            searchQuery: '',
            categoryFilter: 'all',
            showNoRating: true,
            showOldRating: true,
            eventListenersSetup: false,
            minimizedItems: new Set(), // Track minimized items by "category:name"

            async init() {
                // Wait for data to be loaded if not ready
                if (!state.jsData || Object.keys(state.jsData).length === 0) {
                    const grid = document.getElementById('demand-items-grid');
                    if (grid) {
                        grid.innerHTML = '<p class="loading">Loading items...</p>';
                    }
                    // Wait a bit and retry (up to 5 seconds)
                    for (let i = 0; i < 10; i++) {
                        await new Promise(resolve => setTimeout(resolve, 500));
                        if (state.jsData && Object.keys(state.jsData).length > 0) {
                            break;
                        }
                    }
                    if (!state.jsData || Object.keys(state.jsData).length === 0) {
                        const grid = document.getElementById('demand-items-grid');
                        if (grid) {
                            grid.innerHTML = '<p class="error">No items loaded. Please refresh the page.</p>';
                        }
                        return;
                    }
                }

                // Only setup event listeners once
                if (!this.eventListenersSetup) {
                    this.setupEventListeners();
                    this.eventListenersSetup = true;
                }

                this.loadReviewItems();
                this.renderItems();
            },

            loadReviewItems() {
                this.reviewItems = [];
                const now = Date.now();
                const thirtyDaysAgo = now - (1 * 24 * 60 * 60 * 1000); // 30 days in milliseconds

                // Iterate through all categories in state.jsData
                for (const [category, items] of Object.entries(state.jsData)) {
                    if (!Array.isArray(items)) continue;

                    for (const item of items) {
                        const demand = item.demand ?? 0;
                        const demandUpdatedAt = item.demand_updated_at;

                        // Check if item needs review
                        let hasNoRating = false;
                        let isOld = false;

                        // No rating: demand is 0 or null/undefined
                        if (demand === 0 || demand === null || demand === undefined) {
                            hasNoRating = true;
                        }

                        // Old rating: demand_updated_at is older than 30 days or null/undefined
                        if (demand > 0) {
                            if (!demandUpdatedAt) {
                                isOld = true;
                            } else {
                                // Convert Unix timestamp (seconds) to milliseconds
                                const updatedAtMs = typeof demandUpdatedAt === 'number' 
                                    ? (demandUpdatedAt < 10000000000 ? demandUpdatedAt * 1000 : demandUpdatedAt)
                                    : new Date(demandUpdatedAt).getTime();
                                
                                if (updatedAtMs > thirtyDaysAgo) {
                                    isOld = true;
                                }
                            }
                        }

                        // Only include items that need review
                        if (hasNoRating || isOld) {
                            this.reviewItems.push({
                                name: item.name,
                                category: category,
                                demand: demand,
                                hasNoRating: hasNoRating,
                                isOld: isOld,
                                updatedAt: demandUpdatedAt ? (
                                    typeof demandUpdatedAt === 'number'
                                        ? (demandUpdatedAt < 10000000000 ? demandUpdatedAt * 1000 : demandUpdatedAt)
                                        : new Date(demandUpdatedAt).getTime()
                                ) : null
                            });
                        }
                    }
                }

                // Sort by priority: no rating first, then by how old the rating is
                this.reviewItems.sort((a, b) => {
                    if (a.hasNoRating && !b.hasNoRating) return -1;
                    if (!a.hasNoRating && b.hasNoRating) return 1;
                    if (a.isOld && !b.isOld) return -1;
                    if (!a.isOld && b.isOld) return 1;
                    // Both have same priority, sort by update date (oldest first)
                    const aTime = a.updatedAt || 0;
                    const bTime = b.updatedAt || 0;
                    return aTime - bTime;
                });

                console.log(`Loaded ${this.reviewItems.length} items needing review`);
            },
            
            setupEventListeners() {
                const searchInput = document.getElementById('demand-search-input');
                const categoryFilter = document.getElementById('demand-category-filter');
                const prevBtn = document.getElementById('demand-prev-btn');
                const nextBtn = document.getElementById('demand-next-btn');
                const showNoRating = document.getElementById('show-no-rating');
                const showOldRating = document.getElementById('show-old-rating');

                searchInput?.addEventListener('input', (e) => {
                    this.searchQuery = e.target.value.toLowerCase();
                    this.currentPage = 1;
                    this.renderItems();
                });

                categoryFilter?.addEventListener('change', (e) => {
                    this.categoryFilter = e.target.value;
                    this.currentPage = 1;
                    this.renderItems();
                });

                showNoRating?.addEventListener('change', (e) => {
                    this.showNoRating = e.target.checked;
                    this.currentPage = 1;
                    this.renderItems();
                });

                showOldRating?.addEventListener('change', (e) => {
                    this.showOldRating = e.target.checked;
                    this.currentPage = 1;
                    this.renderItems();
                });

                prevBtn?.addEventListener('click', () => {
                    if (this.currentPage > 1) {
                        this.currentPage--;
                        this.renderItems();
                    }
                });

                nextBtn?.addEventListener('click', () => {
                    const maxPage = Math.ceil(this.currentItems.length / this.itemsPerPage);
                    if (this.currentPage < maxPage) {
                        this.currentPage++;
                        this.renderItems();
                    }
                });
            },

            renderItems() {
                // Filter items
                this.currentItems = this.reviewItems.filter(item => {
                    const matchesSearch = !this.searchQuery ||
                        item.name.toLowerCase().includes(this.searchQuery);
                    const matchesCategory = this.categoryFilter === 'all' ||
                        item.category === this.categoryFilter;
                    const matchesFilter = (this.showNoRating && item.hasNoRating) ||
                        (this.showOldRating && item.isOld);

                    return matchesSearch && matchesCategory && matchesFilter;
                });

                // Paginate
                const start = (this.currentPage - 1) * this.itemsPerPage;
                const end = start + this.itemsPerPage;
                const pageItems = this.currentItems.slice(start, end);

                // Render grid
                const grid = document.getElementById('demand-items-grid');
                if (!grid) return;

                if (this.reviewItems.length === 0) {
                    grid.innerHTML = '<p class="loading">No items need review. All items have up-to-date demand ratings!</p>';
                } else if (this.currentItems.length === 0) {
                    grid.innerHTML = '<p class="loading">No items match the current filters. Try adjusting your search or filter options.</p>';
                } else {
                    grid.innerHTML = pageItems.map(item => this.renderItemCard(item)).join('');
                }


                // Update pagination
                this.updatePagination();

                // Setup event handlers for star ratings and buttons
                pageItems.forEach(item => {
                    this.setupItemHandlers(item);
                });
            },

            setupItemHandlers(item) {
                const card = document.getElementById(`review-card-${item.category}-${item.name}`);
                if (!card) return;

                const itemKey = `${item.category}:${item.name}`;

                // Setup star rating clicks and hover effects
                const stars = card.querySelectorAll('.demand-star');
                stars.forEach((star) => {
                    const rating = parseInt(star.dataset.rating);
                    
                    // Click handler
                    star.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.updateDemandRating(item, rating);
                    });

                    // Hover effects
                    star.addEventListener('mouseenter', () => {
                        stars.forEach((s, idx) => {
                            const sRating = idx + 1;
                            if (sRating <= rating) {
                                s.style.transform = 'scale(1.2)';
                                s.style.color = this.getStarColor(rating);
                            }
                        });
                    });

                    star.addEventListener('mouseleave', () => {
                        const currentRating = item.demand || 0;
                        stars.forEach((s, idx) => {
                            const sRating = idx + 1;
                            s.style.transform = 'scale(1)';
                            s.style.color = sRating <= currentRating 
                                ? this.getStarColor(currentRating) 
                                : '#666';
                        });
                    });
                });

                // Setup "Keep Demand" button
                const keepBtn = card.querySelector('.keep-demand-btn');
                if (keepBtn) {
                    keepBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.keepDemandRating(item);
                    });
                }

                // Setup expand/collapse toggle
                const expandBtns = card.querySelectorAll('.expand-toggle-btn');
                expandBtns.forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.toggleMinimize(item);
                    });
                });
            },

            getStarColor(rating) {
                const demandColors = {
                    5: '#90EE90',
                    4: '#ADD8E6',
                    3: '#FFD700',
                    2: '#FFA500',
                    1: '#FF6347',
                    0: '#CD5C5C'
                };
                return demandColors[rating] || '#FFD700';
            },

            findItemInState(name, category) {
                const categoryItems = state.jsData[category];
                if (!categoryItems) return null;
                return categoryItems.find(item => item.name === name);
            },

            renderItemCard(item) {
                const demandLabels = {
                    5: 'High',
                    4: 'Good',
                    3: 'Average',
                    2: 'Low',
                    1: 'Bad',
                    0: 'Not Set'
                };

                const demandColors = {
                    5: '#90EE90',
                    4: '#ADD8E6',
                    3: '#FFD700',
                    2: '#FFA500',
                    1: '#FF6347',
                    0: '#CD5C5C'
                };

                const statusBadge = item.hasNoRating
                    ? '<span style="background: #ef444433; border: 1px solid #ef4444; color: #ef4444; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">NO RATING</span>'
                    : item.isOld
                    ? '<span style="background: #ff980033; border: 1px solid #ff9800; color: #ff9800; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">OLD (30+ days)</span>'
                    : '';

                let lastUpdated = 'Never';
                if (item.updatedAt) {
                    try {
                        const date = new Date(item.updatedAt);
                        if (!isNaN(date.getTime())) {
                            lastUpdated = date.toLocaleDateString();
                        }
                    } catch (e) {
                        lastUpdated = 'Unknown';
                    }
                }

                const itemKey = `${item.category}:${item.name}`;
                const isMinimized = this.minimizedItems.has(itemKey);
                const currentRating = item.demand || 0;

                // Generate star rating HTML
                const starsHtml = Array.from({ length: 5 }, (_, i) => {
                    const starValue = i + 1;
                    const isFilled = starValue <= currentRating;
                    const starColor = isFilled ? (demandColors[currentRating] || '#FFD700') : '#666';
                    return `
                        <span class="demand-star" data-rating="${starValue}" data-item-key="${itemKey}" style="
                            font-size: 24px;
                            color: ${starColor};
                            cursor: pointer;
                            user-select: none;
                            transition: all 0.2s;
                            display: inline-block;
                            line-height: 1;
                        " title="Rating: ${starValue} - ${demandLabels[starValue]}">${isFilled ? '★' : '☆'}</span>
                    `;
                }).join('');

                const expandedContent = `
                    <div class="demand-rating-section" style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #6363637d;">
                        <div style="margin-bottom: 8px;">
                            <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px;">Current Rating:</div>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                ${starsHtml}
                                <span style="font-size: 12px; color: ${demandColors[currentRating]}; margin-left: 8px;">${demandLabels[currentRating]}</span>
                            </div>
                        </div>
                        <div style="display: flex; gap: 8px; margin-top: 12px;">
                            <button class="keep-demand-btn" style="
                                flex: 1;
                                padding: 8px 16px;
                                border: 1px solid #6363637d;
                                background: #63636347;
                                color: white;
                                border-radius: 4px;
                                cursor: pointer;
                                font-weight: 500;
                                transition: all 0.2s;
                            " onmouseover="this.style.background='#63636366'; this.style.borderColor='#3b82f6'" onmouseout="this.style.background='#63636347'; this.style.borderColor='#6363637d'">Keep Demand</button>
                        </div>
                    </div>
                `;

                const minimizedStarsHtml = Array.from({ length: 5 }, (_, i) => {
                    const starValue = i + 1;
                    const isFilled = starValue <= currentRating;
                    const starColor = isFilled ? (demandColors[currentRating] || '#FFD700') : '#666';
                    return `<span style="font-size: 14px; color: ${starColor};">${isFilled ? '★' : '☆'}</span>`;
                }).join('');

                const minimizedContent = `
                    <div style="display: flex; align-items: center; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid #6363637d;">
                        <span style="font-size: 11px; color: var(--text-secondary);">✓ Reviewed</span>
                        <div style="display: flex; align-items: center; gap: 2px; margin-left: 8px;">
                            ${minimizedStarsHtml}
                        </div>
                        <span style="font-size: 11px; color: ${demandColors[currentRating]}; margin-left: 4px;">${demandLabels[currentRating]}</span>
                        <button class="expand-toggle-btn" style="
                            margin-left: auto;
                            padding: 4px 8px;
                            border: 1px solid #6363637d;
                            background: transparent;
                            color: #3b82f6;
                            border-radius: 4px;
                            cursor: pointer;
                            font-size: 11px;
                        ">Expand</button>
                    </div>
                `;

                return `
                    <div id="review-card-${item.category}-${item.name}" style="
                        background: #2a2a2a;
                        padding: 12px;
                        border-radius: 8px;
                        border: 1px solid #6363637d;
                        transition: all 0.2s;
                        ${isMinimized ? 'opacity: 0.6;' : ''}
                    ">
                        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                            <div style="flex: 1;">
                                <div style="font-weight: 600; color: white; margin-bottom: 4px;">${item.name}</div>
                                <div style="font-size: 11px; color: var(--text-secondary); text-transform: capitalize; margin-bottom: 4px;">${item.category}</div>
                                ${statusBadge}
                            </div>
                            ${isMinimized ? '' : `<button class="expand-toggle-btn" style="
                                padding: 4px 8px;
                                border: 1px solid #6363637d;
                                background: transparent;
                                color: #999;
                                border-radius: 4px;
                                cursor: pointer;
                                font-size: 11px;
                            ">−</button>`}
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px;">
                            <div>
                                <div style="font-size: 11px; color: var(--text-secondary);">Current: <strong style="color: ${demandColors[currentRating]};">${demandLabels[currentRating]}</strong></div>
                                <div style="font-size: 10px; color: var(--text-secondary); margin-top: 2px;">Updated: ${lastUpdated}</div>
                            </div>
                        </div>
                        ${isMinimized ? minimizedContent : expandedContent}
                    </div>
                `;
            },

            updateDemandRating(item, newRating) {
                const actualItem = this.findItemInState(item.name, item.category);
                if (!actualItem) {
                    console.error('Item not found in state:', item.name);
                    ErrorHandler.showToast('Item not found', 'error');
                    return;
                }

                // Save previous state for undo/redo
                const previousState = JSON.parse(JSON.stringify(actualItem));
                const previousDemand = actualItem.demand || 0;

                // Update the item in state
                actualItem.demand = newRating;
                
                // Mark as modified for saving (will be saved when Publish is clicked)
                ChangeTracker.checkModifications(actualItem);

                // Update the review item
                item.demand = newRating;
                item.hasNoRating = false;
                item.isOld = false;

                // Record change for undo/redo
                if (!UndoRedoManager.isApplyingChange && previousDemand !== newRating) {
                    UndoRedoManager.recordChange({
                        type: 'edit',
                        itemName: actualItem.name,
                        category: actualItem.category,
                        previousState: previousState,
                        newState: JSON.parse(JSON.stringify(actualItem))
                    });
                }

                // Update Quick Editor if it's open for this item
                // state.currentEditingItem should be the same reference as actualItem, but update it to be sure
                if (state.currentEditingItem && state.currentEditingItem.name === actualItem.name) {
                    // Update the currentEditingItem reference to match actualItem
                    state.currentEditingItem.demand = actualItem.demand;
                    state.currentEditingItem.demand_updated_at = actualItem.demand_updated_at;
                    // Update Quick Editor UI
                    QuickEditor.setupDemandRating(state.currentEditingItem);
                }

                // Minimize the card
                this.minimizeItem(item);
                
                // Update UI
                UI.renderItems(true);
                UI.renderShops();
                ChangeTracker.updateHighlights();
                
                ErrorHandler.showToast(`Demand rating updated to ${newRating} (will save on Publish)`, 'success');
            },

            keepDemandRating(item) {
                const actualItem = this.findItemInState(item.name, item.category);
                if (!actualItem) {
                    console.error('Item not found in state:', item.name);
                    ErrorHandler.showToast('Item not found', 'error');
                    return;
                }

                // Save previous state for undo/redo
                const previousState = JSON.parse(JSON.stringify(actualItem));
                const previousDemandUpdatedAt = actualItem.demand_updated_at;

                // Update demand_updated_at to current time (Unix timestamp in seconds)
                const now = Math.floor(Date.now() / 1000);
                actualItem.demand_updated_at = now;

                // Update the review item's updatedAt for display
                item.updatedAt = Date.now();

                // Force mark as modified - checkModifications should detect it, but ensure it's marked
                ChangeTracker.checkModifications(actualItem);
                
                // Double-check: if checkModifications didn't mark it, force it
                // This handles edge cases where the original might not have had demand_updated_at
                if (!ChangeTracker.isModifiedItem(actualItem.name)) {
                    console.log('Force marking item as modified (demand_updated_at changed):', actualItem.name, {
                        original: previousDemandUpdatedAt,
                        new: now
                    });
                    ChangeTracker.modifiedItems.add(actualItem.name);
                } else {
                    console.log('Item marked as modified:', actualItem.name);
                }

                // Record change for undo/redo
                if (!UndoRedoManager.isApplyingChange && previousDemandUpdatedAt !== now) {
                    UndoRedoManager.recordChange({
                        type: 'edit',
                        itemName: actualItem.name,
                        category: actualItem.category,
                        previousState: previousState,
                        newState: JSON.parse(JSON.stringify(actualItem))
                    });
                }

                // Update Quick Editor if it's open for this item
                if (state.currentEditingItem && state.currentEditingItem.name === actualItem.name) {
                    // Update the currentEditingItem reference to match actualItem
                    state.currentEditingItem.demand_updated_at = actualItem.demand_updated_at;
                    // Update Quick Editor UI if needed
                    QuickEditor.setupDemandRating(state.currentEditingItem);
                }

                // Update review item flags
                item.hasNoRating = false;
                item.isOld = false;

                // Minimize the card
                this.minimizeItem(item);
                
                // Update UI
                UI.renderItems(true);
                UI.renderShops();
                ChangeTracker.updateHighlights();
                
                ErrorHandler.showToast('Demand rating kept (will save on Publish)', 'success');
            },

            minimizeItem(item) {
                const itemKey = `${item.category}:${item.name}`;
                this.minimizedItems.add(itemKey);
                this.renderItems();
            },

            toggleMinimize(item) {
                const itemKey = `${item.category}:${item.name}`;
                if (this.minimizedItems.has(itemKey)) {
                    this.minimizedItems.delete(itemKey);
                } else {
                    this.minimizedItems.add(itemKey);
                }
                this.renderItems();
            },

            updatePagination() {
                const maxPage = Math.ceil(this.currentItems.length / this.itemsPerPage);
                const pageInfo = document.getElementById('demand-page-info');
                const prevBtn = document.getElementById('demand-prev-btn');
                const nextBtn = document.getElementById('demand-next-btn');

                if (pageInfo) {
                    pageInfo.textContent = `Page ${this.currentPage} of ${maxPage || 1} (${this.currentItems.length} items need review)`;
                }

                if (prevBtn) {
                    prevBtn.disabled = this.currentPage <= 1;
                }

                if (nextBtn) {
                    nextBtn.disabled = this.currentPage >= maxPage;
                }
            }
        };

