// Gallery Page JavaScript
class Gallery {
    constructor() {
        this.currentPage = 1;
        this.pageLoaded = 0;
        this.itemsPerPage = 24;   // posts per page
        this.batchSize = 6;       // loaded at a time while scrolling a page
        this.isLoading = false;
        this.totalItems = 0;
        this.totalPages = 0;
        this.currentUser = null;
        this.currentSort = 'newest'; // 'likes' or 'newest'
        this.intersectionObserver = null;
        this.loadedVideos = new Set(); // Track which videos have loaded

        this.init();
    }

    async init() {
        // Wait for auth to be ready before loading gallery
        // This prevents concurrent auth database queries that cause slowdowns
        if (window.Auth) {
            await window.Auth.waitForSession();
            this.currentUser = window.Auth.user;
            this.updateUIForAuth();
        }
        this.setupEventListeners();
        this.setupLazyLoading();

        // Phones get the full-screen swipe feed; wider screens keep the grid.
        // Each side is only set up the first time it's actually shown.
        this.phoneQuery = window.matchMedia('(max-width: 767.98px)');
        this.phoneQuery.addEventListener('change', () => this.applyLayout());
        await this.applyLayout();
    }

    /* A post was deleted while the grid wasn't showing. If a page is already
       loading, loadGallery() runs this again when that request finishes. */
    async refreshStaleGrid() {
        if (!this.gridStale || this.feedMode || this.isLoading) return;
        this.gridStale = false;
        await this.loadGallery();
    }

    get feedMode() {
        return !!this.phoneQuery?.matches && !!window.GalleryFeed;
    }

    async applyLayout() {
        if (this.feedMode) {
            this.stopViewerSound();
            const viewer = document.getElementById('viewer-modal');
            if (viewer.classList.contains('active')) this.closeModal(viewer);
            this.feed = this.feed || new window.GalleryFeed(this);
            this.feed.show();
            return;
        }
        this.feed?.hide();
        if (this.gridStarted) {
            await this.refreshStaleGrid();
            return;
        }
        this.gridStarted = true;
        this.gridStale = false;
        await this.loadGallery();
        // Check for direct post link
        const hash = window.location.hash;
        if (hash.startsWith('#post-')) {
            const postId = hash.replace('#post-', '');
            await this.openPostById(postId);
        }
    }

    async openPostById(postId) {
        try {
            const response = await fetch(`/api/gallery/${postId}`);
            if (response.ok) {
                const { item } = await response.json();
                this.openViewer(item);
            } else if (response.status === 404) {
                this.showToast('This gallery post was not found or has been removed.', 'error');
                // Clear the URL hash since the post doesn't exist
                history.replaceState(null, '', window.location.pathname);
            } else {
                const errorData = await response.json().catch(() => ({}));
                console.error('Gallery API error:', response.status, errorData);
                this.showToast('Failed to load gallery post. Please try again.', 'error');
            }
        } catch (error) {
            console.error('Failed to open post:', error);
            this.showToast('Failed to load gallery post. Please check your connection.', 'error');
        }
    }

    updateUIForAuth() {
        if (this.currentUser) {
            document.querySelector('.gallery-actions').style.display = 'flex';
        }
    }

    setupLazyLoading() {
        // Intersection Observer for lazy loading videos and images
        const options = {
            root: null,
            rootMargin: '100px', // Start loading 100px before entering viewport
            threshold: 0.01
        };

        this.intersectionObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const media = entry.target;

                    if (media.tagName === 'VIDEO') {
                        // Load video source
                        if (media.dataset.src && !this.loadedVideos.has(media.dataset.src)) {
                            media.src = media.dataset.src;

                            // If no poster, load first frame as thumbnail
                            if (!media.poster || media.poster === '') {
                                media.preload = 'metadata';
                                media.addEventListener('loadeddata', function() {
                                    media.dataset.loaded = 'true';
                                }, { once: true });
                            }

                            media.load();
                            this.loadedVideos.add(media.dataset.src);
                        }
                    } else if (media.tagName === 'IMG') {
                        // Load image source
                        if (media.dataset.src) {
                            media.src = media.dataset.src;
                        }
                    }

                    // Stop observing once loaded
                    this.intersectionObserver.unobserve(media);
                }
            });
        }, options);
    }

    setupEventListeners() {
        // Upload button
        const uploadBtn = document.getElementById('upload-btn');
        if (uploadBtn) {
            uploadBtn.addEventListener('click', () => this.openUploadModal());
        }

        // My submissions button
        const mySubmissionsBtn = document.getElementById('my-submissions-btn');
        if (mySubmissionsBtn) {
            mySubmissionsBtn.addEventListener('click', () => this.openSubmissionsModal());
        }

        // Upload modal
        this.setupUploadModal();

        // Submissions modal
        this.setupSubmissionsModal();

        // Viewer modal
        this.setupViewerModal();

        // Page buttons, and the "couldn't load more" retry under the grid
        document.addEventListener('click', (e) => {
            if (e.target.closest('.gallery-more-retry')) return this.loadMore();
            const btn = e.target.closest('.pagination-btn');
            if (btn) {
                const page = parseInt(btn.dataset.page);
                if (!isNaN(page)) this.goToPage(page);
            }
        });

        // Sort controls
        const sortButtons = document.querySelectorAll('.sort-btn');
        sortButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                const sortBy = btn.dataset.sort;
                this.changeSort(sortBy);
            });
        });
    }

    setupUploadModal() {
        const modal = document.getElementById('upload-modal');
        const closeBtn = modal.querySelector('.modal-close');
        const cancelBtn = modal.querySelector('.modal-cancel');
        const form = document.getElementById('upload-form');
        const fileInput = document.getElementById('media-file');
        const previewContainer = document.getElementById('preview-container');

        closeBtn.addEventListener('click', () => this.closeModal(modal));
        cancelBtn.addEventListener('click', () => this.closeModal(modal));

        this.setupPickers();
        this.setupUploadSteps();

        // File preview
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            // Animated filters are for pictures; a video already moves.
            const isImage = !!file && file.type.startsWith('image/');
            document.getElementById('fx-group').hidden = !isImage;
            if (!isImage) this.pickEffect(null);
            this.syncUploadStep();
            if (file) {
                this.previewFile(file, previewContainer);
            } else {
                previewContainer.classList.remove('active');
                previewContainer.textContent = '';
            }
        });

        // Form submit
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleUpload();
        });
    }

    setupSubmissionsModal() {
        const modal = document.getElementById('submissions-modal');
        const closeBtn = modal.querySelector('.modal-close');

        closeBtn.addEventListener('click', () => this.closeModal(modal));
    }

    setupViewerModal() {
        const modal = document.getElementById('viewer-modal');
        const closeBtn = modal.querySelector('.viewer-close');

        closeBtn.addEventListener('click', () => this.closeModal(modal));

        // Close on background click
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.closeModal(modal);
            }
        });
    }

    /* Filter and sound chips in the post sheet. Ids must match the lists in
       functions/api/gallery/[[path]].js. */
    static EFFECTS = [
        ['zoom', 'Slow zoom'], ['pulse', 'Pulse'], ['glitch', 'Glitch'], ['vhs', 'VHS'],
        ['rainbow', 'Rainbow'], ['sparkle', 'Sparkle'], ['snow', 'Snow'], ['float', 'Float']
    ];

    setupPickers() {
        this.pickedEffect = null;
        this.pickedMusic = null;
        const chip = (id, label) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pick-chip';
            button.dataset.id = id ?? '';
            button.setAttribute('aria-pressed', id === null ? 'true' : 'false');
            button.textContent = label;
            return button;
        };

        const fx = document.getElementById('fx-picker');
        fx.appendChild(chip(null, 'None'));
        for (const [id, label] of Gallery.EFFECTS) fx.appendChild(chip(id, label));
        fx.addEventListener('click', (e) => {
            const button = e.target.closest('.pick-chip');
            if (button) this.pickEffect(button.dataset.id || null);
        });

        const music = document.getElementById('music-picker');
        const tracks = window.GallerySound?.tracks || [];
        if (!tracks.length) { document.getElementById('music-group').hidden = true; return; }
        music.appendChild(chip(null, 'No sound'));
        for (const { id, name } of tracks) music.appendChild(chip(id, `♪ ${name}`));
        music.addEventListener('click', (e) => {
            const button = e.target.closest('.pick-chip');
            if (button) this.pickMusic(button.dataset.id || null, true);
        });
        this.setupSongSearch(chip);
    }

    /* Songs matching the words: asked of the music catalogue straight from
       the browser, with the site's own endpoint as a second try. Returns a
       list, or null when neither could be reached. */
    async findSongs(q) {
        // 1. The site's own endpoint.
        try {
            const res = await fetch('/api/music?q=' + encodeURIComponent(q));
            const data = await res.json();
            if (res.ok && !data.busy) return data.songs;
        } catch { /* next */ }
        // 2. Deezer straight from the browser.
        try {
            const data = await window.GallerySound.deezerJsonp('search?limit=25&q=' + encodeURIComponent(q));
            if (data && Array.isArray(data.data)) {
                return data.data
                    .filter(t => t.preview && !t.explicit_lyrics)
                    .slice(0, 20)
                    .map(t => ({ id: 'd' + t.id, name: t.title, artist: t.artist?.name || '', art: t.album?.cover_medium || null, preview: t.preview }));
            }
        } catch { /* next */ }
        // 3. Apple's catalogue straight from the browser.
        try {
            const res = await fetch('https://itunes.apple.com/search?media=music&entity=song&limit=25&term=' + encodeURIComponent(q));
            if (res.ok) {
                const data = await res.json();
                return (data.results || [])
                    .filter(r => r.kind === 'song' && r.previewUrl && r.trackExplicitness !== 'explicit')
                    .slice(0, 20)
                    .map(r => ({ id: String(r.trackId), name: r.trackName, artist: r.artistName, art: r.artworkUrl100 || null, preview: r.previewUrl }));
            }
        } catch { /* none left */ }
        return null;
    }

    /* Search real songs by name or artist. Tapping a result plays its clip
       and picks it; the pick shows up as a chip next to the built-in sounds. */
    setupSongSearch(chip) {
        const box = document.getElementById('song-search');
        const list = document.getElementById('song-results');
        const music = document.getElementById('music-picker');
        if (!box || !list) return;
        let timer = 0, asked = 0;

        const show = (songs, note) => {
            list.replaceChildren();
            list.hidden = false;
            if (note) {
                const p = document.createElement('p');
                p.className = 'song-note';
                p.textContent = note;
                list.appendChild(p);
                return;
            }
            for (const song of songs) {
                const row = document.createElement('button');
                row.type = 'button';
                row.className = 'song-row';
                row.setAttribute('role', 'option');
                const art = document.createElement('img');
                art.alt = '';
                art.loading = 'lazy';
                art.src = song.art || '/imgs/placeholder.png';
                const text = document.createElement('span');
                const name = document.createElement('strong');
                name.textContent = song.name;
                const artist = document.createElement('small');
                artist.textContent = song.artist;
                text.append(name, artist);
                row.append(art, text);
                row.addEventListener('click', () => {
                    const label = `${song.name} · ${song.artist}`.replace(/\|/g, '/').slice(0, 110);
                    const id = `song|${song.id}|${label}`;
                    window.GallerySound?.rememberClip(song.id, song.preview);
                    // One song chip at a time: replace the previous pick.
                    music.querySelector('.pick-chip.is-song')?.remove();
                    const picked = chip(id, `♪ ${song.name} · ${song.artist}`);
                    picked.classList.add('is-song');
                    music.appendChild(picked);
                    picked.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
                    list.querySelectorAll('.song-row.on').forEach(r => r.classList.remove('on'));
                    row.classList.add('on');
                    this.pickMusic(id, true);
                });
                list.appendChild(row);
            }
        };

        box.addEventListener('input', () => {
            clearTimeout(timer);
            const q = box.value.trim();
            if (q.length < 2) { list.hidden = true; list.replaceChildren(); return; }
            timer = setTimeout(async () => {
                const mine = ++asked;
                show([], 'Searching…');
                try {
                    const songs = await this.findSongs(q);
                    if (mine !== asked) return;
                    if (songs === null) show([], 'Song search is busy. Try again in a moment.');
                    else if (!songs.length) show([], 'No songs found. Try another name.');
                    else show(songs);
                } catch {
                    if (mine === asked) show([], 'Song search is busy. Try again in a moment.');
                }
            }, 350);
        });
        // Enter in the search box must not submit the post.
        box.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    }

    /* Whether the server can store a post's filter and sound yet (it reports
       this with every page of posts). Until it can, the pickers stay hidden
       rather than offering a choice that would be thrown away. */
    setExtras(ready) {
        document.getElementById('upload-form').dataset.extras = ready ? 'on' : 'off';
    }

    markPicked(pickerId, id) {
        document.querySelectorAll(`#${pickerId} .pick-chip`).forEach(button =>
            button.setAttribute('aria-pressed', String((button.dataset.id || null) === id)));
    }

    pickEffect(id) {
        this.pickedEffect = id;
        this.markPicked('fx-picker', id);
        const frame = document.querySelector('#preview-container .gfx');
        if (frame) frame.className = `gfx${id ? ` gfx-${id}` : ''}`;
    }

    /* Picking a sound plays it so you know what you're choosing. */
    pickMusic(id, preview = false) {
        this.pickedMusic = id;
        this.markPicked('music-picker', id);
        if (!preview || !window.GallerySound) return;
        if (!id) { window.GallerySound.stop(); return; }
        window.GallerySound.request(id);
    }

    resetUploadForm() {
        document.getElementById('upload-form').reset();
        const preview = document.getElementById('preview-container');
        if (this._previewUrl) { URL.revokeObjectURL(this._previewUrl); this._previewUrl = null; }
        preview.classList.remove('active');
        preview.textContent = '';
        document.getElementById('fx-group').hidden = true;
        this.pickEffect(null);
        this.pickMusic(null);
        this.showUploadStep(1);
        document.querySelector('#music-picker .pick-chip.is-song')?.remove();
        const songs = document.getElementById('song-results');
        if (songs) { songs.hidden = true; songs.replaceChildren(); }
    }

    previewFile(file, container) {
        // An object URL instead of a data: URL: instant, and a 100MB video
        // doesn't have to be read into memory as base64 first.
        if (this._previewUrl) URL.revokeObjectURL(this._previewUrl);
        const url = this._previewUrl = URL.createObjectURL(file);
        container.classList.add('active');
        container.textContent = '';

        if (file.type.startsWith('image/')) {
            const frame = document.createElement('div');
            frame.className = `gfx${this.pickedEffect ? ` gfx-${this.pickedEffect}` : ''}`;
            frame.style.setProperty('--fx-img', `url("${url}")`);
            const img = document.createElement('img');
            img.src = url;
            img.alt = 'Preview';
            frame.appendChild(img);
            container.appendChild(frame);
        } else if (file.type.startsWith('video/')) {
            const video = document.createElement('video');
            video.src = url;
            video.controls = true;
            video.playsInline = true;
            container.appendChild(video);
        }
    }

    async handleUpload() {
        const fileInput = document.getElementById('media-file');
        const captionInput = document.getElementById('media-caption');
        const progressContainer = document.querySelector('.upload-progress');
        const progressFill = document.querySelector('.progress-fill');
        const progressText = document.querySelector('.progress-text');

        const file = fileInput.files[0];
        // One caption. A post is still stored as a short title plus a longer
        // text: a caption that fits is the title, a longer one is kept whole
        // in the text with its opening as the title (see Gallery.caption).
        const caption = captionInput.value.trim();
        const title = caption.length <= 100 ? caption : caption.slice(0, 97).trimEnd() + '…';
        const description = caption.length <= 100 ? '' : caption;

        if (!file) {
            this.showToast('Pick a picture or video first', 'error');
            this.showUploadStep(1);
            return;
        }
        if (!caption) {
            this.showToast('Write a caption for your post', 'error');
            this.showUploadStep(3);
            captionInput.focus();
            return;
        }

        // Say so before a long upload, not after it. (The server checks too.)
        const limitMb = file.type.startsWith('video/') ? 50 : 10;
        if (file.size > limitMb * 1024 * 1024) {
            this.showToast(`That file is too big. ${file.type.startsWith('video/') ? 'Videos' : 'Pictures'} can be up to ${limitMb}MB.`, 'error');
            return;
        }

        try {
            // Show progress
            progressContainer.style.display = 'block';
            progressFill.style.width = '20%';
            progressText.textContent = 'Preparing upload...';

            const token = localStorage.getItem('auth_token');
            let thumbnailUrl = null;

            // Generate thumbnail for videos
            if (file.type.startsWith('video/')) {
                progressText.textContent = 'Generating thumbnail...';
                try {
                    const thumbnailBlob = await this.generateVideoThumbnail(file);

                    // Upload thumbnail
                    const thumbFormData = new FormData();
                    thumbFormData.append('file', thumbnailBlob, 'thumbnail.jpg');

                    const thumbResponse = await fetch('/api/gallery/upload', {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${token}`
                        },
                        body: thumbFormData
                    });

                    if (thumbResponse.ok) {
                        const thumbData = await thumbResponse.json();
                        thumbnailUrl = thumbData.url;
                    }
                } catch (thumbError) {
                    console.warn('Thumbnail generation failed:', thumbError);
                    // Continue without thumbnail
                }
            }

            progressFill.style.width = '40%';
            progressText.textContent = 'Uploading file...';

            // Upload main file to R2
            const formData = new FormData();
            formData.append('file', file);

            const uploadResponse = await fetch('/api/gallery/upload', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                },
                body: formData
            });

            if (!uploadResponse.ok) {
                const error = await uploadResponse.json();
                throw new Error(error.error || 'Upload failed');
            }

            const { url, type } = await uploadResponse.json();

            progressFill.style.width = '70%';
            progressText.textContent = 'Submitting for review...';

            // Submit gallery item
            const mediaType = type.startsWith('image/') ? 'image' : 'video';
            const submitResponse = await fetch('/api/gallery/submit', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    title,
                    description,
                    media_url: url,
                    media_type: mediaType,
                    thumbnail_url: thumbnailUrl,
                    effect: mediaType === 'image' ? this.pickedEffect : null,
                    music: this.pickedMusic
                })
            });

            if (!submitResponse.ok) {
                const error = await submitResponse.json();
                throw new Error(error.error || 'Submission failed');
            }

            progressFill.style.width = '100%';
            progressText.textContent = 'Complete!';

            const result = await submitResponse.json();
            this.showToast(result.message || 'Submission successful!', 'success');

            // Close modal and reset form
            setTimeout(() => {
                this.closeModal(document.getElementById('upload-modal'));
                this.resetUploadForm();
                progressContainer.style.display = 'none';
                progressFill.style.width = '0%';
            }, 1000);

        } catch (error) {
            console.error('Upload error:', error);
            this.showToast(error.message, 'error');
            progressContainer.style.display = 'none';
        }
    }

    /* Grid on wider screens. Each page holds 24 posts; they come in 6 at a
       time as you scroll, and once all 24 are in, the page buttons show.
       append=false starts the current page over (page change, sort, delete). */
    async loadGallery(append = false) {
        if (this.isLoading && append) return;
        if (append && !this.pageHasMore()) return;

        const generation = append ? this.gridGeneration : (this.gridGeneration = (this.gridGeneration || 0) + 1);
        this.isLoading = true;
        const container = document.getElementById('gallery-grid');
        if (!append) this.pageLoaded = 0;
        const offset = (this.currentPage - 1) * this.itemsPerPage + this.pageLoaded;
        const limit = Math.min(this.batchSize, this.itemsPerPage - this.pageLoaded);
        this.setGridStatus(append ? 'loading' : null);
        if (!append) this.updatePagination(true);

        try {
            const token = localStorage.getItem('auth_token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const response = await fetch(`/api/gallery?limit=${limit}&offset=${offset}&sort=${this.currentSort}`, {
                headers
            });
            if (!response.ok) throw new Error(`Gallery request failed (${response.status})`);
            const { items = [], total, extras } = await response.json();
            if (generation !== this.gridGeneration) return;   // reset while this was in flight
            this.setExtras(extras);

            this.totalItems = Number.isFinite(total) ? total : offset + items.length;
            this.totalPages = Math.max(1, Math.ceil(this.totalItems / this.itemsPerPage));

            if (!append) container.innerHTML = '';
            if (items.length === 0 && offset === 0) {
                container.innerHTML = `
                    <div class="empty-state" style="grid-column: 1/-1;">
                        <h3>No gallery items yet</h3>
                        <p>Be the first to share your Epic Minigames moments!</p>
                    </div>
                `;
            } else {
                const fragment = document.createDocumentFragment();
                items.forEach(item => fragment.appendChild(this.createGalleryItem(item)));
                container.appendChild(fragment);
            }
            this.pageLoaded += items.length;
            if (items.length < limit) this.totalItems = offset + items.length;   // ran out early

            const more = this.pageHasMore();
            this.setGridStatus(more ? 'more' : null);
            this.updatePagination(more);
        } catch (error) {
            console.error('Failed to load gallery:', error);
            this.setGridStatus('error');
            this.showToast('Failed to load gallery', 'error');
        } finally {
            if (generation === this.gridGeneration) this.isLoading = false;
            this.refreshStaleGrid();
            // A short batch on a tall screen leaves the trigger in view.
            requestAnimationFrame(() => this.checkGridSentinel());
        }
    }

    // More of this page still to load (under 24 shown, and posts left).
    pageHasMore() {
        const start = (this.currentPage - 1) * this.itemsPerPage;
        return this.pageLoaded < this.itemsPerPage && start + this.pageLoaded < (this.totalItems ?? Infinity);
    }

    /* Strip under the grid: a spinner while the next 6 load. It is also the
       "near the bottom" trigger for them. */
    gridSentinel() {
        let el = document.getElementById('gallery-more');
        if (!el) {
            el = document.createElement('div');
            el.id = 'gallery-more';
            el.className = 'gallery-more';
            document.querySelector('.pagination-container')?.before(el);
            if ('IntersectionObserver' in window) {
                new IntersectionObserver((entries) => {
                    if (entries.some(e => e.isIntersecting)) this.loadMore();
                }, { rootMargin: '0px 0px 900px 0px' }).observe(el);
            }
        }
        return el;
    }

    setGridStatus(state) {
        const el = this.gridSentinel();
        el.dataset.state = state || '';
        el.innerHTML = state === 'loading' ? '<span class="gallery-more-spinner" aria-hidden="true"></span><span>Loading more…</span>'
            : state === 'error' ? '<button type="button" class="gallery-more-retry">Couldn\'t load more, tap to try again</button>'
            : '';
    }

    checkGridSentinel() {
        const el = document.getElementById('gallery-more');
        if (!el || this.feedMode || el.dataset.state !== 'more') return;
        if (el.getBoundingClientRect().top < window.innerHeight + 900) this.loadMore();
    }

    createProfilePill(username, avatarUrl, role, userId) {
        let roles = ['user'];
        if (role) {
            try {
                roles = JSON.parse(role);
            } catch (e) {
                // If role is already an array or invalid JSON, handle gracefully
                roles = Array.isArray(role) ? role : [role];
            }
        }
        if (!Array.isArray(roles)) roles = [roles];
        // The best role as the small round icon from the profile menu.
        const roleLabel = window.RoleIcons?.html(roles) || '';
        const avatar = avatarUrl || 'https://via.placeholder.com/48';

        return `
            <a href="/profile/${userId}" class="profile-pill profile-pill-link" onclick="event.stopPropagation();">
                <img class="profile-pill-avatar" src="${avatar}" alt="" onerror="this.src='https://via.placeholder.com/48'">
                <span class="profile-pill-name" data-uid="${this.escapeHtml(String(userId).replace(/\.0+$/, ''))}">${this.escapeHtml(username)}</span>
                ${roleLabel}
            </a>
        `;
    }

    // Shown name: the Roblox display name, falling back to the username.
    static nameOf(item) {
        return item.display_name || item.username || 'Someone';
    }

    getHighestRole(roles) {
        // Priority: admin > moderator/mod > vip > donator > user
        if (roles.includes('admin')) return 'admin';
        if (roles.includes('moderator')) return 'moderator';
        if (roles.includes('mod')) return 'mod';
        if (roles.includes('vip')) return 'vip';
        if (roles.includes('donator')) return 'donator';
        return 'user';
    }

    createGalleryItem(item) {
        const div = document.createElement('div');
        div.className = 'gallery-item';
        div.dataset.id = item.id;

        const safeTitle = this.escapeHtml(item.title);
        const mediaElement = item.media_type === 'video'
            ? `<div class="gallery-item-media-wrapper">
                   <img class="gallery-item-media" data-src="${item.thumbnail_url || item.media_url}" alt="${safeTitle}" loading="lazy" decoding="async" oncontextmenu="return false;">
                   <div class="gallery-item-play-icon">
                       <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                           <path d="M8 5v14l11-7z"/>
                       </svg>
                   </div>
               </div>`
            : `<img class="gallery-item-media" data-src="${item.media_url}" alt="${safeTitle}" loading="lazy" decoding="async" oncontextmenu="return false;">`;

        const likesCount = item.likes_count || 0;
        const profilePill = this.createProfilePill(Gallery.nameOf(item), item.avatar_url, item.role, item.user_id);

        const trackName = item.music ? window.GallerySound?.name(item.music) : null;
        // How old the post is sits top-left on the picture, with its tags.
        const tags = `<div class="gallery-item-tags"><span class="gallery-item-age">${this.formatDate(item.created_at)}</span>${item.effect && item.media_type !== 'video' ? '<span>Animated</span>' : ''}${trackName ? '<span>♪ Sound</span>' : ''}</div>`;

        div.innerHTML = `
            ${tags}
            ${mediaElement}
            <div class="gallery-item-info">
                <h3 class="gallery-item-title">${this.escapeHtml(Gallery.caption(item))}</h3>
                <p class="gallery-item-author">
                    ${profilePill}
                    <span class="likes-display ${item.user_liked ? 'liked' : ''}">${likesCount}</span>
                </p>
            </div>
        `;

        div.addEventListener('click', () => this.openViewer(item));

        // Setup lazy loading for this item's media
        const media = div.querySelector('.gallery-item-media');
        if (media) {
            this.intersectionObserver.observe(media);
        }

        return div;
    }

    async openViewer(item) {
        const modal = document.getElementById('viewer-modal');
        const mediaContainer = modal.querySelector('.viewer-media');
        const title = modal.querySelector('.viewer-title');
        const author = modal.querySelector('.viewer-author');
        const description = modal.querySelector('.viewer-description');
        const views = modal.querySelector('.viewer-views');
        const actionsContainer = modal.querySelector('.viewer-actions');

        // Update URL to reflect current post
        window.history.pushState(null, '', `#post-${item.id}`);

        // Fetch item from API to increment view count and get latest data


        actionsContainer.innerHTML = '';
        // Set media
        if (item.media_type === 'video') {
            // Check if this is an HLS stream (.m3u8)
            const isHlsVideo = item.media_url?.includes('.m3u8');

            // Use custom video player for all videos
            mediaContainer.innerHTML = `
                <div class="custom-video-player">
                    <video loop playsinline disablePictureInPicture controlsList="nodownload noplaybackrate" oncontextmenu="return false;"></video>
                    <div class="custom-controls">
                        <button class="play-pause-btn" aria-label="Play/Pause">
                            <svg class="play-icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                            <svg class="pause-icon" viewBox="0 0 24 24" style="display:none;"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/></svg>
                        </button>
                        <div class="progress-bar-container">
                            <div class="progress-bar">
                                <div class="progress-filled"></div>
                            </div>
                        </div>
                        <span class="time-display">0:00 / 0:00</span>
                        <button class="volume-btn" aria-label="Volume">
                            <svg class="volume-icon" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>
                        </button>
                        <button class="fullscreen-btn" aria-label="Fullscreen">
                            <svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>
                        </button>
                    </div>
                </div>
            `;

            const video = mediaContainer.querySelector('video');

            if (isHlsVideo && typeof Hls !== 'undefined' && Hls.isSupported()) {
                // Use HLS.js for .m3u8 streams
                const hls = new Hls({
                    enableWorker: true,
                    lowLatencyMode: false,
                });
                hls.loadSource(item.media_url);
                hls.attachMedia(video);
                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    // Video is ready
                });
                // Store HLS instance for cleanup
                video._hls = hls;
            } else if (isHlsVideo && video.canPlayType('application/vnd.apple.mpegurl')) {
                // Safari native HLS support
                video.src = item.media_url;
            } else {
                // Regular video file
                video.src = item.media_url;
            }

            this.setupCustomVideoPlayer(mediaContainer);
        } else {
            const known = Gallery.EFFECTS.some(([id]) => id === item.effect);
            mediaContainer.innerHTML = `<div class="gfx${known ? ` gfx-${item.effect}` : ''}"><img src="${this.escapeHtml(item.media_url)}" alt="${this.escapeHtml(item.title)}" oncontextmenu="return false;"></div>`;
            mediaContainer.firstElementChild.style.setProperty('--fx-img', `url("${String(item.media_url).replace(/["\\\n\r]/g, encodeURIComponent)}")`);
        }
        this.stopViewerSound();
        // Set info
        title.textContent = Gallery.caption(item);
        const profilePill = this.createProfilePill(Gallery.nameOf(item), item.avatar_url, item.role, item.user_id);
        author.innerHTML = `${profilePill} <span style="color: var(--text-secondary); margin-left: 8px;"> ${this.formatDate(item.created_at)}</span>`;
        description.textContent = '';
        description.hidden = true;

        views.innerHTML = `${item.views || 0} <svg viewBox="0 -3 42 42" style="width: 19px; height: 19px; fill: currentColor;"><path d="M15.3 20.1c0 3.1 2.6 5.7 5.7 5.7s5.7-2.6 5.7-5.7-2.6-5.7-5.7-5.7-5.7 2.6-5.7 5.7m8.1 12.3C30.1 30.9 40.5 22 40.5 22s-7.7-12-18-13.3c-.6-.1-2.6-.1-3-.1-10 1-18 13.7-18 13.7s8.7 8.6 17 9.9c.9.4 3.9.4 4.9.2M11.1 20.7c0-5.2 4.4-9.4 9.9-9.4s9.9 4.2 9.9 9.4S26.5 30 21 30s-9.9-4.2-9.9-9.3"></path></svg>`;

        modal.classList.add('active');


        try {
            const token = localStorage.getItem('auth_token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const response = await fetch(`/api/gallery/${item.id}`, { headers });

            if (response.ok) {
                const data = await response.json();

                const likeBtn = document.createElement('button');
                likeBtn.disabled = false;

                likeBtn.innerHTML = data.item.likes_count || 0;
                likeBtn.className = 'like-btn' + (data.item.user_liked ? ' liked' : '');

                likeBtn.dataset.id = item.id;
                likeBtn.dataset.liked = data.item.user_liked ? '1' : '0';

                likeBtn.addEventListener('click', (e) => {
                        likeBtn.disabled = false;
                        e.stopPropagation();
                        this.toggleLike(item.id, likeBtn);
                });
                actionsContainer.innerHTML = '';

                // A post with a soundtrack: off until asked for (browsers need a click anyway).
                const trackName = item.music ? window.GallerySound?.name(item.music) : null;
                if (trackName) {
                    const soundBtn = document.createElement('button');
                    soundBtn.type = 'button';
                    soundBtn.className = 'viewer-sound';
                    soundBtn.setAttribute('aria-pressed', 'false');
                    soundBtn.textContent = `♪ ${trackName}`;
                    soundBtn.title = 'Play this post\'s sound';
                    soundBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const on = soundBtn.getAttribute('aria-pressed') !== 'true';
                        soundBtn.setAttribute('aria-pressed', String(on));
                        const video = mediaContainer.querySelector('video');
                        if (video) video.muted = on;
                        if (on) window.GallerySound.request(item.music);
                        else window.GallerySound.stop();
                    });
                    actionsContainer.appendChild(soundBtn);
                }

                actionsContainer.appendChild(likeBtn);

                // Add share button
                const shareBtn = document.createElement('button');
                shareBtn.className = 'share-btn';
                shareBtn.innerHTML = '🔗 Share';
                shareBtn.title = 'Copy shareable link';
                shareBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.sharePost(item.id);
                });
                actionsContainer.appendChild(shareBtn);

                views.innerHTML = `${data.item.views || 0} <svg viewBox="0 -3 42 42" style="width: 19px; height: 19px; fill: currentColor;"><path d="M15.3 20.1c0 3.1 2.6 5.7 5.7 5.7s5.7-2.6 5.7-5.7-2.6-5.7-5.7-5.7-5.7 2.6-5.7 5.7m8.1 12.3C30.1 30.9 40.5 22 40.5 22s-7.7-12-18-13.3c-.6-.1-2.6-.1-3-.1-10 1-18 13.7-18 13.7s8.7 8.6 17 9.9c.9.4 3.9.4 4.9.2M11.1 20.7c0-5.2 4.4-9.4 9.9-9.4s9.9 4.2 9.9 9.4S26.5 30 21 30s-9.9-4.2-9.9-9.3"></path></svg>`;
            }
        } catch (error) {
            console.error('Failed to fetch item details:', error);
        }

        // Admin/mod delete button
        if (this.currentUser && this.isAdmin()) {
            if (modal.querySelector('.admin-delete-btn')) {
                modal.querySelector('.admin-delete-btn').remove();
            }
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'admin-delete-btn';
            deleteBtn.textContent = '🗑️';
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.adminDeleteItem(item.id);
            });
            modal.querySelector('.viewer-content').appendChild(deleteBtn);
        }
    }

    async openSubmissionsModal() {
        const modal = document.getElementById('submissions-modal');
        const container = document.getElementById('my-submissions-list');

        container.innerHTML = '<p class="loading">Loading...</p>';
        this.feed?.suspend();
        modal.classList.add('active');

        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch('/api/gallery/my-submissions', {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            const { items } = await response.json();

            if (items.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <h3>No submissions yet</h3>
                        <p>Upload your first media to get started!</p>
                    </div>
                `;
            } else {
                container.innerHTML = '';
                items.forEach(item => {
                    container.appendChild(this.createSubmissionItem(item));
                });
            }
        } catch (error) {
            console.error('Failed to load submissions:', error);
            container.innerHTML = '<p class="loading">No submissions</p>';
        }
    }

    createSubmissionItem(item) {
        const div = document.createElement('div');
        div.className = 'submission-item';

        const mediaElement = item.media_type === 'video'
            ? `<div class="submission-video-wrapper">
                   <video class="submission-thumbnail" src="${item.media_url}" muted preload="metadata"></video>
                   <div class="video-play-icon">
                       <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                           <path d="M8 5v14l11-7z"/>
                       </svg>
                   </div>
               </div>`
            : `<img class="submission-thumbnail" src="${item.media_url}" alt="${this.escapeHtml(item.title)}">`;

        const statusClass = item.status;
        const statusText = item.status.charAt(0).toUpperCase() + item.status.slice(1);

        div.innerHTML = `
            ${mediaElement}
            <div class="submission-details">
                <div class="submission-title">${this.escapeHtml(item.title)}</div>
                <div class="submission-status ${statusClass}">${statusText}</div>
                <div class="submission-date">${this.formatDate(item.created_at)}</div>
                ${item.rejection_reason ? `<div class="submission-rejection">Reason: ${this.escapeHtml(item.rejection_reason)}</div>` : ''}
                <div class="submission-actions">
                    <button class="delete-btn" data-id="${item.id}">Delete</button>
                </div>
            </div>
        `;

        // Delete button
        const deleteBtn = div.querySelector('.delete-btn');
        deleteBtn.addEventListener('click', () => this.deleteSubmission(item.id));

        return div;
    }

    async deleteSubmission(id) {
        if (!(await window.emAsk({ title: 'Delete this submission?', message: "This can't be undone.", ok: 'Delete', danger: true }))) {
            return;
        }

        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`/api/gallery/${id}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error('Failed to delete');
            }

            this.showToast('Submission deleted', 'success');
            this.openSubmissionsModal(); // Refresh list
        } catch (error) {
            console.error('Delete error:', error);
            this.showToast('Failed to delete submission', 'error');
        }
    }

    openUploadModal() {
        if (!this.currentUser) {
            this.showToast('Please log in to upload media', 'error');
            return;
        }

        // The feed goes quiet while the post sheet is up, so previews are audible.
        this.feed?.suspend();
        const modal = document.getElementById('upload-modal');
        modal.classList.add('active');
        this.showUploadStep(1);
    }

    /* The post sheet is three short steps: pick the media, add a look and a
       sound, write the caption. */
    showUploadStep(step) {
        const form = document.getElementById('upload-form');
        if (!form) return;
        this.uploadStep = Math.max(1, Math.min(3, step));
        form.dataset.step = String(this.uploadStep);
        form.querySelectorAll('.upload-step').forEach(el => { el.hidden = Number(el.dataset.step) !== this.uploadStep; });
        const names = ['Pick a picture or video', 'Add a look and a sound', 'Write a caption'];
        const head = document.getElementById('upload-step-name');
        if (head) head.textContent = `Step ${this.uploadStep} of 3 · ${names[this.uploadStep - 1]}`;
        document.querySelectorAll('#upload-step-dots i').forEach((dot, i) => dot.classList.toggle('on', i < this.uploadStep));
        // Leaving the sound step stops whatever was previewing.
        if (this.uploadStep !== 2) window.GallerySound?.stop();
        this.syncUploadStep();
        form.closest('.modal-body')?.scrollTo?.(0, 0);
    }

    syncUploadStep() {
        const step = this.uploadStep || 1;
        const hasFile = !!document.getElementById('media-file')?.files?.length;
        const back = document.getElementById('upload-back');
        const next = document.getElementById('upload-next');
        const post = document.getElementById('upload-post');
        const cancel = document.querySelector('#upload-form .modal-cancel');
        if (!back || !next || !post) return;
        back.hidden = step === 1;
        if (cancel) cancel.hidden = step !== 1;
        next.hidden = step === 3;
        post.hidden = step !== 3;
        next.disabled = step === 1 && !hasFile;
    }

    setupUploadSteps() {
        document.getElementById('upload-back')?.addEventListener('click', () => this.showUploadStep(this.uploadStep - 1));
        document.getElementById('upload-next')?.addEventListener('click', () => this.showUploadStep(this.uploadStep + 1));
        this.showUploadStep(1);
    }

    /* A post's caption. Older posts have a separate title and description:
       those are joined. Newer posts keep a long caption whole in the text,
       with its opening repeated as the title, so only the text is shown. */
    static caption(item) {
        const title = String(item.title || '').trim();
        const text = String(item.description || '').trim();
        if (!text) return title;
        if (!title) return text;
        const opening = title.endsWith('…') ? title.slice(0, -1).trimEnd() : title;
        if (text.startsWith(opening)) return text;
        return `${title}\n${text}`;
    }

    stopViewerSound() {
        window.GallerySound?.stop();
    }

    closeModal(modal) {
        modal.classList.remove('active');
        // Whatever was playing (a post's sound, or a preview in the post sheet) stops with it.
        if (modal.id === 'viewer-modal' || modal.id === 'upload-modal' || modal.id === 'submissions-modal') {
            this.stopViewerSound();
            // The feed's own playback comes back when the sheet over it closes.
            this.feed?.resume();
        }

        // Clear URL hash when closing viewer
        if (modal.id === 'viewer-modal' && window.location.hash) {
            window.history.pushState(null, '', window.location.pathname);
        }

        // Stop videos and cleanup HLS instances
        const videos = modal.querySelectorAll('video');
        videos.forEach(video => {
            video.pause();
            video.currentTime = 0;
            // Cleanup HLS.js instance to prevent memory leaks
            if (video._hls) {
                video._hls.destroy();
                video._hls = null;
            }
        });
    }

    loadMore() {
        if (this.feedMode || !this.gridStarted) return;
        this.loadGallery(true);
    }

    /* Safe for both element text and quoted attributes: titles, names and
       captions are written by anyone, and they're placed in alt="…" too. */
    escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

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

        if (seconds < 60) {
            return 'just now';
        } else if (minutes < 60) {
            return minutes === 1 ? '1m' : `${minutes}m`;
        } else if (hours < 24) {
            return hours === 1 ? '1h' : `${hours}h`;
        } else if (days === 1) {
            return 'yesterday';
        } else if (days < 7) {
            return `${days}d`;
        } else if (weeks < 5) {
            return weeks === 1 ? '1w' : `${weeks}w`;
        } else if (months < 12) {
            return months === 1 ? '1mo' : `${months}mo`;
        } else {
            return years === 1 ? '1y' : `${years}y`;
        }
    }

    changeSort(sortBy) {
        if (this.currentSort === sortBy) return;

        this.currentSort = sortBy;
        this.currentPage = 1;
        this.pageLoaded = 0;

        // Update active sort button
        document.querySelectorAll('.sort-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.sort === sortBy);
        });

        // Reload gallery
        this.loadGallery();
    }

    goToPage(page) {
        if (page < 1 || page > this.totalPages || page === this.currentPage) return;
        this.currentPage = page;
        this.loadGallery();
        const grid = document.getElementById('gallery-grid');
        if (grid) scrollTo({ top: grid.getBoundingClientRect().top + scrollY - 90, behavior: 'smooth' });
    }

    // Page buttons show once the page's 24 posts are all in (hide = still loading).
    updatePagination(hide = false) {
        const paginationContainer = document.querySelector('.pagination-container');
        if (!paginationContainer) return;
        if (hide) {
            paginationContainer.style.display = 'none';
            return;
        }

        if (this.totalPages <= 1) {
            paginationContainer.style.display = 'none';
            return;
        }

        paginationContainer.style.display = 'flex';

        let html = '';

        // Previous button
        html += `<button class="pagination-btn pagination-prev" data-page="${this.currentPage - 1}" ${this.currentPage === 1 ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
            <span>Previous</span>
        </button>`;

        // Page numbers
        html += '<div class="pagination-numbers">';

        const maxVisible = 7;
        let startPage = Math.max(1, this.currentPage - Math.floor(maxVisible / 2));
        let endPage = Math.min(this.totalPages, startPage + maxVisible - 1);

        if (endPage - startPage < maxVisible - 1) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }

        // First page + ellipsis
        if (startPage > 1) {
            html += `<button class="pagination-btn pagination-num" data-page="1">1</button>`;
            if (startPage > 2) {
                html += `<span class="pagination-ellipsis">...</span>`;
            }
        }

        // Page numbers
        for (let i = startPage; i <= endPage; i++) {
            html += `<button class="pagination-btn pagination-num ${i === this.currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
        }

        // Ellipsis + last page
        if (endPage < this.totalPages) {
            if (endPage < this.totalPages - 1) {
                html += `<span class="pagination-ellipsis">...</span>`;
            }
            html += `<button class="pagination-btn pagination-num" data-page="${this.totalPages}">${this.totalPages}</button>`;
        }

        html += '</div>';

        // Next button
        html += `<button class="pagination-btn pagination-next" data-page="${this.currentPage + 1}" ${this.currentPage === this.totalPages ? 'disabled' : ''}>
            <span>Next</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
        </button>`;

        paginationContainer.innerHTML = html;
    }

    async toggleLike(itemId, buttonElement) {
        if (!this.currentUser) {
            this.showToast('Please log in to like items', 'error');
            return;
        }

        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`/api/gallery/like/${itemId}`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error('Failed to toggle like');
            }

            const result = await response.json();

            // Update button state
            const currentCount = parseInt(buttonElement.innerHTML.match(/\d+/)[0]) || 0;
            const newCount = result.liked ? currentCount + 1 : currentCount - 1;

            buttonElement.dataset.liked = result.liked ? '1' : '0';
            buttonElement.className = 'like-btn' + (result.liked ? ' liked' : '');
            buttonElement.innerHTML = newCount;

            const likesCount = newCount || 0;

            // Update likes display in gallery grid (only if item is currently rendered)
            const galleryItem = document.querySelector(`.gallery-item[data-id="${itemId}"]`);
            if (galleryItem) {
                const likesDisplay = galleryItem.querySelector('.likes-display');
                if (likesDisplay) {
                    likesDisplay.innerHTML = likesCount;
                    likesDisplay.classList.toggle('liked', result.liked);
                }
            }

        } catch (error) {
            console.error('Like error:', error);
            this.showToast('Failed to update like', 'error');
        }
    }

    async adminDeleteItem(itemId) {
        if (!(await window.emAsk({ title: 'Delete this gallery item?', message: "This can't be undone.", ok: 'Delete', danger: true }))) {
            return;
        }

        try {
            const token = localStorage.getItem('auth_token');
            const response = await fetch(`/api/gallery/${itemId}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error('Failed to delete');
            }

            this.showToast('Item deleted successfully', 'success');

            // Both layouts may hold the post: drop it from the feed now, and
            // refresh the grid (now on desktop, or next time it's shown).
            this.feed?.remove(Number(itemId));
            if (this.feedMode) {
                this.gridStale = true;
                return;
            }

            // Close viewer modal
            const viewerModal = document.getElementById('viewer-modal');
            this.closeModal(viewerModal);

            // Reload gallery
            this.currentPage = 1;
        this.pageLoaded = 0;
            this.loadGallery();

        } catch (error) {
            console.error('Delete error:', error);
            this.showToast('Failed to delete item', 'error');
        }
    }

    isAdmin() {
        if (!this.currentUser || !this.currentUser.role) return false;
        try {
            const roles = this.currentUser.role;
            return roles.includes('admin') || roles.includes('moderator');
        } catch {
            return false;
        }
    }

    setupCustomVideoPlayer(container) {
        const player = container.querySelector('.custom-video-player');
        const video = player.querySelector('video');
        const playPauseBtn = player.querySelector('.play-pause-btn');
        const playIcon = player.querySelector('.play-icon');
        const pauseIcon = player.querySelector('.pause-icon');
        const progressBar = player.querySelector('.progress-bar');
        const progressFilled = player.querySelector('.progress-filled');
        const timeDisplay = player.querySelector('.time-display');
        const volumeBtn = player.querySelector('.volume-btn');
        const fullscreenBtn = player.querySelector('.fullscreen-btn');

        // Play/Pause
        playPauseBtn.addEventListener('click', () => {
            if (video.paused) {
                video.play();
                playIcon.style.display = 'none';
                pauseIcon.style.display = 'block';
            } else {
                video.pause();
                playIcon.style.display = 'block';
                pauseIcon.style.display = 'none';
            }
        });

        // Click video to play/pause
        video.addEventListener('click', () => playPauseBtn.click());

        // Update progress bar
        video.addEventListener('timeupdate', () => {
            const percent = (video.currentTime / video.duration) * 100;
            progressFilled.style.width = percent + '%';
            timeDisplay.textContent = `${this.formatTime(video.currentTime)} / ${this.formatTime(video.duration)}`;
        });

        // Seek
        progressBar.addEventListener('click', (e) => {
            const rect = progressBar.getBoundingClientRect();
            const percent = (e.clientX - rect.left) / rect.width;
            video.currentTime = percent * video.duration;
        });

        // Volume
        volumeBtn.addEventListener('click', () => {
            video.muted = !video.muted;
            volumeBtn.style.opacity = video.muted ? '0.5' : '1';
        });

        // Fullscreen
        fullscreenBtn.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                player.requestFullscreen();
            } else {
                document.exitFullscreen();
            }
        });

        // Auto-play
        video.play().catch(() => {
            // Auto-play failed, show play button
            playIcon.style.display = 'block';
            pauseIcon.style.display = 'none';
        });
    }

    formatTime(seconds) {
        if (isNaN(seconds)) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    async generateVideoThumbnail(videoFile) {
        return new Promise((resolve, reject) => {
            const video = document.createElement('video');
            video.preload = 'metadata';
            video.muted = true;
            video.playsInline = true;

            video.onloadedmetadata = () => {
                // Seek to 1 second or 10% of video duration, whichever is shorter
                const seekTime = Math.min(1, video.duration * 0.1);
                video.currentTime = seekTime;
            };

            video.onseeked = () => {
                try {
                    // Create canvas to capture frame
                    const canvas = document.createElement('canvas');
                    canvas.width = video.videoWidth;
                    canvas.height = video.videoHeight;

                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

                    // Convert to blob (JPEG with 85% quality)
                    canvas.toBlob((blob) => {
                        if (blob) {
                            resolve(blob);
                        } else {
                            reject(new Error('Failed to generate thumbnail blob'));
                        }
                        // Cleanup
                        video.src = '';
                        URL.revokeObjectURL(video.src);
                    }, 'image/jpeg', 0.85);
                } catch (error) {
                    reject(error);
                }
            };

            video.onerror = () => {
                reject(new Error('Failed to load video for thumbnail generation'));
            };

            // Load video from file
            video.src = URL.createObjectURL(videoFile);
        });
    }

    async fetchVideoAsBlob(videoUrl) {
        const response = await fetch(videoUrl);
        if (!response.ok) {
            throw new Error('Failed to fetch video');
        }
        return await response.blob();
    }

    async sharePost(postId) {
        // Use the embed URL for better Discord previews
        const shareUrl = `${location.origin}/gallery/${postId}`;

        try {
            // Try native Web Share API first (mobile friendly)
            if (navigator.share) {
                await navigator.share({
                    title: 'Gallery Post',
                    url: shareUrl
                });
                this.showToast('Shared successfully!', 'success');
            } else {
                // Fallback to clipboard
                await navigator.clipboard.writeText(shareUrl);
                this.showToast('Link copied to clipboard!', 'success');
            }
        } catch (error) {
            // If clipboard fails, show a prompt with the URL
            if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
                // User cancelled share dialog
                return;
            }

            // Last resort: show prompt
            window.emAsk({ title: 'Copy this link', input: { value: shareUrl }, ok: 'Done', cancel: false });
        }
    }

    showToast(message, type = 'info') {
        // Use existing toast system from Utils if available
        if (window.Utils && window.Utils.showToast) {
            window.Utils.showToast('Gallery', message, type);
        } else {
            console.log(message);
        }
    }
}

// Initialize gallery when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        window.gallery = new Gallery();
    });
} else {
    window.gallery = new Gallery();
}


// The feed script reads the caption helper from here.
window.Gallery = Gallery;
