/* Admin panel, part 13 of 16: Error handling, sign-in, app start-up and update checks.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code below is unchanged. */
        // ============================
        // Enhanced Error Handling
        // ============================
        const ErrorHandler = {
            handle(error, context = '') {
                console.error(`Error in ${context}:`, error);

                // Show user-friendly error message
                this.showToast(`Error: ${error.message || 'Something went wrong'}`, 'error');
            },

            showToast(message, type = 'info') {
                const toast = document.createElement('div');
                toast.className = `toast toast-${type}`;
                toast.textContent = message;
                toast.style.cssText = `

                    background: ${type === 'error' ? 'linear-gradient(135deg, #ef4444, #c62828)' : type === 'success' ? 'linear-gradient(135deg, #10b981, #0b8045)' : 'linear-gradient(135deg, #3b82f6, #1e40af)'};
                    z-index: 110000;
                `;

                document.body.appendChild(toast);

                setTimeout(() => {
                    toast.style.animation = 'slideOut 0.3s ease';
                    setTimeout(() => toast.remove(), 300);
                }, 3000);
            }
        };

        // ============================
        // Authentication (Roblox Auth)
        // ============================
        const Auth = {
            userData: null,
            authToken: null,
            session: null,


            async init() {
                if (DEV_MODE.enabled) {
                    console.log('🚀 Running in development mode');
                    state.adminName = DEV_MODE.adminName;
                    return this.onSuccess();
                }

                // Check for OAuth callback
                const urlParams = new URLSearchParams(window.location.search);
                const authSuccess = urlParams.get('auth_success');
                const authToken = urlParams.get('token');
                const authError = urlParams.get('auth_error');

                if (authSuccess && authToken) {
                    // OAuth login successful
                    localStorage.setItem('auth_token', authToken);
                    // Clean URL
                    window.history.replaceState({}, document.title, window.location.pathname);
                    // Will be checked by checkExistingAuth
                } else if (authError) {
                    // OAuth login failed
                    this.showError(`Authentication failed: ${authError}`);
                    // Clean URL
                    window.history.replaceState({}, document.title, window.location.pathname);
                }

                this.loadAuthUI();
                this.checkExistingAuth();
            },

            loadAuthUI() {
                const container = DOM.get("auth-container");
                container.innerHTML = `
                    <div class="auth-status" id="admin-auth-status">
                        <button class="auth-login-btn" id="admin-auth-oauth-btn" style="background: #3964ff; border:0px solid #3964ff; margin-bottom: 10px;">
                            <svg style="rotate: 35deg;width: 20px;margin: 0px 5px -4px 0px;" viewBox="0 0 134 134"><path fill="currentcolor" stroke-linejoin="round" stroke-width="12" d="m 134 106 l -103.9 27.8 l -27.9 -104 l 104 -27.9 z m -50 -30 l -25.1 6.7 l -6.7 -25.1 l 25.1 -6.7 z" fill-rule="evenodd"></path></svg>
                            Sign in with Roblox
                        </button>
                        <p style="font-size: 12px; color: var(--text-secondary); margin: 8px 0;">Faster and more secure</p>

                        <div style="margin: 15px 0; display: flex; align-items: center; gap: 10px;">
                            <div style="flex: 1; height: 1px; background: var(--text-secondary); opacity: 0.3;"></div>
                            <span style="color: var(--text-secondary); font-size: 12px;">OR</span>
                            <div style="flex: 1; height: 1px; background: var(--text-secondary); opacity: 0.3;"></div>
                        </div>

                        <button class="auth-login-btn" id="admin-auth-login-btn">Use In-Game Code</button>
                        <div id="admin-auth-code-display" style="display: none; margin-top: 15px;">
                            <p style="margin-bottom: 10px; color: var(--text-secondary);">Enter this code in Epic Minigames:</p>
                            <div style="font-size: 2.5rem; font-weight: bold; letter-spacing: 0.15em; padding: 20px; background: var(--bg-item); border-radius: 12px; margin-bottom: 15px; border: 2px solid var(--border-color);">
                                <span id="admin-auth-code">------</span>
                            </div>
                            <p style="font-size: 0.95rem; color: var(--text-secondary); margin-bottom: 10px;">
                                Go to <a href="https://www.roblox.com/games/122649225404413/EMWIKI-Account-Linker" target="_blank" style="color: #4caf50; text-decoration: underline;">EMWIKI Account Linker</a>
                                and type this code in the prompt
                            </p>
                            <div id="admin-auth-timer" style="color: var(--text-secondary); font-weight: 600;"></div>
                        </div>
                    </div>
                `;

                const oauthBtn = DOM.get("admin-auth-oauth-btn");
                if (oauthBtn) {
                    oauthBtn.addEventListener("click", () => this.loginWithOAuth());
                }

                const loginBtn = DOM.get("admin-auth-login-btn");
                if (loginBtn) {
                    loginBtn.addEventListener("click", () => this.startLogin());
                }
            },

            loginWithOAuth() {
                window.location.href = '/api/auth/oauth/authorize';
            },

            async checkExistingAuth() {
                const token = localStorage.getItem("auth_token");
                if (!token) return;

                try {
                    const response = await fetch("/api/auth/session", {
                        headers: { "Authorization": `Bearer ${token}` }
                    });

                    if (response.ok) {
                        const data = await response.json();
                        const roles = data.role || '["user"]';

                        if (roles.includes("admin") || roles.includes("moderator")) {
                            this.authToken = token;
                            this.session = token;
                            this.userData = data;
                            state.adminName = data.displayName || data.username;
                            this.onSuccess();
                        } else {
                            DOM.get("admin-auth-login-btn").innerText = "LOGOUT";
                            DOM.get("admin-auth-login-btn").style.background = "linear-gradient(180deg, #ff4444, #930000)";
                            DOM.get("admin-auth-login-btn").style.border = "1px solid #f95151";
                            DOM.get("admin-auth-login-btn").onClick = () => {
                                fetch("/api/logout", { method: "POST" }).finally(() => {
                                    localStorage.removeItem("auth_token");
                                    location.reload();

                                });
                            };
                            this.showError("Access Denied: You do not have permission to access this panel, FUCK OFF!");

                        }
                    } else {
                        console.log('poop')
                    }
                } catch (err) {
                    console.error("Auth check failed:", err);
                }
            },

            async startLogin() {
                try {
                    const response = await fetch("/api/auth/generate-code", {
                        method: "POST"
                    });

                    if (!response.ok) {
                        const error = await response.json();
                        throw new Error(error.error || "Failed to generate code");
                    }

                    const { code, expiresIn } = await response.json();
                    this.showCodeDisplay(code, expiresIn);
                    this.pollForVerification(code);
                } catch (err) {
                    this.showError("Failed to generate login code. " + err.message);
                    console.error("Login error:", err);
                }
            },

            showCodeDisplay(code, expiresIn) {
                const loginBtn = DOM.get("admin-auth-login-btn");
                const codeDisplay = DOM.get("admin-auth-code-display");
                const codeEl = DOM.get("admin-auth-code");

                if (loginBtn) loginBtn.style.display = "none";
                if (codeDisplay) codeDisplay.style.display = "block";
                if (codeEl) codeEl.textContent = code;

                let timeLeft = expiresIn;
                const timerEl = DOM.get("admin-auth-timer");
                this.timerInterval = setInterval(() => {
                    timeLeft--;
                    const minutes = Math.floor(timeLeft / 60);
                    const seconds = timeLeft % 60;
                    if (timerEl) timerEl.textContent = `Expires in ${minutes}:${seconds.toString().padStart(2, '0')}`;

                    if (timeLeft <= 0) {
                        clearInterval(this.timerInterval);
                        this.showError("Code expired. Please try again.");
                        this.resetAuthUI();
                    }
                }, 1000);
            },

            async pollForVerification(code) {
                const maxAttempts = 60;
                let attempts = 0;

                const poll = async () => {
                    if (attempts >= maxAttempts) {
                        return;
                    }

                    try {
                        const response = await fetch('/api/auth/check-code', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ code })
                        });
                        if (response.ok) {
                            const data = await response.json();
                            if (data.verified && data.token) {
                                clearInterval(this.timerInterval);
                                const roles = JSON.parse(data.user.role || '["user"]');
                                localStorage.setItem("auth_token", data.token);
                                if (roles.includes("admin") || roles.includes("moderator")) {
                                    
                                    this.authToken = data.token;
                                    this.session = data.token;
                                    this.userData = data.user;
                                    state.adminName = data.user.display_name || data.user.username;
                                    this.onSuccess();
                                } else {
                                    DOM.get("admin-auth-login-btn").innerText = "LOGOUT";
                                    DOM.get("admin-auth-login-btn").style.background = "linear-gradient(180deg, #ff4444, #930000)";
                                    DOM.get("admin-auth-login-btn").style.border = "1px solid #f95151";
                                    DOM.get("admin-auth-login-btn").onClick = () => {
                                        fetch("/api/logout", { method: "POST" }).finally(() => {
                                            localStorage.removeItem("auth_token");
                                            location.reload();

                                        });
                                    };

                                    this.showError("Access Denied: You do not have permission to access this panel, FUCK OFF!");
                                    this.resetAuthUI();
                                }
                                return;
                            }
                        }
                    } catch (err) {
                        console.error("Poll error:", err);
                    }

                    attempts++;
                    setTimeout(poll, 5000);
                };

                poll();
            },

            showError(message) {
                const errorDiv = DOM.get("login-error");
                if (errorDiv) {
                    errorDiv.textContent = message;
                    errorDiv.style.color = "#f44336";
                    errorDiv.style.marginTop = "15px";
                    errorDiv.style.padding = "10px";
                    errorDiv.style.background = "rgba(244, 67, 54, 0.1)";
                    errorDiv.style.borderRadius = "6px";
                }

                DOM.query(".login-card").classList.add("shake");
                setTimeout(() => DOM.query(".login-card").classList.remove("shake"), 500);
            },

            resetAuthUI() {
                if (this.timerInterval) clearInterval(this.timerInterval);
                const loginBtn = DOM.get("admin-auth-login-btn");
                const codeDisplay = DOM.get("admin-auth-code-display");
                if (loginBtn) loginBtn.style.display = "block";
                if (codeDisplay) codeDisplay.style.display = "none";
            },

            async onSuccess() {
                console.log('onSuccess1');
                this.showWelcome();
                console.log('onSuccess2');
                
            },

            showWelcome() {
                CanvasArrow.enabled = false;
                DOM.query("main").style.display = "flex";
                DOM.query("header").style.display = "flex";
                const overlay = DOM.get("login-overlay");
                const welcomeLabel = DOM.get("welcome-label");
                const text = `Welcome, ${state.adminName}.`;

                overlay.style.background = "transparent";
                overlay.style.pointerEvents = "none";
                DOM.query(".garagedoor").remove();
                DOM.query(".login-card").classList.add("glass");
                welcomeLabel.style.opacity = "1";

                let i = 0;
                setTimeout(() => {
                    DOM.query(".login-card").style.backdropFilter = "url(#frosted)";
                    DOM.query(".login-card").style.webkitBackdropFilter = "url(#frosted)";
                    App.init();
                }, 1000);

                const typeInterval = setInterval(() => {
                    if (i < text.length) {
                        welcomeLabel.textContent += text[i];
                        i++;
                    } else {
                        DOM.query(".login-card").addEventListener("animationend", () => {
                            DOM.query(".login-card").style.animation = "unset";
                        });
                        clearInterval(typeInterval);
                        setTimeout(() => DOM.query(".login-card").classList.add("bobble"), 2400);
                    }
                }, 40);
            },
        };

        // ============================
        // Main App
        // ============================
        const App = {
            async init() {
                // Load data
                const loaded = await API.loadData();
                if (!loaded) {
                    ErrorHandler.showToast('Failed to load data. Please refresh.', 'error');
                    return;
                }

                // Initialize change tracking with original data
                ChangeTracker.initializeOriginals();

                // Initialize WebSockets
                this.initWebSockets();

                // Setup UI
                UI.renderFilterControls();
                UI.renderShops();
                UI.renderItems();
                if (!isTouch) {
                    UI.setupDragDrop();
                    CanvasArrow.init();
                }

                // Load history
                HistoryManager.load();

                // Initialize components
                NotesManager.init();
                BulletinManager.init();
                PanelsManager.init();
                PublishManager.init();
                UndoRedoManager.init();
                ItemAdder.init();
                GalleryMod.init();
                ChestManager.init();
                UserManagement.init();
                this.initEventListeners();
                // UpdateChecker.start(); // Disabled - no longer needed with D1 database

                setTimeout(() => DraggablePanelManager.init(), 100);


            },

            initWebSockets() {
                // Admin tracker
                state.ws.admin = new WebSocketManager(
                    `${CONFIG.WS_URLS.ADMIN_TRACKER}?adminName=${encodeURIComponent(state.adminName)}`,
                    'admin',
                    {
                        onOpen: () => {
                            ErrorHandler.showToast('Status: Online', 'success');
                        },
                        onMessage: (data) => {
                            if (data.type === 'adminList') {
                                App.updateAdminOnline(data.admins);
                            }
                        },
                        onClose: () => {
                            ErrorHandler.showToast('Status: Offline', 'error');
                        }
                    }
                );

                // In the initWebSockets() method, update the notes WebSocket handler:
                state.ws.notes = new WebSocketManager(
                    CONFIG.WS_URLS.NOTES_BOARD,
                    'notes',
                    {
                        onMessage: (msg) => {
                            if (msg.type === 'init') {
                                state.notes = msg.notes || [];
                                NotesManager.render();
                            } else if (msg.type === 'create') {
                                // Check if note already exists to prevent duplicates
                                if (!state.notes.find(n => n.id === msg.note.id)) {
                                    state.notes.push(msg.note);
                                    NotesManager.render();
                                }
                            } else if (msg.type === 'delete') {
                                state.notes = state.notes.filter(n => n.id !== msg.id);
                                NotesManager.render();
                            } else if (msg.type === 'react') {
                                // Handle reaction updates
                                const noteIndex = state.notes.findIndex(n => n.id === msg.noteId);
                                if (noteIndex !== -1) {
                                    state.notes[noteIndex].reactions = msg.reactions || {};
                                    NotesManager.render();
                                }
                            }
                        },
                        onClose: () => {
                            ErrorHandler.showToast('Notes: Offline', 'error');
                        }
                    }
                );
            },

            updateAdminOnline(admins) {
                const container = DOM.get('admin-online');
                container.innerHTML = '';
                const now = Date.now();

                admins.forEach(admin => {
                    const pill = Utils.createElement('div', {
                        style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: '20px',
                            fontSize: '14px',
                            fontWeight: '500',
                            color: '#fff',
                            background: admin === state.adminName ?
                                'rgba(100, 100, 255, 0.4)' :
                                'rgba(255, 255, 255, 0.05)'
                        }
                    });

                    if (admin !== state.adminName) {
                        const dot = Utils.createElement('span', {
                            style: {
                                width: '10px',
                                height: '10px',
                                borderRadius: '50%',
                                display: 'inline-block',
                                backgroundColor: 'limegreen'
                            }
                        });
                        pill.appendChild(dot);
                    }

                    pill.appendChild(document.createTextNode(admin));
                    container.appendChild(pill);
                });
            },

            initEventListeners() {
                // Settings
                DOM.get('settings-btn').addEventListener('click', () => {
                    DOM.query('.menu').classList.toggle('show');
                });

                // Close menu when clicking outside
                document.addEventListener('click', (e) => {
                    if (!DOM.get('settings-menu').contains(e.target) && e.target !== DOM.get('settings-btn')) {
                        DOM.get('settings-menu').classList.remove('show');
                    }
                });

                // Theme
                DOM.get('theme-select').addEventListener('change', (e) => {
                    document.body.setAttribute('data-theme', e.target.value);
                });

                // Download JSON
                DOM.get('download-json').addEventListener('click', () => {
                    const blob = new Blob([JSON.stringify(state.jsData, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = Utils.createElement('a', {
                        href: url,
                        download: 'EMWIKI-Exported-' + new Date().toISOString().slice(0, 10) + '.json'
                    });
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                });

                DOM.get('import-json').addEventListener('click', async () => {
                    // Check for unsaved changes
                    const changes = ChangeTracker.getAllChanges();
                    if (changes.hasChanges) {
                        if (!(await window.emAsk({ title: 'Import anyway?', message: 'You have unsaved changes that will be lost.', ok: 'Import', danger: true }))) {
                            return;
                        }
                    }

                    // Trigger file input
                    DOM.get('json-file-input').click();
                });

                // File input change handler
                DOM.get('json-file-input').addEventListener('change', async (e) => {
                    const file = e.target.files[0];

                    if (file) {
                        await JSONImportManager.importJSON(file);

                        // Clear the input so the same file can be selected again
                        e.target.value = '';
                    }
                });



                // Logout
                DOM.get("logout").addEventListener("click", async () => {

                    // Clear session cookie via backend
                    fetch("/api/logout", { method: "POST" }).finally(() => {
                        localStorage.removeItem("auth_token");
                        location.reload();

                    });

                });




                // Quick editor close
                DOM.get('quick-editor-close').addEventListener('click', () => {
                    QuickEditor.close();
                });


            }
        };

        // ============================
        // Update Checker
        // ============================
        const UpdateChecker = {
            intervalId: null,
            updatePending: false,

            start() {
                // Clear any existing interval
                if (this.intervalId) {
                    clearInterval(this.intervalId);
                }

                this.intervalId = setInterval(() => this.check(), 10000);
            },

            stop() {
                if (this.intervalId) {
                    clearInterval(this.intervalId);
                    this.intervalId = null;
                }
            },

            hasUnsavedChanges() {
                // Check if there are any changed items
                return state.changedItems && state.changedItems.size > 0;
            },

            async check() {
                try {
                    const res = await fetch(CONFIG.API_URLS.LATEST_VERSION, { cache: 'no-store' });
                    if (!res.ok) return;

                    const text = await res.text();
                    if (!text.includes('@') || !text.includes('|')) return;

                    const [userPart, versionPart] = text.split('@');
                    const [, newVersion] = versionPart.split('|');
                    const updatedBy = userPart.trim();

                    // Check if version changed
                    if (state.currentVersion !== newVersion && !this.updatePending) {
                        this.updatePending = true;
                        this.handleUpdate(updatedBy.slice(0, -1), newVersion);
                    }
                } catch (err) {
                    console.error(`Update check failed: ${err}`);
                }
            },

            handleUpdate(updatedBy, newVersion) {
                // Check for unsaved changes
                if (this.hasUnsavedChanges()) {
                    this.showUpdateModal(updatedBy, newVersion);
                } else {
                    // No unsaved changes, safe to reload
                    ErrorHandler.showToast(
                        `📦 New catalog update by ${updatedBy}. Reloading in 5 seconds...`,
                        'info'
                    );

                    this.scheduleReload(5000);
                }
            },

            showUpdateModal(updatedBy, newVersion) {
                // Create modal for unsaved changes warning
                const modal = document.createElement('div');
                modal.className = 'update-warning-modal';
                modal.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: #0000003d;
                border: 2px solid rgb(251, 191, 36);
                border-radius: 12px;
                padding: 9px 24px 24px;
                z-index: 10001;
                max-width: 400px;
                box-shadow: rgba(0, 0, 0, 0.5) 0px 20px 60px, rgba(251, 191, 36, 0.2) 0px 0px 40px;
                backdrop-filter: blur(51px);
                    `;

                modal.innerHTML = `
            <h3 style="color: #fbbf24;
    margin: 0 0 12px 0;
    display: flex;
    align-items: center;
    font-variant: all-petite-caps;
    gap: 8px;
    font-size: 25px;">
                ⚠️ Catalog Update Available
            </h3>
            <p style="color: #d1d5db; margin: 0 0 8px 0;">
                <strong>${updatedBy}</strong> has updated the catalog.
            </p>
            <p style="color: #ef4444; margin: 0 0 16px 0; font-weight: 500;">
                You have ${state.changedItems.size} unsaved change${state.changedItems.size !== 1 ? 's' : ''} that will be lost!
            </p>
            <div style="display: flex; gap: 8px; justify-content: flex-end;">
                <button id="save-first-btn" class="small-btn">
                    Save My Changes First
                </button>
                <button id="discard-btn" class="small-btn danger">
                    Discard & Reload
                </button>
                <button id="cancel-update-btn" class="small-btn ghost">
                    Stay on This Version
                </button>
            </div>
            <p style="color: #9ca3af; margin: 12px 0 0 0; font-size: 12px;">
                <span id="countdown">Auto-reload paused</span> • Version: ${newVersion}
            </p>
        `;

                document.body.appendChild(modal);

                // Button handlers
                document.getElementById('save-first-btn').onclick = async () => {
                    modal.remove();

                    // Show publish modal
                    if (typeof PublishManager !== 'undefined') {
                        PublishManager.showPublishModal();
                    } else {
                        // Fallback to direct save
                        const response = await API.saveData();
                        if (response.ok) {
                            ErrorHandler.showToast('Changes saved! Reloading...', 'success');
                            setTimeout(() => location.reload(), 1500);
                        }
                    }
                };

                document.getElementById('discard-btn').onclick = async () => {
                    if (await window.emAsk({ title: 'Discard changes?', message: 'All unsaved changes will be lost.', ok: 'Discard', danger: true })) {
                        modal.remove();
                        this.forceReload();
                    }
                };

                document.getElementById('cancel-update-btn').onclick = () => {
                    modal.remove();
                    this.updatePending = false;

                    // Show persistent notification
                    this.showUpdateBadge(updatedBy);

                    ErrorHandler.showToast('Update postponed. Refresh when ready.', 'info');
                };
            },

            scheduleReload(delay) {
                // Create countdown toast
                let remaining = Math.ceil(delay / 1000);
                const toastId = 'reload-countdown';

                const countdown = setInterval(() => {
                    remaining--;

                    if (remaining > 0) {
                        // Update countdown
                        const existingToast = document.getElementById(toastId);
                        if (existingToast) {
                            existingToast.textContent = `Reloading in ${remaining}...`;
                        }
                    } else {
                        clearInterval(countdown);
                        this.forceReload();
                    }
                }, 1000);

                // Allow cancellation
                setTimeout(() => {
                    const toast = document.getElementById(toastId);
                    if (toast) {
                        toast.style.cursor = 'pointer';
                        toast.onclick = () => {
                            clearInterval(countdown);
                            toast.remove();
                            this.updatePending = false;
                            ErrorHandler.showToast('Reload cancelled', 'info');
                        };
                    }
                }, 100);
            },

            forceReload() {
                // Try hard reload first, fallback to normal reload
                try {
                    location.reload(true);
                } catch (e) {
                    location.reload();
                }
            },

            showUpdateBadge(updatedBy) {
                // Add a persistent badge to header
                const header = document.querySelector('header');
                if (!header) return;

                // Remove existing badge if any
                const existing = document.getElementById('update-badge');
                if (existing) existing.remove();

                const badge = document.createElement('div');
                badge.id = 'update-badge';
                badge.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: linear-gradient(135deg, #fbbf24, #f59e0b);
            color: #1f2937;
            padding: 8px 16px;
            border-radius: 20px;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            z-index: 9999;
            animation: pulse 2s infinite;
            box-shadow: 0 4px 12px rgba(251, 191, 36, 0.4);
        `;
                badge.innerHTML = `📦 Update available from ${updatedBy}`;
                badge.title = 'Click to reload';
                badge.onclick = () => {
                    if (this.hasUnsavedChanges()) {
                        this.handleUpdate(updatedBy, state.currentVersion);
                    } else {
                        this.forceReload();
                    }
                };

                document.body.appendChild(badge);
            }
        };
