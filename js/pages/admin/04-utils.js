/* Admin panel, part 4 of 16: Helpers, DOM lookups, live-collaboration sockets, performance monitor.
   Classic script on purpose: these files share top-level declarations and are
   loaded in order by admin.html. Split from the old single js/pages/admin.js;
   the code is unchanged apart from the ResizeObserver line moved to part 16. */
        // ============================
        // Utility Functions
        // ============================

        const Utils = {
            async hash(text) {
                const data = new TextEncoder().encode(text);
                const hash = await crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(hash))
                    .map(b => b.toString(16).padStart(2, '0'))
                    .join('');
            },

            getCookie(name) {
                const value = `; ${document.cookie}`;
                const parts = value.split(`; ${name}=`);
                return parts.length === 2 ? parts.pop().split(';').shift() : '';
            },

            setCookie(name, value, days) {
                const date = new Date();
                date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
                document.cookie = `${name}=${value}; expires=${date.toUTCString()}; path=/`;
            },

            clearCookie(name) {
                document.cookie = `${name}=; Max-Age=0; path=/`;
            },

            debounce(func, wait) {
                let timeout;
                return function executedFunction(...args) {
                    const later = () => {
                        clearTimeout(timeout);
                        func(...args);
                    };
                    clearTimeout(timeout);
                    timeout = setTimeout(later, wait);
                };
            },

            formatThousands(text) {
                text = String(text);
                return text.replace(/\b\d{4,}\b/g, match => {
                    const num = parseInt(match, 10);
                    return num >= 1000 ? (num / 1000).toString().replace(/\.0$/, '') + 'k' : match;
                });
            },

            createElement(tag, attrs = {}, children = []) {
                const el = document.createElement(tag);
                Object.entries(attrs).forEach(([key, value]) => {
                    if (key === 'style' && typeof value === 'object') {
                        Object.assign(el.style, value);
                    } else if (key === 'class') {
                        el.className = value;
                    } else if (key.startsWith('on')) {
                        el.addEventListener(key.slice(2).toLowerCase(), value);
                    } else {
                        el[key] = value;
                    }
                });
                children.forEach(child => {
                    if (typeof child === 'string') {
                        el.appendChild(document.createTextNode(child));
                    } else if (child) {
                        el.appendChild(child);
                    }
                });
                return el;
            },

            escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            },

            // Window resize
            resizer() {
                UI.renderItems(true);
                //CanvasArrow.updateSize();
            },

            // Improved debounce with immediate option
            debounce(func, wait, immediate = false) {
                let timeout;
                return function executedFunction(...args) {
                    const later = () => {
                        timeout = null;
                        if (!immediate) func(...args);
                    };

                    const callNow = immediate && !timeout;
                    clearTimeout(timeout);
                    timeout = setTimeout(later, wait);

                    if (callNow) func(...args);
                };
            },

            // Throttle function
            throttle(func, limit) {
                let inThrottle;
                return function (...args) {
                    if (!inThrottle) {
                        func.apply(this, args);
                        inThrottle = true;
                        setTimeout(() => inThrottle = false, limit);
                    }
                };
            },

            // Improved event delegation
            delegate(parent, selector, event, handler) {
                parent.addEventListener(event, (e) => {
                    if (e.target.matches(selector)) {
                        handler.call(e.target, e);
                    }
                });
            },

            // Local storage with error handling
            storage: {
                get(key, defaultValue = null) {
                    try {
                        const item = localStorage.getItem(key);
                        return item ? JSON.parse(item) : defaultValue;
                    } catch (error) {
                        ErrorHandler.handle(error, 'localStorage get');
                        return defaultValue;
                    }
                },

                set(key, value) {
                    try {
                        localStorage.setItem(key, JSON.stringify(value));
                        return true;
                    } catch (error) {
                        ErrorHandler.handle(error, 'localStorage set');
                        return false;
                    }
                },

                remove(key) {
                    try {
                        localStorage.removeItem(key);
                        return true;
                    } catch (error) {
                        ErrorHandler.handle(error, 'localStorage remove');
                        return false;
                    }
                }
            },

            // Cache for Roblox usernames and avatars with timestamps
            robloxCache: new Map(),

            // Initialize cache from localStorage
            initRobloxCache() {
                try {
                    const cached = localStorage.getItem('roblox_user_cache');
                    if (cached) {
                        const cacheData = JSON.parse(cached);
                        const now = Date.now();
                        const oneDayMs = 24 * 60 * 60 * 1000;
                        
                        // Load valid entries (less than 24 hours old)
                        for (const [userId, entry] of Object.entries(cacheData)) {
                            if (now - entry.timestamp < oneDayMs) {
                                this.robloxCache.set(userId, entry);
                            }
                        }
                        
                        // Clean up expired entries from localStorage
                        const validCache = {};
                        for (const [userId, entry] of this.robloxCache.entries()) {
                            validCache[userId] = entry;
                        }
                        localStorage.setItem('roblox_user_cache', JSON.stringify(validCache));
                    }
                } catch (error) {
                    console.error('Failed to load Roblox cache:', error);
                }
            },

            // Save cache to localStorage
            saveRobloxCache() {
                try {
                    const cacheData = {};
                    for (const [userId, entry] of this.robloxCache.entries()) {
                        cacheData[userId] = entry;
                    }
                    localStorage.setItem('roblox_user_cache', JSON.stringify(cacheData));
                } catch (error) {
                    console.error('Failed to save Roblox cache:', error);
                }
            },

            // Fetch Roblox username and avatar from user ID
            async getRobloxUserData(userId) {
                if (!userId || !/^\d+$/.test(userId)) {
                    return null;
                }

                const now = Date.now();
                const oneDayMs = 24 * 60 * 60 * 1000;

                // Check cache first
                if (this.robloxCache.has(userId)) {
                    const cached = this.robloxCache.get(userId);
                    // If cache is less than 24 hours old, return cached data
                    if (now - cached.timestamp < oneDayMs) {
                        return cached;
                    }
                    // Cache expired, remove it
                    this.robloxCache.delete(userId);
                }

                // Fetch from API
                try {
                    const response = await fetch(`/api/roblox-proxy?userId=${userId}`);
                    if (response.ok) {
                        const data = await response.json();
                        const cacheEntry = {
                            name: data.name || data.displayName || userId,
                            displayName: data.displayName || data.name || userId,
                            avatar: data.avatar || null,
                            timestamp: now
                        };
                        
                        // Cache the result
                        this.robloxCache.set(userId, cacheEntry);
                        this.saveRobloxCache();
                        
                        return cacheEntry;
                    }
                } catch (error) {
                    console.error('Failed to fetch Roblox user data:', error);
                }

                return null;
            },

            // Fetch Roblox username from user ID (backward compatibility)
            async getRobloxUsername(credits) {
                if (!credits || !credits.trim()) return credits;

                // Check if it's a numeric ID (Roblox user IDs are numeric)
                const userId = credits.trim();
                if (!/^\d+$/.test(userId)) {
                    // Not a numeric ID, return as-is
                    return credits;
                }

                const userData = await this.getRobloxUserData(userId);
                return userData ? '@' + userData.name : credits;
            }
        };

        // Initialize Roblox cache on load
        Utils.initRobloxCache();

        // ============================
        // DOM Cache
        // ============================
        const DOM = {
            cache: new Map(),

            get(id) {
                if (!this.cache.has(id)) {
                    const element = document.getElementById(id);
                    if (element) {
                        this.cache.set(id, element);
                    }
                }
                return this.cache.get(id);
            },

            query(selector) {
                return document.querySelector(selector);
            },

            queryAll(selector) {
                return document.querySelectorAll(selector);
            },

            clear() {
                this.cache.clear();
            }
        };

        // (The lists-section ResizeObserver that used to start here now starts in
        // 16-startup-demand-review.js — see the note there.)
        // ============================
        // WebSocket Manager
        // ============================
        class WebSocketManager {
            constructor(url, name, handlers) {
                this.url = url;
                this.name = name;
                this.handlers = handlers;
                this.backoff = 1000;
                this.maxBackoff = 30000;
                this.ws = null;
                this.reconnectAttempts = 0;
                this.maxReconnectAttempts = 5;
                this.isIntentionallyClosed = false;
                this.heartbeatInterval = null;

                this.connect();
            }

            connect() {
                if (this.isIntentionallyClosed) return;

                try {
                    this.ws = new WebSocket(this.url);
                    this.setupEventHandlers();
                } catch (error) {
                    ErrorHandler.handle(error, `WebSocket ${this.name} connection`);
                    this.scheduleReconnect();
                }
            }

            setupEventHandlers() {
                this.ws.onopen = () => {
                    this.backoff = 1000;
                    this.reconnectAttempts = 0;
                    this.startHeartbeat();

                    if (this.handlers.onOpen) {
                        this.handlers.onOpen();
                    }
                };

                this.ws.onmessage = (event) => {
                    try {
                        const data = JSON.parse(event.data);
                        if (this.handlers.onMessage) {
                            this.handlers.onMessage(data);
                        }
                    } catch (error) {
                        ErrorHandler.handle(error, `WebSocket ${this.name} message parsing`);
                    }
                };

                this.ws.onclose = (event) => {
                    this.stopHeartbeat();

                    if (!this.isIntentionallyClosed) {
                        if (this.reconnectAttempts < this.maxReconnectAttempts) {
                            this.scheduleReconnect();
                        } else {
                            ErrorHandler.handle(
                                new Error('Max reconnection attempts reached'),
                                `WebSocket ${this.name}`
                            );
                        }
                    }

                    if (this.handlers.onClose) {
                        this.handlers.onClose(event);
                    }
                };

                this.ws.onerror = (error) => {
                    ErrorHandler.handle(error, `WebSocket ${this.name}`);
                    if (this.handlers.onError) {
                        this.handlers.onError(error);
                    }
                };
            }

            scheduleReconnect() {
                this.reconnectAttempts++;
                setTimeout(() => {
                    this.connect();
                }, this.backoff);

                this.backoff = Math.min(this.backoff * 2, this.maxBackoff);
            }

            startHeartbeat() {
                this.heartbeatInterval = setInterval(() => {
                    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                        this.send({ type: 'ping' });
                    }
                }, 30000); // 30 seconds
            }

            stopHeartbeat() {
                if (this.heartbeatInterval) {
                    clearInterval(this.heartbeatInterval);
                    this.heartbeatInterval = null;
                }
            }

            // In WebSocketManager class, verify the send method:
            send(data) {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    try {
                        const message = typeof data === 'string' ? data : JSON.stringify(data);
                        this.ws.send(message);
                        return true;
                    } catch (error) {
                        ErrorHandler.handle(error, `WebSocket ${this.name} send`);
                        return false;
                    }
                } else {
                    console.warn(`WebSocket ${this.name} not ready, state: ${this.ws?.readyState}`);
                    return false;
                }
            }

            close() {
                this.isIntentionallyClosed = true;
                this.stopHeartbeat();

                if (this.ws) {
                    this.ws.close();
                    this.ws = null;
                }
            }
        };

        // ============================
        // Performance Monitor
        // ============================
        const PerformanceMonitor = {
            timers: new Map(),

            start(label) {
                this.timers.set(label, performance.now());
            },

            end(label) {
                const startTime = this.timers.get(label);
                if (startTime) {
                    const duration = performance.now() - startTime;
                    console.log(`${label}: ${duration.toFixed(2)}ms`);
                    this.timers.delete(label);
                    return duration;
                }
            },

            measure(fn, label) {
                this.start(label);
                const result = fn();
                this.end(label);
                return result;
            }
        };
