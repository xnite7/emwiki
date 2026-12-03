/* Admin panel, part 8 of 16: Quick editor (the item edit panel).
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Quick Editor
        // ============================
        const QuickEditor = {
            TAG_COLORS: {
                New: "#1abc9c",
                Weekly: "#3498db",
                Star: "#f1c40f",
                Retired: "#9b59b6",
                Premium: "#e67e22",
                Untradable: "#e74c3c",
                Removed: "#95a5a6",
                Unstable: "#d9534f"
            },

            TAG_TO_PROP: {
                New: "new",
                Weekly: "weekly",
                Star: "weeklystar",
                Retired: "retired",
                Premium: "premium",
                Untradable: "tradable",
                Removed: "removed",
                Unstable: "unstable"
            },

            ICON_MAP: {
                Robux: "./imgs/cf8ZvY7.png",
                Coins: "./imgs/Coin.webp",
                Stars: "./imgs/WKeX5AS.png",
                Visors: "./imgs/7IoLZCN.png",
                Pumpkins: "./imgs/bHRBTrU.png",
                Eggs: "./imgs/qMxjgQy.png",
                Opals: "./imgs/wwMMAvr.png",
                Opal: "./imgs/wwMMAvr.png",
                Baubles: "./imgs/bauble.png",
                Bauble: "./imgs/bauble.png",
                Tokens: "./imgs/Cy9r140.png",
                Token: "./imgs/Cy9r140.png"
            },

            tagMenu: null,
            titleInput: null,
            imageInput: null,

            open(item) {

                // Don't capture original for new items
                if (!ChangeTracker.isNewItem(item.name)) {
                    // Only capture if not already captured
                    if (!ChangeTracker.originalItems.has(item.name)) {
                        ChangeTracker.originalItems.set(item.name, JSON.stringify(item));
                    }
                }
                state.currentEditingItem = item;

                // Initialize draggable panel if not already done
                if (!DraggablePanelManager.state.isInitialized) {
                    DraggablePanelManager.init();
                }

                // Show the panel
                DraggablePanelManager.show();

                const modal = DOM.get('quick-editor-modal');
                const content = DOM.get('quick-editor-content');
                const priceInput = DOM.get('quick-editor-price');

                if (DraggablePanelManager.state.isMobile) {
                    modal.classList.add('mobile-mode');
                    content.classList.add('mobile-mode');
                } else {
                    modal.classList.remove('mobile-mode');
                    content.classList.remove('mobile-mode');
                }

                content.classList.remove('initial');

                // Setup editable title with edit icon
                this.setupEditableTitle(item);

                // Setup editable image
                if (document.querySelectorAll('#svg-editor')) {
                    document.querySelectorAll('#svg-editor').forEach(editor => editor.remove());
                }
                this.setupEditableImage(item);
                // Setup SVG editor if item has svg field
                this.setupSVGEditor(item);
                // Setup price input
                priceInput.placeholder = "RAP";
                priceInput.value = '';

                if (item.price >= 0 || item.price !== 'N/A') {
                    priceInput.value = item.price || '';
                }

                priceInput.onchange = () => {
                    if (priceInput.value.trim() == '') {
                        item.price = 'N/A';
                    }
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    state.currentEditingItem.price = priceInput.value.trim();

                    ChangeTracker.checkModifications(state.currentEditingItem);

                    if (!UndoRedoManager.isApplyingChange &&
                        previousState.price !== state.currentEditingItem.price) {

                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }

                    UI.renderItems(true);
                    UI.renderShops();
                    ChangeTracker.updateHighlights();
                };

                // Setup demand rating
                this.setupDemandRating(item);

                // Setup buttons
                this.setupButtons();

                // Render components
                this.renderTags(item);
                this.renderDescriptions(item);
                this.renderPrices(item);

                // Setup credits and lore
                this.setupCreditsAndLore(item);

                // Setup modal click handler for closing tag menu
                this.setupModalClickHandler(content);

                // Show modal
                modal.classList.add('show');
                modal.classList.remove('hidden');
            },

            setupEditableTitle(item) {
                const titleContainer = DOM.get('quick-editor-title');

                // Create title display with edit icon
                titleContainer.innerHTML = `
            <span id="title-text">${item.name}</span>
            <button id="edit-title-btn" style="
                background: none;
                border: none;
                cursor: pointer;
                opacity: 0.7;
                margin-left: -3px;
                transition: opacity 0.2s;
                display: inline-flex;
                align-items: center;
                padding: 4px;
                transform: translateY(-4px);
            " title="Edit name">
                <span class="icon" style="
                    mask-image: url('data:image/svg+xml,%3Csvg viewBox=%22-2.5 -2.5 24 24%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cpath d=%22M12.238 5.472L3.2 14.51l-.591 2.016 1.975-.571 9.068-9.068-1.414-1.415zM13.78 3.93l1.414 1.414 1.318-1.318a.5.5 0 0 0 0-.707l-.708-.707a.5.5 0 0 0-.707 0L13.781 3.93zm3.439-2.732l.707.707a2.5 2.5 0 0 1 0 3.535L5.634 17.733l-4.22 1.22a1 1 0 0 1-1.237-1.241l1.248-4.255 12.26-12.26a2.5 2.5 0 0 1 3.535 0z%22/%3E%3C/svg%3E');
                    width: 19px;
                    height: 19px;
                    background: #c5d8e9a1;
                "></span>
            </button>
        `;

                const editBtn = document.getElementById('edit-title-btn');
                editBtn.onmouseover = () => { editBtn.style.opacity = '1'; };
                editBtn.onmouseout = () => { editBtn.style.opacity = '0.7'; };

                editBtn.onclick = () => this.editTitle(item);

                // Also allow double-click on title to edit
                document.getElementById('title-text').ondblclick = () => this.editTitle(item);
            },

            editTitle(item) {
                const titleContainer = DOM.get('quick-editor-title');
                const currentName = item.name;

                // Create input field
                titleContainer.innerHTML = `
            <input type="text" id="title-edit-input" value="${currentName}" style="
                width: 80%;
                background: #111827;
                border: 1px solid #555;
                padding: 4px 8px;
                color: #eee;
                font-size:  21px;
                border-radius: 4px;
            ">
            <button id="save-title-btn" class="small-btn success" style="

                padding: 4px 12px;
                margin-left: 8px;

            ">✓</button>
        `;

                const input = document.getElementById('title-edit-input');
                const saveBtn = document.getElementById('save-title-btn');


                // Focus and select input
                input.focus();
                input.select();

                const saveName = () => {
                    const newName = input.value.trim();

                    if (newName && newName !== currentName) {
                        // Check if name already exists in the same category
                        const category = Object.entries(state.jsData).find(([cat, items]) =>
                            items.some(i => i === item)
                        )?.[0];

                        if (category) {
                            const exists = state.jsData[category].some(i =>
                                i !== item && i.name.toLowerCase() === newName.toLowerCase()
                            );

                            if (exists) {
                                ErrorHandler.showToast('An item with this name already exists', 'error');
                                return;
                            }
                        }

                        const previousState = JSON.parse(JSON.stringify(item));
                        item.name = newName;

                        ChangeTracker.checkModifications(item, previousState.name);

                        if (!UndoRedoManager.isApplyingChange) {
                            UndoRedoManager.recordChange({
                                type: 'edit',
                                itemName: previousState.name,
                                previousState: previousState,
                                newState: JSON.parse(JSON.stringify(item))
                            });
                        }

                        UI.renderItems(true);
                        UI.renderShops();
                        ChangeTracker.updateHighlights();
                        ErrorHandler.showToast('Name updated', 'success');
                    }

                    // Restore display
                    this.setupEditableTitle(item);
                };

                const cancel = () => {
                    this.setupEditableTitle(item);
                };

                // Event handlers
                saveBtn.onclick = saveName;


                input.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        saveName();
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancel();
                    }
                };
            },

            setupEditableImage(item) {
                const img = DOM.get('quick-editor-img');
                const container = img.parentElement;

                // Create image container with edit overlay
                if (!document.getElementById('image-edit-container')) {
                    const imageContainer = document.createElement('div');
                    imageContainer.id = 'image-edit-container';
                    imageContainer.style.cssText = `
                position: relative;
                display: inline-block;
                cursor: pointer;
            `;

                    container.insertBefore(imageContainer, img);
                    imageContainer.appendChild(img);

                    // Create edit overlay
                    const editOverlay = document.createElement('div');
                    editOverlay.id = 'image-edit-overlay';
                    editOverlay.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0, 0, 0, 0.7);
                display: none;
                align-items: center;
                justify-content: center;
                border-radius: 8px;
                backdrop-filter: blur(2px);
            `;

                    editOverlay.innerHTML = `
                    
                <button style="
                    background: rgba(255, 255, 255, 0.1);
                    border: 1px solid rgba(255, 255, 255, 0.3);
                    color: white;
                    padding: 6px 9px;
                    border-radius: 6px;
                    cursor: pointer;
                    font-size: 12px;
                    margin: 15px;
                    font-variant: all-petite-caps;
                    display: flex;
                    align-items: center;
                    gap: 0px;
                " onclick="document.getElementById('edit-image-input').click();">
                <input type="file" accept="image/*" style="display:none" id="edit-image-input">
                    <span class="icon" style="
                        mask-image: url('data:image/svg+xml,%3Csvg viewBox=%220 0 24 24%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cpath d=%22M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z%22/%3E%3C/svg%3E');
                        width: 32px;
                        height: 32px;
                        margin: 0px;
                    "></span>
                    Change Image
                </button>
            `;

                    imageContainer.appendChild(editOverlay);

                    // Show overlay on hover
                    imageContainer.onmouseenter = () => {
                        editOverlay.style.display = 'flex';
                    };

                    imageContainer.onmouseleave = () => {
                        editOverlay.style.display = 'none';
                    };

                }

                const fileInput = document.getElementById('edit-image-input');

                fileInput.onchange = (e) => {
                    const file = e.target.files[0];
                    if (file) {
                        this.handleFileUpload(item, file, img);
                    }
                };


                // Set image
                if (item.img) {
                    img.src = item.img;
                    img.style.display = 'block';
                } else {
                    img.style.display = 'none';
                }
            },

            setupSVGEditor(item) {
                // Check if this is a title item (has svg field)
                const isTitle = !!item.svg;

                if (!isTitle) return;

                // Hide the image editor
                const imgContainer = document.getElementById('quick-editor-img');
                if (imgContainer) imgContainer.style.display = 'none';

                // Create SVG editor
                const svgEditor = document.createElement('div');
                svgEditor.id = 'svg-editor';

                svgEditor.innerHTML = `
        
        <textarea id="svg-input" placeholder="Paste SVG code here..." 
            style="width: -webkit-fill-available; min-height: 120px; padding: 8px; background: #1f2937; 
            border: 1px solid #374151; border-radius: 4px; color: white; font-size: 12px;
            font-family: monospace; resize: vertical;">${item.svg || ''}</textarea>
        
        <div id="svg-preview" style="margin-top: 12px; padding: 12px; background: #111827; 
            border-radius: 4px; min-height: 60px; display: flex; align-items: center; 
            justify-content: center;">
            ${item.svg || '<span style="color: #666;">Preview will appear here</span>'}
        </div>
        
        <button id="apply-svg-btn" class="small-btn" style="margin-top: 12px; width: 100%;">
            Apply SVG
        </button>
    `;

                // Insert after image
                const img = DOM.get('image-edit-container');
                img.parentNode.insertBefore(svgEditor, img.nextSibling);

                // Live preview on input
                const svgInput = document.getElementById('svg-input');
                const svgPreview = document.getElementById('svg-preview');

                svgInput.addEventListener('input', () => {
                    const svgCode = svgInput.value.trim();
                    if (svgCode) {
                        svgPreview.innerHTML = svgCode;
                    } else {
                        svgPreview.innerHTML = '<span style="color: #666;">Preview will appear here</span>';
                    }
                    const previewSvg = svgPreview.querySelector('svg');
                    if (previewSvg) previewSvg.style.width = '-webkit-fill-available';
                });

                // Mount the SVG title builder controls above the textarea
                if (window.SvgTitleBuilder) {
                    SvgTitleBuilder.mountInQuickEditor(item);
                }

                // Apply button
                document.getElementById('apply-svg-btn').addEventListener('click', () => {
                    const svgCode = svgInput.value.trim();

                    if (!svgCode) {
                        ErrorHandler.showToast('SVG code cannot be empty', 'error');
                        return;
                    }

                    // Basic validation
                    if (!svgCode.startsWith('<svg') || !svgCode.includes('</svg>')) {
                        ErrorHandler.showToast('Invalid SVG format', 'error');
                        return;
                    }

                    const previousState = JSON.parse(JSON.stringify(item));
                    item.svg = svgCode;

                    ChangeTracker.checkModifications(item);

                    if (!UndoRedoManager.isApplyingChange) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: item.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(item))
                        });
                    }

                    UI.renderItems(true);
                    UI.renderShops();
                    ChangeTracker.updateHighlights();
                    ErrorHandler.showToast('SVG updated', 'success');
                });
            },
            async handleFileUpload(item, file, imgElement) {

                // Validate file
                if (!file.type.startsWith('image/')) {
                    ErrorHandler.showToast('Please select an image file', 'error');
                    return;
                }
                if (file.size > 10 * 1024 * 1024) { // 10MB limit
                    ErrorHandler.showToast('File size must be less than 10MB', 'error');
                    return;
                }
                // Create form data
                const formData = new FormData();
                formData.append('file', file);

                try {
                    // Upload to Cloudflare Images
                    const response = await fetch('/api/images/upload', {
                        method: 'POST',
                        body: formData,
                        headers: {
                            'Authorization': `Bearer ${Auth.authToken || localStorage.getItem('auth_token')}`
                        }
                    });

                    if (!response.ok) {
                        throw new Error(`Upload failed: ${response.statusText}`);
                    }
                    const data = await response.json();

                    if (!data.success && !data.url) {
                        ErrorHandler.showToast(data.error || 'Upload failed', 'error');
                        return;
                    }

                    // Cloudflare Images returns { success: true, url: "...", id: "..." }
                    if (data.url !== item.img) {
                        const previousState = JSON.parse(JSON.stringify(item));
                        item.img = data.url;

                        ChangeTracker.checkModifications(item, item.name);  // Pass current name since it didn't change

                        if (!UndoRedoManager.isApplyingChange) {
                            UndoRedoManager.recordChange({
                                type: 'edit',
                                itemName: item.name,
                                previousState: previousState,
                                newState: JSON.parse(JSON.stringify(item))
                            });
                        }

                        if (data.url) {
                            imgElement.src = data.url;
                            imgElement.style.display = 'block';
                        } else {
                            imgElement.style.display = 'none';
                        }

                        UI.renderItems(true);
                        UI.renderShops();
                        ChangeTracker.updateHighlights();
                        ErrorHandler.showToast('Image updated', 'success');
                    }
                } catch (error) {
                    ErrorHandler.showToast('Upload failed: ' + error.message, 'error');
                }
            },



            deleteItem() {
                const item = state.currentEditingItem;
                if (!item) return;

                const deleteBtn = DOM.get('delete-item-btn');
                if (!deleteBtn) return;

                if (!deleteBtn.dataset.confirming) {
                    deleteBtn.dataset.confirming = 'true';
                    deleteBtn.innerHTML = `<span style="font-weight:600;">Confirm Delete "${item.name}"?</span>`;
                    deleteBtn.style.background = 'linear-gradient(180deg, #ff2020, #890000)';

                    setTimeout(() => {
                        if (deleteBtn.dataset.confirming) {
                            delete deleteBtn.dataset.confirming;
                            deleteBtn.innerHTML = `<span class="icon" style="mask-image: url('${CONFIG.ICONS.delete}'); width: 16px; height: 16px; background: white;"></span> Delete Item`;
                            deleteBtn.style.background = '';
                        }
                    }, 4000);
                    return;
                }

                delete deleteBtn.dataset.confirming;

                const category = Object.entries(state.jsData).find(([cat, items]) =>
                    Array.isArray(items) && items.some(i => i === item)
                );

                if (!category) {
                    ErrorHandler.showToast('Could not find item category', 'error');
                    return;
                }

                const [categoryName, categoryItems] = category;
                const itemIndex = categoryItems.indexOf(item);
                const previousState = JSON.parse(JSON.stringify(item));
                const wasNew = ChangeTracker.isNewItem(item.name);

                categoryItems.splice(itemIndex, 1);
                state.allItems = Object.values(state.jsData).flat();

                if (wasNew) {
                    ChangeTracker.newItems.delete(item.name);
                } else {
                    ChangeTracker.markAsDeleted(item.name, JSON.stringify(previousState));
                }

                if (!UndoRedoManager.isApplyingChange) {
                    UndoRedoManager.recordChange({
                        type: 'delete',
                        itemName: previousState.name,
                        category: categoryName,
                        previousState: previousState
                    });
                }

                this.close();
                UI.renderItems(true);
                UI.renderShops();
                ChangeTracker.updateHighlights();
                ErrorHandler.showToast(`Deleted: ${previousState.name}`, 'success');
            },

            close() {
                const modal = DOM.get('quick-editor-modal');
                modal.classList.remove('show');
                modal.classList.add('hidden');
                state.currentEditingItem = null;
                if (this.tagMenu) {
                    this.tagMenu.remove();
                    this.tagMenu = null;
                }

                // Clean up any editing states
                this.titleInput = null;
                this.imageInput = null;

                // Hide the panel
                DraggablePanelManager.hide();
            },

            setupButtons() {
                const descBtn = DOM.get('new-desc-btn');
                const gnBtn = DOM.get('new-gn-btn');
                const prcBtn = DOM.get('new-prc-btn');
                const creditsBtn = DOM.get('add-credits-btn');
                const loreBtn = DOM.get('add-lore-btn');

                if (descBtn) descBtn.onclick = () => this.createDescItem('');
                if (gnBtn) gnBtn.onclick = () => {
                    const now = new Date();
                    const month = now.toLocaleDateString('en-US', { month: 'short' });
                    const year = now.toLocaleDateString('en-US', { year: 'numeric' });
                    this.createDescItem(`Gamenight (${month === "May" ? "May" : month + "."} ${year})`, true, true);
                };
                if (prcBtn) prcBtn.onclick = () => this.createPriceItem('');
                if (creditsBtn) creditsBtn.onclick = () => this.startEditingCredits();
                if (loreBtn) loreBtn.onclick = () => this.startEditingLore();
                const aliasBtn = DOM.get('add-alias-btn');
                const quantityBtn = DOM.get('add-quantity-btn');
                if (aliasBtn) aliasBtn.onclick = () => this.startEditingAlias();
                if (quantityBtn) quantityBtn.onclick = () => this.startEditingQuantity();

                const priceHistoryBtn = DOM.get('open-price-history-btn');
                if (priceHistoryBtn) priceHistoryBtn.onclick = () => PriceHistoryEditor.open(state.currentEditingItem);

                const deleteBtn = DOM.get('delete-item-btn');
                if (deleteBtn) {
                    delete deleteBtn.dataset.confirming;
                    deleteBtn.innerHTML = `<span class="icon" style="mask-image: url('${CONFIG.ICONS.delete}'); width: 16px; height: 16px; background: white;"></span> Delete Item`;
                    deleteBtn.style.background = '';
                    deleteBtn.onclick = () => this.deleteItem();
                }
            },

            setupCreditsAndLore(item) {
                const creditsContainer = DOM.get('credits-container');
                const loreContainer = DOM.get('lore-container');
                const aliasContainer = DOM.get('alias-container');
                const quantityContainer = DOM.get('quantity-container');
                const creditsDisplay = DOM.get('credits-display');
                const loreDisplay = DOM.get('lore-display');
                const aliasDisplay = DOM.get('alias-display');
                const quantityDisplay = DOM.get('quantity-display');
                const creditsInput = DOM.get('quick-editor-credits');
                const loreInput = DOM.get('quick-editor-lore');
                const aliasInput = DOM.get('quick-editor-alias');
                const quantityInput = DOM.get('quick-editor-quantity');
                const creditsEditBtn = DOM.get('credits-edit-btn');
                const loreEditBtn = DOM.get('lore-edit-btn');
                const aliasEditBtn = DOM.get('alias-edit-btn');
                const quantityEditBtn = DOM.get('quantity-edit-btn');
                const creditsDeleteBtn = DOM.get('credits-delete-btn');
                const loreDeleteBtn = DOM.get('lore-delete-btn');
                const aliasDeleteBtn = DOM.get('alias-delete-btn');
                const quantityDeleteBtn = DOM.get('quantity-delete-btn');

                // Show/hide containers based on whether values exist
                if (item.credits && item.credits.trim()) {
                    creditsContainer.style.display = 'block';
                    const isRobloxId = /^\d+$/.test(item.credits.trim());
                    
                    // Add green glow if it's a Roblox user ID
                    if (isRobloxId) {
                        creditsDisplay.style.textShadow = '0 0 8px rgba(36, 255, 90, 0.8), 0 0 12px rgba(36, 255, 90, 0.6)';
                        creditsDisplay.style.color = '#24ff5a';
                    } else {
                        creditsDisplay.style.textShadow = '';
                        creditsDisplay.style.color = 'white';
                    }
                    
                    // Fetch username if it's a Roblox ID, otherwise use as-is
                    Utils.getRobloxUsername(item.credits).then(username => {
                        creditsDisplay.textContent = username;
                    });
                } else {
                    creditsContainer.style.display = 'none';
                }

                if (item.lore && item.lore.trim()) {
                    loreContainer.style.display = 'block';
                    loreDisplay.textContent = item.lore.length > 50 ? item.lore.substring(0, 50) + '...' : item.lore;
                } else {
                    loreContainer.style.display = 'none';
                }

                if (item.alias && item.alias.trim()) {
                    aliasContainer.style.display = 'block';
                    aliasDisplay.textContent = item.alias;
                } else {
                    aliasContainer.style.display = 'none';
                }

                if (item.quantity && item.quantity.trim()) {
                    quantityContainer.style.display = 'block';
                    let quantityValue = item.quantity.trim();
                    
                    // Extract badge ID from Roblox badge URL if stored as URL
                    // URL format: https://www.roblox.com/badges/{badgeId}/{badgeName}
                    const badgeUrlMatch = quantityValue.match(/roblox\.com\/badges\/(\d{10})/i);
                    if (badgeUrlMatch) {
                        quantityValue = badgeUrlMatch[1];
                        // Update the item to store just the ID
                        item.quantity = quantityValue;
                    }
                    
                    const isBadgeId = /^\d{10}$/.test(quantityValue);
                    const isGroup = quantityValue.toLowerCase() === 'group';
                    
                    // Add green glow if it's a valid badge ID (10 digits)
                    if (isBadgeId) {
                        quantityDisplay.style.textShadow = '0 0 8px rgba(36, 255, 90, 0.8), 0 0 12px rgba(36, 255, 90, 0.6)';
                        quantityDisplay.style.color = '#24ff5a';
                        quantityDisplay.textContent = quantityValue + ' (validating...)';
                        
                        // Fetch badge data to validate and show badge name (via proxy to avoid CORS)
                        fetch(`/api/roblox-proxy?mode=badge&badgeId=${quantityValue}`)
                            .then(res => res.ok ? res.json() : null)
                            .then(badgeData => {
                                if (badgeData && badgeData.name) {
                                    quantityDisplay.textContent = `${quantityValue} (${badgeData.name}: ${badgeData.statistics?.awardedCount?.toLocaleString() || 0})`;
                                    quantityDisplay.title = `Badge: ${badgeData.name}\nAwarded: ${badgeData.statistics?.awardedCount?.toLocaleString() || 0}`;
                                } else {
                                    // Invalid badge ID - remove green indicator
                                    quantityDisplay.style.textShadow = '';
                                    quantityDisplay.style.color = 'white';
                                    quantityDisplay.textContent = quantityValue;
                                    quantityDisplay.title = 'Invalid badge ID';
                                }
                            })
                            .catch(() => {
                                // Fetch failed - remove green indicator
                                quantityDisplay.style.textShadow = '';
                                quantityDisplay.style.color = 'white';
                                quantityDisplay.textContent = quantityValue;
                                quantityDisplay.title = 'Could not validate badge ID';
                            });
                    } else if (isGroup) {
                        // Add blue glow for group quantity
                        quantityDisplay.style.textShadow = '0 0 8px rgba(100, 149, 237, 0.8), 0 0 12px rgba(100, 149, 237, 0.6)';
                        quantityDisplay.style.color = '#6495ed';
                        quantityDisplay.textContent = 'group (loading...)';
                        
                        // Fetch group data to show member count (via proxy to avoid CORS)
                        fetch(`/api/roblox-proxy?mode=group&groupId=2649054`)
                            .then(res => res.ok ? res.json() : null)
                            .then(groupData => {
                                if (groupData && groupData.memberCount !== undefined) {
                                    quantityDisplay.textContent = `group (${groupData.name || 'Group'}: ${groupData.memberCount.toLocaleString()} members)`;
                                    quantityDisplay.title = `Group: ${groupData.name || 'Group'}\nMembers: ${groupData.memberCount.toLocaleString()}`;
                                } else {
                                    // Group fetch failed - remove blue indicator
                                    quantityDisplay.style.textShadow = '';
                                    quantityDisplay.style.color = 'white';
                                    quantityDisplay.textContent = quantityValue;
                                    quantityDisplay.title = 'Could not fetch group data';
                                }
                            })
                            .catch(() => {
                                // Fetch failed - remove blue indicator
                                quantityDisplay.style.textShadow = '';
                                quantityDisplay.style.color = 'white';
                                quantityDisplay.textContent = quantityValue;
                                quantityDisplay.title = 'Could not fetch group data';
                            });
                    } else {
                        quantityDisplay.style.textShadow = '';
                        quantityDisplay.style.color = 'white';
                        quantityDisplay.textContent = quantityValue;
                        quantityDisplay.title = '';
                    }
                } else {
                    quantityContainer.style.display = 'none';
                }

                // Credits edit button
                creditsEditBtn.onclick = () => {
                    creditsDisplay.parentElement.style.display = 'none';
                    creditsInput.style.display = 'block';
                    creditsInput.value = item.credits || '';
                    creditsInput.focus();
                };

                // Credits delete button
                creditsDeleteBtn.onclick = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    state.currentEditingItem.credits = '';
                    creditsContainer.style.display = 'none';
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    UI.renderItems(true);
                    ChangeTracker.updateHighlights();
                };

                // Credits input handlers
                const saveCredits = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    const newValue = creditsInput.value.trim();
                    state.currentEditingItem.credits = newValue;
                    
                    if (newValue) {
                        creditsContainer.style.display = 'block';
                        const isRobloxId = /^\d+$/.test(newValue);
                        
                        // Add green glow if it's a Roblox user ID
                        if (isRobloxId) {
                            creditsDisplay.style.textShadow = '0 0 8px rgba(36, 255, 90, 0.8), 0 0 12px rgba(36, 255, 90, 0.6)';
                            creditsDisplay.style.color = '#24ff5a';
                        } else {
                            creditsDisplay.style.textShadow = '';
                            creditsDisplay.style.color = 'white';
                        }
                        
                        // Fetch username if it's a Roblox ID, otherwise use as-is
                        Utils.getRobloxUsername(newValue).then(username => {
                            creditsDisplay.textContent = username;
                        });
                    } else {
                        creditsContainer.style.display = 'none';
                    }
                    
                    creditsDisplay.parentElement.style.display = 'flex';
                    creditsInput.style.display = 'none';
                    
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange &&
                        previousState.credits !== newValue) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    UI.renderItems(true);
                    ChangeTracker.updateHighlights();
                };

                creditsInput.onblur = saveCredits;
                creditsInput.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        saveCredits();
                    } else if (e.key === 'Escape') {
                        creditsDisplay.parentElement.style.display = 'flex';
                        creditsInput.style.display = 'none';
                    }
                };

                // Lore edit button
                loreEditBtn.onclick = () => {
                    loreDisplay.parentElement.style.display = 'none';
                    loreInput.style.display = 'block';
                    loreInput.value = item.lore || '';
                    loreInput.focus();
                };

                // Lore delete button
                loreDeleteBtn.onclick = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    state.currentEditingItem.lore = '';
                    loreContainer.style.display = 'none';
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                // Lore input handlers
                const saveLore = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    const newValue = loreInput.value.trim();
                    state.currentEditingItem.lore = newValue;
                    
                    if (newValue) {
                        loreContainer.style.display = 'block';
                        loreDisplay.textContent = newValue.length > 50 ? newValue.substring(0, 50) + '...' : newValue;
                    } else {
                        loreContainer.style.display = 'none';
                    }
                    
                    loreDisplay.parentElement.style.display = 'flex';
                    loreInput.style.display = 'none';
                    
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange &&
                        previousState.lore !== newValue) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                loreInput.onblur = saveLore;
                loreInput.onkeydown = (e) => {
                    if (e.key === 'Escape') {
                        loreDisplay.parentElement.style.display = 'flex';
                        loreInput.style.display = 'none';
                    }
                };

                // Alias edit button
                aliasEditBtn.onclick = () => {
                    aliasDisplay.parentElement.style.display = 'none';
                    aliasInput.style.display = 'block';
                    aliasInput.value = item.alias || '';
                    aliasInput.focus();
                };

                // Alias delete button
                aliasDeleteBtn.onclick = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    state.currentEditingItem.alias = '';
                    aliasContainer.style.display = 'none';
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                // Alias input handlers
                const saveAlias = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    const newValue = aliasInput.value.trim();
                    state.currentEditingItem.alias = newValue;
                    
                    if (newValue) {
                        aliasContainer.style.display = 'block';
                        aliasDisplay.textContent = newValue;
                    } else {
                        aliasContainer.style.display = 'none';
                    }
                    
                    aliasDisplay.parentElement.style.display = 'flex';
                    aliasInput.style.display = 'none';
                    
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange &&
                        previousState.alias !== newValue) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                aliasInput.onblur = saveAlias;
                aliasInput.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        saveAlias();
                    } else if (e.key === 'Escape') {
                        aliasDisplay.parentElement.style.display = 'flex';
                        aliasInput.style.display = 'none';
                    }
                };

                // Quantity edit button
                quantityEditBtn.onclick = () => {
                    quantityDisplay.parentElement.style.display = 'none';
                    quantityInput.style.display = 'block';
                    quantityInput.value = item.quantity || '';
                    quantityInput.focus();
                };

                // Quantity delete button
                quantityDeleteBtn.onclick = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    state.currentEditingItem.quantity = '';
                    quantityContainer.style.display = 'none';
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                // Quantity input handlers
                const saveQuantity = () => {
                    const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                    let newValue = quantityInput.value.trim();
                    
                    // Extract badge ID from Roblox badge URL if pasted
                    // URL format: https://www.roblox.com/badges/{badgeId}/{badgeName}
                    const badgeUrlMatch = newValue.match(/roblox\.com\/badges\/(\d{9,})/i);
                    if (badgeUrlMatch) {
                        newValue = badgeUrlMatch[1];
                        quantityInput.value = newValue; // Update input to show extracted ID
                    }
                    
                    state.currentEditingItem.quantity = newValue;
                    
                    if (newValue) {
                        quantityContainer.style.display = 'block';
                        const isBadgeId = /^\d{9,}$/.test(newValue);
                        
                        // Add green glow if it's a valid badge ID (10 digits)
                        if (isBadgeId) {
                            quantityDisplay.style.textShadow = '0 0 8px rgba(36, 255, 90, 0.8), 0 0 12px rgba(36, 255, 90, 0.6)';
                            quantityDisplay.style.color = '#24ff5a';
                            quantityDisplay.textContent = newValue + ' (validating...)';
                            
                            // Fetch badge data to validate and show badge name (via proxy to avoid CORS)
                            fetch(`/api/roblox-proxy?mode=badge&badgeId=${newValue}`)
                                .then(res => res.ok ? res.json() : null)
                                .then(badgeData => {
                                    if (badgeData && badgeData.name) {
                                        quantityDisplay.textContent = `${newValue} (${badgeData.name}: ${badgeData.statistics?.awardedCount?.toLocaleString() || 0})`;
                                        quantityDisplay.title = `Badge: ${badgeData.name}\nAwarded: ${badgeData.statistics?.awardedCount?.toLocaleString() || 0}`;
                                    } else {
                                        // Invalid badge ID - remove green indicator
                                        quantityDisplay.style.textShadow = '';
                                        quantityDisplay.style.color = 'white';
                                        quantityDisplay.textContent = newValue;
                                        quantityDisplay.title = 'Invalid badge ID';
                                    }
                                })
                                .catch(() => {
                                    // Fetch failed - remove green indicator
                                    quantityDisplay.style.textShadow = '';
                                    quantityDisplay.style.color = 'white';
                                    quantityDisplay.textContent = newValue;
                                    quantityDisplay.title = 'Could not validate badge ID';
                                });
                        } else {
                            quantityDisplay.style.textShadow = '';
                            quantityDisplay.style.color = 'white';
                            quantityDisplay.textContent = newValue;
                            quantityDisplay.title = '';
                        }
                    } else {
                        quantityContainer.style.display = 'none';
                        quantityDisplay.style.textShadow = '';
                        quantityDisplay.style.color = 'white';
                        quantityDisplay.title = '';
                    }
                    
                    quantityDisplay.parentElement.style.display = 'flex';
                    quantityInput.style.display = 'none';
                    
                    ChangeTracker.checkModifications(state.currentEditingItem);
                    if (!UndoRedoManager.isApplyingChange &&
                        previousState.quantity !== newValue) {
                        UndoRedoManager.recordChange({
                            type: 'edit',
                            itemName: state.currentEditingItem.name,
                            previousState: previousState,
                            newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                        });
                    }
                    ChangeTracker.updateHighlights();
                };

                quantityInput.onblur = saveQuantity;
                quantityInput.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        saveQuantity();
                    } else if (e.key === 'Escape') {
                        quantityDisplay.parentElement.style.display = 'flex';
                        quantityInput.style.display = 'none';
                    }
                };
            },

            startEditingCredits() {
                const creditsContainer = DOM.get('credits-container');
                const creditsDisplay = DOM.get('credits-display');
                const creditsInput = DOM.get('quick-editor-credits');
                
                creditsContainer.style.display = 'block';
                creditsDisplay.parentElement.style.display = 'none';
                creditsInput.style.display = 'block';
                creditsInput.value = state.currentEditingItem.credits || '';
                creditsInput.focus();
            },

            startEditingLore() {
                const loreContainer = DOM.get('lore-container');
                const loreDisplay = DOM.get('lore-display');
                const loreInput = DOM.get('quick-editor-lore');
                
                loreContainer.style.display = 'block';
                loreDisplay.parentElement.style.display = 'none';
                loreInput.style.display = 'block';
                loreInput.value = state.currentEditingItem.lore || '';
                loreInput.focus();
            },

            startEditingAlias() {
                const aliasContainer = DOM.get('alias-container');
                const aliasDisplay = DOM.get('alias-display');
                const aliasInput = DOM.get('quick-editor-alias');
                
                aliasContainer.style.display = 'block';
                aliasDisplay.parentElement.style.display = 'none';
                aliasInput.style.display = 'block';
                aliasInput.value = state.currentEditingItem.alias || '';
                aliasInput.focus();
            },

            startEditingQuantity() {
                const quantityContainer = DOM.get('quantity-container');
                const quantityDisplay = DOM.get('quantity-display');
                const quantityInput = DOM.get('quick-editor-quantity');
                
                quantityContainer.style.display = 'block';
                quantityDisplay.parentElement.style.display = 'none';
                quantityInput.style.display = 'block';
                quantityInput.value = state.currentEditingItem.quantity || '';
                quantityInput.focus();
            },

            setupDemandRating(item) {
                const demandButtons = document.querySelectorAll('.demand-rating-btn');
                const demandLabel = document.getElementById('demand-label');

                const demandLabels = {
                    5: 'High',
                    4: 'Good',
                    3: 'Average',
                    2: 'Low',
                    1: 'Bad',
                    0: 'Terrible'
                };

                const demandColors = {
                    5: '#90EE90',
                    4: '#ADD8E6',
                    3: '#FFD700',
                    2: '#FFA500',
                    1: '#FF6347',
                    0: '#CD5C5C'
                };

                // Initialize item demand if not set
                if (item.demand === undefined) {
                    item.demand = 0;
                }

                // Update UI based on current demand
                const updateDemandUI = (demand) => {
                    demandButtons.forEach(btn => {
                        const btnDemand = parseInt(btn.dataset.demand);
                        const color = demandColors[btnDemand];

                        if (btnDemand === demand) {
                            btn.style.background = color + '44';
                            btn.style.borderColor = color;
                            btn.style.color = color;
                            btn.style.fontWeight = '700';
                        } else {
                            btn.style.background = '#63636347';
                            btn.style.borderColor = '#6363637d';
                            btn.style.color = 'white';
                            btn.style.fontWeight = '400';
                        }
                    });

                    demandLabel.textContent = demandLabels[demand] || 'Not Set';
                    demandLabel.style.color = demandColors[demand] || '#666';
                };

                // Initial UI update
                updateDemandUI(item.demand);

                // Add click handlers
                demandButtons.forEach(btn => {
                    btn.onclick = () => {
                        const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                        const newDemand = parseInt(btn.dataset.demand);
                        state.currentEditingItem.demand = newDemand;

                        updateDemandUI(newDemand);

                        ChangeTracker.checkModifications(state.currentEditingItem);

                        if (!UndoRedoManager.isApplyingChange && previousState.demand !== newDemand) {
                            UndoRedoManager.recordChange({
                                type: 'edit',
                                itemName: state.currentEditingItem.name,
                                previousState: previousState,
                                newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                            });
                        }

                        UI.renderItems(true);
                        UI.renderShops();
                        ChangeTracker.updateHighlights();
                    };
                });
            },

            renderTags(item) {
                const flagRow = DOM.query('.flag-row');

                // Build tags array from item properties
                const tags = Object.entries({
                    New: item.new,
                    Weekly: item.weekly,
                    Star: item.weeklystar,
                    Retired: item.retired,
                    Premium: item.premium,
                    Untradable: !item.tradable,
                    Removed: item.removed,
                    Unstable: item.unstable
                }).filter(([k, v]) => v).map(([k]) => k);

                // Store tags in closure for tag management
                this.currentTags = tags;

                // Clear existing tags and buttons
                flagRow.querySelectorAll('.tag-pill, .small-btn.ghost').forEach(e => e.remove());

                // Add tag selector button
                const btn = document.createElement('button');
                btn.className = 'small-btn ghost';
                btn.textContent = 'Tags';
                btn.style.cssText = 'margin: 10px 47%;display: block;font-variant:all-petite-caps;';
                btn.onclick = e => {
                    e.stopPropagation();
                    if (this.tagMenu) {
                        this.tagMenu.remove();
                        this.tagMenu = null;
                        return;
                    }

                    this.openTagSelector(flagRow);

                };
                flagRow.appendChild(btn);

                this.renderTagPills(flagRow);
            },

            renderTagPills(flagRow) {
                // Clear existing tag pills first (but not the Tags button)
                flagRow.querySelectorAll('.tag-pill').forEach(e => e.remove());

                this.currentTags.forEach(tag => {
                    const pill = document.createElement('span');
                    pill.className = 'tag-pill';
                    pill.textContent = tag;

                    const color = this.TAG_COLORS[tag] || '#aaa';
                    pill.style.cssText = `border-color:${color};background:${color}33;color:${color}`;

                    const closeBtn = document.createElement('span');
                    closeBtn.textContent = ' ×';
                    closeBtn.style.cssText = 'cursor:pointer;-webkit-text-stroke-width:medium';
                    closeBtn.onclick = () => {
                        this.currentTags = this.currentTags.filter(t => t !== tag);

                        const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                        // Update item properties
                        if (tag === "Untradable") {
                            state.currentEditingItem.tradable = true;
                        } else {
                            state.currentEditingItem[this.TAG_TO_PROP[tag]] = false;
                        }

                        ChangeTracker.checkModifications(state.currentEditingItem);

                        if (!UndoRedoManager.isApplyingChange &&
                            previousState[this.TAG_TO_PROP[tag]] !== state.currentEditingItem[this.TAG_TO_PROP[tag]]) {

                            UndoRedoManager.recordChange({
                                type: 'edit',
                                itemName: state.currentEditingItem.name,
                                previousState: previousState,
                                newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                            });
                        }
                        UI.renderItems(true);
                        this.renderTagPills(flagRow);
                        UI.renderShops();
                        ChangeTracker.updateHighlights();
                    };

                    pill.appendChild(closeBtn);
                    flagRow.appendChild(pill);
                });
            },

            openTagSelector(flagRow) {
                //wait 1ms

                if (this.tagMenu) {
                    this.tagMenu.remove();
                }

                this.tagMenu = document.createElement('div');
                this.tagMenu.style.cssText = 'position:absolute;background:#1e293b;padding:10px;border:1px solid #555;border-radius:8px;z-index:1000;transform: translateY(48px);';

                Object.keys(this.TAG_COLORS).forEach(tag => {
                    const btn = document.createElement('button');
                    btn.textContent = tag;
                    btn.className = 'tag-option';

                    if (this.currentTags.includes(tag)) {
                        btn.style.cssText = `background:${this.TAG_COLORS[tag]}36;color:#5c5c5c`;
                    }

                    btn.onclick = () => {
                        const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                        if (!this.currentTags.includes(tag)) {
                            this.currentTags.push(tag);

                            // Update item properties
                            if (tag === "Untradable") {
                                state.currentEditingItem.tradable = false;
                            } else {
                                state.currentEditingItem[this.TAG_TO_PROP[tag]] = true;
                            }
                        }

                        ChangeTracker.checkModifications(state.currentEditingItem);

                        if (!UndoRedoManager.isApplyingChange &&
                            previousState[this.TAG_TO_PROP[tag]] !== state.currentEditingItem[this.TAG_TO_PROP[tag]]) {

                            UndoRedoManager.recordChange({
                                type: 'edit',
                                itemName: state.currentEditingItem.name,
                                previousState: previousState,
                                newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                            });
                        }

                        this.tagMenu.remove();
                        this.tagMenu = null;
                        this.renderTagPills(flagRow);

                        UI.renderItems(true);
                        UI.renderShops();
                        ChangeTracker.updateHighlights();
                    };

                    this.tagMenu.appendChild(btn);
                });

                flagRow.appendChild(this.tagMenu);
            },

            setupModalClickHandler(modalContent) {
                modalContent.addEventListener('click', e => {
                    // Handle tag menu
                    if (this.tagMenu &&
                        !this.tagMenu.contains(e.target) &&
                        !e.target.classList.contains('tag-option') &&
                        e.target.textContent !== 'Tags') {
                        this.tagMenu.remove();
                        this.tagMenu = null;
                    }

                    // Handle title input - restore title if clicking away
                    if (this.titleInput && !this.titleInput.contains(e.target)) {
                        const saveName = () => {
                            const newName = this.titleInput.value.trim();
                            if (newName && newName !== state.currentEditingItem.name) {
                                state.currentEditingItem.name = newName;
                                ChangeTracker.checkChanges(state.currentEditingItem);

                                UI.renderItems(true);
                                UI.renderShops();
                                ChangeTracker.updateHighlights();
                            }

                            DOM.get('quick-editor-title').innerHTML = state.currentEditingItem.name + `<span class="icon" style="..."></span>`;
                            this.titleInput = null;
                        };
                        saveName();
                    }
                });
            },

            renderDescriptions(item) {
                const container = DOM.query('.desc-list');
                container.innerHTML = '';

                const descriptions = (item.from || '').split('<br>').map(x => x.trim()).filter(Boolean);
                descriptions.forEach(desc => {
                    const isGamenight = /Gamenight \([A-Z][a-z]{2}\./.test(desc);
                    this.createDescItem(desc, isGamenight);
                });

                // Initialize Sortable
                if (!isTouch) {
                    Sortable.create(container, {
                        animation: 150,
                        handle: '.desc-item',
                        group: { name: 'desc', pull: false, put: false },
                        sort: true,
                        filter: '.editing, input, button',  // ← ADD 'input, button'
                        preventOnFilter: false,  // ← ADD THIS
                        onStart: function (evt) {
                            // Prevent dragging if clicking on input
                            if (evt.originalEvent.target.tagName === 'INPUT' ||
                                evt.originalEvent.target.tagName === 'BUTTON') {
                                return false;
                            }
                        }
                    });
                }
            },

            renderPrices(item) {
                const container = DOM.query('.prc-list');
                container.innerHTML = '';

                const prices = (item['price/code/rarity'] || '').split('<br>').map(x => x.trim()).filter(Boolean);
                prices.forEach(price => this.createPriceItem(price));

                // Initialize Sortable
                if (!isTouch) {
                    Sortable.create(container, {
                        animation: 150,
                        handle: '.prc-item',
                        group: { name: 'prc', pull: false, put: false },
                        sort: true,
                        filter: '.editing, input, button',  // ← ADD 'input, button'
                        preventOnFilter: false,  // ← ADD THIS
                        onStart: function (evt) {
                            // Prevent dragging if clicking on input
                            if (evt.originalEvent.target.tagName === 'INPUT' ||
                                evt.originalEvent.target.tagName === 'BUTTON') {
                                return false;
                            }
                        }
                    });
                }
            },

            createDescItem(value = '', isGamenight = false, focus = false) {
                const container = DOM.query('.desc-list');
                const months = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];
                const selectedMonths = new Set();

                // Replace the isOriginal check with:
                const isOriginal = !ChangeTracker.isNewItem(state.currentEditingItem.name) &&
                    ChangeTracker.isValueOriginal(state.currentEditingItem, 'from', value);

                const li = this.createElement('li', {
                    className: 'desc-item'
                });

                // Apply original styling if this content existed in the original item
                if (!isOriginal) {
                    li.style.background = '#5c5c5c';
                    li.style.border = 'none';
                }

                // ... rest of the method remains the same
                const label = this.createElement('span', {
                    style: 'flex: 1 1;flex-grow:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis',
                    textContent: value || ''
                });

                const input = this.createElement('input', {
                    type: 'text',
                    value: value || '',
                });


                input.addEventListener('mousedown', (e) => e.stopPropagation());
                input.addEventListener('click', (e) => e.stopPropagation());
                input.addEventListener('pointerdown', (e) => e.stopPropagation());

                const monthsWrapper = this.createElement('div', {
                    style: 'cursor:initial;justify-content:space-evenly;display:none;flex-wrap:wrap;gap:4px;flex-grow:1'
                });

                const yearInput = this.createElement('input', {
                    type: 'number',
                    min: 2016,
                    max: new Date().getFullYear(),
                    placeholder: 'Year',
                    style: 'background: #3a3a3a;font-weight:700;font-size:14px;width:50px;display:none;border:none;border-radius:4px;padding:4px 6px'
                });

                yearInput.addEventListener('mousedown', (e) => e.stopPropagation());
                yearInput.addEventListener('click', (e) => e.stopPropagation());
                yearInput.addEventListener('pointerdown', (e) => e.stopPropagation());

                const quantityInput = this.createElement('input', {
                    type: 'number',
                    min: 1,
                    max: 99,
                    value: 1,
                    placeholder: 'x',
                    title: 'Quantity',
                    style: 'background: #3a3a3a;font-weight:700;font-size:14px;width:40px;display:none;border:none;border-radius:4px;padding:4px 6px;margin-right:8px'
                });

                quantityInput.addEventListener('mousedown', (e) => e.stopPropagation());
                quantityInput.addEventListener('click', (e) => e.stopPropagation());
                quantityInput.addEventListener('pointerdown', (e) => e.stopPropagation());

                // Create month buttons
                months.forEach(month => {
                    const btn = this.createElement('span', {
                        textContent: month,
                        style: 'padding:4px 8px;border-radius:4px;background:#777;cursor:pointer;user-select:none;transition:all .15s'
                    });

                    btn.onclick = () => {
                        if (selectedMonths.has(month)) {
                            selectedMonths.delete(month);
                            btn.style.background = '#777';
                        } else {
                            selectedMonths.add(month);
                            btn.style.background = 'var(--accent)';
                        }
                        btn.style.transform = 'scale(1.05)';
                        setTimeout(() => btn.style.transform = '', 100);
                    };

                    monthsWrapper.appendChild(btn);
                });

                const editBtn = this.createIconButton('edit', 'ᴇᴅɪᴛ', 'small-btn ghost');
                const deleteBtn = this.createIconButton('delete', '', 'small-btn danger', 'padding:6px 0px 6px 6px;');
                const okBtn = this.createIconButton('check', '', 'small-btn success', 'padding:6px 0px 6px 6px;text-shadow:0 0 5px #00000057;display:none;font-weight:700');

                // Parse existing gamenight data
                if (isGamenight && /\(.+\)/.test(value)) {
                    // Parse quantity if present (e.g., "x2 Gamenight (Mar. 2025)")
                    const quantityMatch = value.match(/^x(\d+)\s+/);
                    const quantity = quantityMatch ? parseInt(quantityMatch[1]) : 1;
                    quantityInput.value = quantity;

                    const match = value.match(/\((.+)\s(\d{4})\)/);
                    if (match) {
                        const [_, monthsStr, year] = match;
                        monthsStr.split(',').map(m => m.trim()).forEach(m => {
                            selectedMonths.add(m);
                            [...monthsWrapper.children].forEach(btn => {
                                if (btn.textContent === m) {
                                    btn.style.background = 'var(--accent)';
                                }
                            });
                        });
                        yearInput.value = year || '';
                    }
                }

                // Setup edit/done functions with dynamic original check
                const edit = () => {
                    li.classList.add('editing');
                    li.setAttribute('data-draggable', 'false');  // ← ADD THIS
                    deleteBtn.style.display = 'none';
                    okBtn.style.display = 'inline-block';
                    label.style.display = 'none';
                    editBtn.style.display = 'none';
                    li.style.background = '#5c5c5c';
                    li.style.border = 'none'; // Remove original border when editing

                    if (isGamenight) {
                        monthsWrapper.style.display = 'flex';
                        yearInput.style.display = 'inline-block';
                        quantityInput.style.display = 'inline-block';
                    } else {
                        input.style.display = 'inline-block';
                        setTimeout(() => input.focus(), 100);
                    }
                };

                if (value.trim() === '') { edit(); }
                if (focus) { edit(); }

                const done = () => {
                    if (!li.classList.contains('editing')) return;
                    li.classList.remove('editing');
                    li.removeAttribute('data-draggable');  // ← ADD THIS
                    deleteBtn.style.display = 'inline-block';
                    okBtn.style.display = 'none';

                    if (isGamenight) {
                        const qty = parseInt(quantityInput.value) || 1;
                        const prefix = qty > 1 ? `x${qty} ` : '';
                        value = `${prefix}Gamenight (${[...selectedMonths].join(', ')}${yearInput.value ? ' ' + yearInput.value : ''})`;
                    } else {
                        value = input.value.trim();
                        if (!value) {
                            li.remove();
                            return;
                        }
                    }

                    label.textContent = value;
                    label.style.display = 'inline';
                    input.style.display = 'none';
                    monthsWrapper.style.display = 'none';
                    yearInput.style.display = 'none';
                    quantityInput.style.display = 'none';
                    editBtn.style.display = 'inline-block';

                    // Re-check if the new value is original after editing
                    const newIsOriginal = state.currentEditingItem &&
                        value &&
                        ChangeTracker.isValueOriginal(state.currentEditingItem, 'from', value);

                    if (newIsOriginal) {
                        li.style.background = '#3c3c3c';
                        li.style.border = '1px solid #555';
                    } else {
                        li.style.background = '#5c5c5c';
                        li.style.border = 'none';
                    }

                    this.updateItemDescriptions();
                };

                // Setup event handlers
                editBtn.onclick = e => { e.stopPropagation(); edit(); };
                li.ondblclick = edit;
                input.onblur = done;
                input.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') done(); };
                deleteBtn.onclick = () => {
                    li.remove();
                    this.updateItemDescriptions();
                };
                okBtn.onclick = done;

                // Setup drag handlers
                this.setupDragHandlers(li);

                // Append elements
                if (isGamenight) {
                    monthsWrapper.append(quantityInput, yearInput, okBtn);
                    li.append(label, input, monthsWrapper, editBtn, deleteBtn);
                } else {
                    li.append(label, input, yearInput, monthsWrapper, editBtn, deleteBtn, okBtn);
                }

                container.appendChild(li);
            },

            createPriceItem(value = '') {
                const container = DOM.query('.prc-list');

                // Replace the isOriginal check with:
                const isOriginal = !ChangeTracker.isNewItem(state.currentEditingItem.name) &&
                    ChangeTracker.isValueOriginal(state.currentEditingItem, 'price/code/rarity', value);



                const li = this.createElement('li', {
                    className: 'prc-item'
                });

                // Apply original styling if this content existed in the original item
                if (!isOriginal) {
                    li.style.background = '#5c5c5c';
                    li.style.border = 'none';
                }

                const icon = this.createElement('img', {
                    src: './imgs/trs.png',
                    style: 'display:inline-block;width:20px;height:20px;margin-right:6px;vertical-align:middle'
                });

                const label = this.createElement('span', {
                    className: 'prc-label',
                    textContent: value || ''
                });

                const input = this.createElement('input', {
                    type: 'text',
                    value: value || '',
                });

                input.addEventListener('mousedown', (e) => e.stopPropagation());
                input.addEventListener('click', (e) => e.stopPropagation());
                input.addEventListener('pointerdown', (e) => e.stopPropagation());

                const formatLabel = () => {
                    const text = input.value.trim();

                    // Reset styles
                    icon.style.display = 'inline-block';
                    icon.src = './imgs/trs.png';
                    label.style.color = '';
                    label.style.textShadow = '';
                    label.style.fontSize = '';
                    label.style.fontVariant = '';
                    label.style.fontFamily = '';
                    // Apply special formatting
                    if (text.includes("Tokens")) {
                        label.style.fontWeight = '500';
                        label.style.webkitTextStroke = '1px rgb(255, 83, 219)';
                    }
                    if (text.includes("Robux")) {
                        label.style.fontWeight = '700';
                    }
                    if (text.includes("%")) {
                        label.style.color = 'rgb(193 68 255)';
                        label.style.fontWeight = '500';
                        label.style.textShadow = '0 0 6px rgb(199 0 255)';
                    } else if (text.includes("[EXPIRED]")) {
                        label.style.fontFamily = 'inconsolata';
                        label.style.fontWeight = 'bold';
                        label.style.color = 'red';
                    } else if (text.includes("[ACTIVE]")) {
                        label.style.fontFamily = 'inconsolata';
                        label.style.color = 'rgb(251 255 68)';
                    } else if (text.includes("Unobtainable")) {
                        icon.src = './imgs/Red_x.png';
                        label.style.color = 'rgb(255 44 44)';
                    }

                    // Update icon based on currency type
                    for (const [key, src] of Object.entries(this.ICON_MAP)) {
                        if (text.toLowerCase().includes(key.toLowerCase())) {
                            label.textContent = text.toLowerCase().replace(` ${key.toLowerCase()}`, "");
                            icon.src = src;
                            break;
                        }
                    }

                    // Hide icon if default
                    if (icon.src.includes('trs.png')) {
                        icon.style.display = 'none';
                    }
                };

                const editBtn = this.createIconButton('edit', 'ᴇᴅɪᴛ', 'small-btn ghost');
                const deleteBtn = this.createIconButton('delete', '', 'small-btn danger', 'padding:6px 0px 6px 6px;');
                const okBtn = this.createIconButton('check', '', 'small-btn success', 'padding:6px 0px 6px 6px;text-shadow:0 0 5px #00000057;display:none;font-weight:700');

                // Initial format
                formatLabel();

                // Setup edit/done functions with dynamic original check
                const edit = () => {
                    deleteBtn.style.display = 'none';
                    li.setAttribute('data-draggable', 'false');  // ← ADD THIS
                    okBtn.style.display = 'inline-block';
                    label.style.display = 'none';
                    editBtn.style.display = 'none';
                    input.style.display = 'inline-block';
                    li.classList.add('editing');
                    li.style.background = '#5c5c5c';
                    li.style.border = 'none'; // Remove original border when editing
                    setTimeout(() => input.focus(), 100);
                };

                if (value.trim() === '') { edit(); }

                const done = () => {
                    if (!li.classList.contains('editing')) return;
                    li.classList.remove('editing');
                    li.removeAttribute('data-draggable');  // ← ADD THIS
                    deleteBtn.style.display = 'inline-block';
                    okBtn.style.display = 'none';

                    const newValue = input.value.trim();
                    if (!newValue) {
                        li.remove();
                        this.updateItemPrices();
                        return;
                    }

                    label.textContent = newValue;
                    label.style.display = 'inline';
                    input.style.display = 'none';
                    editBtn.style.display = 'inline-block';
                    formatLabel();

                    // Re-check if the new value is original after editing
                    const newIsOriginal = state.currentEditingItem &&
                        newValue &&
                        ChangeTracker.isValueOriginal(state.currentEditingItem, 'price/code/rarity', newValue);

                    if (newIsOriginal) {
                        li.style.background = '#3c3c3c';
                        li.style.border = '1px solid #555';
                    } else {
                        li.style.background = '#5c5c5c';
                        li.style.border = 'none';
                    }

                    this.updateItemPrices();
                };

                // Setup event handlers
                input.oninput = formatLabel;
                editBtn.onclick = e => { e.stopPropagation(); edit(); };
                li.ondblclick = edit;
                input.onblur = done;
                input.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') done(); };
                deleteBtn.onclick = () => {
                    li.remove();
                    this.updateItemPrices();
                };
                okBtn.onclick = done;

                // Setup drag handlers
                this.setupDragHandlers(li);

                // Append elements
                li.append(icon, label, input, editBtn, deleteBtn, okBtn);
                container.appendChild(li);
            },

            updateItemDescriptions() {
                const items = Array.from(DOM.queryAll('.desc-item > span'))
                    .map(span => span.textContent.trim())
                    .filter(v => v && v !== 'Description...');

                const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                state.currentEditingItem.from = items.join('<br>') || '';

                // Check for modifications
                ChangeTracker.checkModifications(state.currentEditingItem);

                // Record change for undo if not already applying
                if (!UndoRedoManager.isApplyingChange &&
                    previousState.from !== state.currentEditingItem.from) {
                    UndoRedoManager.recordChange({
                        type: 'edit',
                        itemName: state.currentEditingItem.name,
                        previousState: previousState,
                        newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                    });
                }

                ChangeTracker.updateHighlights();

                // Trigger overflow check after content update
                if (DraggablePanelManager.state.isInitialized) {
                    DraggablePanelManager.refreshOverflow();
                }
            },

            updateItemPrices() {
                const items = Array.from(DOM.queryAll('.prc-item input'))
                    .map(input => input.value.trim())
                    .filter(v => v);

                const previousState = JSON.parse(JSON.stringify(state.currentEditingItem));
                state.currentEditingItem['price/code/rarity'] = items.join('<br>') || '';

                // Check for modifications
                ChangeTracker.checkModifications(state.currentEditingItem);

                // Record change for undo if not already applying
                if (!UndoRedoManager.isApplyingChange &&
                    previousState['price/code/rarity'] !== state.currentEditingItem['price/code/rarity']) {
                    UndoRedoManager.recordChange({
                        type: 'edit',
                        itemName: state.currentEditingItem.name,
                        previousState: previousState,
                        newState: JSON.parse(JSON.stringify(state.currentEditingItem))
                    });
                }

                ChangeTracker.updateHighlights();

                // Trigger overflow check after content update
                if (DraggablePanelManager.state.isInitialized) {
                    DraggablePanelManager.refreshOverflow();
                }
            },

            setupDragHandlers(element) {
                element.ondragstart = e => {
                    e.dataTransfer.setData('text/plain', state.currentEditingItem.name);
                    e.dataTransfer.effectAllowed = 'move';
                    if (typeof dragImgEl !== 'undefined') {
                        e.dataTransfer.setDragImage(dragImgEl, 0, 0);
                    }
                    element.style.opacity = '0.5';
                };

                element.ondragend = () => {
                    element.style.opacity = '1';
                };
            },

            createElement(tag, props = {}) {
                const el = document.createElement(tag);
                Object.assign(el, props);
                return el;
            },

            createIconButton(type, text = '', className = '', additionalStyle = '') {
                const icons = {
                    edit: 'M16.293 3.293a1 1 0 0 1 1.414 0l3 3a1 1 0 0 1 0 1.414l-9 9A1 1 0 0 1 11 17H8a1 1 0 0 1-1-1v-3a1 1 0 0 1 .293-.707l9-9zM9 13.414V15h1.586l8-8L17 5.414l-8 8zM3 7a2 2 0 0 1 2-2h5a1 1 0 1 1 0 2H5v12h12v-5a1 1 0 1 1 2 0v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
                    delete: 'M7 4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2h4a1 1 0 1 1 0 2h-1.069l-.867 12.142A2 2 0 0 1 17.069 22H6.93a2 2 0 0 1-1.995-1.858L4.07 8H3a1 1 0 0 1 0-2h4V4zm2 2h6V4H9v2zM6.074 8l.857 12H17.07l.857-12H6.074zM10 10a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-6a1 1 0 0 1 1-1zm4 0a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-6a1 1 0 0 1 1-1z',
                    check: 'M61.07,12.9,57,8.84a2.93,2.93,0,0,0-4.21,0L28.91,32.73,19.2,23A3,3,0,0,0,15,23l-4.06,4.07a2.93,2.93,0,0,0,0,4.21L26.81,47.16a2.84,2.84,0,0,0,2.1.89A2.87,2.87,0,0,0,31,47.16l30.05-30a2.93,2.93,0,0,0,0-4.21Z'
                };

                const btn = this.createElement('button', {
                    className: className,
                    innerHTML: `<div class="icon"></div>${text}`
                });

                if (icons[type]) {
                    btn.querySelector('.icon').style.maskImage = `url('data:image/svg+xml,<svg viewBox="${type === 'check' ? '0 -8 72 72' : '0 0 24 24'}" xmlns="http://www.w3.org/2000/svg"><path d="${icons[type]}" /></svg>')`;
                    if (type == 'edit') {
                        btn.querySelector('.icon').style.marginRight = '3px';
                    }
                }

                if (additionalStyle) {
                    btn.style.cssText = additionalStyle
                }

                return btn;
            }
        };
