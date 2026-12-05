/* Phone gallery: a full-screen, swipe-up feed (one post per screen).
   Desktop keeps the grid in js/gallery.js; this takes over below 768px.

   new GalleryFeed(gallery) reuses the Gallery instance for the shared bits
   (toasts, sharing, sign-in state, upload and "my posts" sheets). */
class GalleryFeed {
    static PAGE = 6;

    constructor(gallery) {
        this.gallery = gallery;
        this.items = [];
        this.sort = 'newest';
        this.offset = 0;
        this.total = Infinity;
        this.loading = false;
        this.done = false;
        this.active = null;            // the slide on screen
        this.soundOn = false;          // needs a tap first; browsers block audio otherwise
        this.viewed = new Set();
        this.pinnedId = null;          // post opened from a shared link
        this.started = false;
        this.generation = 0;           // bumped by reset(); answers from an older one are dropped
        this.suspended = false;        // a sheet is open over the feed
        this.build();
    }

    /* ── Skeleton ─────────────────────────────────────────────────────── */
    build() {
        const root = document.getElementById('gallery-feed');
        root.innerHTML = `
            <div class="gfeed-top">
                <button type="button" class="gfeed-icon gfeed-mine" aria-label="My posts" hidden>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/></svg>
                </button>
                <div class="gfeed-tabs" role="tablist" aria-label="Sort posts">
                    <button type="button" class="gfeed-tab active" role="tab" aria-selected="true" data-sort="newest">New</button>
                    <button type="button" class="gfeed-tab" role="tab" aria-selected="false" data-sort="likes">Top</button>
                </div>
                <button type="button" class="gfeed-icon gfeed-post" aria-label="Post to the gallery">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                </button>
            </div>
            <div class="gfeed-scroller" tabindex="0" aria-label="Gallery posts"></div>
            <button type="button" class="gfeed-unmute" hidden>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>
                Tap for sound
            </button>`;
        this.root = root;
        this.scroller = root.querySelector('.gfeed-scroller');
        this.unmutePill = root.querySelector('.gfeed-unmute');

        root.querySelector('.gfeed-post').addEventListener('click', () => this.gallery.openUploadModal());
        root.querySelector('.gfeed-mine').addEventListener('click', () => this.gallery.openSubmissionsModal());
        root.querySelectorAll('.gfeed-tab').forEach(tab =>
            tab.addEventListener('click', () => this.changeSort(tab.dataset.sort)));
        this.unmutePill.addEventListener('click', () => this.setSound(true));

        // Whichever slide fills most of the screen is the active one.
        this.observer = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting && entry.intersectionRatio >= 0.6) this.activate(entry.target);
            }
        }, { root: this.scroller, threshold: [0.6] });

        this.scroller.addEventListener('click', (e) => this.onClick(e));
        this.setupTaps();

        // Leaving the tab stops playback; coming back resumes the slide on screen.
        document.addEventListener('visibilitychange', () => {
            // With a sheet open the feed is already paused, and the sound engine
            // is busy with that sheet's preview: leave both alone.
            if (!this.shown || this.suspended) return;
            if (document.hidden) this.pauseSlide(this.active);
            else this.playSlide(this.active);
        });
    }

    /* ── Showing / hiding (phone ↔ desktop) ───────────────────────────── */
    show() {
        this.shown = true;
        this.root.hidden = false;
        document.documentElement.classList.add('gallery-feed-mode');
        this.root.querySelector('.gfeed-mine').hidden = !this.gallery.currentUser;
        if (!this.started) {
            this.started = true;
            this.start();
        } else {
            this.playSlide(this.active);
        }
    }

    hide() {
        this.shown = false;
        this.pauseSlide(this.active);
        this.root.hidden = true;
        document.documentElement.classList.remove('gallery-feed-mode');
    }

    async start() {
        const hash = window.location.hash;
        if (hash.startsWith('#post-')) {
            const id = Number(hash.slice(6));
            if (Number.isFinite(id)) await this.pin(id);
        }
        await this.loadMore();
    }

    /* A shared link opens on that post, with the normal feed underneath it. */
    async pin(id) {
        const generation = this.generation;
        try {
            const response = await fetch(`/api/gallery/${id}`, { headers: this.authHeaders() });
            if (generation !== this.generation) return;
            if (!response.ok) {
                if (response.status === 404) this.gallery.showToast('This gallery post was not found or has been removed.', 'error');
                history.replaceState(null, '', window.location.pathname);
                return;
            }
            const { item } = await response.json();
            if (generation !== this.generation) return;
            this.pinnedId = item.id;
            this.viewed.add(item.id);   // that request already counted the view
            this.items.push(item);
            this.addSlide(item);
        } catch (error) {
            console.error('Failed to open post:', error);
        }
    }

    authHeaders() {
        const token = localStorage.getItem('auth_token');
        return token ? { Authorization: `Bearer ${token}` } : {};
    }

    /* ── Loading ──────────────────────────────────────────────────────── */
    async loadMore() {
        if (this.loading || this.done) return;
        this.loading = true;
        const generation = this.generation;
        if (!this.items.length) this.setStatus('loading');
        try {
            const response = await fetch(
                `/api/gallery?limit=${GalleryFeed.PAGE}&offset=${this.offset}&sort=${this.sort}`,
                { headers: this.authHeaders() });
            if (!response.ok) throw new Error(`Gallery request failed (${response.status})`);
            const { items = [], total, extras } = await response.json();
            if (generation !== this.generation) return;   // the feed was reset while this was in flight
            this.gallery.setExtras(extras);
            this.offset += items.length;
            this.total = Number.isFinite(total) ? total : this.offset;
            this.setStatus(null);
            for (const item of items) {
                if (item.id === this.pinnedId) continue;
                this.items.push(item);
                this.addSlide(item);
            }
            if (!items.length || this.offset >= this.total) {
                this.done = true;
                this.setStatus(this.items.length ? 'end' : 'empty');
            }
        } catch (error) {
            console.error('Failed to load gallery:', error);
            if (generation === this.generation) this.setStatus('error');
        } finally {
            // An older request finishing mustn't unlock loading for the current one.
            if (generation === this.generation) this.loading = false;
        }
    }

    /* The last screen of the feed: a spinner, the end, an empty state or a retry. */
    setStatus(kind) {
        const previous = this.scroller.querySelector('.gslide-status');
        if (previous) { this.observer.unobserve(previous); previous.remove(); }
        if (!kind) return;
        const slide = document.createElement('section');
        slide.className = `gslide gslide-status gslide-status--${kind}`;
        const copy = {
            loading: ['', '<div class="gfeed-spinner" role="status" aria-label="Loading posts"></div>'],
            end: ["You're all caught up", '<p>That\'s every post so far.</p><button type="button" class="gfeed-button" data-action="top">Back to the top</button>'],
            empty: ['No posts yet', '<p>Be the first to share an Epic Minigames moment.</p><button type="button" class="gfeed-button" data-action="post">Post something</button>'],
            error: ["Couldn't load the gallery", '<p>Check your connection and try again.</p><button type="button" class="gfeed-button" data-action="retry">Try again</button>']
        }[kind];
        slide.innerHTML = `<div class="gslide-status-box">${copy[0] ? `<h2>${copy[0]}</h2>` : ''}${copy[1]}</div>`;
        this.scroller.appendChild(slide);
        // Watched like a post, so landing on it stops whatever was playing.
        this.observer.observe(slide);
    }

    changeSort(sort) {
        if (sort === this.sort) return;
        this.sort = sort;
        this.root.querySelectorAll('.gfeed-tab').forEach(tab => {
            const on = tab.dataset.sort === sort;
            tab.classList.toggle('active', on);
            tab.setAttribute('aria-selected', String(on));
        });
        this.reset();
    }

    reset() {
        this.generation++;
        this.pauseSlide(this.active);
        this.active = null;
        this.observer.disconnect();
        this.scroller.querySelectorAll('video').forEach(video => video._hls?.destroy());
        this.scroller.textContent = '';
        this.scroller.scrollTop = 0;
        this.items = [];
        this.offset = 0;
        this.total = Infinity;
        this.done = false;
        this.loading = false;
        this.pinnedId = null;
        history.replaceState(null, '', window.location.pathname);
        this.loadMore();
    }

    /* ── One slide ────────────────────────────────────────────────────── */
    addSlide(item) {
        const esc = (text) => this.gallery.escapeHtml(text ?? '');
        const slide = document.createElement('article');
        slide.className = 'gslide';
        slide.dataset.id = item.id;
        slide._item = item;

        const isVideo = item.media_type === 'video';
        const poster = isVideo ? (item.thumbnail_url || '') : item.media_url;
        const effect = !isVideo && /^[a-z]+$/.test(item.effect || '') ? ` gfx-${item.effect}` : '';
        const trackName = item.music ? window.GallerySound?.name(item.music) : null;
        const hasSound = isVideo || !!trackName;
        const avatar = item.avatar_url || '/imgs/placeholder.png';
        const media = isVideo
            ? `<video playsinline loop muted preload="none" ${poster ? `poster="${esc(poster)}"` : ''} disablepictureinpicture controlslist="nodownload"></video>`
            : `<img src="${esc(item.media_url)}" alt="${esc(item.title)}" decoding="async" draggable="false">`;

        slide.innerHTML = `
            <div class="gslide-backdrop"></div>
            <div class="gslide-media gfx gfx-paused${effect}">${media}</div>
            <div class="gslide-shade"></div>
            <div class="gslide-paused" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></div>

            <div class="gslide-rail">
                <a class="gslide-avatar" href="/profile/${encodeURIComponent(item.user_id)}" aria-label="${esc(item.display_name || item.username)}'s profile">
                    <img src="${esc(avatar)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/imgs/placeholder.png'">
                </a>
                <button type="button" class="gslide-btn gslide-like${item.user_liked ? ' liked' : ''}" data-action="like" aria-pressed="${item.user_liked ? 'true' : 'false'}" aria-label="Like">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.528a6 6 0 0 0-8.243 8.715l6.829 6.828a2 2 0 0 0 2.828 0l6.829-6.828A6 6 0 0 0 12 4.528"/></svg>
                    <span class="gslide-count">${this.compact(item.likes_count || 0)}</span>
                </button>
                <button type="button" class="gslide-btn" data-action="share" aria-label="Share">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5.5 21 12l-8 6.5V14c-5 0-8 1.5-10 5 0-6 3-10 10-10.5z"/></svg>
                    <span class="gslide-count">Share</span>
                </button>
                ${hasSound ? `<button type="button" class="gslide-btn gslide-sound" data-action="sound" aria-label="Sound">
                    <svg class="on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="wave" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>
                    <svg class="off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="wave" d="m17 9 5 6M22 9l-5 6"/></svg>
                </button>` : ''}
                ${this.gallery.isAdmin() ? `<button type="button" class="gslide-btn" data-action="delete" aria-label="Delete post">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path class="wave" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>
                </button>` : ''}
            </div>

            <div class="gslide-info">
                <span class="gslide-byline"><a class="gslide-user" href="/profile/${encodeURIComponent(item.user_id)}">${esc(item.display_name || item.username)}</a>${this.roleBadge(item.role)}</span>
                <span class="gslide-when">${esc(this.gallery.formatDate(item.created_at))}</span>
                <p class="gslide-desc gslide-caption">${esc(window.Gallery?.caption ? window.Gallery.caption(item) : (item.title || ''))}</p>
                ${trackName ? `<div class="gslide-track"><span class="gslide-disc" aria-hidden="true"></span><span class="gslide-track-name"><span>♪ ${esc(trackName)}${window.GallerySound?.isSong(item.music) ? '' : ' · emwiki sounds'}</span></span></div>` : ''}
            </div>
            ${isVideo ? '<div class="gslide-progress" aria-hidden="true"><i></i></div>' : ''}`;

        // Set as properties, not markup, so a URL can't break out of the style.
        const cssUrl = (url) => `url("${String(url).replace(/["\\\n\r]/g, encodeURIComponent)}")`;
        if (poster) slide.querySelector('.gslide-backdrop').style.backgroundImage = cssUrl(poster);
        if (!isVideo) slide.querySelector('.gslide-media').style.setProperty('--fx-img', cssUrl(item.media_url));

        const status = this.scroller.querySelector('.gslide-status');
        this.scroller.insertBefore(slide, status);
        this.observer.observe(slide);
        // The very first slide is active before the observer has had a say.
        if (!this.active && this.shown) this.activate(slide);
    }

    // The member's best role, as the site's role badge (nothing for plain users).
    roleBadge(role) {
        let roles = [];
        try { roles = Array.isArray(role) ? role : JSON.parse(role || '[]'); } catch { roles = [role]; }
        if (!Array.isArray(roles)) roles = [roles];
        const best = ['admin', 'moderator', 'mod', 'vip', 'donator'].find(r => roles.includes(r));
        if (!best) return '';
        const label = { admin: 'Admin', moderator: 'Mod', mod: 'Mod', vip: 'VIP', donator: 'Donator' }[best];
        return ` <span class="role-badge primary ${best === 'mod' ? 'moderator' : best} gallery-role">${label}</span>`;
    }

    compact(n) {
        if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
        return String(n);
    }

    /* ── Playback ─────────────────────────────────────────────────────── */
    activate(slide) {
        if (slide === this.active || slide.classList.contains('gslide-status')) {
            if (slide.classList.contains('gslide-status') && this.active) {
                this.pauseSlide(this.active);
                this.active = null;
                this.unmutePill.hidden = true;
            }
            return;
        }
        this.pauseSlide(this.active);
        this.active = slide;
        this.playSlide(slide);

        const item = slide._item;
        history.replaceState(null, '', `#post-${item.id}`);
        // Count a view once the post has really been looked at.
        clearTimeout(this._viewTimer);
        if (!this.viewed.has(item.id)) {
            this._viewTimer = setTimeout(() => this.countView(slide), 1200);
        }
        // Fetch the next page a few posts before the end.
        const slides = [...this.scroller.querySelectorAll('.gslide:not(.gslide-status)')];
        const index = slides.indexOf(slide);
        // Videos far behind or ahead give their decoder and buffer back.
        slides.forEach((other, i) => {
            if (Math.abs(i - index) <= 2) return;
            const video = other.querySelector('video');
            if (!video?._attached) return;
            video._hls?.destroy();
            video._hls = null;
            video.removeAttribute('src');
            video.load();
            video._attached = false;
        });
        if (index >= this.items.length - 3) this.loadMore();
    }

    suspend() {
        this.suspended = true;
        this.pauseSlide(this.active);
    }

    resume() {
        if (!this.suspended) return;
        this.suspended = false;
        this.playSlide(this.active);
    }

    playSlide(slide) {
        if (!slide || !this.shown || this.suspended || document.hidden) return;
        const item = slide._item;
        slide.classList.remove('is-paused');
        slide.querySelector('.gslide-media').classList.remove('gfx-paused');
        const video = slide.querySelector('video');
        if (video) {
            this.attachVideo(video, item);
            // A post with its own soundtrack plays that instead of the clip's audio.
            video.muted = !this.soundOn || !!item.music;
            video.play().catch((error) => {
                // Paused again before it started (swiped away, a sheet opened): not a failure.
                const stillWanted = slide === this.active && this.shown && !this.suspended
                    && !document.hidden && !slide.classList.contains('is-paused');
                if (error?.name === 'AbortError' || !stillWanted) return;
                // Unmuted autoplay was refused: fall back to silent.
                video.muted = true;
                video.play().catch(() => {
                    if (slide === this.active && !this.suspended) slide.classList.add('is-paused');
                });
            });
        }
        const hasSound = !!video || !!(item.music && window.GallerySound?.name(item.music));
        if (item.music && this.soundOn && hasSound) {
            // Audio is unlocked by the tap that turned sound on (setSound).
            if (!window.GallerySound.play(item.music)) window.GallerySound.request(item.music);
        } else {
            window.GallerySound?.stop();
        }
        this.unmutePill.hidden = !(hasSound && !this.soundOn);
        this.root.classList.toggle('sound-on', this.soundOn);
    }

    pauseSlide(slide) {
        if (!slide) return;
        slide.querySelector('.gslide-media')?.classList.add('gfx-paused');
        slide.querySelector('video')?.pause();
        window.GallerySound?.stop();
    }

    attachVideo(video, item) {
        if (video._attached) return;
        video._attached = true;
        const url = item.media_url || '';
        if (url.includes('.m3u8') && !video.canPlayType('application/vnd.apple.mpegurl') && window.Hls?.isSupported()) {
            const hls = new window.Hls({ enableWorker: true, maxBufferLength: 12 });
            hls.loadSource(url);
            hls.attachMedia(video);
            video._hls = hls;
        } else {
            video.src = url;
        }
        if (video._progressBound) return;
        video._progressBound = true;
        const bar = video.closest('.gslide').querySelector('.gslide-progress i');
        video.addEventListener('timeupdate', () => {
            if (bar && video.duration) bar.style.transform = `scaleX(${video.currentTime / video.duration})`;
        });
    }

    setSound(on) {
        this.soundOn = on;
        if (on) {
            // Both of these have to happen inside the tap itself: browsers only
            // unlock audio, or let a playing video be unmuted, from a gesture.
            const video = this.active?.querySelector('video');
            if (video && !this.active._item.music) video.muted = false;
            window.GallerySound?.unlock();
        }
        this.playSlide(this.active);
    }

    async countView(slide) {
        const item = slide._item;
        if (slide !== this.active || this.viewed.has(item.id)) return;
        this.viewed.add(item.id);
        try {
            const response = await fetch(`/api/gallery/${item.id}`, { headers: this.authHeaders() });
            if (!response.ok) return;
            const { item: fresh } = await response.json();
            // Don't stomp on a like the person made while this was loading.
            if (slide._likeBusy || slide._likeTouched) return;
            item.likes_count = fresh.likes_count;
            item.user_liked = fresh.user_liked;
            this.renderLike(slide);
        } catch { /* a missed view count isn't worth a message */ }
    }

    /* ── Taps ─────────────────────────────────────────────────────────── */
    onClick(e) {
        const button = e.target.closest('[data-action]');
        if (!button) return;
        const slide = button.closest('.gslide');
        switch (button.dataset.action) {
            case 'like': this.toggleLike(slide); break;
            case 'share': this.gallery.sharePost(slide._item.id); break;
            case 'sound': this.setSound(!this.soundOn); break;
            case 'delete': this.gallery.adminDeleteItem(slide._item.id); break;
            case 'top': this.scroller.scrollTo({ top: 0, behavior: 'smooth' }); break;
            case 'post': this.gallery.openUploadModal(); break;
            case 'retry': this.loadMore(); break;
        }
    }

    /* On the picture itself: one tap pauses (or opens the caption), two taps like. */
    setupTaps() {
        let last = 0, lastX = 0, lastY = 0, single = null;
        let downX = 0, downY = 0, moved = false;
        this.scroller.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; moved = false; });
        this.scroller.addEventListener('pointermove', (e) => {
            if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) moved = true;
        });
        this.scroller.addEventListener('pointerup', (e) => {
            if (moved || e.button) return;
            const slide = e.target.closest('.gslide:not(.gslide-status)');
            if (!slide || e.target.closest('.gslide-rail, a, button')) return;
            const desc = e.target.closest('.gslide-desc');
            if (desc) { desc.classList.toggle('open'); return; }

            const now = performance.now();
            if (now - last < 300 && Math.hypot(e.clientX - lastX, e.clientY - lastY) < 40) {
                clearTimeout(single);
                last = 0;
                this.heart(e.clientX, e.clientY);
                if (!slide._item.user_liked) this.toggleLike(slide);
                return;
            }
            last = now; lastX = e.clientX; lastY = e.clientY;
            clearTimeout(single);
            single = setTimeout(() => {
                // Swiped on to another post in the meantime: leave that one alone.
                if (slide === this.active && this.shown) this.togglePause(slide);
            }, 300);
        });
    }

    togglePause(slide) {
        const video = slide.querySelector('video');
        const media = slide.querySelector('.gslide-media');
        const paused = !slide.classList.contains('is-paused');
        slide.classList.toggle('is-paused', paused);
        media.classList.toggle('gfx-paused', paused);
        if (paused) {
            video?.pause();
            window.GallerySound?.stop();
        } else {
            this.playSlide(slide);
        }
    }

    heart(x, y) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const heart = document.createElement('div');
        heart.className = 'gfeed-heart';
        heart.style.left = `${x}px`;
        heart.style.top = `${y}px`;
        heart.style.setProperty('--tilt', `${(Math.random() * 30 - 15).toFixed(1)}deg`);
        this.root.appendChild(heart);
        setTimeout(() => heart.remove(), 800);
    }

    renderLike(slide) {
        const item = slide._item;
        const button = slide.querySelector('.gslide-like');
        button.classList.toggle('liked', !!item.user_liked);
        button.setAttribute('aria-pressed', String(!!item.user_liked));
        button.querySelector('.gslide-count').textContent = this.compact(item.likes_count || 0);
    }

    async toggleLike(slide) {
        if (!this.gallery.currentUser) {
            this.gallery.showToast('Sign in to like posts', 'info');
            return;
        }
        if (slide._likeBusy) return;
        const item = slide._item;
        const before = { liked: !!item.user_liked, count: item.likes_count || 0 };
        // Show it straight away; put it back if the server says no.
        item.user_liked = !before.liked;
        item.likes_count = Math.max(0, before.count + (before.liked ? -1 : 1));
        slide._likeBusy = true;
        slide._likeTouched = true;
        this.renderLike(slide);
        const button = slide.querySelector('.gslide-like');
        button.classList.remove('pop');
        void button.offsetWidth;
        button.classList.add('pop');
        if (navigator.vibrate) navigator.vibrate(8);
        try {
            const response = await fetch(`/api/gallery/like/${item.id}`, { method: 'POST', headers: this.authHeaders() });
            if (!response.ok) throw new Error(`Like failed (${response.status})`);
            const result = await response.json();
            item.user_liked = !!result.liked;
            if (Number.isFinite(result.likes_count)) item.likes_count = result.likes_count;
        } catch (error) {
            console.error('Like error:', error);
            item.user_liked = before.liked;
            item.likes_count = before.count;
            this.gallery.showToast("Couldn't save your like. Try again.", 'error');
        } finally {
            slide._likeBusy = false;
            this.renderLike(slide);
        }
    }

    /* A post was deleted (by staff, from the feed). */
    remove(id) {
        const slide = this.scroller.querySelector(`.gslide[data-id="${CSS.escape(String(id))}"]`);
        if (!slide) return;
        if (slide === this.active) { this.pauseSlide(slide); this.active = null; }
        this.observer.unobserve(slide);
        slide.querySelector('video')?._hls?.destroy();
        slide.remove();
        this.items = this.items.filter(item => item.id !== id);
    }
}

window.GalleryFeed = GalleryFeed;
