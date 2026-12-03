/* Admin panel, part 7 of 16: Price history editor.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Price History Editor
        // ============================
        // Lets an admin add / edit / delete / clear the individual points behind an
        // item's price graph. Edits are staged on state.currentEditingItem and persisted
        // through the normal global Save flow (with replace_price_history so deletions
        // actually stick — the API merges history otherwise).
        const PriceHistoryEditor = {
            item: null,        // the item being edited (reference into state.allItems)
            working: [],       // working copy of price history points
            chart: null,       // Chart.js instance

            open(item) {
                if (!item) return;
                this.item = item;
                // Deep clone existing history so Cancel discards cleanly.
                this.working = (item.priceHistory || []).map(p => ({
                    price: Number(p.price) || 0,
                    timestamp: Number(p.timestamp) || Date.now(),
                    admin: p.admin || null
                }));

                const nameEl = DOM.get('ph-editor-item-name');
                if (nameEl) nameEl.textContent = item.name || '';

                this.renderList();
                this.renderChart();

                const modal = DOM.get('price-history-editor');
                if (modal) modal.classList.remove('hidden');
                this.bindControls();
            },

            close() {
                const modal = DOM.get('price-history-editor');
                if (modal) modal.classList.add('hidden');
                if (this.chart) { this.chart.destroy(); this.chart = null; }
                this.item = null;
                this.working = [];
            },

            bindControls() {
                if (this._bound) return;
                this._bound = true;
                const closeBtn = DOM.get('ph-editor-close');
                const cancelBtn = DOM.get('ph-cancel-btn');
                const applyBtn = DOM.get('ph-apply-btn');
                const addBtn = DOM.get('ph-add-point-btn');
                const clearBtn = DOM.get('ph-clear-btn');
                const backdrop = DOM.query('.ph-editor-backdrop');

                if (closeBtn) closeBtn.onclick = () => this.close();
                if (cancelBtn) cancelBtn.onclick = () => this.close();
                if (backdrop) backdrop.onclick = () => this.close();
                if (applyBtn) applyBtn.onclick = () => this.apply();
                if (addBtn) addBtn.onclick = () => this.addPoint();
                if (clearBtn) clearBtn.onclick = () => this.clearAll();
            },

            // Convert a ms timestamp to a yyyy-mm-dd string for <input type="date">.
            toDateInput(ts) {
                const d = new Date(Number(ts) || Date.now());
                if (isNaN(d.getTime())) return '';
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                return `${d.getFullYear()}-${m}-${day}`;
            },

            renderList() {
                const list = DOM.get('ph-list');
                if (!list) return;
                list.innerHTML = '';

                this.working
                    .map((p, i) => ({ p, i }))
                    .sort((a, b) => (a.p.timestamp || 0) - (b.p.timestamp || 0))
                    .forEach(({ p, i }) => {
                        const li = document.createElement('li');

                        const dateInput = document.createElement('input');
                        dateInput.type = 'date';
                        dateInput.value = this.toDateInput(p.timestamp);
                        dateInput.oninput = () => {
                            const parsed = Date.parse(dateInput.value);
                            if (!isNaN(parsed)) {
                                this.working[i].timestamp = parsed;
                                this.renderChart();
                            }
                        };

                        const priceInput = document.createElement('input');
                        priceInput.type = 'number';
                        priceInput.min = '0';
                        priceInput.placeholder = 'Price';
                        priceInput.value = p.price;
                        priceInput.oninput = () => {
                            this.working[i].price = Number(priceInput.value) || 0;
                            this.renderChart();
                        };

                        const del = document.createElement('button');
                        del.type = 'button';
                        del.className = 'ph-row-delete';
                        del.title = 'Delete point';
                        del.textContent = '✕';
                        del.onclick = () => {
                            this.working.splice(i, 1);
                            this.renderList();
                            this.renderChart();
                        };

                        li.appendChild(dateInput);
                        li.appendChild(priceInput);
                        li.appendChild(del);
                        list.appendChild(li);
                    });
            },

            renderChart() {
                const canvas = DOM.get('ph-editor-chart');
                const empty = DOM.get('ph-editor-empty');
                if (!canvas) return;

                const points = [...this.working]
                    .filter(p => p.price !== 0 && p.price !== '0')
                    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

                if (this.chart) { this.chart.destroy(); this.chart = null; }

                if (typeof Chart === 'undefined' || points.length < 2) {
                    canvas.style.display = 'none';
                    if (empty) {
                        empty.style.display = 'flex';
                        empty.textContent = (typeof Chart === 'undefined')
                            ? 'Chart library failed to load.'
                            : 'Add at least 2 non-zero points to preview the graph.';
                    }
                    return;
                }

                canvas.style.display = 'block';
                if (empty) empty.style.display = 'none';

                this.chart = new Chart(canvas.getContext('2d'), {
                    type: 'line',
                    data: {
                        labels: points.map(p => new Date(p.timestamp)),
                        datasets: [{
                            label: 'Price',
                            data: points.map(p => p.price),
                            borderColor: '#3b82f6',
                            backgroundColor: 'rgba(59, 130, 246, 0.2)',
                            borderWidth: 3,
                            tension: 0.4,
                            fill: true,
                            pointRadius: 5,
                            pointHoverRadius: 7,
                            pointBackgroundColor: '#3b82f6',
                            pointBorderColor: '#fff',
                            pointBorderWidth: 2
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                callbacks: {
                                    label: (ctx) => `Price: ${Number(ctx.parsed.y).toLocaleString()}`
                                }
                            }
                        },
                        scales: {
                            x: {
                                type: 'time',
                                time: { unit: 'day', displayFormats: { day: 'MMM d' } },
                                grid: { color: 'rgba(255, 255, 255, 0.15)' },
                                ticks: { color: 'rgba(255, 255, 255, 0.7)' }
                            },
                            y: {
                                beginAtZero: true,
                                grid: { color: 'rgba(255, 255, 255, 0.15)' },
                                ticks: {
                                    color: 'rgba(255, 255, 255, 0.7)',
                                    callback: (v) => Number(v).toLocaleString()
                                }
                            }
                        }
                    }
                });
            },

            addPoint() {
                this.working.push({
                    price: 0,
                    timestamp: Date.now(),
                    admin: state.adminName || null
                });
                this.renderList();
                this.renderChart();
            },

            clearAll() {
                if (!this.working.length) return;
                this.working = [];
                this.renderList();
                this.renderChart();
            },

            apply() {
                if (!this.item) return;

                // Normalize: drop NaN prices, sort by timestamp.
                const cleaned = this.working
                    .map(p => ({
                        price: Math.round(Number(p.price)) || 0,
                        timestamp: Number(p.timestamp) || Date.now(),
                        admin: p.admin || state.adminName || null
                    }))
                    .filter(p => Number.isFinite(p.price) && Number.isFinite(p.timestamp))
                    .sort((a, b) => a.timestamp - b.timestamp);

                this.item.priceHistory = cleaned;
                // Signal the save flow to REPLACE (not merge) the stored history so that
                // deletions and edits actually take effect server-side.
                this.item._replacePriceHistory = true;

                ChangeTracker.modifiedItems.add(this.item.name);
                if (ChangeTracker.updateHighlights) ChangeTracker.updateHighlights();
                if (typeof ErrorHandler !== 'undefined' && ErrorHandler.showToast) {
                    ErrorHandler.showToast('Price history updated — click Save to apply', 'success');
                }

                this.close();
            }
        };
