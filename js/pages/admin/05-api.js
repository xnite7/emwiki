/* Admin panel, part 5 of 16: Server calls.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */
        // ============================
        // API Manager
        // ============================
        const API = {
            async fetchWithRetry(url, options = {}, retries = 3) {
                for (let i = 0; i < retries; i++) {
                    try {
                        const response = await fetch(url, options);
                        if (response.ok) return response;
                        if (i === retries - 1) throw new Error(`Failed after ${retries} attempts`);
                    } catch (error) {
                        if (i === retries - 1) throw error;
                        await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, i)));
                    }
                }
            },

            async loadData() {
                try {
                    // Load items from D1 database
                    const categories = ['gears', 'deaths', 'titles', 'pets', 'effects'];
                    state.jsData = {};
                    state.allItems = [];

                    // Load all categories in parallel
                    const categoryPromises = categories.map(async (category) => {
                        let offset = 0;
                        const limit = 500;
                        let hasMore = true;
                        const categoryItems = [];
                        
                        while (hasMore) {
                            const url = new URL('/api/items', window.location.origin);
                            url.searchParams.set('category', category);
                            url.searchParams.set('limit', limit.toString());
                            url.searchParams.set('offset', offset.toString());
                            
                            const res = await fetch(url.toString());
                            if (!res.ok) throw new Error(`Failed to fetch ${category} items`);
                            
                            const data = await res.json();
                            const items = data.items || [];
                            
                            categoryItems.push(...items);
                            hasMore = items.length === limit;
                            offset += limit;
                        }
                        
                        state.jsData[category] = categoryItems;
                        state.allItems.push(...categoryItems);
                    });
                    
                    await Promise.all(categoryPromises);

                    // Load demand ratings and merge with items
                    await this.loadDemandRatings();

                    return true;
                } catch (error) {
                    console.error('Failed to load data:', error);
                    return false;
                }
            },

            async loadDemandRatings() {
                // Demand is now part of the items table, so it's already loaded with items
                // This function is kept for backward compatibility but doesn't need to fetch separately
                // Demand and demand_updated_at are already included in the items from the API
                state.allItems = Object.values(state.jsData).flat();
                console.log('Demand ratings loaded with items');

                // Update original items with demand data so ChangeTracker can detect changes
                state.allItems.forEach(item => {
                    if (ChangeTracker.originalItems.has(item.name)) {
                        ChangeTracker.originalItems.set(item.name, JSON.stringify(item));
                    }
                });
            },

            async saveData() {
                // Track price changes before saving
                this.updatePriceHistory();

                // Reconstruct old state from originalItems for accurate diff calculation
                // This ensures we compare against the true original state, not the current modified state
                const oldItemsByCategory = {};
                
                // Reconstruct old state from originalItems (true original state from when data was loaded)
                ChangeTracker.originalItems.forEach((originalJson, itemName) => {
                    const originalItem = JSON.parse(originalJson);
                    const category = originalItem.category;
                    if (!oldItemsByCategory[category]) {
                        oldItemsByCategory[category] = [];
                    }
                    // Only add if not already present (in case of duplicates)
                    const exists = oldItemsByCategory[category].some(item => item.name === originalItem.name);
                    if (!exists) {
                        oldItemsByCategory[category].push(originalItem);
                    }
                });
                
                // Add deleted items to old state for accurate diff
                ChangeTracker.deletedItems.forEach((originalStateJson, itemName) => {
                    const originalItem = typeof originalStateJson === 'string'
                        ? JSON.parse(originalStateJson)
                        : originalStateJson;
                    const category = originalItem.category;
                    if (!oldItemsByCategory[category]) {
                        oldItemsByCategory[category] = [];
                    }
                    // Only add if not already present
                    const exists = oldItemsByCategory[category].some(item => item.name === originalItem.name);
                    if (!exists) {
                        oldItemsByCategory[category].push(originalItem);
                    }
                });

                // Clean up the data before saving
                const cleanedData = JSON.parse(JSON.stringify(state.jsData));

                Object.values(cleanedData).forEach(categoryItems => {
                    if (Array.isArray(categoryItems)) {
                        categoryItems.forEach(item => {
                            if (!item.price || item.price === '' || item.price === 'N/A' || item.price === 'undefined') {
                                item.price = '0';
                            }
                            if (!item.priceHistory) {
                                item.priceHistory = [];
                            }
                        });
                    }
                });

                // Save items to D1 database individually
                // Only save items that have actually changed (new, modified, or deleted)
                const allItemsToSave = [];
                const itemsToDelete = [];
                
                // Collect new and modified items
                const changedItemNames = new Set([
                    ...ChangeTracker.newItems,
                    ...ChangeTracker.modifiedItems
                ]);
                
                Object.entries(cleanedData).forEach(([category, items]) => {
                    if (Array.isArray(items)) {
                        items.forEach(item => {
                            // Only save if this item has changed
                            if (changedItemNames.has(item.name)) {
                                allItemsToSave.push({
                                    ...item,
                                    category: category,
                                    price_code_rarity: item['price/code/rarity'] || null,
                                    price_history: item.priceHistory ? JSON.stringify(item.priceHistory.slice(-15)) : null,
                                    // Preserve updated_at from when item was loaded for optimistic locking
                                    // Only include updated_at for modified items (not new items)
                                    updated_at: ChangeTracker.newItems.has(item.name) ? null : (item.updated_at || null)
                                });
                            }
                        });
                    }
                });
                
                // Collect deleted items
                ChangeTracker.deletedItems.forEach((originalStateJson, itemName) => {
                    const originalItem = typeof originalStateJson === 'string'
                        ? JSON.parse(originalStateJson)
                        : originalStateJson;
                    itemsToDelete.push({
                        id: originalItem.id || null,
                        name: itemName,
                        category: originalItem.category
                    });
                });

                console.log(`Saving ${allItemsToSave.length} changed items and ${itemsToDelete.length} deletions to D1 database...`);

                // Save items in batches to avoid overwhelming the API
                const batchSize = 50;
                let successCount = 0;
                let errorCount = 0;
                const errors = [];
                
                // If no items to save or delete, return early
                if (allItemsToSave.length === 0 && itemsToDelete.length === 0) {
                    console.warn('No items to save or delete');
                    return {
                        ok: true,
                        status: 200,
                        text: async () => JSON.stringify({ 
                            success: true,
                            message: 'No items to save',
                            stats: { total: 0, saved: 0, errors: 0 }
                        })
                    };
                }

                const authToken = Auth.authToken || localStorage.getItem('auth_token');
                const authHeaders = authToken
                    ? { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` }
                    : { 'Content-Type': 'application/json' };

                const buildItemPayload = (item, { includeUpdatedAt }) => {
                    const payload = {
                        name: item.name,
                        category: item.category,
                        img: item.img || null,
                        svg: item.svg || null,
                        price: item.price || null,
                        from: item.from || null,
                        price_code_rarity: item.price_code_rarity,
                        tradable: item.tradable !== false,
                        new: item.new === true,
                        weekly: item.weekly === true,
                        weeklystar: item.weeklystar === true,
                        retired: item.retired === true,
                        premium: item.premium === true,
                        removed: item.removed === true,
                        unstable: item.unstable === true,
                        price_history: item.priceHistory || null,
                        demand: item.demand || 0,
                        credits: item.credits || null,
                        lore: item.lore || null,
                        alias: item.alias || null,
                        quantity: item.quantity || null
                    };
                    if (includeUpdatedAt) {
                        payload.updated_at = item.updated_at || null;
                    }
                    // When the Price History editor was used, tell the API to replace the
                    // stored history outright instead of merging (so deletions/edits stick).
                    if (item._replacePriceHistory) {
                        payload.replace_price_history = true;
                    }
                    return payload;
                };

                for (let i = 0; i < allItemsToSave.length; i += batchSize) {
                    const batch = allItemsToSave.slice(i, i + batchSize);

                    const batchPromises = batch.map(async (item) => {
                        try {
                            const isNew = ChangeTracker.newItems.has(item.name) || !item.id;

                            if (isNew) {
                                const createRes = await fetch('/api/items', {
                                    method: 'POST',
                                    headers: authHeaders,
                                    body: JSON.stringify(buildItemPayload(item, { includeUpdatedAt: false }))
                                });

                                if (!createRes.ok) {
                                    const errorText = await createRes.text();
                                    throw new Error(`Failed to create ${item.name}: ${errorText}`);
                                }
                            } else {
                                // Detect manual demand_updated_at edit (Keep Demand button) so the server
                                // refreshes the timestamp even if demand value didn't change.
                                let forceUpdateDemandTimestamp = false;
                                const originalJson = ChangeTracker.originalItems.get(item.name);
                                if (originalJson) {
                                    try {
                                        const originalItem = JSON.parse(originalJson);
                                        const demandChanged = (item.demand || 0) !== (originalItem.demand || 0);
                                        const demandUpdatedAtChanged = item.demand_updated_at !== originalItem.demand_updated_at;
                                        if (demandUpdatedAtChanged && !demandChanged) {
                                            forceUpdateDemandTimestamp = true;
                                        }
                                    } catch (e) {
                                        console.error('Error parsing original item:', e);
                                    }
                                }

                                const payload = buildItemPayload(item, { includeUpdatedAt: true });
                                if (forceUpdateDemandTimestamp) {
                                    payload.force_update_demand_timestamp = true;
                                }

                                const updateRes = await fetch(`/api/items/${item.id}`, {
                                    method: 'PUT',
                                    headers: authHeaders,
                                    body: JSON.stringify(payload)
                                });

                                if (updateRes.status === 409) {
                                    const conflictData = await updateRes.json();
                                    errors.push({
                                        item: item.name,
                                        error: `Conflict: Modified by another admin. Server version has different data.`,
                                        conflict: true,
                                        currentItem: conflictData.currentItem
                                    });
                                    errorCount++;
                                    return;
                                }

                                if (updateRes.status === 404) {
                                    throw new Error(`Item id ${item.id} not found on server (${item.name})`);
                                }

                                if (!updateRes.ok) {
                                    const errorText = await updateRes.text();
                                    throw new Error(`Failed to update ${item.name}: ${errorText}`);
                                }
                            }

                            // History edit persisted — clear the replace flag so future
                            // plain price changes resume normal auto-append behavior.
                            if (item._replacePriceHistory) {
                                delete item._replacePriceHistory;
                            }

                            successCount++;
                        } catch (error) {
                            errorCount++;
                            errors.push({ item: item.name, error: error.message });
                            console.error(`Error saving item ${item.name}:`, error);
                        }
                    });

                    await Promise.all(batchPromises);
                }

                // Handle deleted items
                for (const deletedItem of itemsToDelete) {
                    try {
                        if (!deletedItem.id) {
                            // No id captured at load time — nothing to delete server-side.
                            // (Happens if a brand-new local item was added and removed in the same session.)
                            successCount++;
                            continue;
                        }

                        const deleteRes = await fetch(`/api/items/${deletedItem.id}`, {
                            method: 'DELETE',
                            headers: authHeaders
                        });

                        if (deleteRes.status === 404) {
                            // Already gone server-side — treat as success.
                            successCount++;
                            continue;
                        }

                        if (!deleteRes.ok) {
                            const errorText = await deleteRes.text();
                            throw new Error(`Failed to delete ${deletedItem.name}: ${errorText}`);
                        }
                        successCount++;
                    } catch (error) {
                        errorCount++;
                        errors.push({ item: deletedItem.name, error: error.message });
                        console.error(`Error deleting item ${deletedItem.name}:`, error);
                    }
                }

                // Note: Demand ratings are now saved as part of item updates above
                // No separate bulk save needed since demand is part of the items table

                // Check if there were any conflicts
                const conflicts = errors.filter(e => e.conflict);
                const hasConflicts = conflicts.length > 0;
                
                console.log(`Save completed: ${successCount} saved, ${errorCount} errors`);
                
                // If there were errors, return error response
                if (errorCount > 0) {
                    console.error('Save errors:', errors);
                    return {
                        ok: false,
                        status: hasConflicts ? 409 : 500,
                        text: async () => JSON.stringify({ 
                            error: hasConflicts
                                ? `Conflict: ${conflicts.length} item(s) were modified by another admin. Please reload and try again.`
                                : `Failed to save ${errorCount} item(s)`,
                            errors: errors,
                            conflicts: hasConflicts ? conflicts : undefined,
                            stats: {
                                total: allItemsToSave.length + itemsToDelete.length,
                                saved: successCount,
                                errors: errorCount
                            }
                        })
                    };
                }

                // Only return success if we actually saved something or had items to process
                const totalItemsProcessed = allItemsToSave.length + itemsToDelete.length;
                if (totalItemsProcessed === 0) {
                    console.warn('No items to save');
                    return {
                        ok: false,
                        status: 400,
                        text: async () => JSON.stringify({ 
                            error: 'No changes to save',
                            stats: {
                                total: 0,
                                saved: 0,
                                errors: 0
                            }
                        })
                    };
                }

                console.log(`Successfully saved ${successCount} items`);

                // Calculate diff and save history
                if (successCount > 0) {
                    try {
                        const newItemsByCategory = JSON.parse(JSON.stringify(state.jsData));
                        const diff = this.calculateReadableDiff(oldItemsByCategory, newItemsByCategory);
                        
                        // Get username from state - use adminName which is set during login
                        const username = state.adminName || state.currentUser?.username || state.username || 'unknown';
                        
                        // Debug logging
                        console.log('Saving history:', {
                            username,
                            diffLength: diff.length,
                            diffPreview: diff.substring(0, 200),
                            oldItemsCount: Object.values(oldItemsByCategory).flat().length,
                            newItemsCount: Object.values(newItemsByCategory).flat().length
                        });
                        
                        // Save history entry (even if diff shows no changes, we still record the save)
                        await this.saveHistory(username, diff || '(No changes detected)', null);
                        console.log('History entry saved successfully');
                    } catch (error) {
                        console.error('Failed to save history entry:', error);
                        // Don't fail the save operation if history fails
                    }
                }

                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({ 
                        success: true,
                        message: `Successfully saved ${successCount} item(s)`,
                        stats: {
                            total: totalItemsProcessed,
                            saved: successCount,
                            errors: errorCount
                        }
                    })
                };
            },

            // Note: saveDemandRatings() removed - demand is now saved as part of item updates
            // Demand changes are tracked in ChangeTracker and saved when items are updated
            // This ensures demand is always in sync with item data

            // Add this new method to API object:
            // Add this new method to API object:
            updatePriceHistory() {
                const now = Date.now();

                state.allItems.forEach(item => {
                    if (!item.priceHistory) {
                        item.priceHistory = [];
                    }

                    // The Price History editor already set an exact, curated history for
                    // this item — don't auto-append on top of it.
                    if (item._replacePriceHistory) {
                        return;
                    }

                    const isModified = ChangeTracker.isModifiedItem(item.name);
                    const isNew = ChangeTracker.isNewItem(item.name);

                    if (isModified || isNew) {
                        const originalJson = ChangeTracker.originalItems.get(item.name);
                        let oldPrice = null;

                        if (originalJson && !isNew) {
                            const original = JSON.parse(originalJson);
                            oldPrice = original.price;  // ← Use raw price, not normalized
                        }

                        const currentPrice = item.price;  // ← Use raw price

                        // Only add to history if price actually changed
                        if (oldPrice !== currentPrice) {
                            const lastEntry = item.priceHistory[item.priceHistory.length - 1];

                            // Convert price to number for storage (handle ranges by taking first value)
                            let priceValue = 0;
                            if (currentPrice && currentPrice !== 'N/A') {
                                // If it's a range like "50-100", take the first number
                                const match = String(currentPrice).match(/^\d+/);
                                priceValue = match ? parseInt(match[0]) : 0;
                            }

                            // ✅ NEW: Skip if price is 0
                            if (priceValue === 0) {
                                return; // Don't add to history
                            }

                            const shouldAdd = !lastEntry || lastEntry.price !== priceValue;

                            if (shouldAdd) {
                                item.priceHistory.push({
                                    price: priceValue,
                                    timestamp: now,
                                    admin: state.adminName
                                });

                                // Keep only last 50 entries
                                if (item.priceHistory.length > 50) {
                                    item.priceHistory = item.priceHistory.slice(-50);
                                }
                            }
                        }
                    }
                });
            },
            // Add this helper method to API object:
            normalizePrice(price) {
                if (!price || price === '' || price === 'N/A' || price === 'undefined') {
                    return '0';
                }
                // Remove any non-numeric characters except decimals
                const cleaned = String(price).replace(/[^\d.]/g, '');
                return cleaned || '0';
            },

            async loadHistory() {
                const response = await API.fetchWithRetry(CONFIG.API_URLS.HISTORY);
                return await response.json();
            },

            async saveHistory(username, diff, version = null) {
                try {
                    const response = await fetch(CONFIG.API_URLS.HISTORY, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ username, diff, version })
                    });
                    if (!response.ok) {
                        const errorText = await response.text();
                        console.error('Failed to save history:', errorText);
                        return false;
                    }
                    return true;
                } catch (error) {
                    console.error('Error saving history:', error);
                    return false;
                }
            },

            // Calculate readable diff from old and new item states
            calculateReadableDiff(oldItemsByCategory, newItemsByCategory) {
                const output = [];
                // Get all categories from both old and new states
                const allCategories = new Set([
                    ...Object.keys(oldItemsByCategory),
                    ...Object.keys(newItemsByCategory)
                ]);

                for (const category of allCategories) {
                    const newItems = newItemsByCategory[category] || [];
                    const oldItems = oldItemsByCategory[category] || [];

                    // Create maps for easier lookup
                    const oldItemsMap = new Map();
                    oldItems.forEach(item => oldItemsMap.set(item.name, item));

                    const newItemsMap = new Map();
                    newItems.forEach(item => newItemsMap.set(item.name, item));

                    // Detect additions
                    for (const newItem of newItems) {
                        const oldItem = oldItemsMap.get(newItem.name);
                        if (!oldItem) {
                            output.push(`🆕 Added: "${newItem.name}"`);
                            continue;
                        }

                        // Check for changes in each field
                        const fields = ['name', 'img', 'svg', 'price', 'from', 'price/code/rarity',
                            'weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable', 'removed', 'demand', 'credits', 'lore', 'alias', 'quantity'];

                        for (const field of fields) {
                            const newVal = newItem[field];
                            const oldVal = oldItem[field];

                            // Normalize values for comparison
                            let normalizedOld = oldVal;
                            let normalizedNew = newVal;

                            if (field === 'price') {
                                normalizedOld = (!oldVal || oldVal === '' || oldVal === 'N/A' || oldVal === 'undefined') ? '0' : String(oldVal);
                                normalizedNew = (!newVal || newVal === '' || newVal === 'N/A' || newVal === 'undefined') ? '0' : String(newVal);
                            } else if (['weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable', 'removed'].includes(field)) {
                                // Boolean fields
                                normalizedOld = oldVal === true || oldVal === 1 || oldVal === 'true' ? 'true' : 'false';
                                normalizedNew = newVal === true || newVal === 1 || newVal === 'true' ? 'true' : 'false';
                            } else {
                                normalizedOld = (oldVal === undefined || oldVal === null) ? '' : String(oldVal);
                                normalizedNew = (newVal === undefined || newVal === null) ? '' : String(newVal);
                            }

                            if (normalizedOld !== normalizedNew) {
                                output.push(`[${newItem.name}] ${field}: ${normalizedOld} → ${normalizedNew}`);
                            }
                        }
                    }

                    // Detect removals
                    for (const oldItem of oldItems) {
                        if (!newItemsMap.has(oldItem.name)) {
                            output.push(`❌ Removed: "${oldItem.name}"`);
                        }
                    }
                }

                return output.length > 0 ? output.join('\n') : '(No changes)';
            }
        };
