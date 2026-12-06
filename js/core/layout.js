/* Split out of the old js/script.js (see git history). Loaded via js/core/bridge.js. */

// Stroke icons for the mobile dock (24px grid, currentColor).
const DOCK_ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>',
  catalog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
  trading: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h13m0 0-3.5-3.5M17 7l-3.5 3.5"/><path d="M20 17H7m0 0 3.5-3.5M7 17l3.5 3.5"/></svg>',
  forum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5c-1.1 0-2.14-.22-3.08-.63L5 20l1.63-5.42A7.5 7.5 0 1 1 21 11.5Z"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  games: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-3.96 3.43l-.9 6.32A2.6 2.6 0 0 0 4.4 17.7c.85 0 1.64-.43 2.1-1.14L8 14h8l1.5 2.56c.46.71 1.25 1.14 2.1 1.14a2.6 2.6 0 0 0 2.56-2.95l-.9-6.32A4 4 0 0 0 17.3 5Z"/></svg>',
  gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 4.5-4.5 3 3L16 11l4 4.5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5c0 4.5 3 8.1 7 10 4-1.9 7-5.5 7-10V6l-7-3Z"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12.2V5a1.5 1.5 0 0 1 1.5-1.5h7.200a1.500 1.500 0 0 1 1.060.44l7.300 7.300a1.500 1.500 0 0 1 0 2.120l-7.200 7.200a1.500 1.500 0 0 1-2.120 0l-7.300-7.300a1.500 1.500 0 0 1-.44-1.060Z"/><circle cx="8.2" cy="8.2" r="1.3"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h16v11H10l-4.500 3.500v-3.500H4z"/><path d="M8.500 9.500h7M8.500 12.500h4.500"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 3v4m8-4v4"/></svg>',
};

// ==================== LAYOUT (Header, Footer & Dock) ====================
const Layout = {
  navItems: [
    { href: '/games', label: 'Games', key: 'games' },
    { href: '/catalog', label: 'Catalog', key: 'catalog' },
    { href: '/trading', label: 'Trade', key: 'trading', new: true},
    { href: '/gamenights', label: 'Gamenights', key: 'gamenights' },
    { href: '/gallery', label: 'Gallery', key: 'gallery' },
    { href: '/scammers', label: 'Scammers', key: 'scammers' }
    // Hidden for now, pages still work by link:
    // { href: '/forum', label: 'Forum', key: 'forum' },
    // { href: '/value-tiers', label: 'Values', key: 'value-tiers' },
  ],

  // The phone bar is one row of pill tabs you swipe sideways. Profile lives on
  // the account button and Discord in the footer, so neither is here.
  dockItems: [
    { href: '/', label: 'Home', key: 'home', icon: 'home' },
    { href: '/games', label: 'Games', key: 'games', icon: 'games' },
    { href: '/catalog', label: 'Catalog', key: 'catalog', icon: 'catalog' },
    { href: '/trading', label: 'Trade', key: 'trading', icon: 'trading' },
    { href: '/gamenights', label: 'Gamenights', key: 'gamenights', icon: 'calendar' },
    { href: '/gallery', label: 'Gallery', key: 'gallery', icon: 'gallery' },
    { href: '/scammers', label: 'Scammers', key: 'scammers', icon: 'shield' },
    // { href: '/forum', label: 'Forum', key: 'forum', icon: 'forum' },
    // { href: '/value-tiers', label: 'Values', key: 'value-tiers', icon: 'tag' },
  ],

  getActiveNav() {
    const data = document.body?.dataset?.activeNav;
    if (data) return data;
    const path = (window.location.pathname || '').replace(/\/$/, '') || '/';
    if (path === '/' || path === '/index' || path === '/index.html') return null;
    const match = path.match(/^\/(catalog|trading|forum|gallery|scammers|profile|gamenights|value-tiers|games)/);
    return match ? match[1] : null;
  },

  // Pages this browser has opened. Tabs for the rest get a small dot.
  seenPages() {
    try { return new Set(JSON.parse(localStorage.getItem('emwiki.seenPages') || '[]')); }
    catch { return new Set(); }
  },

  markPageSeen(key) {
    const seen = this.seenPages();
    if (seen.has(key)) return;
    seen.add(key);
    try { localStorage.setItem('emwiki.seenPages', JSON.stringify([...seen])); } catch { /* private mode */ }
  },

  renderDock() {
    const active = this.getActiveNav() || 'home';
    this.markPageSeen(active);
    const seen = this.seenPages();
    const tabs = this.dockItems.map(({ href, label, key, icon }) => {
      const fresh = key !== 'home' && !seen.has(key);
      return `<a href="${href}" class="dock-item${active === key ? ' active' : ''}" data-key="${key}"${active === key ? ' aria-current="page"' : ''}>
        ${DOCK_ICONS[icon]}<span>${label}</span>${fresh ? '<i class="dock-dot" aria-hidden="true"></i><span class="dock-sr"> (not opened yet)</span>' : ''}
      </a>`;
    }).join('');

    return `<nav class="dock" aria-label="Primary"><div class="dock-scroll">${tabs}</div></nav>`;
  },

  renderHeader() {
    const active = this.getActiveNav();
    const navHtml = this.navItems.map(({ href, label, key, soon }) =>
      `<a href="${href}" class="nav-link${active === key ? ' active' : ''}${soon ? ' nav-link-soon' : ''}">${label}</a>`
    ).join('\n\t\t\t');

    return `<header>
		<div id="christmaslights" style="display:none"></div>
		<a class="site-logo" href="/" aria-label="EM Wiki home">
			<svg width="500" height="300" viewBox="451 471 100 39" xmlns="http://www.w3.org/2000/svg">
				<defs>
					<linearGradient id="eppp1" y1="1" x2="0">
						<stop offset=".2" style="stop-color:#ff0" />
						<stop offset="1" style="stop-color:#24ff5a" />
					</linearGradient>
					<linearGradient id="eppp2" y1="1" x2="0">
						<stop offset="0" style="stop-color:#24ff5d" />
						<stop offset="1" style="stop-color:#ff0" />
					</linearGradient>
				</defs>
				<image id="cloud" x="461" y="459" href="/imgs/TWOKPhY.png" height="60" width="60" style="filter:opacity(.6)" />
				<text x="489" y="503" text-anchor="middle" stroke="#000" stroke-width="2.3" paint-order="stroke" stroke-linejoin="round" fill="url(#eppp1)" style="animation:floatAnim 12s ease-in-out infinite;font:200 46px Slapstick">EM</text>
				<image id="epic-image" x="464" y="463" href="/imgs/epicfaces/kitta.png" height="60" width="60" style="scale:.48;transform:translate(846px,103px);rotate:20deg;transform-origin:center;animation:floatAnim2 15s ease-in-out 1s infinite alternate" />
				<image id="cloud" x="495" y="477" href="/imgs/8UUB0Gt.png" height="60" width="60" style="filter:opacity(.86)" />
				<text x="516" y="514" text-anchor="middle" stroke="#000" stroke-width="2.3" paint-order="stroke" stroke-linejoin="round" fill="url(#eppp2)" style="animation:floatAnim 12s ease-in-out infinite;animation-delay:5.5s;font:200 16px Slapstick">wiki</text>
				<image id="cloud" x="445" y="487" href="/imgs/oYKd3nJ.png" height="28" width="42" style="filter:opacity(.8)" />
			</svg>
		</a>
		<nav class="nav-links" aria-label="Primary">
			${navHtml}
		</nav>
	</header>`;
  },

  renderFooter(opts = {}) {
    const { showPet = false, showReportScammer = false } = opts;
    const isHome = !document.body?.dataset?.activeNav && (window.location.pathname || '/').replace(/\/$/, '').match(/^(\/|\/index\.html?)$/);
    // The old Google Sheet is retired: the link now opens its memorial page.
    const contactExtra = '<a id="kypsus" href="/the-sheet"><strong>@Kypsus</strong>\'s Google Sheet</a>';
    const footerBottom = '<p>© ' + new Date().getFullYear() + ' emwiki.net • made with ❤ by <span id="xnite-link" style="cursor: pointer; text-decoration: underline;">xnite</span></p>';
    const petHtml = showPet ? '\n\t\t<!-- Pet -->\n\t\t<div id="petContainer"><div id="pet"></div></div>' : '';

    return `<footer>
		<div class="footer-content">
			<div class="footer-section">
				<h4>Browse</h4>
				<a href="/catalog">Catalog</a>
				<a href="/gamenights">Gamenight Prizes</a>
				<a href="/value-tiers">Value Symbols (+, O/C, !)</a>
				<a href="/scammers">Scammers List</a>
				<a href="/admin" data-staff-only hidden>Admin Portal</a>
				<a href="/privacy-policy">Privacy Policy</a>

			</div>
			<div class="footer-section">
				<h4>Community</h4>
				<a href="/trading">Trading</a>
				<a href="/gallery">Gallery</a>
				<a href="/players">Players</a>
				<a href="/team">Who's behind EM</a>
				<a href="https://discord.gg/WZwRgZuEyQ" target="_blank" rel="noopener noreferrer">Discord</a>
			</div>
			<div class="footer-section">
				<h4>Contact</h4>
				<p>Found a bug? Reach out to <b>@xnite</b> on Discord!</p>
				${contactExtra}
			</div>
		</div>
		<div class="footer-bottom">
			${footerBottom}
		</div>${petHtml}
	</footer>`;
  },

  // The Admin Portal link is only useful to staff; it stays hidden until the
  // signed-in user turns out to be one. (The page itself checks access.)
  revealStaffLinks(user) {
    const roles = Array.isArray(user?.role) ? user.role : [];
    if (!roles.includes('admin') && !roles.includes('moderator')) return;
    document.querySelectorAll('[data-staff-only]').forEach((el) => { el.hidden = false; });
  },

  init() {
    // Keyboard: "/" jumps to the page's search box, Esc leaves it.
    document.addEventListener('keydown', (e) => {
      const box = document.querySelector('#search-bar, #searchInput');
      if (!box) return;
      const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        box.focus();
        box.select?.();
      } else if (e.key === 'Escape' && e.target === box) {
        box.blur();
      }
    });

    const headerEl = document.getElementById('site-header');
    const footerEl = document.getElementById('site-footer');
    const opts = {
      // boolean data attributes are present-but-empty, so test presence
      showPet: 'layoutPet' in (document.body?.dataset || {}),
      showReportScammer: 'layoutReportScammer' in (document.body?.dataset || {})
    };
    if (headerEl) headerEl.outerHTML = this.renderHeader();
    if (footerEl) footerEl.outerHTML = this.renderFooter(opts);

    // Mobile dock on every page that has the shared header (CSS hides it ≥768px)
    if (headerEl && !document.querySelector('.dock')) {
      document.body.insertAdjacentHTML('beforeend', this.renderDock());
      this.setupDockChip();
    }
    this.setupSearchClear();
    // December: lets the styles turn on their festive touches.
    if (new Date().getMonth() === 11) document.documentElement.classList.add('is-december');
    // Seasonal app icon (used when someone adds the site to their home screen).
    const seasonalIcon = { 9: '/imgs/apphalloween.png', 11: '/imgs/appchristmas.png' }[new Date().getMonth()];
    if (seasonalIcon) document.querySelectorAll('link[rel="apple-touch-icon"]').forEach(l => { l.href = seasonalIcon; });
    this.matchBrowserBars();
    this.dropHoverOnTouch();
    this.watchBrowserBar();
  },

  /* Touch screens have no hover, but phones still apply :hover styles to
     whatever the finger lands on while scrolling. On those devices every
     :hover rule is taken out of the loaded stylesheets, so nothing lifts,
     glows or recolours under a scrolling finger. */
  dropHoverOnTouch() {
    if (!matchMedia('(hover: none)').matches) return;
    const clean = (rules) => {
      for (let i = rules.length - 1; i >= 0; i--) {
        const rule = rules[i];
        try {
          if (rule.styleSheet) clean(rule.styleSheet.cssRules);        // @import
          if (rule.selectorText && rule.selectorText.includes(':hover')) {
            const kept = rule.selectorText.split(/,(?![^()]*\))/).filter(part => !part.includes(':hover'));
            if (kept.length) rule.selectorText = kept.join(',');
            else { rule.parentRule ? rule.parentRule.deleteRule(i) : rule.parentStyleSheet.deleteRule(i); continue; }
          }
          if (rule.cssRules && rule.cssRules.length) clean(rule.cssRules); // @media, @layer, nesting
        } catch { /* a rule the browser won't let us touch */ }
      }
    };
    const run = () => {
      for (const sheet of document.styleSheets) {
        try { clean(sheet.cssRules); } catch { /* cross-origin sheet */ }
      }
    };
    run();
    window.addEventListener('load', run, { once: true });
  },

  /* iPhone Safari: when its bottom bar shrinks away on scroll (or the site
     runs from the home screen), the page reaches the screen's bottom edge.
     Mark that state so the bar can sit a little higher, clear of the home
     indicator. */
  watchBrowserBar() {
    const root = document.documentElement;
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    let low = window.innerHeight, high = window.innerHeight;
    const check = () => {
      const h = window.innerHeight;
      low = Math.min(low, h); high = Math.max(high, h);
      const barHidden = standalone || (high - low > 30 && h > (low + high) / 2);
      root.classList.toggle('browser-bar-hidden', barHidden);
    };
    check();
    window.addEventListener('resize', check, { passive: true });
    window.visualViewport?.addEventListener('resize', check, { passive: true });
  },

  /* Phone browsers tint the strip behind the notch/island with the page's
     theme colour. Keep it equal to the header's colour in both themes. */
  matchBrowserBars() {
    const header = document.querySelector('header');
    if (!header) return;
    const apply = () => {
      const colour = getComputedStyle(header).backgroundColor;
      if (!colour || colour === 'rgba(0, 0, 0, 0)') return;
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
      }
      meta.content = colour;
      document.documentElement.style.backgroundColor = colour;
    };
    apply();
    new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  },

  /* A small "clear" (×) button inside every search box, shown while it has
     text. Clearing goes through the box's own input event, so each page's
     search reacts exactly as if the text had been deleted by hand. */
  setupSearchClear() {
    document.querySelectorAll('#search-bar, #forum-search, #searchInput, #user-search-input').forEach((input) => {
      const box = input.parentElement;
      if (!box || box.querySelector('.search-clear')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-clear';
      btn.hidden = true;
      btn.setAttribute('aria-label', 'Clear search');
      btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      box.classList.add('has-search-clear');
      input.after(btn);
      // Keep the × inside the box's right end, wherever the input sits in its
      // row (the catalog has My Lists beside it, whose width varies).
      const place = () => {
        const right = box.clientWidth - (input.offsetLeft + input.offsetWidth);
        btn.style.right = `${Math.max(0, right) + 12}px`;
        btn.style.left = 'auto';
      };
      if ('ResizeObserver' in window) new ResizeObserver(place).observe(box);
      place();
      const sync = () => { btn.hidden = !input.value; if (!btn.hidden) place(); };
      input.addEventListener('input', sync);
      btn.addEventListener('click', () => {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        sync();
      });
      sync();
    });
  },

  /* The lit pill behind the current tab is one element that slides to the tab
     you tap. The tapped tab is marked current straight away and the next page
     draws the pill in the same place, so it reads as one move. The row also
     remembers how far it was swiped, so it doesn't jump between pages. */
  setupDockChip() {
    // Tapping the tab you are already on scrolls back to the top, like an app.
    document.querySelector('.dock .dock-item.active')?.addEventListener('click', (e) => {
      e.preventDefault();
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    });

    const dock = document.querySelector('.dock');
    const row = dock?.querySelector('.dock-scroll');
    if (!row) return;
    const chip = document.createElement('span');
    chip.className = 'dock-chip';
    chip.setAttribute('aria-hidden', 'true');
    row.prepend(chip);
    const home = row.querySelector('.dock-item.active');
    const SCROLL_KEY = 'emwiki.dockScroll';

    const place = (animate) => {
      const tab = row.querySelector('.dock-item.active');
      if (!tab || !row.offsetWidth) { dock.classList.remove('has-chip'); return; }
      if (!animate) chip.style.transition = 'none';
      chip.style.width = `${tab.offsetWidth}px`;
      chip.style.height = `${tab.offsetHeight}px`;
      chip.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
      if (!animate) { void chip.offsetWidth; chip.style.transition = ''; }
      dock.classList.add('has-chip');
    };
    const setActive = (item) => {
      row.querySelectorAll('.dock-item.active').forEach(el => el.classList.remove('active'));
      item?.classList.add('active');
    };
    // Soft fades on whichever side still has tabs to swipe to.
    const edges = () => {
      const max = row.scrollWidth - row.clientWidth;
      dock.classList.toggle('more-left', row.scrollLeft > 4);
      dock.classList.toggle('more-right', row.scrollLeft < max - 4);
    };
    // Bring a tab fully into view, with a peek of its neighbours.
    const reveal = (tab, smooth) => {
      if (!tab) return;
      const peek = 44;
      const left = tab.offsetLeft - peek;
      const right = tab.offsetLeft + tab.offsetWidth + peek - row.clientWidth;
      let to = row.scrollLeft;
      if (to > left) to = left;
      else if (to < right) to = right;
      row.scrollTo({ left: Math.max(0, to), behavior: smooth ? 'smooth' : 'auto' });
    };
    const settle = () => {
      try {
        const saved = Number(sessionStorage.getItem(SCROLL_KEY));
        if (saved > 0) row.scrollLeft = saved;
      } catch { /* private mode */ }
      reveal(row.querySelector('.dock-item.active'), false);
      place(false);
      edges();
    };

    settle();
    window.addEventListener('resize', settle);
    document.fonts?.ready.then(settle);

    let saveTimer = 0;
    row.addEventListener('scroll', () => {
      edges();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(row.scrollLeft))); } catch { /* private mode */ }
      }, 120);
    }, { passive: true });

    row.addEventListener('click', (e) => {
      const tab = e.target.closest('a.dock-item');
      if (!tab || tab.classList.contains('active')) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; // opening elsewhere
      tab.querySelector('.dock-dot')?.remove();
      tab.querySelector('.dock-sr')?.remove();
      setActive(tab);
      place(true);
      reveal(tab, true);
      try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(row.scrollLeft))); } catch { /* private mode */ }
    });
    // Back from the page cache: this page's own tab is the current one again.
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      setActive(home);
      settle();
    });
  }
};

export { Layout };
