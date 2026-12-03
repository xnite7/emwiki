/* Admin panel, part 10 of 16: JSON import.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */


        // Add this JSON Import Manager to your code (can be added after ErrorHandler or anywhere in your managers section)
        const JSONImportManager = {
            // Configuration
            config: {
                MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB max
                REQUIRED_CATEGORIES: ['gears', 'titles', 'effects', 'pets', 'deaths'], // Add your required categories
            },

            // Import JSON from file
            async importJSON(file) {
                try {
                    // Validate file
                    if (!this.validateFile(file)) {
                        console.log(this.validateFile(file))
                        return false;
                    }

                    // Show loading
                    ErrorHandler.showToast('Reading file...', 'info');

                    // Read file content
                    const content = await this.readFile(file);

                    // Parse JSON
                    let importedData;
                    try {
                        importedData = JSON.parse(content);
                    } catch (parseError) {
                        ErrorHandler.showToast('Invalid JSON format', 'error');
                        return false;
                    }

                    // Validate structure
                    if (!this.validateStructure(importedData)) {
                        return false;
                    }

                    // Show confirmation modal
                    const confirmed = await this.showConfirmationModal(importedData);

                    if (!confirmed) {
                        return false;
                    }

                    // Apply the imported data
                    this.applyImportedData(importedData);



                    return true;

                } catch (error) {
                    console.error('Import error:', error);
                    ErrorHandler.showToast('Failed to import JSON: ' + error.message, 'error');
                    return false;
                }
            },

            // Read file as text
            readFile(file) {
                return new Promise((resolve, reject) => {
                    const reader = new FileReader();

                    reader.onload = (e) => resolve(e.target.result);
                    reader.onerror = (e) => reject(new Error('Failed to read file'));

                    reader.readAsText(file);
                });
            },

            // Validate file before processing
            validateFile(file) {
                // Check file type
                if (!file.type.includes('json') && !file.name.endsWith('.json')) {
                    ErrorHandler.showToast('Please select a JSON file', 'error');
                    return false;
                }

                // Check file size
                if (file.size > this.config.MAX_FILE_SIZE) {
                    ErrorHandler.showToast(`File too large (max ${this.config.MAX_FILE_SIZE / 1024 / 1024}MB)`, 'error');
                    return false;
                }

                //if required categorys not found then return false
                for (const category of this.config.REQUIRED_CATEGORIES) {
                    console.log(state.jsData.hasOwnProperty(category));
                    if (!state.jsData.hasOwnProperty(category)) {
                        ErrorHandler.showToast(`Current data missing required category: ${category}`, 'error');

                        return false;
                    }
                }

                return true;
            },

            // Validate JSON structure
            validateStructure(data) {
                // Check if it's an object
                if (typeof data !== 'object' || data === null) {
                    ErrorHandler.showToast('Invalid JSON structure: expected object', 'error');
                    return false;
                }

                // Check for required categories (optional - adjust based on your needs)
                const categories = Object.keys(data);
                if (categories.length === 0) {
                    ErrorHandler.showToast('JSON file is empty', 'error');
                    return false;
                }

                // Validate each category contains an array
                for (const [category, items] of Object.entries(data)) {
                    if (!Array.isArray(items)) {
                        ErrorHandler.showToast(`Invalid structure: "${category}" must be an array`, 'error');
                        return false;
                    }

                    // Validate items in category have required fields
                    for (const item of items) {
                        if (!item.name) {
                            ErrorHandler.showToast(`Invalid item in "${category}": missing name field`, 'error');
                            return false;
                        }
                    }
                }

                return true;
            },

            // Show confirmation modal before import
            showConfirmationModal(importedData) {
                return new Promise((resolve) => {
                    // Calculate statistics and get diff
                    const stats = this.calculateStats(importedData);
                    const diff = this.calculateDiff(importedData);

                    // Create modal
                    const modal = document.createElement('div');
                    modal.className = 'publish-modal-overlay';
                    modal.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0, 0, 0, 0.7);
                backdrop-filter: blur(4px);
                z-index: 10000;
                display: flex;
                align-items: center;
                justify-content: center;
                opacity: 0;
                transition: opacity 0.3s ease;
            `;

                    const content = document.createElement('div');
                    content.className = 'delete-modal';
                    content.style.cssText = `
                max-width: 90%;
                width: 600px;
                padding: 0;
                overflow: hidden;
                max-height: 80vh;
                display: flex;
                flex-direction: column;
            `;

                    // Generate diff HTML
                    const diffHTML = this.generateDiffHTML(diff);

                    content.innerHTML = `
                <div style="padding: 20px; border-bottom: 1px solid var(--shade, #374151); 
                            background: linear-gradient(135deg, rgba(59, 130, 246, 0.1), rgba(147, 51, 234, 0.1));">
                    <h2 style="margin: 0; font-size: 24px; color: white; display: flex; align-items: center; gap: 10px;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="12" y1="18" x2="12" y2="12"></line>
                            <line x1="9" y1="15" x2="15" y2="15"></line>
                        </svg>
                        Import JSON Data
                    </h2>
                    <p style="margin: 8px 0 0 0; color: #fbbf24; font-weight: 500;">
                        ⚠️ This will replace all current data
                    </p>
                    <p style="margin: 4px 0 0 0; color: #3b82f6; font-size: 13px;">
                        ℹ️ You'll need to publish after importing to save changes to the server
                    </p>
                </div>
                
                <div style="padding: 20px; overflow-y: auto; flex: 1;">
                    <div style="background: rgba(59, 130, 246, 0.1); border: 1px solid rgba(59, 130, 246, 0.3); 
                                border-radius: 8px; padding: 12px; margin-bottom: 16px;">
                        <h3 style="margin: 0 0 8px 0; color: #3b82f6; font-size: 14px;">Import Statistics:</h3>
                        <div style="color: #d1d5db; font-size: 14px;">
                            <div>• Total Items: ${stats.totalItems}</div>
                            <div>• New Items: ${stats.newItems}</div>
                            <div>• Removed Items: ${stats.removedItems}</div>
                            <div>• Unchanged Items: ${stats.unchangedItems}</div>
                        </div>
                    </div>
                    
                    ${diffHTML}
                    
                    <div style="background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); 
                                border-radius: 8px; padding: 12px; margin-top: 16px;">
                        <strong style="color: #fbbf24;">Current Data:</strong>
                        <div style="color: #9ca3af; margin-top: 4px; font-size: 14px;">
                            • ${state.allItems.length} total items
                            • All unsaved changes will be lost
                        </div>
                    </div>
                </div>
                
                <div style="border-top: 1px solid var(--shade, #374151); padding: 16px; 
                            display: flex; gap: 12px; justify-content: flex-end;">
                    <button class="small-btn ghost" id="cancel-import">Cancel</button>
                    <button class="small-btn" id="confirm-import" style="background: linear-gradient(135deg, #3b82f6, #9333ea);">
                        Import & Replace
                    </button>
                </div>
            `;

                    modal.appendChild(content);
                    document.body.appendChild(modal);

                    // Animate in
                    requestAnimationFrame(() => {
                        modal.style.opacity = '1';
                    });

                    // Event handlers
                    document.getElementById('cancel-import').onclick = () => {
                        modal.style.opacity = '0';
                        setTimeout(() => modal.remove(), 300);
                        resolve(false);
                    };

                    document.getElementById('confirm-import').onclick = () => {
                        modal.style.opacity = '0';
                        setTimeout(() => modal.remove(), 300);
                        resolve(true);
                    };

                    // Close on escape
                    const escHandler = (e) => {
                        if (e.key === 'Escape') {
                            modal.style.opacity = '0';
                            setTimeout(() => modal.remove(), 300);
                            document.removeEventListener('keydown', escHandler);
                            resolve(false);
                        }
                    };
                    document.addEventListener('keydown', escHandler);
                });
            },

            // Calculate statistics about imported data
            calculateStats(data) {
                const currentItems = Object.values(state.jsData).flat();
                const importedItems = Object.values(data).flat();

                const currentItemNames = new Set(currentItems.map(item => item.name));
                const importedItemNames = new Set(importedItems.map(item => item.name));

                const newItems = [...importedItemNames].filter(name => !currentItemNames.has(name));
                const removedItems = [...currentItemNames].filter(name => !importedItemNames.has(name));
                const unchangedItems = [...currentItemNames].filter(name => importedItemNames.has(name));

                return {
                    totalItems: importedItems.length,
                    newItems: newItems.length,
                    removedItems: removedItems.length,
                    unchangedItems: unchangedItems.length
                };
            },

            // Calculate detailed diff between current and imported data
            calculateDiff(importedData) {
                const diff = {
                    added: {},
                    removed: {},
                    unchanged: {}
                };

                // Get all categories from both datasets
                const allCategories = new Set([
                    ...Object.keys(state.jsData),
                    ...Object.keys(importedData)
                ]);

                for (const category of allCategories) {
                    const currentItems = state.jsData[category] || [];
                    const importedItems = importedData[category] || [];

                    const currentNames = new Set(currentItems.map(item => item.name));
                    const importedNames = new Set(importedItems.map(item => item.name));

                    // Find added items in this category
                    const addedInCategory = importedItems
                        .filter(item => !currentNames.has(item.name))
                        .map(item => item.name);

                    if (addedInCategory.length > 0) {
                        diff.added[category] = addedInCategory;
                    }

                    // Find removed items in this category
                    const removedInCategory = currentItems
                        .filter(item => !importedNames.has(item.name))
                        .map(item => item.name);

                    if (removedInCategory.length > 0) {
                        diff.removed[category] = removedInCategory;
                    }

                    // Find unchanged items in this category
                    const unchangedInCategory = currentItems
                        .filter(item => importedNames.has(item.name))
                        .map(item => item.name);

                    if (unchangedInCategory.length > 0) {
                        diff.unchanged[category] = unchangedInCategory;
                    }
                }

                return diff;
            },

            // Generate HTML for diff display
            generateDiffHTML(diff) {
                let html = '';

                // Show removed items
                if (Object.keys(diff.removed).length > 0) {
                    html += `
                <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); 
                            border-radius: 8px; padding: 12px; margin-bottom: 12px;">
                    <h3 style="margin: 0 0 8px 0; color: #ef4444; font-size: 14px; display: flex; align-items: center; gap: 6px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="8" y1="12" x2="16" y2="12"></line>
                        </svg>
                        Removed Items (${Object.values(diff.removed).flat().length})
                    </h3>
                    <div style="color: #fca5a5; font-size: 13px; max-height: 150px; overflow-y: auto;">
                        ${this.formatDiffList(diff.removed)}
                    </div>
                </div>
            `;
                }

                // Show added items
                if (Object.keys(diff.added).length > 0) {
                    html += `
                <div style="background: rgba(34, 197, 94, 0.1); border: 1px solid rgba(34, 197, 94, 0.3); 
                            border-radius: 8px; padding: 12px; margin-bottom: 12px;">
                    <h3 style="margin: 0 0 8px 0; color: #22c55e; font-size: 14px; display: flex; align-items: center; gap: 6px;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="16"></line>
                            <line x1="8" y1="12" x2="16" y2="12"></line>
                        </svg>
                        New Items (${Object.values(diff.added).flat().length})
                    </h3>
                    <div style="color: #86efac; font-size: 13px; max-height: 150px; overflow-y: auto;">
                        ${this.formatDiffList(diff.added)}
                    </div>
                </div>
            `;
                }

                if (!html) {
                    html = `
                <div style="background: rgba(156, 163, 175, 0.1); border: 1px solid rgba(156, 163, 175, 0.3); 
                            border-radius: 8px; padding: 12px; margin-bottom: 12px;">
                    <p style="margin: 0; color: #9ca3af; text-align: center;">No changes detected</p>
                </div>
            `;
                }

                return html;
            },

            // Format diff list as nested bullets
            formatDiffList(items) {
                let html = '<ul style="margin: 0; padding-left: 20px; list-style: disc;">';

                for (const [category, categoryItems] of Object.entries(items)) {
                    html += `
                <li style="margin-bottom: 6px;">
                    <strong>${category}</strong>
                    <ul style="margin: 4px 0 0 0; padding-left: 20px; list-style: circle;">
                        ${categoryItems.map(item =>
                        `<li style="margin: 2px 0;">${this.escapeHtml(item)}</li>`
                    ).join('')}
                    </ul>
                </li>
            `;
                }

                html += '</ul>';
                return html;
            },

            // Escape HTML to prevent XSS
            escapeHtml(text) {
                const map = {
                    '&': '&amp;',
                    '<': '&lt;',
                    '>': '&gt;',
                    '"': '&quot;',
                    "'": '&#039;'
                };
                return text.replace(/[&<>"']/g, m => map[m]);
            },

            // Apply imported data to state
            applyImportedData(data) {
                // Clear change tracking


                // Get current server state to compare against
                const serverItems = new Set();
                ChangeTracker.originalItems.forEach((_, itemName) => {
                    serverItems.add(itemName);
                });

                // Update state with imported data
                state.jsData = JSON.parse(JSON.stringify(data)); // Deep clone to avoid reference issues
                state.allItems = Object.values(state.jsData).flat();

                // Mark all imported items as changes
                const importedItems = new Set();
                state.allItems.forEach(item => {
                    importedItems.add(item.name);

                    // If this item wasn't in the original server data, mark as new
                    if (!serverItems.has(item.name)) {
                        ChangeTracker.markAsNew(item.name);
                    } else {
                        // If it exists, check if it's different and mark as modified
                        const originalJson = ChangeTracker.originalItems.get(item.name);
                        if (originalJson) {
                            const original = JSON.parse(originalJson);
                            if (ChangeTracker.compareItems(original, item)) {
                                ChangeTracker.modifiedItems.add(item.name);
                            }
                        }
                    }
                });

                // Mark items that were on server but not in import as deleted
                serverItems.forEach(itemName => {
                    if (!importedItems.has(itemName)) {
                        const originalJson = ChangeTracker.originalItems.get(itemName);
                        if (originalJson) {
                            ChangeTracker.markAsDeleted(itemName, JSON.parse(originalJson));
                        }
                    }
                });

                // Reset filters and pagination
                state.currentPage = 1;
                state.filters = {
                    search: '',
                    category: 'all',
                    gamenightOnly: false,
                    sort: 'default',
                    showPrices: false,
                    newestOnly: false,
                    searchDescriptions: false
                };

                // Update UI
                UI.renderFilterControls();
                UI.renderShops();
                UI.renderItems();

                // Clear undo/redo history since we have new data
                UndoRedoManager.clear();

                // Update visual highlights to show all the changes
                ChangeTracker.updateHighlights();

                // Show a toast with change count
                const changes = ChangeTracker.getAllChanges();
                const totalChanges = changes.newItems.length + changes.modifiedItems.length + changes.deletedItems.length;
                if (totalChanges > 0) {
                    ErrorHandler.showToast(`✓ Imported with ${totalChanges} change${totalChanges !== 1 ? 's' : ''} ready to publish`, 'success');
                };
            }
        };
