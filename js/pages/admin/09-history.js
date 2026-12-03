/* Admin panel, part 9 of 16: Change history view.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // History Manager
        // ============================
        const HistoryManager = {
            // Configuration constants
            ICONS: {
                true: '<span class="typeicon green">✓</span>',
                false: '<span class="typeicon red">✗</span>',
                price: '<span class="typeicon price">$</span>',
                added: '<span style="font-family: \'Segoe UI Symbol\', sans-serif;" class="typeicon green">➕</span>',
                removed: '<span style="font-family: \'Segoe UI Symbol\', sans-serif;" class="typeicon red">➖</span>'
            },

            BOOLEAN_FIELDS: ['weeklystar', 'weekly', 'new', 'retired', 'premium', 'tradable', 'removed'],

            SECTION_CONFIG: [
                ['Added Items', 'added'],
                ['Removed Items', 'removed'],
                ['Star Shop', 'weeklystar'],
                ['Weekly', 'weekly'],
                ['New', 'new'],
                ['Retired', 'retired'],
                ['Removed', 'removed'],
                ['Roblox Plus', 'premium'],
                ['Tradable', 'tradable'],
                ['Demand', 'demand'],
                ['Icon', 'img'],
                ['Text', 'svg'],
                ['RAP', 'price'],
                ['Description', 'from'],
                ['Price/Code/Rarity', 'price/code/rarity'],
                ['Credits', 'credits'],
                ['Lore', 'lore'],
                ['Alias', 'alias'],
                ['Quantity', 'quantity']
            ],

            // Pagination settings
            MAX_ENTRIES_PER_PAGE: 11,
            ENTRY_HEIGHT_THRESHOLD: 400,
            currentPage: 0,
            historyData: [],
            isAnimating: false,

            async load() {
                const container = DOM.get('history-list');
                UI.showLoading(container);

                try {
                    this.historyData = await API.loadHistory();
                    if (!Array.isArray(this.historyData) || this.historyData.length === 0) {
                        container.innerHTML = '<p>No history available.</p>';
                        return;
                    }

                    this.currentPage = 0;
                    this.renderPage(container, 'none');
                } catch (error) {
                    UI.showError(container, 'Failed to load history');
                }
            },

            renderPage(container, direction = 'none') {
                let wrapper = container.querySelector('.history-wrapper');
                if (!wrapper) {
                    wrapper = Utils.createElement('div', {
                        className: 'history-wrapper',
                        style: { position: 'relative', overflowX: 'hidden', overflowY: 'scroll', height: '400px' }
                    });
                    torn = Utils.createElement('div', {
                        className: 'torn-edge'
                    });
                    container.innerHTML = '';
                    container.appendChild(wrapper);
                    container.appendChild(torn);
                }

                const newInner = Utils.createElement('div', {
                    className: 'history-inner',
                    style: { position: 'absolute', width: '97%', top: '0', transition: 'transform 0.3s ease-in-out' }
                });

                this.historyData
                    .slice(this.currentPage * this.MAX_ENTRIES_PER_PAGE, (this.currentPage + 1) * this.MAX_ENTRIES_PER_PAGE)
                    .forEach(entry => this.renderEntry(entry, newInner));

                wrapper.appendChild(newInner);
            },

            addPaginationControls(wrapper) {
                const totalPages = Math.ceil(this.historyData.length / this.MAX_ENTRIES_PER_PAGE);
                const controls = Utils.createElement('div', {
                    className: 'pagination-controls',
                    style: { position: 'absolute', bottom: '10px', right: '10px', display: 'flex', flexDirection: 'column', alignItems: 'center' }
                });

                const upBtn = Utils.createElement('button', {
                    className: `small-btn ghost ${this.currentPage === 0 || this.isAnimating ? 'disabled' : ''}`,
                    innerHTML: '↑',
                    onClick: () => {
                        if (this.currentPage > 0 && !this.isAnimating) {
                            this.currentPage--;
                        }
                    }
                });

                const pageIndicator = Utils.createElement('span', {
                    textContent: `${this.currentPage + 1}/${totalPages}`,
                    style: { margin: '5px 0', fontSize: '12px', color: '#fff', textShadow: 'rgb(0, 0, 0) 1px 1px, rgb(0, 0, 0) 1px -1px, rgb(0, 0, 0) -1px 1px, rgb(0, 0, 0) -1px -1px, rgb(0, 0, 0) 0px -2px, rgb(0, 0, 0) 0px 1px' }
                });

                const downBtn = Utils.createElement('button', {
                    className: `small-btn ghost ${this.currentPage >= totalPages - 1 || this.isAnimating ? 'disabled' : ''}`,
                    innerHTML: '↓',
                    onClick: () => {
                        if (this.currentPage < totalPages - 1 && !this.isAnimating) {
                            this.currentPage++;
                        }
                    }
                });

                if (this.currentPage === 0) {
                    upBtn.style.opacity = '0.5';
                }

                if (this.currentPage === totalPages - 1) {
                    downBtn.style.opacity = '0.5';
                }

                controls.appendChild(upBtn);
                controls.appendChild(pageIndicator);
                controls.appendChild(downBtn);
                wrapper.parentElement.appendChild(controls);
            },

            formatTime(timestamp) {
                const ts = new Date(timestamp);
                const now = new Date();
                const diff = now - ts;

                const seconds = Math.floor(diff / 1000);
                const minutes = Math.floor(diff / 60000);
                const hours = Math.floor(diff / 3600000);
                const days = Math.floor(diff / 86400000);
                const weeks = Math.floor(days / 7);
                const months = Math.floor(days / 30);
                const years = Math.floor(days / 365);

                if (seconds < 60) return 'just now';
                if (minutes < 60) return `${minutes}m ago`;
                if (hours < 24) return `${hours}h ago`;
                if (days === 1) return 'yesterday';
                if (days < 7) return `${days}d ago`;
                if (weeks < 4) return `${weeks}w ago`;
                if (months < 12) return `${months}mo ago`;
                return `${years}y ago`;
            },

            parseValue(value) {
                return (!value || value === 'undefined' || value === '') ? undefined : value;
            },

            parsePrice(value) {
                return (!value || value === 'undefined') ? "0" : value;
            },

            processBooleanChange(item, newVal) {
                return { item, value: newVal === 'true' };
            },

            processPriceChange(item, oldRaw, newRaw) {
                return {
                    item,
                    oldPrice: this.parsePrice(oldRaw),
                    newPrice: this.parsePrice(newRaw)
                };
            },

            processDemandChange(item, oldRaw, newRaw) {
                return {
                    item,
                    oldDemand: parseInt(oldRaw) || 0,
                    newDemand: parseInt(newRaw) || 0
                };
            },

            processDescriptionChange(item, oldVal, newVal) {
                return { item, oldDesc: oldVal, newDesc: newVal };
            },

            formatBooleanItem(item) {
                return `${this.ICONS[item.value]} <strong>[${item.item}]</strong>`;
            },

            formatPriceItem(item) {
                return `${this.ICONS.price} <strong>[${item.item}]</strong> <span class="old strike">${item.oldPrice}</span> → <span class="new">${item.newPrice}</span>`;
            },

            formatpoopItem(item) {
                return `<strong>[${item.item}]</strong> <span class="old strike">${item.oldDesc}</span> → <span class="new">${item.newDesc}</span>`;
            },

            formatDemandItem(item) {
                const labels = ['Terrible', 'Bad', 'Low', 'Average', 'Good', 'High'];
                const oldDemand = item.oldDemand || 0;
                const newDemand = item.newDemand || 0;
                const oldLabel = labels[oldDemand];
                const newLabel = labels[newDemand];
                const starIcon = '<span class="typeicon" style="color: #ffd700;">★</span>';
                return `${starIcon} <strong>[${item.item}]</strong> <span class="old strike">${oldLabel} (${oldDemand}★)</span> → <span class="new">${newLabel} (${newDemand}★)</span>`;
            },

            formatDescriptionItem(item) {
                const oldLines = (item.oldDesc || "").split(/<br>|\n/).map(s => s.trim()).filter(Boolean);
                const newLines = (item.newDesc || "").split(/<br>|\n/).map(s => s.trim()).filter(Boolean);
                const maxLines = Math.max(oldLines.length, newLines.length);

                let output = `<strong>[${item.item}]</strong><br>`;

                for (let i = 0; i < maxLines; i++) {
                    const oldLine = oldLines[i];
                    const newLine = newLines[i];

                    if (oldLine === newLine) {
                        output += `&nbsp;&nbsp;⨽&nbsp;${oldLine}<br>`;
                    } else if (oldLine && newLine) {
                        output += `&nbsp;&nbsp;⨽&nbsp;<span class="amber">${oldLine}</span> → <span class="amber">${newLine}</span><br>`;
                    } else if (oldLine && !newLine) {
                        output += `&nbsp;&nbsp;⨽&nbsp;<span class="old">${oldLine} 🗙</span><br>`;
                    } else if (!oldLine && newLine) {
                        output += `&nbsp;&nbsp;⨽&nbsp;<span class="new">${newLine} +</span><br>`;
                    }
                }

                return output;
            },

            formatImageItem(item) {
                const getFilename = (url) => {
                    if (!url) return 'none';
                    const parts = url.split('/');
                    return parts[parts.length - 1];
                };

                const oldFile = getFilename(item.oldImg);
                const newFile = getFilename(item.newImg);

                // If filename is the same, it's just a domain change
                if (oldFile === newFile) {
                    const oldDomain = item.oldImg.split('/')[2] || 'old source';
                    const newDomain = item.newImg.split('/')[2] || 'new source';
                    return `<strong>[${item.item}]</strong> moved: ${oldDomain} → ${newDomain}`;
                }

                return `<strong>[${item.item}]</strong> <span class="old">${oldFile}</span> → <span class="new">${newFile}</span>`;
            },

            formatSvgItem(item) {
                return `<strong>[${item.item}]</strong> updated SVG`;
            },

            formatAddedItem(item) {
                return `${this.ICONS.added} <strong>${item.name}</strong>`;
            },

            formatRemovedItem(item) {
                return `${this.ICONS.removed} <strong>${item.name}</strong>`;
            },

            processChanges(diffLines) {
                const changes = Object.fromEntries([
                    ['added', []],
                    ['removed', []],
                    ...this.BOOLEAN_FIELDS.map(field => [field, []]),
                    ['price', []],
                    ['demand', []],
                    ['from', []],
                    ['price/code/rarity', []],
                    ['img', []],
                    ['svg', []],
                    ['credits', []],
                    ['lore', []],
                    ['alias', []],
                    ['quantity', []]
                ]);

                for (const line of diffLines) {
                    // Check for added items
                    const addedMatch = line.match(/^🆕\s+Added:\s+"([^"]+)"$/);
                    if (addedMatch) {
                        changes.added.push({ name: addedMatch[1] });
                        continue;
                    }

                    // Check for removed items
                    const removedMatch = line.match(/^❌\s+Removed:\s+"([^"]+)"$/);
                    if (removedMatch) {
                        changes.removed.push({ name: removedMatch[1] });
                        continue;
                    }

                    // Check for regular changes
                    const match = line.match(/^\[(.+?)\] ([\w\/]+): (.*) → (.*)$/);
                    if (!match) continue;

                    const [, item, fieldRaw, oldRaw, newRaw] = match;
                    const field = fieldRaw.toLowerCase();
                    const oldVal = this.parseValue(oldRaw);
                    const newVal = this.parseValue(newRaw);

                    if (this.BOOLEAN_FIELDS.includes(field) && (newRaw === 'true' || newRaw === 'false')) {
                        changes[field].push(this.processBooleanChange(item, newRaw));
                    } else if (field === 'price') {
                        changes.price.push(this.processPriceChange(item, oldRaw, newRaw));
                    } else if (field === 'demand') {
                        changes.demand.push(this.processDemandChange(item, oldRaw, newRaw));
                    } else if (field === 'from') {
                        changes.from.push(this.processDescriptionChange(item, oldVal, newVal));
                    } else if (field === 'price/code/rarity') {
                        changes['price/code/rarity'].push(this.processDescriptionChange(item, oldVal, newVal));
                    } else if (field === 'img') {  // ADD THIS
                        changes.img.push({ item, oldImg: oldRaw, newImg: newRaw });
                    } else if (field === 'svg') {  // ADD THIS
                        changes.svg.push({ item, oldImg: oldRaw, newImg: newRaw });
                    } else if (field === 'credits') {
                        changes.credits.push({ item, oldDesc: oldRaw || '', newDesc: newRaw || '' });
                    } else if (field === 'lore') {
                        changes.lore.push({ item, oldDesc: oldRaw || '', newDesc: newRaw || '' });
                    } else if (field === 'alias') {
                        changes.alias.push({ item, oldDesc: oldRaw || '', newDesc: newRaw || '' });
                    } else if (field === 'quantity') {
                        changes.quantity.push({ item, oldDesc: oldRaw || '', newDesc: newRaw || '' });
                    }
                }

                return changes;
            },

            createSection(title, items, formatterMethod) {
                if (!items.length) return null;

                const section = Utils.createElement('div', {
                    className: 'history-section'
                });

                const titleElement = Utils.createElement('h4', {
                    textContent: title,
                    className: 'section-title'
                });
                section.appendChild(titleElement);

                const list = Utils.createElement('ul', {
                    className: 'history-list'
                });

                items.forEach(item => {
                    const listItem = Utils.createElement('li', {
                        className: (title === 'Description' || title === 'Price/Code/Rarity') ? 'description-item' : 'list-item',
                        innerHTML: formatterMethod.call(this, item)
                    });
                    list.appendChild(listItem);
                });

                section.appendChild(list);
                return section;
            },

            renderEntry(entry, container) {
                const header = Utils.createElement('div', {
                    textContent: entry.username.toUpperCase(),
                    className: 'history-header'
                });

                const timeDiv = Utils.createElement('div', {
                    textContent: this.formatTime(entry.timestamp),
                    className: 'date'
                });
                header.appendChild(timeDiv);

                const historyItem = Utils.createElement('div', {
                    className: 'history-item'
                });
                historyItem.appendChild(header);
                if (entry.username.toUpperCase() === 'XNITE') {
                    historyItem.style.filter = 'contrast(1.06)';
                }

                if (entry.diff === '(No changes)') {
                    const noChangesDiv = Utils.createElement('div', {
                        textContent: '(No changes)',
                        style: {
                            color: '#796a5a61',
                            fontWeight: 'bolder',
                            transform: 'rotate(2deg)',
                            padding: '10px',
                            textAlign: 'center'
                        }
                    });
                    historyItem.appendChild(noChangesDiv);
                    container.appendChild(historyItem);
                    return;
                }

                const diffLines = entry.diff?.split('\n') || [];
                const changes = this.processChanges(diffLines);

                let anySectionAdded = false;

                const formatters = {
                    added: this.formatAddedItem,
                    removed: this.formatRemovedItem,
                    weeklystar: this.formatBooleanItem,
                    weekly: this.formatBooleanItem,
                    new: this.formatBooleanItem,
                    retired: this.formatBooleanItem,
                    removed: this.formatBooleanItem,
                    premium: this.formatBooleanItem,
                    tradable: this.formatBooleanItem,
                    demand: this.formatDemandItem,
                    img: this.formatImageItem,  // Changed from 'icon' to 'img'
                    svg: this.formatSvgItem,  // Simple formatter for SVG
                    price: this.formatPriceItem,
                    from: this.formatDescriptionItem,
                    'price/code/rarity': this.formatDescriptionItem,
                    credits: this.formatpoopItem,
                    lore: this.formatpoopItem,
                    alias: this.formatpoopItem,
                    quantity: this.formatpoopItem
                };

                for (const [title, changeKey] of this.SECTION_CONFIG) {
                    const section = this.createSection(title, changes[changeKey], formatters[changeKey]);
                    if (section) {
                        historyItem.appendChild(section);
                        anySectionAdded = true;
                    }
                }

                // Only show raw diff as fallback if nothing was processed
                if (!anySectionAdded) {
                    // Check if this might be unprocessed added/removed items
                    if (entry.diff && (entry.diff.includes('🆕 Added:') || entry.diff.includes('❌ Removed:'))) {
                        console.warn('Unprocessed added/removed items format:', entry.diff);
                    }
                    historyItem.textContent = entry.diff || '(no diff available)';
                }

                container.appendChild(historyItem);
            }
        };
