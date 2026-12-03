/* Admin panel, part 12 of 16: Publishing changes.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Enhanced Publish Manager
        // ============================
        const PublishManager = {
            // Generate a diff summary of all changes
            generateChangeSummary() {
                const changes = {
                    modified: [],
                    added: [],
                    removed: []
                };

                // Process new items
                ChangeTracker.newItems.forEach(itemName => {
                    const currentItem = state.allItems.find(i => i.name === itemName);
                    if (currentItem) {
                        changes.added.push({
                            name: itemName,
                            item: currentItem
                        });
                    }
                });

                // Process modified items
                ChangeTracker.modifiedItems.forEach(itemName => {
                    const currentItem = state.allItems.find(i => i.name === itemName);
                    const originalJson = ChangeTracker.originalItems.get(itemName);

                    if (currentItem && originalJson) {
                        const originalItem = JSON.parse(originalJson);
                        const itemChanges = this.compareItems(originalItem, currentItem);

                        if (itemChanges.length > 0) {
                            changes.modified.push({
                                name: itemName,
                                changes: itemChanges,
                                original: originalItem,
                                current: currentItem
                            });
                        }
                    }
                });

                // Process deleted items
                ChangeTracker.deletedItems.forEach((originalStateJson, itemName) => {
                    const originalItem = typeof originalStateJson === 'string'
                        ? JSON.parse(originalStateJson)
                        : originalStateJson;

                    changes.removed.push({
                        name: itemName,
                        item: originalItem
                    });
                });

                return changes;
            },

            // Compare two items and return list of changes
            compareItems(original, current) {
                const changes = [];
                const fields = ['name', 'img', 'svg', 'price', 'from', 'price/code/rarity',
                    'weekly', 'weeklystar', 'new', 'retired', 'premium', 'tradable', 'removed', 'unstable', 'demand', 'demand_updated_at', 'credits', 'lore', 'alias', 'quantity'];

                fields.forEach(field => {
                    // Use hasOwnProperty to check if field exists, or get undefined
                    const oldVal = this.normalizeValue(field, original.hasOwnProperty(field) ? original[field] : undefined);
                    const newVal = this.normalizeValue(field, current.hasOwnProperty(field) ? current[field] : undefined);

                    if (oldVal !== newVal) {
                        changes.push({
                            field,
                            oldValue: original.hasOwnProperty(field) ? original[field] : undefined,
                            newValue: current.hasOwnProperty(field) ? current[field] : undefined,
                            display: this.formatFieldChange(field, original.hasOwnProperty(field) ? original[field] : undefined, current.hasOwnProperty(field) ? current[field] : undefined)
                        });
                    }
                });

                // Price history (edited via the Price History editor) isn't a scalar field, so
                // compare it separately. Without this a history-only edit yields an empty diff and
                // the item silently drops out of the publish summary ("No changes to publish").
                const phStr = (arr) => JSON.stringify(
                    (Array.isArray(arr) ? arr : []).map(p => ({
                        price: Number(p.price) || 0,
                        timestamp: Number(p.timestamp) || 0
                    }))
                );
                if (phStr(original.priceHistory) !== phStr(current.priceHistory)) {
                    const oldCount = Array.isArray(original.priceHistory) ? original.priceHistory.length : 0;
                    const newCount = Array.isArray(current.priceHistory) ? current.priceHistory.length : 0;
                    changes.push({
                        field: 'priceHistory',
                        oldValue: oldCount,
                        newValue: newCount,
                        display: `Price history updated (${oldCount} → ${newCount} point${newCount !== 1 ? 's' : ''})`
                    });
                }

                return changes;
            },

            normalizeValue(field, value) {
                if (field === 'price') {
                    if (!value || value === '' || value === 'N/A' || value === 'undefined') {
                        return '0';
                    }
                    return String(value);
                }
                // Normalize demand_updated_at for comparison (handle null/undefined)
                if (field === 'demand_updated_at') {
                    if (value === null || value === undefined) {
                        return null;
                    }
                    // Convert to number for comparison
                    return typeof value === 'number' ? value : parseInt(value) || null;
                }
                return value;
            },

            formatFieldChange(field, oldValue, newValue) {
                const formatters = {
                    'img': (old, val) => {
                        const getFilename = (url) => {
                            if (!url) return 'none';
                            const parts = url.split('/');
                            return parts[parts.length - 1] || url;
                        };
                        return `Image: ${getFilename(old)} → ${getFilename(val)}`;
                    },
                    'svg': (old, val) => `SVG code updated`,
                    'price': (old, val) => `RAP: ${old || '0'} → ${val || '0'}`,
                    'from': (old, val) => `Description changed`,
                    'price/code/rarity': (old, val) => `Price/Code/Rarity changed`,
                    'weekly': (old, val) => val ? '✓ Added to Weekly Shop' : '✗ Removed from Weekly Shop',
                    'weeklystar': (old, val) => val ? '✓ Added to Star Shop' : '✗ Removed from Star Shop',
                    'new': (old, val) => val ? '✓ Marked as New' : '✗ Unmarked as New',
                    'retired': (old, val) => val ? '✓ Marked as Retired' : '✗ Unmarked as Retired',
                    'removed': (old, val) => val ? '✓ Marked as Removed' : '✗ Unmarked as Removed',
                    'premium': (old, val) => val ? '✓ Marked as Plus' : '✗ Unmarked as Plus',
                    'tradable': (old, val) => !val ? '✓ Marked as Untradable' : '✗ Marked as Tradable',
                    'unstable': (old, val) => val ? '✓ Marked as Unstable' : '✗ Unmarked as Unstable',
                    'name': (old, val) => `Name: "${old}" → "${val}"`,
                    'demand': (old, val) => {
                        const labels = ['Terrible', 'Bad', 'Low', 'Average', 'Good', 'High'];
                        const oldLabel = labels[old || 0];
                        const newLabel = labels[val || 0];
                        return `Demand: ${oldLabel} (${old || 0}★) → ${newLabel} (${val || 0}★)`;
                    },
                    'demand_updated_at': (old, val) => {
                        const formatDate = (timestamp) => {
                            if (!timestamp) return 'Never';
                            const date = new Date(typeof timestamp === 'number' 
                                ? (timestamp < 10000000000 ? timestamp * 1000 : timestamp)
                                : timestamp);
                            return date.toLocaleDateString();
                        };
                        return `Demand updated: ${formatDate(old)} → ${formatDate(val)}`;
                    },
                    'credits': (old, val) => {
                        const oldText = old ? (old.length > 30 ? old.substring(0, 30) + '...' : old) : '(empty)';
                        const newText = val ? (val.length > 30 ? val.substring(0, 30) + '...' : val) : '(empty)';
                        return `Credits: "${oldText}" → "${newText}"`;
                    },
                    'lore': (old, val) => {
                        const oldText = old ? (old.length > 30 ? old.substring(0, 30) + '...' : old) : '(empty)';
                        const newText = val ? (val.length > 30 ? val.substring(0, 30) + '...' : val) : '(empty)';
                        return `Lore: "${oldText}" → "${newText}"`;
                    },
                    'alias': (old, val) => {
                        const oldText = old ? (old.length > 30 ? old.substring(0, 30) + '...' : old) : '(empty)';
                        const newText = val ? (val.length > 30 ? val.substring(0, 30) + '...' : val) : '(empty)';
                        return `Alias: "${oldText}" → "${newText}"`;
                    },
                    'quantity': (old, val) => {
                        const oldText = old ? (old.length > 30 ? old.substring(0, 30) + '...' : old) : '(empty)';
                        const newText = val ? (val.length > 30 ? val.substring(0, 30) + '...' : val) : '(empty)';
                        return `Quantity: "${oldText}" → "${newText}"`;
                    }
                };

                return formatters[field] ? formatters[field](oldValue, newValue) : `${field}: ${oldValue} → ${newValue}`;
            },

            // Show the publish preview modal
            async showPublishModal() {
                const changes = this.generateChangeSummary();
                const totalChanges = changes.modified.length + changes.added.length + changes.removed.length;

                if (totalChanges === 0) {
                    ErrorHandler.showToast('No changes to publish', 'error');
                    return;
                }

                // Create modal
                const modal = this.createModal(changes, totalChanges);
                document.body.appendChild(modal);

                // Animate in
                requestAnimationFrame(() => {
                    modal.style.opacity = '1';
                    DOM.get('publishModalContent').style.transform = 'scale(1)';
                });
            },

            createModal(changes, totalChanges) {
                const modal = document.createElement('div');
                modal.className = 'publish-modal-overlay';
                modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            backdrop-filter: blur(4px);
            bottom: 0;
            background: rgba(0, 0, 0, 0.7);
            z-index: 10000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            transition: opacity 0.3s ease;
        `;

                const content = document.createElement('div');
                content.className = 'delete-modal';
                content.id = "publishModalContent";
                content.style.cssText = `
            max-width: 90%;
            width: 600px;
            padding: 0px;
            overflow: clip;
        `;

                // Header
                const header = document.createElement('div');
                header.style.cssText = `
            padding: 20px;
            border-bottom: 1px solid var(--shade, #374151);
            background: linear-gradient(135deg, rgb(255 255 255 / 10%), rgb(39 118 215 / 10%));
        `;
                header.innerHTML = `
            <h2 style="margin: 0; font-size: 24px; color: white; display: flex; align-items: center; gap: 10px;">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="12" y1="18" x2="12" y2="12"></line>
                    <line x1="9" y1="15" x2="15" y2="15"></line>
                </svg>
                Review Changes
            </h2>
            <p style="margin: 8px 0 0 0; color: #9ca3af;">
                ${totalChanges} change${totalChanges !== 1 ? 's' : ''} ready to publish
            </p>
        `;

                // Body with changes list
                const body = document.createElement('div');
                body.style.cssText = `
            flex: 1;
            overflow-y: auto;
            padding: 20px 20px 0px;
            max-height: 400px;
        `;
                body.innerHTML = this.renderChanges(changes);

                // Footer with actions
                const footer = document.createElement('div');
                footer.style.cssText = `
            border-top: 1px solid var(--shade, #374151);
            display: flex;
            gap: 12px;
            padding: 17px;
            justify-content: flex-end;
            align-items: center;
        `;

                // Version conflict warning (hidden by default)
                const conflictWarning = document.createElement('div');
                conflictWarning.id = 'conflict-warning';
                conflictWarning.style.cssText = `
            flex: 1;
            color: #fbbf24;
            display: none;
            font-size: 14px;
            align-items: center;
            gap: 8px;
        `;
                conflictWarning.innerHTML = `
            <span style="display: flex; align-items: center; gap: 6px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                    <line x1="12" y1="9" x2="12" y2="13"></line>
                    <line x1="12" y1="17" x2="12.01" y2="17"></line>
                </svg>
                Newer version exists
            </span>
            <label style="display: flex; align-items: center; gap: 4px; cursor: pointer;">
                <input type="checkbox" id="force-overwrite" style="cursor: pointer;">
                <span style="font-size: 13px;">Force overwrite</span>
            </label>
        `;

                const cancelBtn = document.createElement('button');
                cancelBtn.textContent = 'Cancel';
                cancelBtn.className = 'small-btn ghost';
                cancelBtn.onclick = () => this.closeModal(modal);

                const publishBtn = document.createElement('button');
                publishBtn.textContent = 'Publish Changes';
                publishBtn.className = 'small-btn';
                publishBtn.onclick = () => this.handlePublish(modal);

                footer.appendChild(conflictWarning);
                footer.appendChild(cancelBtn);
                footer.appendChild(publishBtn);

                content.appendChild(header);
                content.appendChild(body);
                content.appendChild(footer);
                modal.appendChild(content);

                // Close on backdrop click
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        this.closeModal(modal);
                    }
                });

                // Close on Escape key
                const escHandler = (e) => {
                    if (e.key === 'Escape') {
                        this.closeModal(modal);
                        document.removeEventListener('keydown', escHandler);
                    }
                };
                document.addEventListener('keydown', escHandler);

                return modal;
            },

            renderChanges(changes) {
                let html = '';

                // Added items (show first for better visibility)
                if (changes.added.length > 0) {
                    html += `<div style="margin-bottom: 24px;">
                <h3 style="color: #10b981; margin: 0 0 12px 0; font-size: 16px; display: flex; align-items: center; gap: 8px;">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="16"></line>
                        <line x1="8" y1="12" x2="16" y2="12"></line>
                    </svg>
                    New Items (${changes.added.length})
                </h3>
                <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); 
                            border-radius: 8px; padding: 12px;">`;

                    changes.added.forEach(item => {
                        html += `<div style="color: #d1d5db; margin: 4px 0;">• ${item.name}</div>`;
                    });

                    html += `</div></div>`;
                }

                // Modified items
                if (changes.modified.length > 0) {
                    html += `
                <div style="margin-bottom: 24px;">
                    <h3 style="color: #fbbf24; margin: 0 0 12px 0; font-size: 16px; display: flex; align-items: center; gap: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                        </svg>
                        Modified Items (${changes.modified.length})
                    </h3>`;

                    changes.modified.forEach(item => {
                        html += `<div style="background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); 
                        border-radius: 8px; padding: 12px; margin-bottom: 12px;">
                    <div style="font-weight: 600; margin-bottom: 8px; color: white;">
                        ${item.name}
                    </div>
                    <ul style="margin: 0; padding-left: 20px; color: #d1d5db; font-size: 14px;">`;

                        item.changes.forEach(change => {
                            html += `<li style="margin: 4px 0;">${change.display}</li>`;
                        });

                        html += `</ul></div>`;
                    });

                    html += '</div>';
                }

                // Removed items
                if (changes.removed.length > 0) {
                    html += `
                <div style="margin-bottom: 24px;">
                    <h3 style="color: #ef4444; margin: 0 0 12px 0; font-size: 16px; display: flex; align-items: center; gap: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="8" y1="12" x2="16" y2="12"></line>
                        </svg>
                        Removed Items (${changes.removed.length})
                    </h3>
                    <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); 
                                border-radius: 8px; padding: 12px;">`;

                    changes.removed.forEach(item => {
                        html += `<div style="color: #d1d5db; margin: 4px 0;">• ${item.name}</div>`;
                    });

                    html += `</div></div>`;
                }

                return html || '<p style="color: #9ca3af;">No changes to display</p>';
            },

            async handlePublish(modal) {
                UpdateChecker.stop();
                const publishBtn = modal.querySelector('button:last-child');
                const conflictWarning = modal.querySelector('#conflict-warning');
                const forceCheckbox = modal.querySelector('#force-overwrite');

                publishBtn.disabled = true;
                publishBtn.textContent = 'Publishing...';

                try {
                    const response = await API.saveData();

                    if (response.status === 409) {
                        // Version conflict detected
                        conflictWarning.style.display = 'flex';
                        publishBtn.textContent = 'Retry Publish';
                        publishBtn.disabled = false;

                        if (forceCheckbox && forceCheckbox.checked) {
                            // Force overwrite - reload items first to get latest updated_at, then retry
                            ErrorHandler.showToast('Reloading latest data...', 'info');
                            await API.loadData();
                            ChangeTracker.initializeOriginals();
                            
                            const forceResponse = await API.saveData();

                            if (forceResponse.ok) {
                                this.showSuccess(modal);
                                setTimeout(() => location.reload(), 1000);
                            } else {
                                const errorData = await forceResponse.text();
                                throw new Error(errorData || 'Force save failed');
                            }
                        }
                    } else if (response.ok) {
                        // Clear change tracking after successful publish
                        ChangeTracker.initializeOriginals();

                        this.showSuccess(modal);
                        setTimeout(() => location.reload(), 3500);
                    } else {
                        // Handle non-OK responses
                        let errorMessage = `Server error: ${response.status}`;
                        try {
                            const errorData = await response.text();
                            const errorJson = JSON.parse(errorData);
                            errorMessage = errorJson.error || errorJson.message || errorMessage;
                            
                            // Show detailed error if there are specific item errors
                            if (errorJson.errors && errorJson.errors.length > 0) {
                                const errorList = errorJson.errors.slice(0, 5).map(e => 
                                    `• ${e.item}: ${e.error}`
                                ).join('\n');
                                errorMessage = `${errorMessage}\n\n${errorList}${errorJson.errors.length > 5 ? `\n... and ${errorJson.errors.length - 5} more` : ''}`;
                            }
                        } catch (e) {
                            // If parsing fails, use default message
                        }
                        throw new Error(errorMessage);
                    }
                } catch (error) {
                    // Show proper error modal instead of just a toast
                    this.showErrorModal(modal, error.message);
                    publishBtn.disabled = false;
                    publishBtn.textContent = 'Retry Publish';
                }
            },

            showErrorModal(currentModal, errorMessage) {
                // Hide the current modal content
                const content = currentModal.querySelector('.delete-modal') || DOM.get('publishModalContent');

                // Create error display
                content.innerHTML = `
            <div style="padding: 40px; text-align: center;">
                <div style="font-size: 64px; margin-bottom: 20px; display: flex; justify-content: center;">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10" fill="#ef444420"></circle>
                        <line x1="15" y1="9" x2="9" y2="15"></line>
                        <line x1="9" y1="9" x2="15" y2="15"></line>
                    </svg>
                </div>
                <h2 style="color: #ef4444; margin: 0 0 12px 0;">Publish Failed</h2>
                <div style="background: rgba(239, 68, 68, 0.1); 
                            border: 1px solid rgba(239, 68, 68, 0.3); 
                            border-radius: 8px; 
                            padding: 16px; 
                            margin: 20px 0;
                            text-align: left;">
                    <strong style="color: #fbbf24;">Error Details:</strong>
                    <p style="color: #d1d5db; margin: 8px 0 0 0; word-break: break-word;">
                        ${Utils.escapeHtml(errorMessage)}
                    </p>
                </div>
                <div style="display: flex; gap: 12px; justify-content: center; margin-top: 24px;">
                    <button class="small-btn ghost" onclick="location.reload()">
                        Refresh Page
                    </button>
                    <button class="small-btn" onclick="this.closest('.publish-modal-overlay').remove()">
                        Close & Try Again
                    </button>
                </div>
                <p style="color: #9ca3af; margin: 16px 0 0 0; font-size: 12px;">
                    Your changes have not been lost. You can try publishing again.
                </p>
            </div>`;
            },

            showSuccess(modal) {
                const content = DOM.get('publishModalContent');
                content.innerHTML = `
            <div style="padding: 60px; text-align: center;">
                <div style="font-size: 64px; margin-bottom: 20px; display: flex; justify-content: center;">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10" fill="#10b98120"></circle>
                        <polyline points="9 11 12 14 15 10"></polyline>
                    </svg>
                </div>
                <h2 style="color: white; margin: 0 0 12px 0;">Changes Published!</h2>
                <p style="color: #9ca3af;">The catalog has been updated successfully.</p>
            </div>`;
            },

            closeModal(modal) {
                DOM.get('publishModalContent').style.transform = 'scale(0.9)';
                modal.style.opacity = '0';
                setTimeout(() => modal.remove(), 300);
            },

            // Initialize - replace the current publish button handler
            init() {
                const publishBtn = DOM.get('publish-btn');
                if (!publishBtn) return;

                // Remove old handler and add new one
                const newBtn = publishBtn.cloneNode(true);
                publishBtn.parentNode.replaceChild(newBtn, publishBtn);

                newBtn.addEventListener('click', () => {
                    this.showPublishModal();
                });

                // Update the button text to indicate new behavior
                newBtn.innerHTML = '<span class="rocket-icon"></span><span class="publish-label">Review & Publish</span>';
            }
        };
