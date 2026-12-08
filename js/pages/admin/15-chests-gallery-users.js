/* Admin panel, part 15 of 16: Chests, gallery moderation and user management.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */

        // ============================
        // Chest Management
        // ============================
        const ChestManager = {
            chests: [],
            editingId: null,

            async init() {
                await this.loadChests();
                this.bindEvents();
            },

            bindEvents() {
                const addBtn = document.getElementById('add-chest-btn');
                const overlay = document.getElementById('chest-editor-overlay');
                const cancelBtn = document.getElementById('chest-ed-cancel');
                const saveBtn = document.getElementById('chest-ed-save');
                const metaTypeSelect = document.getElementById('chest-ed-metatype');
                const imgInput = document.getElementById('chest-ed-img');

                addBtn.addEventListener('click', () => this.openEditor());
                cancelBtn.addEventListener('click', () => this.closeEditor());
                saveBtn.addEventListener('click', () => this.saveChest());
                overlay.addEventListener('click', (e) => {
                    if (e.target === overlay) this.closeEditor();
                });
                metaTypeSelect.addEventListener('change', () => {
                    document.getElementById('chest-ed-custom-fields').style.display =
                        metaTypeSelect.value === 'custom' ? 'flex' : 'none';
                });
                imgInput.addEventListener('input', () => {
                    const preview = document.getElementById('chest-ed-img-preview');
                    if (imgInput.value.trim()) {
                        preview.src = imgInput.value.trim();
                        preview.style.display = 'block';
                    } else {
                        preview.style.display = 'none';
                    }
                });
            },

            async loadChests() {
                try {
                    const res = await fetch('/api/chests');
                    const data = await res.json();
                    this.chests = data.chests || [];
                    this.render();
                } catch (e) {
                    console.error('Failed to load chests:', e);
                    document.getElementById('chest-management-list').innerHTML =
                        '<p class="loading" style="color:#ff6b6b">Failed to load chests</p>';
                }
            },

            render() {
                const container = document.getElementById('chest-management-list');
                const countLabel = document.getElementById('chest-count-label');
                countLabel.textContent = `${this.chests.length} chest${this.chests.length !== 1 ? 's' : ''}`;

                if (this.chests.length === 0) {
                    container.innerHTML = '<p class="loading">No chests defined yet</p>';
                    return;
                }

                const metaTypeLabels = { timer: 'Timer', coins: 'Coins', robux: 'Robux', text: 'Text', custom: 'Custom' };

                container.innerHTML = this.chests.map(c => `
                    <div style="display:flex;align-items:center;gap:12px;padding:10px 14px;background:#63636320;border:1px solid #6363633d;border-radius:8px;transition:background .2s"
                         onmouseenter="this.style.background='#63636340'" onmouseleave="this.style.background='#63636320'">
                        <img src="${this.escHtml(c.image_url)}" alt="${this.escHtml(c.name)}"
                             style="width:38px;height:38px;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5));flex-shrink:0${c.rainbow_effect ? ';animation:2s rainbow-chest infinite linear' : ''}">
                        <div style="flex:1;min-width:0">
                            <div style="font-weight:600;font-size:14px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${this.escHtml(c.name)}</div>
                            <div style="font-size:11px;color:#999;display:flex;gap:8px;flex-wrap:wrap;margin-top:2px">
                                <span style="color:#667eea">${this.escHtml(c.id)}</span>
                                <span>${metaTypeLabels[c.meta_type] || c.meta_type}: ${this.escHtml(c.meta_value || '—')}</span>
                                <span style="color:#666">keywords: ${this.escHtml(c.from_keywords)}</span>
                            </div>
                        </div>
                        <div style="display:flex;gap:6px;flex-shrink:0">
                            <button class="small-btn" style="padding:5px 12px;font-size:12px"
                                    onclick="ChestManager.openEditor('${this.escHtml(c.id)}')">Edit</button>
                            <button class="small-btn" style="padding:5px 12px;font-size:12px;background:#c0392b"
                                    onclick="ChestManager.confirmDelete('${this.escHtml(c.id)}','${this.escHtml(c.name)}')">Delete</button>
                        </div>
                    </div>
                `).join('');
            },

            openEditor(id) {
                this.editingId = id || null;
                const overlay = document.getElementById('chest-editor-overlay');
                const title = document.getElementById('chest-editor-title');
                const idInput = document.getElementById('chest-ed-id');

                if (id) {
                    const chest = this.chests.find(c => c.id === id);
                    if (!chest) return;
                    title.textContent = 'Edit Chest';
                    idInput.value = chest.id;
                    idInput.disabled = true;
                    idInput.style.opacity = '0.5';
                    document.getElementById('chest-ed-name').value = chest.name;
                    document.getElementById('chest-ed-img').value = chest.image_url;
                    document.getElementById('chest-ed-keywords').value = chest.from_keywords;
                    document.getElementById('chest-ed-metatype').value = chest.meta_type;
                    document.getElementById('chest-ed-metaval').value = chest.meta_value || '';
                    document.getElementById('chest-ed-metaicon').value = chest.meta_icon || '';
                    document.getElementById('chest-ed-metastyle').value = chest.meta_style || '';
                    document.getElementById('chest-ed-sort').value = chest.sort_order;
                    document.getElementById('chest-ed-rainbow').checked = !!chest.rainbow_effect;
                    document.getElementById('chest-ed-custom-fields').style.display =
                        chest.meta_type === 'custom' ? 'flex' : 'none';
                    const preview = document.getElementById('chest-ed-img-preview');
                    preview.src = chest.image_url;
                    preview.style.display = 'block';
                } else {
                    title.textContent = 'Add Chest';
                    idInput.disabled = false;
                    idInput.style.opacity = '1';
                    idInput.value = '';
                    document.getElementById('chest-ed-name').value = '';
                    document.getElementById('chest-ed-img').value = '';
                    document.getElementById('chest-ed-keywords').value = '';
                    document.getElementById('chest-ed-metatype').value = 'text';
                    document.getElementById('chest-ed-metaval').value = '';
                    document.getElementById('chest-ed-metaicon').value = '';
                    document.getElementById('chest-ed-metastyle').value = '';
                    document.getElementById('chest-ed-sort').value = this.chests.length;
                    document.getElementById('chest-ed-rainbow').checked = false;
                    document.getElementById('chest-ed-custom-fields').style.display = 'none';
                    document.getElementById('chest-ed-img-preview').style.display = 'none';
                }
                overlay.style.display = 'flex';
            },

            closeEditor() {
                document.getElementById('chest-editor-overlay').style.display = 'none';
                this.editingId = null;
            },

            async saveChest() {
                const payload = {
                    id: document.getElementById('chest-ed-id').value.trim(),
                    name: document.getElementById('chest-ed-name').value.trim(),
                    image_url: document.getElementById('chest-ed-img').value.trim(),
                    from_keywords: document.getElementById('chest-ed-keywords').value.trim(),
                    meta_type: document.getElementById('chest-ed-metatype').value,
                    meta_value: document.getElementById('chest-ed-metaval').value.trim() || null,
                    meta_icon: document.getElementById('chest-ed-metaicon').value.trim() || null,
                    meta_style: document.getElementById('chest-ed-metastyle').value.trim() || null,
                    sort_order: parseInt(document.getElementById('chest-ed-sort').value) || 0,
                    rainbow_effect: document.getElementById('chest-ed-rainbow').checked
                };

                if (!payload.id || !payload.name || !payload.image_url || !payload.from_keywords) {
                    ErrorHandler.showToast('Please fill in all required fields (ID, Name, Image URL, Keywords)', 'error');
                    return;
                }

                const token = localStorage.getItem('auth_token');
                const saveBtn = document.getElementById('chest-ed-save');
                saveBtn.disabled = true;
                saveBtn.textContent = 'Saving...';

                try {
                    const isEdit = !!this.editingId;
                    const url = isEdit ? `/api/chests/${this.editingId}` : '/api/chests';
                    const method = isEdit ? 'PUT' : 'POST';

                    const res = await fetch(url, {
                        method,
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify(payload)
                    });

                    const data = await res.json();
                    if (!res.ok) {
                        ErrorHandler.showToast(data.error || 'Failed to save chest', 'error');
                        return;
                    }

                    ErrorHandler.showToast(isEdit ? 'Chest updated' : 'Chest created', 'success');
                    this.closeEditor();
                    await this.loadChests();
                } catch (e) {
                    console.error('Save chest error:', e);
                    ErrorHandler.showToast('Failed to save chest', 'error');
                } finally {
                    saveBtn.disabled = false;
                    saveBtn.textContent = 'Save Chest';
                }
            },

            async confirmDelete(id, name) {
                if (!(await window.emAsk({ title: `Delete "${name}"?`, message: "This can't be undone.", ok: 'Delete', danger: true }))) return;

                const token = localStorage.getItem('auth_token');
                try {
                    const res = await fetch(`/api/chests/${id}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });

                    if (!res.ok) {
                        const data = await res.json();
                        ErrorHandler.showToast(data.error || 'Failed to delete chest', 'error');
                        return;
                    }

                    ErrorHandler.showToast('Chest deleted', 'success');
                    await this.loadChests();
                } catch (e) {
                    console.error('Delete chest error:', e);
                    ErrorHandler.showToast('Failed to delete chest', 'error');
                }
            },

            escHtml(str) {
                if (!str) return '';
                const div = document.createElement('div');
                div.textContent = str;
                return div.innerHTML;
            }
        };

        // ============================
        // Gallery Moderation
        // ============================
        const GalleryMod = {
            async init() {
                await this.loadPendingItems();
                // Refresh every 30 seconds
                setInterval(() => this.loadPendingItems(), 30000);
            },

            async loadPendingItems() {
                const container = document.getElementById('pending-gallery-items');
                if (!container) return;

                try {
                    const response = await fetch('/api/gallery/pending', {
                        headers: {
                            'Authorization': `Bearer ${Auth.session}`
                        }
                    });

                    if (!response.ok) {
                        throw new Error('Failed to load pending items');
                    }

                    const { items } = await response.json();

                    if (items.length === 0) {
                        container.innerHTML = '<p class="loading">No pending submissions</p>';
                        document.getElementById('gallery-moderation-section').style.display = 'none';
                        return;
                    }

                    container.innerHTML = '';
                    items.forEach(item => {
                        container.appendChild(this.createPendingItem(item));
                    });
                } catch (error) {
                    console.error('Failed to load pending items:', error);
                    container.innerHTML = '<p class="error">Failed to load pending submissions</p>';
                }
            },

            createProfilePill(username, avatarUrl, role) {
                let roles = ['user'];
                if (role) {
                    try {
                        roles = JSON.parse(role);
                    } catch (e) {
                        // If role is already an array or invalid JSON, handle gracefully
                        roles = Array.isArray(role) ? role : [role];
                    }
                }
                const highestRole = this.getHighestRole(roles);
                const roleLabel = highestRole !== 'user' ? `<span class="profile-pill-role role-${highestRole}">${highestRole}</span>` : '';
                const avatar = avatarUrl || 'https://via.placeholder.com/48';

                return `
                    <div class="profile-pill">
                        <img class="profile-pill-avatar" src="${avatar}" alt="${this.escapeHtml(username)}" onerror="this.src='https://via.placeholder.com/48'">
                        <span class="profile-pill-name">${this.escapeHtml(username)}</span>
                        ${roleLabel}
                    </div>
                `;
            },

            getHighestRole(roles) {
                // Priority: admin > moderator/mod > vip > user
                if (roles.includes('admin')) return 'admin';
                if (roles.includes('moderator')) return 'moderator';
                if (roles.includes('mod')) return 'mod';
                if (roles.includes('vip')) return 'vip';
                return 'user';
            },

            createPendingItem(item) {
                const div = document.createElement('div');
                div.className = 'gallery-pending-item';
                div.style.cssText = `
                    display: flex;
                    gap: 15px;
                    padding: 15px;
                    margin-bottom: 15px;
                    background: var(--bg-item);
                    border: 1px solid var(--border-color);
                    border-radius: 8px;
                `;

                const mediaElement = item.media_type === 'video'
                    ? `<div style="position: relative; width: 200px; height: 153px; background: #000; border-radius: 6px; overflow: hidden;">
                           <video src="${item.media_url}" controls preload="metadata" style="width: 100%; height: 100%; object-fit: cover;"></video>
                           <div style="position: absolute; top: 8px; right: 8px; width: 28px; height: 28px; background: rgba(0,0,0,0.75); border-radius: 6px; display: flex; align-items: center; justify-content: center; pointer-events: none; backdrop-filter: blur(4px);">
                               <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: white;" xmlns="http://www.w3.org/2000/svg">
                                   <path d="M8 5v14l11-7z"/>
                               </svg>
                           </div>
                       </div>`
                    : `<img src="${item.media_url}" alt="${item.title}" style="width: 200px; height: 153px; object-fit: cover; border-radius: 6px; background: #000;">`;

                const profilePill = this.createProfilePill(item.username, item.avatar_url, item.role);

                div.innerHTML = `
                    ${mediaElement}
                    <div style="flex: 1;">
                        <div style="font-weight: 600; font-size: 1.1rem; margin-bottom: 5px;">${this.escapeHtml(item.title)}</div>
                        <div style="margin-bottom: 5px;">${profilePill}</div>
                        <div style="margin-bottom: 5px;">${this.escapeHtml(item.description || 'No description')}</div>
                        <div style="color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 5px;">
                            Submitted ${this.formatDate(item.created_at)}
                        </div>
                        <div style="flex-wrap: wrap;display: flex; gap: 8px;">
                            <button class="approve-btn" data-id="${item.id}" style="
                                padding: 8px 16px;
                                background: rgba(76, 175, 80, 0.2);
                                color: #4caf50;
                                border: 1px solid rgba(76, 175, 80, 0.4);
                                border-radius: 4px;
                                cursor: pointer;
                                font-weight: 600;
                            ">Approve</button>
                            <button class="reject-btn" data-id="${item.id}" style="
                                padding: 8px 16px;
                                background: rgba(244, 67, 54, 0.2);
                                color: #f44336;
                                border: 1px solid rgba(244, 67, 54, 0.4);
                                border-radius: 4px;
                                cursor: pointer;
                                font-weight: 600;
                            ">Reject</button>
                        </div>
                    </div>
                `;

                // Event listeners
                const approveBtn = div.querySelector('.approve-btn');
                const rejectBtn = div.querySelector('.reject-btn');

                approveBtn.addEventListener('click', () => this.moderateItem(item.id, 'approve'));
                rejectBtn.addEventListener('click', () => this.moderateItem(item.id, 'reject'));

                return div;
            },

            async moderateItem(id, action) {
                let reason = null;

                if (action === 'reject') {
                    reason = await window.emAsk({ title: 'Reject this item?', message: 'Reason (optional):', input: { placeholder: 'Reason' }, ok: 'Reject', danger: true });
                    if (reason === null) return; // User cancelled
                }

                try {
                    const response = await fetch(`/api/gallery/moderate/${id}`, {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${Auth.session}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ action, reason })
                    });

                    if (!response.ok) {
                        throw new Error('Moderation failed');
                    }

                    const result = await response.json();
                    console.log(result.message);

                    // Reload pending items
                    await this.loadPendingItems();
                } catch (error) {
                    console.error('Moderation error:', error);
                    ErrorHandler.showToast('Failed to moderate item: ' + error.message, 'error');
                }
            },

            escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            },

            formatDate(timestamp) {
                const date = new Date(timestamp);
                const now = new Date();
                const diff = now - date;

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
            }
        };

        // ============================
        // User Management
        // ============================
        const UserManagement = {
            async init() {
                const searchBtn = document.getElementById('user-search-btn');
                const searchInput = document.getElementById('user-search-input');

                if (searchBtn) {
                    searchBtn.addEventListener('click', () => this.searchUser());
                }

                if (searchInput) {
                    searchInput.addEventListener('keypress', (e) => {
                        if (e.key === 'Enter') this.searchUser();
                    });
                }
            },

            async searchUser() {
                const searchInput = document.getElementById('user-search-input');
                const resultsContainer = document.getElementById('user-management-results');
                const query = searchInput.value.trim();

                if (!query) {
                    resultsContainer.innerHTML = '<p class="error">Please enter a username or user ID</p>';
                    return;
                }

                resultsContainer.innerHTML = '<p class="loading">Searching...</p>';

                try {
                    // Search in local database first
                    const response = await fetch(`/api/auth/user/search?q=${encodeURIComponent(query)}`, {
                        headers: {
                            'Authorization': `Bearer ${Auth.session}`
                        }
                    });

                    if (!response.ok) {
                        throw new Error('Search failed');
                    }

                    const { users } = await response.json();

                    if (users.length === 0) {
                        resultsContainer.innerHTML = '<p class="loading">No users found in database</p>';
                        return;
                    }

                    resultsContainer.innerHTML = '';
                    users.forEach(user => {
                        resultsContainer.appendChild(this.createUserCard(user));
                    });
                } catch (error) {
                    console.error('Search error:', error);
                    resultsContainer.innerHTML = '<p class="error">Failed to search users</p>';
                }
            },

            createUserCard(user) {
                const div = document.createElement('div');
                div.style.cssText = `
                    padding: 20px;
                    background: #6363631c;
                    border: 1px solid #6363637d;
                    border-radius: 12px;
                    margin-bottom: 15px;
                `;

                const roles = JSON.parse(user.role || '["user"]');
                const rolesHtml = roles.map(role => {
                    const colors = {
                        'admin': '#f44336',
                        'moderator': '#ff9800',
                        'vip': '#9c27b0',
                        'donator': '#4caf50',
                        'user': '#666'
                    };
                    return `<span style="
                        display: inline-block;
                        padding: 4px 10px;
                        background: ${colors[role] || '#666'}22;
                        color: ${colors[role] || '#666'};
                        border-radius: 4px;
                        font-size: 0.85rem;
                        font-weight: 600;
                        margin-right: 5px;
                        margin-bottom: 5px;
                    ">${role}</span>`;
                }).join('');

                div.innerHTML = `
                    <div style="display: flex; gap: 15px; align-items: start; margin-bottom: 15px;">
                        <img src="${user.avatar_url || '/imgs/default-avatar.png'}" alt="${user.username}"
                            style="width: 80px; height: 80px; border-radius: 50%; border: 2px solid var(--border-color);">
                        <div style="flex: 1;">
                            <div style="font-size: 1.3rem; font-weight: 600; margin-bottom: 5px;">
                                ${this.escapeHtml(user.display_name || user.username)}
                            </div>
                            <div style="color: var(--text-secondary); margin-bottom: 10px;">
                                @${this.escapeHtml(user.username)}
                            </div>
                            <div style="margin-bottom: 10px;">
                                ${rolesHtml}
                            </div>
                        </div>
                    </div>

                    <div style="border-top: 1px solid var(--border-color); padding-top: 15px;">
                        <div style="font-weight: 600; margin-bottom: 10px;">Manage Roles</div>
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px;">
                            ${this.createRoleButton('admin', roles, user.user_id)}
                            ${this.createRoleButton('moderator', roles, user.user_id)}
                            ${this.createRoleButton('vip', roles, user.user_id)}
                            ${this.createRoleButton('donator', roles, user.user_id)}
                        </div>
                    </div>
                `;

                // Add event listeners for role buttons
                div.querySelectorAll('.role-toggle-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const role = btn.dataset.role;
                        const userId = btn.dataset.userId;
                        const action = btn.dataset.action;
                        this.toggleRole(userId, role, action, div);
                    });
                });

                return div;
            },

            createRoleButton(role, currentRoles, userId) {
                const hasRole = currentRoles.includes(role);
                const action = hasRole ? 'remove' : 'add';
                const colors = {
                    'admin': '#f44336',
                    'moderator': '#ff9800',
                    'vip': '#9c27b0',
                    'donator': '#4caf50'
                };

                return `
                    <button class="role-toggle-btn" data-role="${role}" data-user-id="${userId}" data-action="${action}"
                        style="
                            padding: 10px 15px;
                            background: ${hasRole ? colors[role] + '33' : 'transparent'};
                            color: ${colors[role]};
                            border: 2px solid ${colors[role]};
                            border-radius: 6px;
                            cursor: pointer;
                            font-weight: 600;
                            transition: all 0.2s ease;
                            text-transform: capitalize;
                        ">
                        ${hasRole ? '✓' : '+'} ${role}
                    </button>
                `;
            },

            async toggleRole(userId, role, action, cardElement) {
                if (!(await window.emAsk({ title: `${action === 'add' ? 'Add' : 'Remove'} the "${role}" role?`, message: `This ${action === 'add' ? 'gives' : 'takes'} the role ${action === 'add' ? 'to' : 'from'} this user.`, ok: action === 'add' ? 'Add role' : 'Remove role', danger: action !== 'add' }))) {
                    return;
                }

                try {
                    const response = await fetch('/api/auth/admin/update-role', {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${Auth.session}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            userId: userId,
                            role: role,
                            action: action
                        })
                    });

                    if (!response.ok) {
                        throw new Error('Failed to update role');
                    }

                    // Refresh the user card
                    const searchInput = document.getElementById('user-search-input');
                    await this.searchUser();

                    // Show success message
                    ErrorHandler.showToast(`Successfully ${action}ed ${role} role`, 'success');
                } catch (error) {
                    console.error('Role toggle error:', error);
                    ErrorHandler.showToast('Failed to update role: ' + error.message, 'error');
                }
            },

            escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            }
        };
