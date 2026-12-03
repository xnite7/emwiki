/* Admin panel, part 6 of 16: Shared UI rendering.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // UI Components
        // ============================
        const UI = {
            showLoading(element, text = 'Loading...') {
                element.innerHTML = `<div class="loading">${text}</div>`;
            },

            showError(element, text = 'An error occurred') {
                element.innerHTML = `<div class="error">${text}</div>`;
            },

            createItemCard(item) {
                const card = Utils.createElement('div', {
                    class: `item-card ${state.changedItems.has(item.name) ? 'changed' : ''}`,

                });
                card.dataset.name = item.name;

                const img = Utils.createElement('img', {
                    src: item.img || '',
                    alt: item.name,
                    onError: function () { this.style.display = 'none'; }
                });

                if (item.svg) {
                    card.innerHTML = item.svg;
                    // Ensure SVG scales properly
                    const svg = card.querySelector('svg');
                    if (svg) {
                        svg.style.width = '100%';
                        svg.style.height = 'auto';
                    }
                }
                const name = Utils.createElement('div', {
                    class: 'item-name',
                    textContent: item.name
                });
                // Names truncate to the card width when they can't be shrunk to fit,
                // so keep the full one reachable on hover.
                name.title = item.name;

                const priceLabel = Utils.createElement('label', {
                    class: `price-label ${!state.filters.showPrices ? 'hidden' : ''}`,
                    textContent: Utils.formatThousands(item.price) || ''
                });

                if (item.price <= 0 || item.price === 'N/A') {
                    priceLabel.style.display = 'none';
                }

                if (img.src) card.appendChild(img);
                card.appendChild(name);
                card.appendChild(priceLabel);

                card.addEventListener('click', () => {
                    card.style.transition = 'all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)';
                    card.style.transform = 'scale(0.9)';
                    card.style.filter = 'opacity(0.5)';

                    setTimeout(() => {
                        card.style.transform = '';
                        card.style.filter = '';
                        setTimeout(() => {
                            card.style.transition = '';
                        }, 200);
                    }, 200);

                    QuickEditor.open(item);
                });

                UI.fitNameWhenVisible(card);

                return card;
            },

            // Shrink an item name until it fits its card. The loop interleaves an
            // offsetWidth read with a fontSize write, so every pass forces a
            // synchronous layout — doing that for each card up front stalled the main
            // thread across the whole catalog. Measuring also defeats the
            // content-visibility skipping on .item-card (see admin.css), because
            // querying geometry forces the skipped subtree to lay out anyway. So fit a
            // card the first time it actually scrolls into view, then stop watching it.
            _nameFitObserver: null,

            fitNameWhenVisible(card) {
                if (!this._nameFitObserver) {
                    this._nameFitObserver = new IntersectionObserver((entries, observer) => {
                        for (const entry of entries) {
                            if (!entry.isIntersecting) continue;
                            observer.unobserve(entry.target);

                            const name = entry.target.querySelector('.item-name');
                            if (!name) continue;

                            let fontsize = 13;
                            name.style.fontSize = '13px';
                            while (name.offsetWidth > entry.target.offsetWidth - 18 && fontsize > 8) {
                                fontsize -= 1;
                                name.style.fontSize = `${fontsize}px`;
                            }
                        }
                    }, { rootMargin: '200px' });
                }
                this._nameFitObserver.observe(card);
            },

            renderShops() {
                const container = DOM.get('shops-container');
                container.innerHTML = '';

                const shops = [
                    { name: 'Weekly Shop', key: 'weekly' },
                    { name: 'Star Shop', key: 'weeklystar' }
                ];

                const wrapper = Utils.createElement('div', {
                    style: { display: 'flex', gap: '12px', marginBottom: '28px', flexWrap: 'wrap' }
                });

                shops.forEach(shop => {
                    const panel = Utils.createElement('div', {
                        class: 'panel',
                        style: { flex: 1 }
                    });

                    const title = Utils.createElement('div', {
                        textContent: shop.name,
                        style: {
                            fontWeight: '700',
                            marginBottom: '8px',
                            fontVariantCaps: 'all-small-caps',
                            marginTop: '-10px',
                            fontSize: '20px'
                        }
                    });

                    const grid = Utils.createElement('div', {
                        class: 'grid',
                        id: `${shop.key}-items`
                    });

                    state.allItems
                        .filter(item => item[shop.key])
                        .forEach(item => grid.appendChild(UI.createItemCard(item)));

                    panel.appendChild(title);
                    panel.appendChild(grid);
                    wrapper.appendChild(panel);
                });

                container.appendChild(wrapper);
            },

            renderFilterControls() {
                const container = DOM.get('filter-controls');
                container.innerHTML = '';

                // Search input
                const searchInput = Utils.createElement('input', {
                    id: 'search',
                    placeholder: 'Search items...',
                    value: state.filters.search,
                    autocomplete: "off",
                    onInput: Utils.debounce((e) => {
                        state.filters.search = e.target.value;
                        UI.renderItems();
                    }, 300)
                });

                const i = Utils.createElement('span', {
                    id: 'search-icon',
                    class: 'icon',
                    innerHTML: '<span class="icon search-icon"></span>',
                });

                // Description search checkbox
                const descSearchLabel = document.createElement('label');
                descSearchLabel.style.cssText = 'display: flex; align-items: center; gap: 6px; font-size: 13px; color: #999; cursor: pointer; white-space: nowrap;';
                const descSearchCheckbox = document.createElement('input');
                descSearchCheckbox.type = 'checkbox';
                descSearchCheckbox.id = 'search-descriptions';
                descSearchCheckbox.checked = state.filters.searchDescriptions;
                descSearchCheckbox.style.cursor = 'pointer';
                descSearchCheckbox.addEventListener('change', (e) => {
                    state.filters.searchDescriptions = e.target.checked;
                    UI.renderItems();
                });
                descSearchLabel.appendChild(descSearchCheckbox);
                descSearchLabel.appendChild(document.createTextNode('Search descriptions'));

                // Category filter
                const categorySelect = Utils.createElement('select', {
                    id: 'category-filter',
                    value: state.filters.category,
                    onChange: (e) => {
                        state.filters.category = e.target.value;
                        UI.renderItems();
                    }
                });

                const allOption = Utils.createElement('option', {
                    value: 'all',
                    textContent: 'All categories'
                });
                categorySelect.appendChild(allOption);

                Object.keys(state.jsData).forEach(key => {
                    const option = Utils.createElement('option', {
                        value: key,
                        textContent: key.charAt(0).toUpperCase() + key.slice(1)
                    });
                    categorySelect.appendChild(option);
                });

                // Gamenight toggle
                const gamenightBtn = Utils.createElement('button', {
                    class: `small-btn ${state.filters.gamenightOnly ? '' : 'ghost'}`,
                    innerHTML: '<span class="icon gamenight-icon"></span>Gamenight',
                    onClick: () => {
                        state.filters.gamenightOnly = !state.filters.gamenightOnly;
                        gamenightBtn.classList.toggle('ghost');
                        UI.renderItems();
                    }
                });

                // Newest toggle
                const newestBtn = Utils.createElement('button', {
                    class: `small-btn ${state.filters.newestOnly ? '' : 'ghost'}`,
                    innerHTML: '<span class="icon newest-icon"></span>Newest',
                    onClick: () => {
                        state.filters.newestOnly = !state.filters.newestOnly;
                        newestBtn.classList.toggle('ghost');
                        UI.renderItems();
                    }
                });

                // Sort select
                const sortSelect = Utils.createElement('select', {
                    id: 'sort-select',
                    value: state.filters.sort,
                    onChange: (e) => {
                        state.filters.sort = e.target.value;
                        UI.renderItems();
                    }
                });

                const sortOptions = [
                    { value: 'default', text: 'Default' },
                    { value: 'az', text: 'A → Z' },
                    { value: 'za', text: 'Z → A' },
                    { value: 'high', text: '$$$ → $' },
                    { value: 'low', text: '$ → $$$' }
                ];

                sortOptions.forEach(opt => {
                    const option = Utils.createElement('option', {
                        value: opt.value,
                        textContent: opt.text
                    });
                    sortSelect.appendChild(option);
                });

                // Show prices button
                const pricesBtn = Utils.createElement('button', {
                    class: `small-btn ${state.filters.showPrices ? '' : 'ghost'}`,
                    innerHTML: '<span class="icon prices-icon"></span>Show Prices',
                    onClick: () => {
                        state.filters.showPrices = !state.filters.showPrices;
                        pricesBtn.classList.toggle('ghost');
                        DOM.queryAll('.price-label').forEach(tag => {
                            tag.classList.toggle('hidden');
                        });
                    }
                });
                pricesBtn.click();
                container.appendChild(searchInput);
                container.appendChild(i);
                container.appendChild(descSearchLabel);
                container.appendChild(categorySelect);
                container.appendChild(newestBtn);
                container.appendChild(sortSelect);
                container.appendChild(pricesBtn);
                container.appendChild(gamenightBtn);

            },

            renderItems(keepPage = false) {
                ChangeTracker.updateHighlights();
                if (!keepPage) state.currentPage = 1;

                const container = DOM.get('all-items');
                container.innerHTML = '';

                // Calculate grid
                const containerWidth = container.clientWidth;
                const columns = Math.floor((containerWidth + CONFIG.UI.GRID_GAP) / (CONFIG.UI.ITEM_MIN_WIDTH + CONFIG.UI.GRID_GAP));
                container.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;

                const rows = 2;
                state.itemsPerPage = columns * rows;

                // Apply filters
                let filtered = state.allItems.slice();

                if (state.filters.category !== 'all') {
                    filtered = state.jsData[state.filters.category] ? state.jsData[state.filters.category].slice() : [];
                }

                if (state.filters.gamenightOnly) {
                    filtered = filtered.filter(i => i.from && i.from.toLowerCase().includes('gamenight'));
                }

                if (state.filters.search) {
                    const searchKeys = state.filters.searchDescriptions ? ['from'] : ['name'];
                    const fuse = new Fuse(filtered, {
                        keys: searchKeys,
                        threshold: 0.1,
                        ignoreLocation: true
                    });
                    filtered = fuse.search(state.filters.search).map(r => r.item);
                    console.log(filtered);
                    console.log(state.filters.search);
                    console.log(searchKeys);
                    console.log(fuse.search(state.filters.search));
                    console.log(fuse.search(state.filters.search).map(r => r.item));
                }

                // Apply sorting
                const sortFunctions = {
                    'az': (a, b) => a.name.localeCompare(b.name),
                    'za': (a, b) => b.name.localeCompare(a.name),
                    'high': (a, b) => {
                        // Convert prices, treating 'o/c' as highest value
                        const priceA = a.price?.toLowerCase() === 'o/c' ? Number.MAX_SAFE_INTEGER : (parseInt(a.price || 0) || 0);
                        const priceB = b.price?.toLowerCase() === 'o/c' ? Number.MAX_SAFE_INTEGER : (parseInt(b.price || 0) || 0);
                        return priceB - priceA;
                    },
                    'low': (a, b) => {
                        // Convert prices, treating 'o/c' as highest value
                        const priceA = a.price?.toLowerCase() === 'o/c' ? Number.MAX_SAFE_INTEGER : (parseInt(a.price || 0) || 0);
                        const priceB = b.price?.toLowerCase() === 'o/c' ? Number.MAX_SAFE_INTEGER : (parseInt(b.price || 0) || 0);
                        return priceA - priceB;
                    }
                };

                if (sortFunctions[state.filters.sort]) {
                    filtered.sort(sortFunctions[state.filters.sort]);
                }

                if (state.filters.newestOnly) {
                    filtered = filtered.filter(i => i.new);
                }

                state.filteredItems = filtered;

                // Render current page
                const start = (state.currentPage - 1) * state.itemsPerPage;
                const end = start + state.itemsPerPage;

                filtered.slice(start, end).forEach(item => {
                    container.appendChild(UI.createItemCard(item));
                });

                UI.renderPagination();
                ChangeTracker.updateHighlights();
            },

            renderPagination() {
                const container = DOM.get('pagination-controls');
                container.innerHTML = '';

                const totalPages = Math.max(1, Math.ceil(state.filteredItems.length / state.itemsPerPage));

                const wrapper = Utils.createElement('div', {
                    style: {
                        display: 'flex',
                        justifyContent: 'center',
                        gap: '8px',
                        marginTop: '19px',
                        alignItems: 'center'
                    }
                });

                const prevBtn = Utils.createElement('button', {
                    class: 'small-btn ghost',
                    textContent: '◀ Prev',
                    disabled: state.currentPage === 1,
                    style: { opacity: state.currentPage === 1 ? '0.5' : '1' },
                    onClick: () => {
                        if (state.currentPage > 1) {
                            state.currentPage--;
                            UI.renderItems(true);
                        }
                    }
                });

                const pageCount = Utils.createElement('div', {
                    class: 'note',
                    textContent: `Page ${state.currentPage} of ${totalPages}`
                });

                const nextBtn = Utils.createElement('button', {
                    class: 'small-btn ghost',
                    textContent: 'Next ▶',
                    disabled: state.currentPage === totalPages,
                    style: { opacity: state.currentPage === totalPages ? '0.5' : '1' },
                    onClick: () => {
                        if (state.currentPage < totalPages) {
                            state.currentPage++;
                            UI.renderItems(true);
                        }
                    }
                });

                wrapper.appendChild(prevBtn);
                wrapper.appendChild(pageCount);
                wrapper.appendChild(nextBtn);
                container.appendChild(wrapper);
            },

            setupDragDrop() {
                const FLAG_PANELS = { 'weekly-items': 'weekly', 'weeklystar-items': 'weeklystar' };

                // master list
                new Sortable(DOM.get('all-items'), {
                    group: {
                        name: 'all',
                        pull: 'clone',
                        put: true,
                    },
                    animation: 100,
                    sort: false,

                    onAdd(evt) {
                        const name = evt.item.dataset.name;
                        evt.item.remove(); // remove cloned item
                        evt.clone.remove(); // remove original dragged item
                        let key = evt.from.id == 'weeklystar-items' ? 'weeklystar' : 'weekly';
                        for (const arr of Object.values(state.jsData)) {
                            const it = arr.find(x => x.name === name);
                            if (it) {
                                // Capture original state BEFORE modifying if not already captured
                                if (!ChangeTracker.originalItems.has(it.name) && !ChangeTracker.isNewItem(it.name)) {
                                    // Deep copy the current state as the original baseline
                                    const originalCopy = JSON.parse(JSON.stringify(it));
                                    ChangeTracker.originalItems.set(it.name, JSON.stringify(originalCopy));
                                }
                                // Modify the item
                                const oldValue = it[key];
                                it[key] = false;
                                // Check modifications - this will compare against the stored original
                                ChangeTracker.checkModifications(it);
                            }
                            if (it === state.currentEditingItem) { QuickEditor.open(it); }
                        }

                        ChangeTracker.updateHighlights();
                        UI.renderItems(true);
                    },
                    onStart: evt => {
                        evt.item.style.opacity = '0.25';
                        DOM.get('weekly-items').children.length < 4 ? DOM.get('weekly-items').parentElement.style.filter = 'brightness(1.3)' : DOM.get('weekly-items').parentElement.classList.add('full');
                        DOM.get('weeklystar-items').children.length < 4 ? DOM.get('weeklystar-items').parentElement.style.filter = 'brightness(1.3)' : DOM.get('weeklystar-items').parentElement.classList.add('full');
                    },
                    onEnd: evt => {
                        evt.item.style.opacity = '';
                        DOM.get('weekly-items').parentElement.style.filter = '';
                        DOM.get('weeklystar-items').parentElement.style.filter = '';
                        DOM.get('weekly-items').parentElement.classList.remove('full');
                        DOM.get('weeklystar-items').parentElement.classList.remove('full');
                    }
                });

                // helper to check duplicates
                function alreadyInList(toEl, dragEl) {
                    //TODO: notify user about full list
                    if (toEl.children.length >= 4) return true;
                    const name = dragEl.dataset.name;

                    return Array.from(toEl.children).some(el => el.dataset.name === name);
                }

                Object.entries(FLAG_PANELS).forEach(([id, key]) => {
                    new Sortable(DOM.get(id), {
                        group: {
                            name: 'shared-flags',
                            pull: 'clone',
                            put: (to, from, dragEl) => {
                                return !alreadyInList(to.el, dragEl);
                            }
                        },
                        animation: 100,
                        sort: false,

                        onAdd(evt) {
                            const name = evt.item.dataset.name;
                            for (const arr of Object.values(state.jsData)) {
                                const it = arr.find(x => x.name === name);
                                if (it) {
                                    // Capture original state BEFORE modifying if not already captured
                                    if (!ChangeTracker.originalItems.has(it.name) && !ChangeTracker.isNewItem(it.name)) {
                                        // Deep copy the current state as the original baseline
                                        const originalCopy = JSON.parse(JSON.stringify(it));
                                        ChangeTracker.originalItems.set(it.name, JSON.stringify(originalCopy));
                                    }
                                    // Modify the item
                                    const oldValue = it[key];
                                    it[key] = true;
                                    // Check modifications - this will compare against the stored original
                                    ChangeTracker.checkModifications(it);
                                }
                                if (it === state.currentEditingItem) { QuickEditor.open(it); }
                            }

                            ChangeTracker.updateHighlights();
                            UI.renderItems(true);
                        },
                        onStart: evt => { evt.item.style.opacity = '0.25'; DOM.get('all-items').parentElement.classList.add('delete-zone'); },
                        onEnd: evt => { evt.item.style.opacity = ''; DOM.get('all-items').parentElement.classList.remove('delete-zone'); }
                    });
                });
            }
        };
