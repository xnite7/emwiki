/* Games wiki: /games (every minigame, or every map) and /games/<slug> (one
   minigame). Admins edit pages in place. API: functions/api/wiki/[[path]].js */

const TYPES = {
  Survival: { color: '#ff6b6b', icon: '<path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6z"/>' },
  Racing: { color: '#4dabf7', icon: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>' },
  Versus: { color: '#f783ac', icon: '<path d="m14.5 17.5 6-6V5h-6.5l-6 6M13 19l-8-8M9 15l-4 4M7 13l-2 2"/>' },
  Team: { color: '#51cf66', icon: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.2c3 .2 6 2.2 6 5.8"/>' },
  Luck: { color: '#fcc419', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/>' },
  Controller: { color: '#9775fa', icon: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-3.96 3.43l-.9 6.32A2.6 2.6 0 0 0 4.4 17.7c.85 0 1.64-.43 2.1-1.14L8 14h8l1.5 2.56c.46.71 1.25 1.14 2.1 1.14a2.6 2.6 0 0 0 2.56-2.95l-.9-6.32A4 4 0 0 0 17.3 5Z"/>' }
};
const STATUS_LABEL = { current: null, seasonal: 'Seasonal', event: 'Event', removed: 'Removed' };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Plain-text fields from the API are already HTML-escaped once.
const txt = (s) => String(s ?? '').replace(/&(?!amp;|lt;|gt;|quot;|#\d+;)/g, '&amp;').replace(/</g, '&lt;');
const img = (ref) => (ref ? `/api/wiki/img/${encodeURIComponent(ref)}` : '');
const token = () => localStorage.getItem('auth_token');
const authHeaders = (extra = {}) => ({ ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...extra });
const toast = (t, m, k = 'info') => window.Utils?.showToast?.(t, m, k);
const typeIcon = (t, cls = '') => TYPES[t]
  ? `<svg class="gw-ticon ${cls}" viewBox="0 0 24 24" aria-hidden="true" style="--t:${TYPES[t].color}">${TYPES[t].icon}</svg>` : '';

let games = [];
let canEdit = false;
const filters = { view: 'games', type: null, status: 'live', q: '' };

/* ── Loading & routing ───────────────────────────────────────────────── */

async function loadList(force = false) {
  if (games.length && !force) return;
  const res = await fetch('/api/wiki/games', { headers: authHeaders(), cache: force ? 'no-store' : 'default' });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  games = data.games || [];
  canEdit = !!data.canEdit;
}

function slugFromPath() {
  return /^\/games\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1] || null;
}

async function route() {
  const slug = slugFromPath();
  if (slug) {
    $('gw-index').hidden = true;
    $('gw-page').hidden = false;
    await showPage(slug);
  } else {
    stopSong();
    $('gw-page').hidden = true;
    $('gw-page').replaceChildren();
    $('gw-index').hidden = false;
    document.title = 'Minigames & Maps - EM Wiki';
    try {
      await loadList();
    } catch {
      $('gw-count').textContent = "Couldn't load the minigames. Try again in a bit.";
      return;
    }
    drawIndex();
  }
}

function go(path) {
  if (location.pathname === path) return;
  history.pushState(null, '', path);
  window.scrollTo(0, 0);
  route();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-go]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
window.addEventListener('popstate', route);

/* ── Index ───────────────────────────────────────────────────────────── */

function setupIndex() {
  $('gw-types').innerHTML = `<button type="button" class="gw-chip" data-type="" aria-pressed="true">All</button>` +
    Object.keys(TYPES).map(t => `<button type="button" class="gw-chip" data-type="${t}" aria-pressed="false" style="--t:${TYPES[t].color}">${typeIcon(t)}${t}</button>`).join('');
  $('gw-types').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    filters.type = b.dataset.type || null;
    $('gw-types').querySelectorAll('[data-type]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    drawIndex();
  });
  document.querySelectorAll('.gw-tab').forEach(tab => tab.addEventListener('click', () => {
    filters.view = tab.dataset.view;
    document.querySelectorAll('.gw-tab').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    drawIndex();
  }));
  $('gw-status').addEventListener('change', (e) => { filters.status = e.target.value; drawIndex(); });
  let t;
  $('gw-q').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => { filters.q = e.target.value.trim().toLowerCase(); drawIndex(); }, 120);
  });
  $('gw-new').addEventListener('click', newPage);
}

const statusOk = (g) => filters.status === 'all'
  || (filters.status === 'live' && g.status !== 'removed')
  || (filters.status === 'seasonal' && (g.status === 'seasonal' || g.status === 'event'))
  || (filters.status === 'removed' && g.status === 'removed');

function drawIndex() {
  $('gw-new').hidden = !canEdit;
  const mapTotal = games.reduce((n, g) => n + (g.status === 'removed' ? 0 : g.maps.length), 0);
  $('gw-hero-sub').textContent = `${games.filter(g => g.status !== 'removed').length} minigames and ${mapTotal} maps in Epic Minigames, with how to play, tips and trivia.`;
  drawWall();

  const q = filters.q;
  const list = games.filter(g => statusOk(g) && (!filters.type || g.type === filters.type));
  const grid = $('gw-grid');
  grid.classList.toggle('gw-grid--maps', filters.view === 'maps');

  if (filters.view === 'games') {
    const shown = list.filter(g => !q || g.name.toLowerCase().includes(q)
      || g.maps.some(m => m.name.toLowerCase().includes(q) || (m.creator || '').toLowerCase().includes(q)));
    $('gw-count').textContent = `${shown.length} minigame${shown.length === 1 ? '' : 's'}`;
    grid.innerHTML = shown.map(g => {
      const cover = g.maps.find(m => m.image)?.image;
      const label = STATUS_LABEL[g.status];
      return `<a class="gw-card" href="/games/${g.slug}" data-go style="--t:${TYPES[g.type]?.color || '#888'}">
        <span class="gw-card-img">${cover ? `<img src="${img(cover)}" alt="" loading="lazy" decoding="async">` : ''}
          ${label ? `<em class="gw-flag gw-flag--${g.status}">${label}</em>` : ''}</span>
        <span class="gw-card-body">
          <strong>${txt(g.name)}</strong>
          <span class="gw-card-meta">${typeIcon(g.type)}${g.type || 'Minigame'} · ${g.maps.length} map${g.maps.length === 1 ? '' : 's'}</span>
        </span>
      </a>`;
    }).join('') || '<p class="gw-empty">Nothing matches that.</p>';
  } else {
    const maps = list.flatMap(g => g.maps.map(m => ({ ...m, game: g })))
      .filter(m => !q || m.name.toLowerCase().includes(q) || m.game.name.toLowerCase().includes(q) || (m.creator || '').toLowerCase().includes(q));
    $('gw-count').textContent = `${maps.length} map${maps.length === 1 ? '' : 's'}`;
    grid.innerHTML = maps.map(m => `<a class="gw-card gw-card--map" href="/games/${m.game.slug}#map-${encodeURIComponent(m.name)}" data-go style="--t:${TYPES[m.game.type]?.color || '#888'}">
        <span class="gw-card-img">${m.image ? `<img src="${img(m.image)}" alt="" loading="lazy" decoding="async">` : ''}
          ${m.note ? `<em class="gw-flag gw-flag--seasonal">${txt(m.note)}</em>` : ''}</span>
        <span class="gw-card-body">
          <strong>${m.name === 'Original' ? txt(m.game.name) : txt(m.name)}</strong>
          <span class="gw-card-meta">${typeIcon(m.game.type)}${m.name === 'Original' ? 'Original map' : txt(m.game.name)}${m.creator ? ` · by ${txt(m.creator)}` : ''}</span>
        </span>
      </a>`).join('') || '<p class="gw-empty">Nothing matches that.</p>';
  }
}

// Hero backdrop: a slow wall of map thumbnails.
let wallDone = false;
function drawWall() {
  if (wallDone) return;
  const pics = games.filter(g => g.status !== 'removed').flatMap(g => g.maps.map(m => m.image).filter(Boolean));
  if (!pics.length) return;
  wallDone = true;
  for (let i = pics.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pics[i], pics[j]] = [pics[j], pics[i]]; }
  const row = (set) => `<div class="gw-wall-row">${[...set, ...set].map(p => `<img src="${img(p)}" alt="" loading="lazy" decoding="async">`).join('')}</div>`;
  $('gw-wall').innerHTML = row(pics.slice(0, 10)) + row(pics.slice(10, 20)) + row(pics.slice(20, 30));
}

/* ── One minigame ────────────────────────────────────────────────────── */

let page = null;    // { game, canEdit, edited, fromSeed }
let editing = false;
let draft = null;

async function showPage(slug) {
  const el = $('gw-page');
  el.innerHTML = '<p class="gw-loading">Loading…</p>';
  try {
    const res = await fetch(`/api/wiki/games/${slug}`, { headers: authHeaders() });
    if (res.status === 404) {
      el.innerHTML = `<div class="gw-missing"><h1>No minigame here</h1><p><a href="/games" data-go>See all minigames</a></p></div>`;
      return;
    }
    if (!res.ok) throw new Error(res.status);
    page = await res.json();
    canEdit = !!page.canEdit;
  } catch {
    el.innerHTML = '<p class="gw-loading">Couldn\'t load this page. Try again in a bit.</p>';
    return;
  }
  editing = false;
  drawPage();
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: 'center' }));
}

function drawPage() {
  const g = editing ? draft : page.game;
  const el = $('gw-page');
  const color = TYPES[g.type]?.color || '#8a8fa8';
  document.title = `${g.name.replace(/&amp;/g, '&')} - Epic Minigames - EM Wiki`;
  el.style.setProperty('--t', color);
  el.classList.toggle('is-editing', editing);
  const ed = (field, html, tag = 'div', cls = '') =>
    `<${tag} class="${cls}" data-field="${field}"${editing ? ' contenteditable="true"' : ''}>${html || ''}</${tag}>`;
  const label = STATUS_LABEL[g.status];
  const mapsWithImg = g.maps.filter(m => m.image);
  const hero = mapsWithImg[0]?.image;

  stopSong();
  el.innerHTML = `
    <header class="gw-head">
      <div class="gw-head-bg" ${hero ? `style="background-image:url('${img(hero)}')"` : ''}></div>
      <div class="gw-head-inner">
        <a class="gw-back" href="/games" data-go>← All minigames</a>
        <div class="gw-head-tags">
          ${editing ? `<select data-k="type">${['', ...Object.keys(TYPES)].map(t => `<option value="${t}" ${t === (g.type || '') ? 'selected' : ''}>${t || 'No type'}</option>`).join('')}</select>
            <select data-k="status">${['current', 'seasonal', 'event', 'removed'].map(s => `<option value="${s}" ${s === g.status ? 'selected' : ''}>${s === 'current' ? 'In the game' : STATUS_LABEL[s]}</option>`).join('')}</select>`
          : `<span class="gw-type">${typeIcon(g.type)}${g.type || 'Minigame'}</span>${label ? `<span class="gw-flag gw-flag--${g.status}">${label}</span>` : ''}${g.badge ? '<span class="gw-flag gw-flag--badge">Badge</span>' : ''}`}
        </div>
        ${ed('name', g.name, 'h1', 'gw-name')}
        ${editing ? ed('summary', g.summary, 'div', 'gw-summary') : ''}
        ${canEdit ? `<div class="gw-admin">
          ${editing
            ? `<button type="button" class="gw-btn gw-btn--primary" data-act="save">Save</button>
               <button type="button" class="gw-btn" data-act="cancel">Cancel</button>`
            : `<button type="button" class="gw-btn" data-act="edit">✎ Edit page</button>
               ${page.edited && page.fromSeed ? '<button type="button" class="gw-btn" data-act="revert">Undo site edits</button>' : ''}
               <button type="button" class="gw-btn gw-btn--danger" data-act="delete">Delete</button>`}
        </div>` : ''}
      </div>
    </header>

    <div class="gw-body">
      <div class="gw-side">
      <aside class="gw-facts">
        ${editing ? `<dl>
          <dt>Scripter</dt><dd><input data-k="scripter" value="${esc(unesc(g.scripter))}"></dd>
          <dt>Large servers</dt><dd><input data-k="largeServer" value="${esc(unesc(g.largeServer))}"></dd>
          <dt>Song</dt><dd><input data-k="songTitle" placeholder="Artist - Song" value="${esc(unesc(g.song?.title))}"><input data-k="songUrl" placeholder="https://youtube.com/…" value="${esc(g.song?.url || '')}"></dd>
          <dt>Badge</dt><dd><label class="gw-check"><input type="checkbox" data-k="badge" ${g.badge ? 'checked' : ''}> Has a badge</label></dd>
        </dl>` : `
        ${g.song?.title ? `<div class="gw-song">
          <p class="gw-song-title"><span aria-hidden="true">♪</span> ${g.song.url
            ? `<a href="${esc(g.song.url)}" target="_blank" rel="noopener nofollow">${txt(g.song.title)}</a>` : txt(g.song.title)}</p>
          ${youtubeId(g.song.url) ? `<div class="gw-yt" data-yt="${youtubeId(g.song.url)}"></div>` : ''}
        </div>` : ''}
        ${g.largeServer ? `<dl><dt>Large servers</dt><dd>${txt(g.largeServer)}</dd></dl>` : ''}`}
      </aside>
      ${!editing && youtubeId(g.song?.url) ? '<canvas class="gw-viz" aria-hidden="true"></canvas>' : ''}
      </div>

      <div class="gw-main">
        <section class="gw-sec">
          <h2>How to play</h2>
          ${ed('gameplay', g.gameplay || (editing ? '' : '<p class="gw-muted">Not written yet.</p>'), 'div', 'gw-prose')}
        </section>

        <section class="gw-sec">
          <h2>Maps <span>${g.maps.length}</span></h2>
          <div class="gw-maps">
            ${g.maps.map((m, i) => `
              <figure class="gw-map" id="map-${esc(m.name)}" data-i="${i}">
                <div class="gw-map-img">
                  ${m.image ? `<img src="${img(m.image)}" alt="${esc(m.name)}" loading="lazy" decoding="async">` : '<span class="gw-noimg">No picture</span>'}
                  ${editing ? `<label class="gw-map-pic">Change picture<input type="file" accept="image/*" data-pic="${i}" hidden></label>` : ''}
                  ${!editing && m.note ? `<em class="gw-flag gw-flag--seasonal">${txt(m.note)}</em>` : ''}
                </div>
                <figcaption>
                  <div class="gw-map-title">
                    ${ed(`maps.${i}.name`, m.name, 'h3')}
                    ${editing ? `<button type="button" class="gw-x" data-delmap="${i}" aria-label="Remove map">✕</button>` : ''}
                  </div>
                  ${editing ? `<input class="gw-in" data-mk="${i}.note" placeholder="Note, e.g. Halloween-exclusive" value="${esc(unesc(m.note))}">` : ''}
                  ${editing ? `<input class="gw-in" data-mk="${i}.creator" placeholder="Map creator" value="${esc(unesc(m.creator))}">`
                    : m.creator ? `<p class="gw-by">Map by <b>${txt(m.creator)}</b></p>` : ''}
                  ${ed(`maps.${i}.description`, m.description, 'div', 'gw-prose gw-map-desc')}
                </figcaption>
              </figure>`).join('')}
            ${editing ? '<button type="button" class="gw-addmap" data-act="addmap">+ Add map</button>' : ''}
          </div>
        </section>

        ${listSection('tips', 'Tips', g.tips)}
        ${listSection('trivia', 'Trivia', g.trivia)}
        ${!editing && page.updates?.length ? `<section class="gw-sec gw-updates">
          <h2>Update history <span>${page.updates.length}</span></h2>
          <ol class="gw-upd-list">
            ${page.updates.map(u => `<li class="gw-upd">
              <p class="gw-upd-when"><time datetime="${new Date(u.at).toISOString()}">${new Date(u.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</time>${u.by ? ` · ${esc(u.by)}` : ''}</p>
              <p class="gw-upd-text">${esc(u.text)}</p>
              ${u.images?.length ? `<div class="gw-upd-pics">${u.images.map(im => `<a href="/api/wiki/update-img/${esc(im.id)}" target="_blank" rel="noopener"><img src="/api/wiki/update-img/${esc(im.id)}" alt="" loading="lazy" decoding="async" width="${im.w}" height="${im.h}"></a>`).join('')}</div>` : ''}
            </li>`).join('')}
          </ol>
          <p class="gw-source">From announcements in the Typical Games Discord.</p>
        </section>` : ''}

        <p class="gw-source">
          ${g.source ? `Based on <a href="${esc(g.source.url)}" target="_blank" rel="noopener">${txt(g.source.title)}</a> on the Typical Games Wiki (CC BY-SA).` : 'Written on EM Wiki.'}
          ${page.edited ? ` Edited here${page.edited.by ? ` by ${txt(page.edited.by)}` : ''} on ${new Date(page.edited.at).toLocaleDateString()}.` : ''}
        </p>
      </div>
    </div>`;

  if (!editing) mountSong(el.querySelector('.gw-yt'), el.querySelector('.gw-viz'));

  function listSection(key, title, items) {
    if (!editing && !items?.length) return '';
    return `<section class="gw-sec">
      <h2>${title}</h2>
      <ul class="gw-list" data-list="${key}">
        ${(items || []).map(t => `<li${editing ? ' contenteditable="true"' : ''}>${t}</li>`).join('')}
        ${editing && !items?.length ? '<li contenteditable="true"></li>' : ''}
      </ul>
      ${editing ? `<p class="gw-hint">One point per line. Press Enter for a new one; leave a line empty to remove it.</p>` : ''}
    </section>`;
  }
}

// Text the API escaped once, back to plain characters for an input box.
const unesc = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/* ── Song: YouTube player + a visualizer hanging under it ───────────── */

function youtubeId(url) {
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(String(url || ''));
  return m ? m[1] : null;
}

let ytReady = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve();
  ytReady ||= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytReady = null; reject(new Error('YouTube API blocked')); };
    document.head.appendChild(s);
  });
  return ytReady;
}

let song = null; // { player, raf, playing }

function stopSong() {
  if (!song) return;
  cancelAnimationFrame(song.raf);
  try { song.player?.destroy(); } catch { /* gone */ }
  song = null;
}

async function mountSong(box, canvas) {
  if (!box || !canvas) return;
  const id = box.dataset.yt;
  const mine = { player: null, raf: 0, playing: false };
  song = mine;
  const holder = document.createElement('div');
  box.appendChild(holder);
  startViz(canvas, mine);
  try {
    await loadYouTubeApi();
    if (song !== mine) return;
    mine.player = new window.YT.Player(holder, {
      videoId: id,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { rel: 0, playsinline: 1, modestbranding: 1 },
      events: { onStateChange: (e) => { mine.playing = e.data === 1; } }
    });
  } catch {
    holder.outerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1" title="Song" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  }
}

/* Browsers don't let a page read the sound inside a YouTube player, so the
   bars dance to the beat while the song plays and settle when it stops. */
function startViz(canvas, state) {
  const ctx = canvas.getContext('2d');
  const BARS = 40;
  const level = new Float32Array(BARS);
  const seed = Array.from({ length: BARS }, () => Math.random() * 6.28);
  const color = getComputedStyle(canvas).getPropertyValue('--t').trim() || '#8a8fa8';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = (t) => {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const beat = Math.pow(Math.max(0, Math.sin(t / 1000 * Math.PI * 2 * (124 / 60) / 2)), 6);
    const gap = 2;
    const bw = (w - gap * (BARS - 1)) / BARS;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    for (let i = 0; i < BARS; i++) {
      const bass = 1 - i / BARS;
      let target = 0.04;
      if (state.playing && !reduce) {
        const wobble = 0.5 + 0.5 * Math.sin(t / (180 + i * 7) + seed[i]) * Math.sin(t / 530 + seed[i] * 2);
        target = 0.12 + wobble * (0.35 + 0.35 * bass) + beat * (0.55 * bass + 0.15);
      }
      level[i] += (Math.min(1, target) - level[i]) * (target > level[i] ? 0.45 : 0.12);
      const bh = Math.max(2, level[i] * h);
      const x = i * (bw + gap);
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, 0, bw, bh, [0, 0, bw / 2, bw / 2]) : ctx.rect(x, 0, bw, bh);
      ctx.fill();
    }
    state.raf = requestAnimationFrame(draw);
  };
  state.raf = requestAnimationFrame(draw);
}

/* ── Editing ─────────────────────────────────────────────────────────── */

function readDraft() {
  const el = $('gw-page');
  const html = (f) => el.querySelector(`[data-field="${f}"]`)?.innerHTML.trim() ?? '';
  const plain = (f) => el.querySelector(`[data-field="${f}"]`)?.textContent.trim() ?? '';
  const val = (k) => el.querySelector(`[data-k="${k}"]`);
  draft.name = esc(plain('name'));
  if ($('gw-page').querySelector('[data-field="summary"]')) draft.summary = html('summary');
  draft.gameplay = html('gameplay');
  draft.type = val('type')?.value || null;
  draft.status = val('status')?.value || 'current';
  draft.scripter = val('scripter')?.value.trim() || null;
  draft.largeServer = val('largeServer')?.value.trim() || null;
  const st = val('songTitle')?.value.trim();
  const su = val('songUrl')?.value.trim();
  draft.song = st || su ? { title: st || '', url: su || null } : null;
  draft.badge = !!val('badge')?.checked;
  draft.maps.forEach((m, i) => {
    m.name = esc(plain(`maps.${i}.name`)) || m.name;
    m.description = html(`maps.${i}.description`);
    m.note = el.querySelector(`[data-mk="${i}.note"]`)?.value.trim() || null;
    m.creator = el.querySelector(`[data-mk="${i}.creator"]`)?.value.trim() || null;
  });
  for (const key of ['tips', 'trivia']) {
    draft[key] = [...el.querySelectorAll(`[data-list="${key}"] li`)].map(li => li.innerHTML.trim())
      .filter(h => h && h !== '<br>');
  }
}

$('gw-page').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const delmap = e.target.closest('[data-delmap]')?.dataset.delmap;
  if (delmap !== undefined) {
    readDraft();
    if (!(await window.emAsk({ title: `Remove the map "${unesc(draft.maps[delmap].name)}"?`, ok: 'Remove', danger: true }))) return;
    draft.maps.splice(Number(delmap), 1);
    drawPage();
    return;
  }
  if (!act) return;
  if (act === 'edit') {
    draft = structuredClone(page.game);
    editing = true;
    drawPage();
  } else if (act === 'cancel') {
    editing = false;
    drawPage();
  } else if (act === 'addmap') {
    readDraft();
    draft.maps.push({ name: 'New map', note: null, image: null, creator: null, description: '' });
    drawPage();
    $('gw-page').querySelector(`[data-field="maps.${draft.maps.length - 1}.name"]`)?.focus();
  } else if (act === 'save') {
    readDraft();
    const btn = e.target.closest('button');
    btn.disabled = true;
    const res = await fetch(`/api/wiki/games/${page.game.slug}`, {
      method: 'PUT', headers: authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ game: draft })
    });
    const data = await res.json().catch(() => ({}));
    btn.disabled = false;
    if (!res.ok) { toast('Couldn\'t save', data.error || 'Try again.', 'error'); return; }
    page.game = data.game;
    page.edited = { at: Date.now(), by: 'you' };
    editing = false;
    games = [];   // list needs a refresh
    drawPage();
    toast('Saved', 'The page is updated for everyone.', 'success');
  } else if (act === 'revert') {
    if (!(await window.emAsk({ title: 'Undo site edits?', message: 'Throw away every edit made on the site and go back to the imported page?', ok: 'Undo edits', danger: true }))) return;
    const res = await fetch(`/api/wiki/games/${page.game.slug}/revert`, { method: 'POST', headers: authHeaders() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast('Couldn\'t undo', data.error || 'Try again.', 'error'); return; }
    page.game = data.game;
    page.edited = null;
    games = [];
    drawPage();
  } else if (act === 'delete') {
    if (!(await window.emAsk({ title: `Delete the "${unesc(page.game.name)}" page?`, message: 'Admins can bring imported pages back with "Undo site edits" later.', ok: 'Delete', danger: true }))) return;
    const res = await fetch(`/api/wiki/games/${page.game.slug}`, { method: 'DELETE', headers: authHeaders() });
    if (!res.ok) { toast('Couldn\'t delete', 'Try again.', 'error'); return; }
    games = [];
    go('/games');
  }
});

// New picture for a map: shrink to WebP, upload, swap in.
$('gw-page').addEventListener('change', async (e) => {
  const i = e.target.dataset?.pic;
  if (i === undefined || !e.target.files?.[0]) return;
  readDraft();
  const file = e.target.files[0];
  const label = e.target.closest('label');
  label.firstChild.textContent = 'Uploading…';
  try {
    const blob = await toWebp(file, 1280);
    const fd = new FormData();
    fd.append('file', blob, 'map.webp');
    const res = await fetch('/api/wiki/upload', { method: 'POST', headers: authHeaders(), body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.status);
    draft.maps[i].image = data.ref;
    drawPage();
  } catch (err) {
    toast('Upload failed', String(err.message || err), 'error');
    label.firstChild.textContent = 'Change picture';
  }
});

async function toWebp(file, max) {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), 'image/webp', 0.86));
}

// Paste as plain text into editable areas, so outside styling never comes along.
$('gw-page').addEventListener('paste', (e) => {
  if (!e.target.closest('[contenteditable="true"]')) return;
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
});

// Lists: Enter makes the next point.
$('gw-page').addEventListener('keydown', (e) => {
  const li = e.target.closest?.('[data-list] li[contenteditable]');
  if (li && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const next = document.createElement('li');
    next.contentEditable = 'true';
    li.after(next);
    next.focus();
  }
  if (e.target.closest?.('[data-field="name"], [data-field$=".name"]') && e.key === 'Enter') e.preventDefault();
});

async function newPage() {
  const name = await window.emAsk({ title: 'New minigame', input: { placeholder: 'Name of the new minigame' }, ok: 'Create' });
  if (!name?.trim()) return;
  const res = await fetch('/api/wiki/games', {
    method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name: name.trim(), maps: [{ name: 'Original' }] })
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.slug) { go(`/games/${data.slug}`); return; }
  if (!res.ok) { toast('Couldn\'t make the page', data.error || 'Try again.', 'error'); return; }
  games = [];
  await go(`/games/${data.game.slug}`);
}

/* ── Start ───────────────────────────────────────────────────────────── */

setupIndex();
(async () => {
  try { await window.Auth?.waitForSession?.(); } catch { /* signed out */ }
  route();
})();
