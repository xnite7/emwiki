/* Admin panel, part 11 of 16: Notes board, bulletin and side panels.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */
        // ============================
        // Notes Manager
        // ============================

        const NotesManager = {
            contextMenu: null,
            currentNoteIndex: null,

            init() {
                const addBtn = DOM.get('addButton');
                const inputForm = DOM.get('inputForm');
                const noteInput = DOM.get('noteInput');
                const sendBtn = DOM.get('sendNoteBtn');

                addBtn.addEventListener('click', () => this.toggleForm());
                sendBtn.addEventListener('click', () => this.sendNote());

                noteInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        this.sendNote();
                    } else if (e.key === 'Escape') {
                        this.cancelNote();
                    }
                });

                // Click outside to close
                document.addEventListener('click', (e) => {
                    if (inputForm.classList.contains('active') &&
                        !addBtn.contains(e.target) &&
                        !inputForm.contains(e.target)) {
                        this.cancelNote();
                    }

                    // Also close context menu
                    if (this.contextMenu && !this.contextMenu.contains(e.target)) {
                        this.hideContextMenu();
                    }
                });

                // Prevent default context menu
                document.addEventListener('contextmenu', (e) => {
                    if (e.target.closest('.stickynote')) {
                        e.preventDefault();
                    }
                });

                // Create delete modal on init
                this.createDeleteModal();
                this.createContextMenu();
            },

            createContextMenu() {
                // Remove existing if any
                if (this.contextMenu) {
                    this.contextMenu.remove();
                }

                this.contextMenu = document.createElement('div');
                this.contextMenu.className = 'notes-context-menu';
                this.contextMenu.style.cssText = `
            position: fixed;
            background: linear-gradient(137deg, rgba(74, 87, 97, 0.24), rgba(74, 81, 94, 0.37), rgba(66, 84, 98, 0.13));
            border: 1px solid var(--shade, #374151);
            border-radius: 8px;
            padding: 8px 0;
            min-width: 180px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
            z-index: 10001;
            display: none;
            backdrop-filter: blur(23px);
        `;

                // Create menu structure
                this.contextMenu.innerHTML = `
            <div class="context-menu-section">
                <div class="context-menu-label">React</div>
                <div class="context-menu-reactions">
                    <span class="reaction-option" data-emoji="👍">👍</span>
                    <span class="reaction-option" data-emoji="❤️">❤️</span>
                    <span class="reaction-option" data-emoji="😂">😂</span>
                    <span class="reaction-option" data-emoji="🔥">🔥</span>
                    <span class="reaction-option" data-emoji="👀">👀</span>
                    <span class="reaction-option" data-emoji="✅">✅</span>
                </div>
            </div>
            <div class="context-menu-divider"></div>
            <div class="context-menu-item delete-option">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="74.2895 78.773 20.0031 20" style="margin-bottom: -5px;" width="16px" height="16px">
  <path d="M 79.291 80.773 C 79.291 79.668 80.186 78.773 81.291 78.773 L 87.291 78.773 C 88.396 78.773 89.291 79.668 89.291 80.773 L 89.291 82.773 L 93.291 82.773 C 94.061 82.773 94.542 83.606 94.157 84.273 C 93.978 84.582 93.648 84.773 93.291 84.773 L 92.222 84.773 L 91.355 96.915 C 91.281 97.961 90.409 98.773 89.36 98.773 L 79.221 98.773 C 78.172 98.773 77.301 97.961 77.226 96.915 L 76.361 84.773 L 75.291 84.773 C 74.521 84.773 74.04 83.939 74.425 83.273 C 74.604 82.963 74.934 82.773 75.291 82.773 L 79.291 82.773 L 79.291 80.773 Z M 81.291 82.773 L 87.291 82.773 L 87.291 80.773 L 81.291 80.773 L 81.291 82.773 Z" style="stroke-width: 1; fill: #cf2026" transform="matrix(1, 0, 0, 1, 7.105427357601002e-15, 1.4210854715202004e-14)"/>
  <path d="M 79.291 80.773 C 79.291 79.668 80.186 78.773 81.291 78.773 L 87.291 78.773 C 88.396 78.773 89.291 79.668 89.291 80.773 L 89.291 82.773 L 93.291 82.773 C 94.061 82.773 94.542 83.606 94.157 84.273 C 93.978 84.582 93.648 84.773 93.291 84.773 L 92.222 84.773 L 91.355 96.915 C 91.281 97.961 90.409 98.773 89.36 98.773 L 79.221 98.773 C 78.172 98.773 77.301 97.961 77.226 96.915 L 76.361 84.773 L 75.291 84.773 C 74.521 84.773 74.04 83.939 74.425 83.273 C 74.604 82.963 74.934 82.773 75.291 82.773 L 79.291 82.773 L 79.291 80.773 Z M 81.291 82.773 L 87.291 82.773 L 87.291 80.773 L 81.291 80.773 L 81.291 82.773 Z M 78.365 84.773 L 79.222 96.773 L 89.361 96.773 L 90.218 84.773 L 78.365 84.773 Z M 82.291 86.773 C 82.843 86.773 83.291 87.22 83.291 87.773 L 83.291 93.773 C 83.291 94.542 82.458 95.024 81.791 94.639 C 81.482 94.46 81.291 94.13 81.291 93.773 L 81.291 87.773 C 81.291 87.22 81.739 86.773 82.291 86.773 Z M 86.291 86.773 C 86.843 86.773 87.291 87.22 87.291 87.773 L 87.291 93.773 C 87.291 94.542 86.458 95.024 85.791 94.639 C 85.482 94.46 85.291 94.13 85.291 93.773 L 85.291 87.773 C 85.291 87.22 85.739 86.773 86.291 86.773 Z" style="stroke-width: 1;" transform="matrix(1, 0, 0, 1, 7.105427357601002e-15, 1.4210854715202004e-14)"/>
</svg>
                <span style="line-height: 15px;border: 0;font-size: 17px;color: #ff1f27;padding:0px 6px 0px 0px;background:transparent;margin-right:8px;vertical-align:middle;font-variant: all-petite-caps;font-size:17px;pointer-events:none;text-shadow: -1.3px -1.3px 0 #000, 0 -1.3px 0 #000, 1.3px -1.3px 0 #000, 1.3px 0 0 #000, 1.3px 1.3px 0 #000, 0 1.3px 0 #000, -1.3px 1.3px 0 #000, -1.3px 0 0 #000;"> DELETE NOTE</span>

                </div>
        `;

                document.body.appendChild(this.contextMenu);
                // Event handlers
                this.contextMenu.querySelectorAll('.reaction-option').forEach(option => {
                    option.addEventListener('click', () => {
                        const emoji = option.dataset.emoji;
                        this.addReaction(this.currentNoteIndex, emoji);
                        this.hideContextMenu();
                    });
                });

                this.contextMenu.querySelector('.delete-option').addEventListener('click', () => {
                    this.hideContextMenu();
                    this.showDeleteModal(this.currentNoteIndex);
                });
            },

            showContextMenu(e, noteIndex) {
                this.currentNoteIndex = noteIndex;
                const note = state.notes[noteIndex];

                // Update reaction options to show which ones are selected
                this.contextMenu.querySelectorAll('.reaction-option').forEach(option => {
                    const emoji = option.dataset.emoji;
                    option.classList.remove('selected');

                    // Check if current user has reacted with this emoji
                    if (note?.reactions?.[emoji]?.users?.includes(state.adminName)) {
                        option.classList.add('selected');
                    }
                });

                // Position the menu
                const x = e.clientX;
                const y = e.clientY;

                // Show menu first to get dimensions
                this.contextMenu.style.display = 'block';

                // Adjust position if it would go off-screen
                const menuRect = this.contextMenu.getBoundingClientRect();
                const finalX = Math.min(x, window.innerWidth - menuRect.width - 10);
                const finalY = Math.min(y, window.innerHeight - menuRect.height - 10);

                this.contextMenu.style.left = `${finalX}px`;
                this.contextMenu.style.top = `${finalY}px`;

                // Add show animation
                this.contextMenu.style.opacity = '0';
                this.contextMenu.style.transform = 'scale(0.95)';

                requestAnimationFrame(() => {
                    this.contextMenu.style.transition = 'opacity 0.2s, transform 0.2s';
                    this.contextMenu.style.opacity = '1';
                    this.contextMenu.style.transform = 'scale(1)';
                });
            },

            hideContextMenu() {
                if (this.contextMenu) {
                    this.contextMenu.style.opacity = '0';
                    this.contextMenu.style.transform = 'scale(0.95)';

                    setTimeout(() => {
                        this.contextMenu.style.display = 'none';
                        this.currentNoteIndex = null;
                    }, 200);
                }
            },

            addReaction(noteIndex, emoji) {
                const note = state.notes[noteIndex];
                if (!note) return;

                // Initialize reactions if not exists
                if (!note.reactions) {
                    note.reactions = {};
                }

                // Toggle reaction for current user
                if (!note.reactions[emoji]) {
                    note.reactions[emoji] = { users: [], count: 0 };
                }

                const userIndex = note.reactions[emoji].users.indexOf(state.adminName);
                if (userIndex === -1) {
                    // Add reaction
                    note.reactions[emoji].users.push(state.adminName);
                    note.reactions[emoji].count++;
                } else {
                    // Remove reaction
                    note.reactions[emoji].users.splice(userIndex, 1);
                    note.reactions[emoji].count--;

                    // Remove emoji if no reactions
                    if (note.reactions[emoji].count === 0) {
                        delete note.reactions[emoji];
                    }
                }

                // Send update to server with the actual note ID
                if (state.ws.notes && state.ws.notes.send) {
                    state.ws.notes.send({
                        type: 'react',
                        noteId: note.id,  // Make sure we're using the note's actual ID
                        reactions: note.reactions,
                        author: state.adminName
                    });
                }

                // Update local render immediately for responsive feel
                this.render();
            },
            createDeleteModal() {
                // Remove existing modal if any
                const existingModal = document.getElementById('deleteModal');
                if (existingModal) {
                    existingModal.remove();
                }

                const modalHTML = `
            <div id="deleteModal" class="delete-modal-overlay">
                <div class="delete-modal">
                    <div class="delete-modal-header">Delete Note</div>
                    <div class="delete-modal-content">
                        Are you sure you want to delete this note? This action cannot be undone.
                        <div id="deleteNotePreview" class="delete-modal-note-preview"></div>
                    </div>
                    <div class="delete-modal-buttons">
                        <button id="cancelDeleteBtn" class="small-btn ghost">Cancel</button>
                        <button id="confirmDeleteBtn" class="small-btn danger">Delete</button>
                    </div>
                </div>
            </div>
        `;

                document.body.insertAdjacentHTML('beforeend', modalHTML);

                // Add event listeners
                const modal = document.getElementById('deleteModal');
                const cancelBtn = document.getElementById('cancelDeleteBtn');
                const confirmBtn = document.getElementById('confirmDeleteBtn');

                // Close modal events
                cancelBtn.addEventListener('click', () => this.hideDeleteModal());

                // Click outside to close
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        this.hideDeleteModal();
                    }
                });

                // Escape key to close
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && modal.classList.contains('active')) {
                        this.hideDeleteModal();
                    }
                });
            },

            showDeleteModal(index) {
                const modal = document.getElementById('deleteModal');
                const preview = document.getElementById('deleteNotePreview');
                const confirmBtn = document.getElementById('confirmDeleteBtn');
                const note = state.notes[index];

                if (!note) return;

                // Update preview content
                const truncatedContent = note.content.length > 50
                    ? note.content.substring(0, 50) + '...'
                    : note.content;
                preview.textContent = `"${truncatedContent}"`;

                // Update confirm button click handler
                confirmBtn.onclick = () => {
                    this.deleteNote(index);
                    this.hideDeleteModal();
                };

                // Show modal
                modal.classList.add('active');

                // Focus the cancel button for better UX
                setTimeout(() => {
                    document.getElementById('cancelDeleteBtn').focus();
                }, 100);
            },

            hideDeleteModal() {
                const modal = document.getElementById('deleteModal');
                modal.classList.remove('active');
            },

            deleteNote(index) {
                const note = state.notes[index];
                if (!note) return;

                state.ws.notes.send({
                    type: 'delete',
                    id: note.id,
                    author: state.adminName
                });
                state.notes.splice(index, 1);
                this.render();
            },

            toggleForm() {
                const addBtn = DOM.get('addButton');
                const inputForm = DOM.get('inputForm');

                if (!addBtn.classList.contains('expanded')) {
                    addBtn.classList.add('expanded');
                    addBtn.classList.remove('add-button');
                    addBtn.innerHTML = '';
                    addBtn.appendChild(inputForm);
                    inputForm.classList.add('active');

                    setTimeout(() => {
                        DOM.get('noteInput').focus();
                    }, 300);
                }
            },

            cancelNote() {
                const addBtn = DOM.get('addButton');
                const inputForm = DOM.get('inputForm');
                const noteInput = DOM.get('noteInput');

                addBtn.classList.add('add-button');
                addBtn.classList.remove('expanded');
                inputForm.classList.remove('active');
                addBtn.innerHTML = '➕';
                addBtn.style.fontFamily = "\'Segoe UI Symbol\', sans-serif"
                noteInput.value = '';
                document.body.appendChild(inputForm);
            },

            adjustBulletinHeight() {
                const container = DOM.get('notesArea');
                container.style.height = 'fit-content';

                const height = isTouch ? 284 : 265; // Max height before scrolling

                if (container.offsetHeight > height) {
                    container.classList.add('scroll');
                    container.style.height = '';
                } else {
                    container.classList.remove('scroll');
                }
            },

            sendNote() {
                const noteInput = DOM.get('noteInput');
                const content = noteInput.value.trim();

                if (!content) {
                    noteInput.focus();
                    return;
                }

                state.ws.notes.send({
                    type: 'create',
                    content,
                    author: state.adminName
                });

                this.cancelNote();
                this.adjustBulletinHeight();
            },

            render() {
                const container = DOM.get('notesArea');
                container.innerHTML = '';

                state.notes.forEach((note, index) => {
                    const noteEl = Utils.createElement('div', {
                        class: 'stickynote',
                        dataset: { index }
                    });

                    const pin = Utils.createElement('div', { class: 'pin' });
                    const content = Utils.createElement('div', {
                        class: 'note-content',
                        innerHTML: note.content
                    });
                    const author = Utils.createElement('div', {
                        class: 'note-author',
                        textContent: '@' + note.author
                    });
                    const time = Utils.createElement('div', {
                        class: 'note-time',
                        textContent: this.formatTime(note.timestamp)
                    });

                    // Add reactions display
                    if (note.reactions && Object.keys(note.reactions).length > 0) {
                        const reactionsEl = Utils.createElement('div', {
                            class: 'note-reactions'
                        });

                        Object.entries(note.reactions).forEach(([emoji, data]) => {
                            if (data.count > 0) {
                                const reactionEl = Utils.createElement('div', {
                                    class: 'note-reaction',
                                    title: data.users.join(', ')
                                });

                                reactionEl.innerHTML = `
                            <span>${emoji}</span>
                            ${data.count > 1 ? `<span class="note-reaction-count">${data.count}</span>` : ''}
                        `;

                                reactionsEl.appendChild(reactionEl);
                            }
                        });

                        noteEl.appendChild(reactionsEl);
                    }

                    noteEl.appendChild(pin);
                    noteEl.appendChild(content);
                    noteEl.appendChild(author);
                    noteEl.appendChild(time);

                    // Context menu on right-click
                    noteEl.addEventListener('contextmenu', (e) => {
                        e.preventDefault();
                        this.showContextMenu(e, index);
                    });

                    // Long press for mobile (keep existing)
                    let isMoved = false;
                    noteEl.addEventListener('touchmove', () => {
                        isMoved = true;
                    });
                    let pressTimer;
                    noteEl.addEventListener('touchstart', (e) => {
                        pressTimer = setTimeout(() => {
                            if (!isMoved) {
                                const touch = e.touches[0];
                                const fakeEvent = {
                                    clientX: touch.clientX,
                                    clientY: touch.clientY
                                };
                                this.showContextMenu(fakeEvent, index);
                            }
                        }, 600);
                    });
                    noteEl.addEventListener('touchend', () => clearTimeout(pressTimer));

                    container.appendChild(noteEl);
                });

                this.adjustBulletinHeight();
                container.scrollTop = container.scrollHeight;
            },

            // Updated method - now calls showDeleteModal instead of using confirm()
            promptDelete(index) {
                this.showDeleteModal(index);
                this.adjustBulletinHeight();
            },

            formatTime(timestamp) {
                const date = new Date(timestamp);
                const now = new Date();
                const diffMs = now - date;
                const diffMins = Math.floor(diffMs / 60000);

                if (diffMins < 1) return 'now';
                if (diffMins < 60) return `${diffMins}m`;
                if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h`;
                return `${Math.floor(diffMins / 1440)}d`;
            }
        };

        // ============================
        // Wiki Bulletin Manager (public homepage notes)
        // ============================

        const BulletinManager = {
            notes: [],

            init() {
                const addBtn = DOM.get('bulletinAddBtn');
                const input = DOM.get('bulletinInput');
                if (!addBtn || !input) return;

                addBtn.addEventListener('click', () => this.addNote());
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        this.addNote();
                    }
                });

                this.load();
            },

            authHeaders() {
                const token = Auth.authToken || localStorage.getItem('auth_token');
                return {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                };
            },

            async load() {
                try {
                    const res = await fetch('/api/bulletin', { cache: 'reload' });
                    if (!res.ok) throw new Error('Failed to fetch');
                    const data = await res.json();
                    this.notes = data.notes || [];
                    this.render();
                } catch (err) {
                    ErrorHandler.showToast('Bulletin: failed to load', 'error');
                }
            },

            // Escape, then allow **bold** and [text](url) markdown only
            formatContent(text) {
                return Utils.escapeHtml(text)
                    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
                        '<a href="$2" target="_blank" rel="noopener">$1</a>')
                    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
            },

            render() {
                const container = DOM.get('bulletinArea');
                container.innerHTML = '';

                this.notes.forEach((note) => {
                    const noteEl = Utils.createElement('div', { class: 'stickynote' });
                    noteEl.appendChild(Utils.createElement('div', { class: 'pin' }));
                    noteEl.appendChild(Utils.createElement('div', {
                        class: 'note-content',
                        innerHTML: this.formatContent(note.content)
                    }));
                    if (note.author) {
                        noteEl.appendChild(Utils.createElement('div', {
                            class: 'note-author',
                            textContent: '@' + note.author
                        }));
                    }
                    const delBtn = Utils.createElement('button', {
                        class: 'bulletin-delete',
                        title: 'Remove from homepage',
                        textContent: '✕'
                    });
                    delBtn.addEventListener('click', () => this.deleteNote(note.id));
                    noteEl.appendChild(delBtn);

                    container.appendChild(noteEl);
                });
            },

            async addNote() {
                const input = DOM.get('bulletinInput');
                const content = input.value.trim();
                if (!content) {
                    input.focus();
                    return;
                }

                try {
                    const res = await fetch('/api/bulletin', {
                        method: 'POST',
                        headers: this.authHeaders(),
                        body: JSON.stringify({ content })
                    });
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(err.error || 'Failed to add note');
                    }
                    input.value = '';
                    await this.load();
                    ErrorHandler.showToast('Bulletin note published', 'success');
                } catch (err) {
                    ErrorHandler.showToast(`Bulletin: ${err.message}`, 'error');
                }
            },

            async deleteNote(id) {
                if (!(await window.emAsk({ title: 'Remove this note?', message: 'It comes off the homepage bulletin.', ok: 'Remove', danger: true }))) return;

                try {
                    const res = await fetch(`/api/bulletin/${id}`, {
                        method: 'DELETE',
                        headers: this.authHeaders()
                    });
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(err.error || 'Failed to delete note');
                    }
                    await this.load();
                    ErrorHandler.showToast('Bulletin note removed', 'success');
                } catch (err) {
                    ErrorHandler.showToast(`Bulletin: ${err.message}`, 'error');
                }
            }
        };

        // ============================
        // Panels Manager (FIXED)
        // ============================
        const PanelsManager = {
            panels: [
                { id: 'history-section', name: 'History', sectionId: 'history-section' },
                { id: 'gallery-moderation-section', name: 'Gallery Moderation', sectionId: 'gallery-moderation-section' },
                { id: 'demand-review-section', name: 'Demand Review', sectionId: 'demand-review-section' },
                { id: 'chest-management-section', name: 'Chest Management', sectionId: 'chest-management-section' },
                { id: 'user-management-section', name: 'User Management', sectionId: 'user-management-section' },
                { id: 'notes-section', name: 'Notes', sectionId: 'notes-section' },
                { id: 'bulletin-section', name: 'Wiki Bulletin', sectionId: 'bulletin-section' }
            ],

            hiddenPanels: new Set(),

            init() {
                // Load saved state
                const saved = []
                this.hiddenPanels = new Set(saved);

                // Setup close button handlers for existing buttons
                this.setupCloseButtons();

                // Setup panels menu
                this.setupPanelsMenu();

            },

            setupCloseButtons() {
                // Just attach handlers to existing close buttons
                DOM.queryAll('.section-close-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();

                        // Find the parent section
                        const section = btn.closest('.section');
                        if (section) {
                            const panelId = section.id || 'shops-container';
                            this.togglePanel(panelId, false);
                        }
                    });
                });
            },

            setupPanelsMenu() {
                const panelsBtn = DOM.get('panels-btn');
                const panelsMenu = DOM.get('panels-menu');

                if (!panelsBtn || !panelsMenu) return;

                // Toggle menu on button click
                panelsBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    DOM.queryAll('.menu').forEach(menu => {
                        menu.id === panelsMenu.id ? menu.classList.toggle('show') : menu.classList.remove('show');
                    });
                    this.renderPanelsList();
                });

                // Close menu when clicking outside
                document.addEventListener('click', (e) => {
                    if (!panelsMenu.contains(e.target) && e.target !== panelsBtn) {
                        panelsMenu.classList.remove('show');
                    }
                });
            },

            renderPanelsList() {
                const container = DOM.get('panels-list');
                if (!container) return;

                container.innerHTML = '';

                this.panels.forEach(panel => {
                    const isHidden = this.hiddenPanels.has(panel.id);

                    const toggle = Utils.createElement('div', {
                        className: `panel-toggle ${isHidden ? 'hidden2' : ''}`,
                        onclick: () => this.togglePanel(panel.id)
                    });

                    const name = Utils.createElement('span', {
                        textContent: panel.name
                    });

                    const status = Utils.createElement('span', {
                        className: 'status'
                    });

                    toggle.appendChild(name);
                    toggle.appendChild(status);
                    container.appendChild(toggle);
                });
            },

            togglePanel(panelId, show = null) {
                const panel = this.panels.find(p => p.id === panelId || p.sectionId === panelId);
                if (!panel) return;

                // Get the actual section element
                let sectionElement;
                if (panel.id === 'shops-container') {
                    // Special case for shops - hide the entire lists-section
                    sectionElement = DOM.get('lists-section');
                } else {
                    sectionElement = DOM.get(panel.sectionId);
                }

                if (!sectionElement) return;

                // Determine new state
                const shouldShow = show !== null ? show : this.hiddenPanels.has(panel.id);

                if (shouldShow) {
                    // Show panel
                    sectionElement.style.display = '';
                    this.hiddenPanels.delete(panel.id);
                } else {
                    // Hide panel
                    sectionElement.style.display = 'none';
                    this.hiddenPanels.add(panel.id);
                }

                const publishSection = DOM.get('publish-section');
                if (publishSection) {
                    publishSection.style.position = this.hiddenPanels.size >= 2 ? 'unset' : '';
                }

                // Save state
                Utils.storage.set('hiddenPanels', Array.from(this.hiddenPanels));

                // Update menu if open
                if (DOM.get('panels-menu').classList.contains('show')) {
                    this.renderPanelsList();
                }

                // Update badge
                this.updateBadge();
            },

            updateBadge() {
                const btn = DOM.get('panels-btn');
                if (!btn) return;

                const count = this.hiddenPanels.size;
                if (count > 0) {
                    btn.setAttribute('data-badge', count);
                    btn.style.position = 'relative';

                    // Add badge styles if not exists
                    if (!document.querySelector('#panels-badge-style')) {
                        const style = Utils.createElement('style', {
                            id: 'panels-badge-style',
                            textContent: `
                        #panels-btn[data-badge]:after {
                            content: attr(data-badge);
                            font-family: 'BuilderSans';
                            position: absolute;
                            top: -4px;
                            right: -4px;
                            background: #ef4444;
                            color: white;
                            border-radius: 10px;
                            padding: 2px 6px;
                            font-size: 11px;
                            font-weight: bold;
                        }
                    `
                        });
                        document.head.appendChild(style);
                    }
                } else {
                    btn.removeAttribute('data-badge');
                }
            }
        };
