/* Admin panel, part 2 of 16: Unsaved-change tracking and undo/redo.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Change Tracking
        // ============================

        const ChangeTracker = {
            // Track different types of items
            originalItems: new Map(),      // Original state of items that existed at load
            newItems: new Set(),           // Items added during this session
            modifiedItems: new Set(),      // Items that have been modified
            deletedItems: new Map(),       // Items that were deleted (name -> original state)

            // Initialize with the original data
            initializeOriginals() {
                // Clear everything first
                this.originalItems.clear();
                this.newItems.clear();
                this.modifiedItems.clear();
                this.deletedItems.clear();

                // Capture all existing items as originals
                state.allItems.forEach(item => {
                    this.originalItems.set(item.name, JSON.stringify(item));
                });
            },

            // Check if an item is new (added this session)
            isNewItem(itemName) {
                return this.newItems.has(itemName);
            },

            // Check if an item is modified from its original state
            isModifiedItem(itemName) {
                // New items can't be "modified" in the traditional sense
                if (this.isNewItem(itemName)) return false;
                return this.modifiedItems.has(itemName);
            },

            // Check if an item has any changes (new or modified)
            hasChanges(itemName) {
                return this.isNewItem(itemName) || this.isModifiedItem(itemName);
            },

            // Mark an item as new
            markAsNew(itemName) {
                this.newItems.add(itemName);
                // New items aren't modified
                this.modifiedItems.delete(itemName);
            },

            // Mark an item as deleted
            markAsDeleted(itemName, originalState) {
                this.deletedItems.set(itemName, originalState);
                this.newItems.delete(itemName);
                this.modifiedItems.delete(itemName);
            },

            // Restore a deleted item
            restoreDeleted(itemName) {
                const originalState = this.deletedItems.get(itemName);
                if (originalState) {
                    this.deletedItems.delete(itemName);
                    // Check if it was originally a new item or existing
                    if (!this.originalItems.has(itemName)) {
                        this.newItems.add(itemName);
                    }
                }
            },

            // Check for modifications on an existing item
            checkModifications(item, oldName = null) {
                const itemName = oldName || item.name;

                if (this.isNewItem(itemName)) {
                    // If name changed on a new item, update tracking
                    if (oldName && oldName !== item.name) {
                        this.newItems.delete(oldName);
                        this.newItems.add(item.name);
                    }
                    return;
                }

                // Check against original for existing items
                let originalJson = this.originalItems.get(itemName);
                if (!originalJson) {
                    // If original not found, capture current state as original (deep copy)
                    // This handles cases where items weren't captured during initialization
                    console.warn(`No original found for ${itemName}, capturing current state`);
                    const currentCopy = JSON.parse(JSON.stringify(item));
                    originalJson = JSON.stringify(currentCopy);
                    this.originalItems.set(itemName, originalJson);
                    // Since we just captured current state as original, no changes detected yet
                    // But mark as modified anyway since we don't know the true original state
                    // This ensures drag operations are tracked
                    this.modifiedItems.add(item.name);
                    return;
                }

                const original = JSON.parse(originalJson);
                const hasChanges = this.compareItems(original, item);

                if (hasChanges) {
                    this.modifiedItems.add(item.name);
                    // If name changed, also clean up old name from modified items
                    if (oldName && oldName !== item.name) {
                        this.modifiedItems.delete(oldName);
                        // Update the original items map with new name
                        this.originalItems.delete(oldName);
                        this.originalItems.set(item.name, originalJson);
                    }
                } else {
                    this.modifiedItems.delete(item.name);
                    if (oldName && oldName !== item.name) {
                        this.modifiedItems.delete(oldName);
                    }
                }
            },

            // Compare two items for changes
            compareItems(original, current) {
                // Normalize price values for comparison
                const normalizePrice = (price) => {
                    if (!price || price === '' || price === 'N/A' || price === 'undefined') {
                        return '0';
                    }
                    return String(price);
                };

                // Normalize boolean values for comparison
                const normalizeBoolean = (val) => {
                    if (val === true || val === 1 || val === 'true' || val === '1') {
                        return true;
                    }
                    return false;
                };

                // List of fields to check
                const fields = ['name', 'img', 'svg', 'price', 'from', 'price/code/rarity',
                    'weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable', 'removed', 'unstable', 'demand', 'demand_updated_at', 'credits', 'lore', 'alias', 'quantity'];

                // Boolean fields that need normalization
                const booleanFields = ['weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable', 'removed', 'unstable'];

                // Check each field for changes
                for (const field of fields) {
                    // Use 'in' operator to check if field exists, or get undefined
                    let val1 = original.hasOwnProperty(field) ? original[field] : undefined;
                    let val2 = current.hasOwnProperty(field) ? current[field] : undefined;

                    // Normalize price field
                    if (field === 'price') {
                        val1 = normalizePrice(val1);
                        val2 = normalizePrice(val2);
                    }
                    // Normalize boolean fields
                    else if (booleanFields.includes(field)) {
                        val1 = normalizeBoolean(val1);
                        val2 = normalizeBoolean(val2);
                    }
                    // Normalize demand field (it's a number)
                    else if (field === 'demand') {
                        val1 = parseInt(val1) || 0;
                        val2 = parseInt(val2) || 0;
                    }
                    // Normalize demand_updated_at field (it's a number/timestamp)
                    else if (field === 'demand_updated_at') {
                        // Handle null/undefined - convert to null for comparison
                        val1 = (val1 === null || val1 === undefined) ? null : (typeof val1 === 'number' ? val1 : parseInt(val1) || null);
                        val2 = (val2 === null || val2 === undefined) ? null : (typeof val2 === 'number' ? val2 : parseInt(val2) || null);
                        
                        // Debug logging for demand_updated_at changes
                        if (val1 !== val2) {
                            console.log(`Demand updated at changed for ${original.name || 'unknown'}`);
                        }
                    }

                    // Convert undefined/null to empty string for comparison (only for non-boolean, non-number fields)
                    if (!booleanFields.includes(field) && field !== 'demand' && field !== 'demand_updated_at' && field !== 'price') {
                        if (val1 === undefined || val1 === null) val1 = '';
                        if (val2 === undefined || val2 === null) val2 = '';
                    }

                    // Compare values
                    if (val1 !== val2) {
                        return true; // Has changes
                    }
                }

                // Compare price history (edited via the Price History editor). Without this,
                // a history-only edit isn't seen as a change and checkModifications would
                // drop the item from the save set.
                const phStr = (arr) => JSON.stringify(
                    (Array.isArray(arr) ? arr : []).map(p => ({
                        price: Number(p.price) || 0,
                        timestamp: Number(p.timestamp) || 0
                    }))
                );
                if (phStr(original.priceHistory) !== phStr(current.priceHistory)) {
                    return true;
                }

                return false; // No changes
            },

            // Update visual indicators
            updateHighlights() {
                document.querySelectorAll('.item-card').forEach(card => {
                    const name = card.dataset.name;

                    // Remove all change classes first
                    card.classList.remove('changed', 'new-item', 'modified-item');

                    if (this.isNewItem(name)) {
                        card.classList.add('changed', 'new-item');
                    } else if (this.isModifiedItem(name)) {
                        card.classList.add('changed', 'modified-item');
                    }
                });
            },

            // Get all changes for publishing
            getAllChanges() {
                return {
                    newItems: Array.from(this.newItems),
                    modifiedItems: Array.from(this.modifiedItems),
                    deletedItems: Array.from(this.deletedItems.keys()),
                    hasChanges: this.newItems.size > 0 ||
                        this.modifiedItems.size > 0 ||
                        this.deletedItems.size > 0
                };
            },

            // Check if a value existed in the original item (for desc/price items)
            isValueOriginal(item, field, value) {
                // New items don't have "original" values
                if (this.isNewItem(item.name)) return false;

                const originalJson = this.originalItems.get(item.name);
                if (!originalJson) return false;

                const originalData = JSON.parse(originalJson);
                const originalFieldValue = originalData[field] || '';
                const originalLines = originalFieldValue.split('<br>')
                    .map(line => line.trim())
                    .filter(Boolean);

                return originalLines.includes(value.trim());
            }
        };

        // Fixed UndoRedoManager
        const UndoRedoManager = {
            history: [],
            currentIndex: -1,
            maxHistorySize: 50,
            isApplyingChange: false,

            // Clear and initialize
            init() {
                console.log('Initializing UndoRedoManager');
                this.clear();
                this.setupEventListeners();
                this.updateButtons();
            },

            clear() {
                this.history = [];
                this.currentIndex = -1;
                this.updateButtons();
            },

            // Record a change action
            recordChange(action) {
                if (this.isApplyingChange) return;

                // Remove any history after current index
                this.history = this.history.slice(0, this.currentIndex + 1);

                // Create a complete snapshot of the action
                const snapshot = {
                    timestamp: Date.now(),
                    type: action.type,
                    itemName: action.itemName,
                    category: action.category,
                    data: JSON.parse(JSON.stringify(action.data || {})),
                    previousState: action.previousState ? JSON.parse(JSON.stringify(action.previousState)) : null,
                    newState: action.newState ? JSON.parse(JSON.stringify(action.newState)) : null,
                    wasNewItem: ChangeTracker.isNewItem(action.itemName)
                };

                this.history.push(snapshot);

                // Limit history size
                if (this.history.length > this.maxHistorySize) {
                    this.history.shift();
                } else {
                    this.currentIndex++;
                }

                this.updateButtons();
            },

            // Find an item in the current data
            findItem(itemName) {
                for (const [category, items] of Object.entries(state.jsData)) {
                    if (Array.isArray(items)) {
                        const item = items.find(i => i.name === itemName);
                        if (item) return { item, category, index: items.indexOf(item) };
                    }
                }
                return null;
            },

            // Undo the last action
            undo() {
                if (!this.canUndo()) return;

                this.isApplyingChange = true;
                const action = this.history[this.currentIndex];

                switch (action.type) {
                    case 'add':
                        this.undoAdd(action);
                        break;
                    case 'edit':
                        this.undoEdit(action);
                        break;
                    case 'delete':
                        this.undoDelete(action);
                        break;
                }

                this.currentIndex--;
                this.isApplyingChange = false;

                // Update UI
                UI.renderItems(true);
                UI.renderShops();
                ChangeTracker.updateHighlights();
                this.updateButtons();

                // Refresh Quick Editor if open
                if (state.currentEditingItem && state.currentEditingItem.name === action.itemName) {
                    const result = this.findItem(action.itemName);
                    if (result) {
                        QuickEditor.open(result.item);
                    } else {
                        QuickEditor.close();
                    }
                }
            },

            // Redo the next action
            redo() {
                if (!this.canRedo()) return;

                this.isApplyingChange = true;
                this.currentIndex++;
                const action = this.history[this.currentIndex];

                switch (action.type) {
                    case 'add':
                        this.redoAdd(action);
                        break;
                    case 'edit':
                        this.redoEdit(action);
                        break;
                    case 'delete':
                        this.redoDelete(action);
                        break;
                }

                this.isApplyingChange = false;

                // Update UI
                UI.renderItems(true);
                UI.renderShops();
                ChangeTracker.updateHighlights();
                this.updateButtons();

                // Refresh Quick Editor if open
                if (state.currentEditingItem && state.currentEditingItem.name === action.itemName) {
                    const result = this.findItem(action.itemName);
                    if (result) {
                        QuickEditor.open(result.item);
                    }
                }
            },

            // Undo handlers
            undoAdd(action) {
                const result = this.findItem(action.itemName);
                if (!result) return;

                // Remove the item
                state.jsData[result.category].splice(result.index, 1);
                state.allItems = Object.values(state.jsData).flat();

                // Update tracking
                ChangeTracker.newItems.delete(action.itemName);
                ChangeTracker.markAsDeleted(action.itemName, action.newState);

                ErrorHandler.showToast(`⮌ Removed: ${action.itemName}`, 'info');
            },

            undoEdit(action) {
                if (!action.previousState) return;

                const result = this.findItem(action.itemName);
                if (!result) return;

                // Restore previous state
                Object.assign(result.item, action.previousState);

                // Update tracking - check if it should still be marked as modified
                if (!action.wasNewItem) {
                    ChangeTracker.checkModifications(result.item);
                }

                ErrorHandler.showToast(`⮌ Restored: ${action.itemName}`, 'info');
            },

            undoDelete(action) {
                if (!action.previousState) return;

                // Re-add the item
                const category = action.category;
                if (!state.jsData[category]) {
                    state.jsData[category] = [];
                }

                // Find correct position
                const categoryItems = state.jsData[category];
                let insertIndex = categoryItems.findIndex(item =>
                    item.name.toLowerCase() > action.previousState.name.toLowerCase()
                );

                if (insertIndex === -1) {
                    insertIndex = categoryItems.length;
                }

                categoryItems.splice(insertIndex, 0, action.previousState);
                state.allItems = Object.values(state.jsData).flat();

                // Restore tracking state
                ChangeTracker.restoreDeleted(action.itemName);

                ErrorHandler.showToast(`⮌ Restored: ${action.itemName}`, 'info');
            },

            // Redo handlers
            redoAdd(action) {
                if (!action.newState) return;

                const category = action.category;
                if (!state.jsData[category]) {
                    state.jsData[category] = [];
                }

                // Find correct position
                const categoryItems = state.jsData[category];
                let insertIndex = categoryItems.findIndex(item =>
                    item.name.toLowerCase() > action.newState.name.toLowerCase()
                );

                if (insertIndex === -1) {
                    insertIndex = categoryItems.length;
                }

                categoryItems.splice(insertIndex, 0, action.newState);
                state.allItems = Object.values(state.jsData).flat();

                // Mark as new
                ChangeTracker.markAsNew(action.itemName);
                ChangeTracker.deletedItems.delete(action.itemName);

                ErrorHandler.showToast(`⮎ Re-added: ${action.itemName}`, 'info');
            },

            redoEdit(action) {
                if (!action.newState) return;

                const result = this.findItem(action.itemName);
                if (!result) return;

                // Apply new state
                Object.assign(result.item, action.newState);

                // Update tracking
                if (!action.wasNewItem) {
                    ChangeTracker.checkModifications(result.item);
                }

                ErrorHandler.showToast(`⮎ Re-applied: ${action.itemName}`, 'info');
            },

            redoDelete(action) {
                const result = this.findItem(action.itemName);
                if (!result) return;

                // Remove the item
                state.jsData[result.category].splice(result.index, 1);
                state.allItems = Object.values(state.jsData).flat();

                // Mark as deleted
                ChangeTracker.markAsDeleted(action.itemName, action.previousState);

                ErrorHandler.showToast(`⮎ Re-deleted: ${action.itemName}`, 'info');
            },

            // UI helpers
            canUndo() {
                return this.currentIndex >= 0;
            },

            canRedo() {
                return this.currentIndex < this.history.length - 1;
            },

            updateButtons() {
                const undoBtn = DOM.get('undo-btn');
                const redoBtn = DOM.get('redo-btn');

                if (undoBtn) {
                    undoBtn.disabled = !this.canUndo();
                    undoBtn.style.opacity = this.canUndo() ? '1' : '0.3';

                    if (this.canUndo()) {
                        const lastAction = this.history[this.currentIndex];
                        undoBtn.title = `Undo: ${this.getActionDescription(lastAction)} (Ctrl+Z)`;
                    } else {
                        undoBtn.title = 'Undo (Ctrl+Z)';
                    }
                }

                if (redoBtn) {
                    redoBtn.disabled = !this.canRedo();
                    redoBtn.style.opacity = this.canRedo() ? '1' : '0.3';

                    if (this.canRedo()) {
                        const nextAction = this.history[this.currentIndex + 1];
                        redoBtn.title = `Redo: ${this.getActionDescription(nextAction)} (Ctrl+Y)`;
                    } else {
                        redoBtn.title = 'Redo (Ctrl+Y)';
                    }
                }
            },

            getActionDescription(action) {
                switch (action.type) {
                    case 'add':
                        return `Add ${action.itemName}`;
                    case 'delete':
                        return `Delete ${action.itemName}`;
                    case 'edit':
                        if (action.previousState && action.newState) {
                            const changes = [];
                            if (action.previousState.price !== action.newState.price) changes.push('price');
                            if (action.previousState.from !== action.newState.from) changes.push('description');
                            if (action.previousState['price/code/rarity'] !== action.newState['price/code/rarity']) changes.push('codes');
                            if (action.previousState.demand !== action.newState.demand) {
                                const labels = ['Terrible', 'Bad', 'Low', 'Average', 'Good', 'High'];
                                const oldLabel = labels[action.previousState.demand || 0];
                                const newLabel = labels[action.newState.demand || 0];
                                changes.push(`demand (${oldLabel}→${newLabel})`);
                            }

                            const flags = ['weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable'];
                            flags.forEach(flag => {
                                if (action.previousState[flag] !== action.newState[flag]) {
                                    changes.push(flag);
                                }
                            });

                            return `Edit ${action.itemName}${changes.length ? ': ' + changes.join(', ') : ''}`;
                        }
                        return `Edit ${action.itemName}`;
                    default:
                        return 'Unknown action';
                }
            },

            setupEventListeners() {
                // Button click handlers
                const undoBtn = DOM.get('undo-btn');
                const redoBtn = DOM.get('redo-btn');

                if (undoBtn) {
                    undoBtn.addEventListener('click', () => this.undo());
                }

                if (redoBtn) {
                    redoBtn.addEventListener('click', () => this.redo());
                }

                // Keyboard shortcuts
                document.addEventListener('keydown', (e) => {
                    // Don't trigger when typing in inputs
                    if (e.target.tagName === 'INPUT' ||
                        e.target.tagName === 'TEXTAREA' ||
                        e.target.tagName === 'SELECT') {
                        return;
                    }

                    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
                        e.preventDefault();
                        this.undo();
                    } else if ((e.ctrlKey || e.metaKey) &&
                        (e.shiftKey && e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
                        e.preventDefault();
                        this.redo();
                    }
                });
            }
        };
