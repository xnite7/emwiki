/* Gamenights page, top half: live status, countdown, Join, alerts and
   auto-join. Data: /api/gamenights (read from EM's Discord announcements). */

const $ = (id) => document.getElementById(id);
const stage = $('gn-stage');
const pill = $('gn-pill') || document.createElement('span'); // pill removed from the page
const title = $('gn-title');
const count = $('gn-count');
const when = $('gn-when');
const join = $('gn-join');
const hint = $('gn-hint');
const alertsBtn = $('gn-alerts');
const autoBtn = $('gn-autojoin');

const token = () => localStorage.getItem('auth_token');
const authHeaders = () => (token() ? { Authorization: `Bearer ${token()}` } : {});
const toast = (t, m, k = 'info') => window.Utils?.showToast?.(t, m, k);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } }
};

let state = null;
let clockOffset = 0;          // server time − our clock
let target = null;            // countdown target (ms)
let pollTimer = null;

const now = () => Date.now() + clockOffset;

/* ── Loading ─────────────────────────────────────────────────────────── */

async function load() {
  try {
    const endpoint = store.get('gn_endpoint');
    const res = await fetch(`/api/gamenights${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ''}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(res.status);
    state = await res.json();
    clockOffset = (state.now || Date.now()) - Date.now();
  } catch {
    if (!state) {
      stage.dataset.state = 'none';
      pill.textContent = 'Gamenights';
      title.textContent = 'Gamenight';
      when.textContent = "Couldn't reach Discord right now. Try again in a bit.";
    }
    schedule(60000);
    return;
  }
  render();
  maybeAutoJoin();
  // Check often while live or close to the start; otherwise every 30s.
  const soon = target && target - now() < 5 * 60 * 1000;
  schedule(state.live || soon ? 15000 : 30000);
}

function schedule(ms) {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(() => { if (!document.hidden) load(); else schedule(ms); }, ms);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

/* ── Usual slot, from past gamenights (in the visitor's time zone) ───── */

const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function estimate(past) {
  const recent = past.filter(p => !p.game || p.game === 'em').slice(0, 12).map(h => new Date(h.at));
  if (recent.length < 3) return null;
  const byDay = new Map();
  for (const d of recent) byDay.set(d.getDay(), [...(byDay.get(d.getDay()) || []), d]);
  const [day, dates] = [...byDay.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (dates.length / recent.length < 0.5) return null;
  const mins = dates.map(d => d.getHours() * 60 + d.getMinutes()).sort((a, b) => a - b);
  const mid = Math.round(mins[Math.floor(mins.length / 2)] / 15) * 15;
  const next = new Date(now());
  next.setHours(Math.floor(mid / 60), mid % 60, 0, 0);
  let add = (day - next.getDay() + 7) % 7;
  if (add === 0 && next.getTime() < now()) add = 7;
  next.setDate(next.getDate() + add);
  return { at: next.getTime(), day: DAYS[day] };
}

const fmtTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = (ms) => new Date(ms).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const ago = (ms) => {
  const m = Math.max(0, Math.round((now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m ago`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gameName = (g) => state?.games?.[g] || null;

/* Hosts with Roblox names/pictures where known; at most `max` named,
   the rest as "+N". */
function hostsHtml(ids = [], max = 2, label = '') {
  const people = ids.map(id => state.users?.[id]).filter(Boolean);
  if (!people.length) return '';
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  const names = shown.map(p => esc(p.name));
  const list = extra ? `${names.join(', ')} +${extra}`
    : names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0];
  return `<span class="gn-hosts">${shown.map(p => p.avatar
    ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" data-tip="${esc(p.name)}">` : `<i aria-hidden="true" data-tip="${esc(p.name)}"></i>`).join('')}<span>${label}${list}</span></span>`;
}

const CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/></svg>';
const GIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v7.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V12M12 8v12.5M12 8S10.5 3.5 8 4c-2 .4-1.6 3.4 0 4M12 8s1.5-4.5 4-4c2 .4 1.6 3.4 0 4"/></svg>';
const themeOf = (ev) => (ev?.title?.startsWith('#') ? ev.title : null);

function metaHtml(ev, game) {
  if (!ev && !game) return '';
  const g = gameName(ev?.game || game);
  const bits = [];
  if (g && (ev?.game || game) !== 'em') bits.push(`<span class="gn-chip gn-chip--${esc(ev?.game || game)}">🎮 ${esc(g)}</span>`);
  if (ev?.prizes === false) bits.push('<span class="gn-chip">No prizes · casual</span>');
  if (ev?.prizes === true) bits.push('<span class="gn-chip gn-chip--prize">🏆 Prizes</span>');
  const hosts = hostsHtml(ev?.hosts, 2, 'Hosted by ');
  return bits.join('') + hosts;
}

const titleOf = (ev) => (ev?.title && ev.title.startsWith('#') ? ev.title : 'Gamenight');

/* ── Drawing ─────────────────────────────────────────────────────────── */

const poster = $('gn-poster');

function render() {
  const { live, next, past = [] } = state;
  join.hidden = true;
  target = null;
  let posterPic = null;
  let meta = '';

  if (live) {
    stage.dataset.state = 'live';
    pill.innerHTML = '<i class="gn-dot" aria-hidden="true"></i> Live now';
    title.textContent = live.event?.title?.startsWith('#') ? `${live.event.title} is on!` : 'Gamenight is on!';
    when.textContent = `Started ${ago(live.at)}. Hop in before the server fills up.`;
    join.href = live.link;
    join.hidden = false;
    meta = metaHtml(live.event, live.game);
    posterPic = live.event?.poster;
  } else if (next) {
    stage.dataset.state = 'next';
    pill.textContent = 'Next gamenight';
    title.textContent = titleOf(next);
    target = next.at;
    when.textContent = `${fmtDay(next.at)} · ${fmtTime(next.at)} your time`;
    meta = metaHtml(next);
    posterPic = next.poster;
  } else {
    const est = estimate(past);
    if (est) {
      stage.dataset.state = 'estimate';
      pill.textContent = 'Next gamenight · estimate';
      title.textContent = 'Gamenight';
      target = est.at;
      when.textContent = `Usually ${est.day} around ${fmtTime(est.at)} your time. Not announced yet.`;
    } else {
      stage.dataset.state = 'none';
      pill.textContent = 'Next gamenight';
      title.textContent = 'Not announced yet';
      when.textContent = past.length
        ? `Last one was ${fmtDay(past[0].at)}. Turn on alerts and we'll ping you when the next is announced.`
        : "Turn on alerts and we'll ping you the moment one is announced.";
    }
  }
  $('gn-meta').innerHTML = meta;
  $('gn-meta').hidden = !meta;
  poster.hidden = !posterPic;
  if (posterPic) {
    const im = poster.querySelector('img');
    if (im.getAttribute('src') !== posterPic.src) im.src = posterPic.src;
    poster.onclick = () => openViewer([posterPic], 0, titleOf(live?.event || next));
    stage.style.setProperty('--gn-poster', `url("${posterPic.src}")`);
    stage.classList.add('has-poster');
  } else {
    stage.classList.remove('has-poster');
  }
  count.hidden = !target;
  tick();

  alertsBtn.setAttribute('aria-checked', String(!!state.alerts));
  autoBtn.setAttribute('aria-checked', String(store.get('gn_autojoin') === '1'));
  drawHint();
  drawUpcoming(state.upcoming || []);
  drawPast();

  if (state.admin) {
    $('gn-admin').hidden = false;
    $('gn-admin-note').textContent = state.syncError
      ? `Discord read failed: ${state.syncError}`
      : state.lastSync ? `Read ${ago(state.lastSync)}` : 'Not read yet';
  }
}

function tick() {
  if (!target) return;
  let left = Math.max(0, target - now());
  if (left === 0 && stage.dataset.state !== 'live') {
    when.textContent = stage.dataset.state === 'estimate'
      ? 'Any minute now, if it happens today.'
      : 'Starting now. Waiting for the server link…';
  }
  const d = Math.floor(left / 864e5); left -= d * 864e5;
  const h = Math.floor(left / 36e5); left -= h * 36e5;
  const m = Math.floor(left / 6e4); left -= m * 6e4;
  const s = Math.floor(left / 1e3);
  const set = (u, v) => { const el = count.querySelector(`[data-u="${u}"]`); if (el.textContent !== v) el.textContent = v; };
  set('d', String(d));
  set('h', String(h).padStart(2, '0'));
  set('m', String(m).padStart(2, '0'));
  set('s', String(s).padStart(2, '0'));
  count.classList.toggle('gn-count--nodays', d === 0);
}
setInterval(tick, 1000);

function drawHint() {
  const auto = store.get('gn_autojoin') === '1';
  const bits = [];
  if (auto) bits.push('Auto-join is on: keep this tab open and we\'ll open Roblox the moment gamenight starts.');
  if (!pushSupported() && isIOS() && !standalone()) {
    bits.push('On iPhone, add EM Wiki to your Home Screen (Share → Add to Home Screen) to get phone alerts.');
  }
  hint.textContent = bits.join(' ');
  hint.hidden = !bits.length;
}

// monthPrizes: whether prizes were handed out that month (past cards only).
// No tag yet → Prizes if the month had prizes, otherwise Casual.
function card(ev, upcoming, monthPrizes = false) {
  const cover = ev.photos?.[0] || ev.poster;
  const count = (ev.photos?.length || 0);
  const theme = themeOf(ev);
  const prizes = ev.prizes ?? (upcoming ? null : monthPrizes);
  const kind = prizes === true ? `<i class="gn-kind" title="Prizes" aria-label="Prizes">${GIFT}</i>` : '';
  const when = upcoming ? `${fmtDay(ev.at)} · ${fmtTime(ev.at)}`
    : new Date(ev.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return `<button type="button" class="gn-card" data-ev="${esc(ev.id)}" ${cover ? '' : 'data-nopic'}>
    <span class="gn-card-img">${cover ? `<img src="${esc(cover.src)}?s=t" alt="" loading="lazy" decoding="async" onload="this.classList.add('is-in')" onerror="this.classList.add('is-in')">` : `<b>${new Date(ev.at).getDate()}</b>`}
      ${kind}${count ? `<em>${CAMERA}${count}</em>` : ''}</span>
    <span class="gn-card-body">
      <span class="gn-card-line"><small>${when}</small>${theme ? `<strong>${esc(theme)}</strong>` : ''}</span>
      ${hostsHtml(ev.hosts)}
    </span>
  </button>`;
}

function drawUpcoming(list) {
  $('gn-upcoming').hidden = !list.length;
  $('gn-upcoming-list').innerHTML = list.map(e => card(e, true)).join('');
}

/* Past gamenights, one year at a time: ‹ 2025 › to move between years.
   Each month shows its gamenights and the prizes handed out that month
   (prizes come from the catalog, see gamenights.js). */
const pastByYear = new Map();
let pastYear = null;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// Prize months from gamenights.js: [{ year, month, items }]
let prizeMonths = window.gnPrizes || null;
window.addEventListener('gn-prizes', (e) => { prizeMonths = e.detail; drawPast(); });

function allYears() {
  const ys = new Set((state?.years || []).map(y => y.year));
  for (const m of prizeMonths || []) if (m.year) ys.add(m.year);
  return [...ys].sort((a, b) => b - a);
}

function drawPast() {
  if (!state) return;
  const years = allYears();
  $('gn-past').hidden = !years.length;
  if (!years.length) return;
  if (pastYear === null || !years.includes(pastYear)) pastYear = years[0];
  if (!pastByYear.has(pastYear)) { loadYear(pastYear); return; }
  // State refreshes every so often; only rebuild when something changed.
  const key = `${pastYear}|${prizeMonths ? 1 : 0}|${years.join()}`;
  if (key === drawnKey) return;
  renderYear(0);
}
let drawnKey = '';

async function loadYear(year) {
  renderYearBar();
  if (!$('gn-history').children.length) $('gn-history').innerHTML = '<p class="gn-past-loading">Loading…</p>';
  try {
    const hasEvents = (state.years || []).some(y => y.year === year);
    const data = hasEvents ? await (await fetch(`/api/gamenights/past?year=${year}`)).json() : { past: [] };
    pastByYear.set(year, data.past || []);
  } catch {
    pastByYear.set(year, []);
  }
  if (year === pastYear) renderYear(0);
}

function renderYearBar() {
  const years = allYears();
  const i = years.indexOf(pastYear);
  const bar = $('gn-past-years');
  bar.innerHTML = `
    <button type="button" class="gn-yr-btn" data-step="-1" aria-label="Newer year" ${i <= 0 ? 'disabled' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
    <span class="gn-yr" aria-live="polite">${pastYear}</span>
    <button type="button" class="gn-yr-btn" data-step="1" aria-label="Older year" ${i >= years.length - 1 ? 'disabled' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>`;
}

function monthBlocks(year) {
  const evs = pastByYear.get(year) || [];
  const months = new Map();
  const get = (m) => {
    if (!months.has(m)) months.set(m, { month: m, events: [], items: [] });
    return months.get(m);
  };
  for (const ev of evs) get(new Date(ev.at).getMonth()).events.push(ev);
  for (const pm of prizeMonths || []) if (pm.year === year) get(pm.month).items.push(...pm.items);
  return [...months.values()].sort((a, b) => b.month - a.month);
}

// dir: 0 = no animation, 1 = older year (arrow on the right), -1 = newer
function renderYear(dir) {
  drawnKey = `${pastYear}|${prizeMonths ? 1 : 0}|${allYears().join()}`;
  renderYearBar();
  const box = $('gn-history');
  const fill = () => {
    const blocks = monthBlocks(pastYear);
    box.replaceChildren();
    if (!blocks.length) {
      box.innerHTML = '<p class="gn-past-loading">No gamenights that year.</p>';
      return;
    }
    for (const b of blocks) {
      const sec = document.createElement('section');
      sec.className = 'gn-month';
      const n = b.items.length;
      sec.innerHTML = `<h3 class="gn-month-title">${MONTH_NAMES[b.month]}${n ? ` <span>${n} ${n === 1 ? 'prize' : 'prizes'}</span>` : ''}</h3>
        <div class="gn-cards gn-cards--past">${b.events.map(e => card(e, false, n > 0)).join('')}</div>`;
      // Prizes sit in the next free slot of the card grid (beside the cards).
      if (n && window.catalog?.createItemElement) {
        const grid = document.createElement('div');
        grid.className = 'gn-month-prizes';
        const seen = new Set();
        for (const item of b.items) {
          if (seen.has(item.name)) continue;
          seen.add(item.name);
          const el = window.catalog.createItemElement(item);
          el.dataset.tip = item.name;
          grid.appendChild(el);
        }
        sec.querySelector('.gn-cards').appendChild(grid);
      }
      box.appendChild(sec);
    }
  };
  if (!dir || matchMedia('(prefers-reduced-motion: reduce)').matches) { fill(); return; }
  box.classList.remove('gn-in-l', 'gn-in-r');
  box.classList.add(dir > 0 ? 'gn-out-l' : 'gn-out-r');
  setTimeout(() => {
    box.classList.remove('gn-out-l', 'gn-out-r');
    fill();
    void box.offsetWidth;
    box.classList.add(dir > 0 ? 'gn-in-r' : 'gn-in-l');
  }, 180);
}

async function stepYear(step) {
  const years = allYears();
  const i = years.indexOf(pastYear) + step;
  if (i < 0 || i >= years.length) return;
  pastYear = years[i];
  if (!pastByYear.has(pastYear)) {
    renderYearBar();
    $('gn-history').classList.add(step > 0 ? 'gn-out-l' : 'gn-out-r');
    await loadYear(pastYear);
    $('gn-history').classList.remove('gn-out-l', 'gn-out-r');
    renderYear(0);
    $('gn-history').classList.add(step > 0 ? 'gn-in-r' : 'gn-in-l');
    return;
  }
  renderYear(step);
}

$('gn-past-years').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-step]');
  if (b && !b.disabled) stepYear(Number(b.dataset.step));
});

document.addEventListener('click', (e) => {
  const c = e.target.closest('.gn-card');
  if (!c || !state) return;
  const ev = [...(state.past || []), ...(state.upcoming || []), ...[...pastByYear.values()].flat()].find(x => x.id === c.dataset.ev);
  const pics = [...(ev?.photos || []), ...(ev?.poster ? [ev.poster] : [])];
  if (pics.length) openViewer(pics, 0, `${titleOf(ev)} · ${fmtDay(ev.at)}`);
});

/* Name tooltip for host pictures and prizes (mouse only) */
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const tip = document.createElement('div');
  tip.className = 'gn-tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.('.gn-hosts [data-tip], .gn-month-prizes .item[data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
  });
  document.addEventListener('pointerout', (e) => {
    if (e.target.closest?.('.gn-hosts [data-tip], .gn-month-prizes .item[data-tip]')) tip.hidden = true;
  });
}

/* ── Picture viewer ──────────────────────────────────────────────────── */

const viewer = $('gn-viewer');
let vPics = [];
let vIndex = 0;
let vCaption = '';
let vFocus = null;

function openViewer(pics, i, caption) {
  vPics = pics;
  vCaption = caption;
  if (viewer.hidden) vFocus = document.activeElement;
  viewer.hidden = false;
  document.documentElement.classList.add('gn-viewing');
  showPic(i);
  viewer.querySelector('.gn-viewer-close').focus({ preventScroll: true });
}

function showPic(i) {
  vIndex = (i + vPics.length) % vPics.length;
  viewer.querySelector('img').src = vPics[vIndex].src;
  viewer.querySelector('figcaption').textContent = vPics.length > 1 ? `${vCaption} · ${vIndex + 1}/${vPics.length}` : vCaption;
  viewer.querySelectorAll('.gn-viewer-nav').forEach(b => { b.hidden = vPics.length < 2; });
}

function closeViewer() {
  viewer.hidden = true;
  document.documentElement.classList.remove('gn-viewing');
  vFocus?.focus?.({ preventScroll: true });
}

viewer.addEventListener('click', (e) => {
  if (e.target === viewer || e.target.closest('.gn-viewer-close')) closeViewer();
  const nav = e.target.closest('.gn-viewer-nav');
  if (nav) showPic(vIndex + Number(nav.dataset.d));
});
document.addEventListener('keydown', (e) => {
  if (viewer.hidden) return;
  if (e.key === 'Escape') closeViewer();
  if (e.key === 'ArrowRight') showPic(vIndex + 1);
  if (e.key === 'ArrowLeft') showPic(vIndex - 1);
  if (e.key === 'Tab') {
    const f = [...viewer.querySelectorAll('button:not([hidden])')];
    const at = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
  }
});

/* ── Auto-join ───────────────────────────────────────────────────────── */

function maybeAutoJoin() {
  const live = state?.live;
  if (!live || store.get('gn_autojoin') !== '1') return;
  if (store.get('gn_joined') === live.id) return;
  // Only for gamenights that started after auto-join was turned on, or in the last 15 min.
  const since = Number(store.get('gn_autojoin_since')) || 0;
  if (live.at < since && now() - live.at > 15 * 60 * 1000) return;
  store.set('gn_joined', live.id);
  toast('Gamenight started!', 'Opening Roblox…', 'success');
  setTimeout(() => window.location.assign(live.link), 600);
}

autoBtn.addEventListener('click', () => {
  const on = store.get('gn_autojoin') !== '1';
  store.set('gn_autojoin', on ? '1' : null);
  store.set('gn_autojoin_since', on ? String(now()) : null);
  // A gamenight that is already on is joined with the button, not automatically.
  if (on && state?.live) store.set('gn_joined', state.live.id);
  autoBtn.setAttribute('aria-checked', String(on));
  drawHint();
  toast(on ? 'Auto-join on' : 'Auto-join off',
    on ? 'Leave this tab open. We\'ll open Roblox when gamenight starts.' : 'You\'ll join with the button instead.');
});

join.addEventListener('click', () => { if (state?.live) store.set('gn_joined', state.live.id); });

/* ── Alerts (web push + account notifications) ───────────────────────── */

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64) {
  const s = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function browserSubscription() {
  if (!pushSupported() || !state?.vapidKey) return null;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return null;
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const key = keyBytes(state.vapidKey);
  // A subscription made with another key can't receive our pushes.
  if (sub) {
    const current = sub.options?.applicationServerKey;
    if (current && new Uint8Array(current).toString() !== key.toString()) { await sub.unsubscribe(); sub = null; }
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return sub.toJSON();
}

alertsBtn.addEventListener('click', async () => {
  const turningOn = alertsBtn.getAttribute('aria-checked') !== 'true';
  alertsBtn.disabled = true;
  try {
    if (turningOn) {
      let subscription = null;
      try { subscription = await browserSubscription(); } catch (e) { console.warn('Push subscribe failed', e); }
      if (!subscription && !token()) {
        toast('Alerts need permission', pushSupported()
          ? 'Allow notifications for this site, or sign in to get them in your inbox.'
          : 'Sign in to get gamenight alerts, or add EM Wiki to your Home Screen.', 'error');
        return;
      }
      const res = await fetch('/api/gamenights/alerts', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ subscription })
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.status);
      if (subscription) store.set('gn_endpoint', subscription.endpoint);
      state.alerts = true;
      toast('Alerts on', subscription
        ? 'You\'ll get a notification the moment gamenight starts. Tap it to join.'
        : 'You\'ll get a site notification (and app push) when gamenight starts.', 'success');
    } else {
      const endpoint = store.get('gn_endpoint');
      try {
        const reg = pushSupported() && await navigator.serviceWorker.getRegistration('/sw.js');
        await (await reg?.pushManager.getSubscription())?.unsubscribe();
      } catch { /* fine */ }
      await fetch('/api/gamenights/alerts/off', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ endpoint })
      });
      store.set('gn_endpoint', null);
      state.alerts = false;
      toast('Alerts off', 'No more gamenight pings.');
    }
    alertsBtn.setAttribute('aria-checked', String(!!state.alerts));
  } catch (e) {
    toast('Couldn\'t change alerts', String(e.message || e), 'error');
  } finally {
    alertsBtn.disabled = false;
  }
});

/* ── Admin tools ─────────────────────────────────────────────────────── */

$('gn-sync').addEventListener('click', async () => {
  $('gn-admin-note').textContent = 'Reading…';
  const res = await fetch('/api/gamenights/sync', { method: 'POST', headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  $('gn-admin-note').textContent = data.ok ? `Done, ${data.added ?? 0} new post(s)` : `Failed: ${data.error || res.status}`;
  if (data.state) { Object.assign(state, data.state); render(); }
});

$('gn-test').addEventListener('click', async () => {
  const res = await fetch('/api/gamenights/test-alert', { method: 'POST', headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  $('gn-admin-note').textContent = res.ok
    ? `Sent (${(data.webPush || []).join(', ') || 'site notification only'})`
    : `Failed: ${data.error || res.status}`;
});

(async () => {
  try { await window.Auth?.waitForSession?.(); } catch { /* signed out */ }
  load();
})();
