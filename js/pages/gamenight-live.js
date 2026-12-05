/* Gamenights page, top half: live status, countdown, Join, alerts and
   auto-join. Data: /api/gamenights (read from EM's Discord announcements). */

const $ = (id) => document.getElementById(id);
const stage = $('gn-stage');
const pill = $('gn-pill');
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

function estimate(history) {
  const recent = history.slice(0, 12).map(h => new Date(h.at));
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
  return { at: next.getTime(), day: DAYS[day], minutes: mid };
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

/* ── Drawing ─────────────────────────────────────────────────────────── */

function render() {
  const { live, next, history = [] } = state;
  join.hidden = true;
  target = null;

  if (live) {
    stage.dataset.state = 'live';
    pill.innerHTML = '<i class="gn-dot" aria-hidden="true"></i> Live now';
    title.textContent = 'Gamenight is on!';
    when.textContent = `Started ${ago(live.at)}. Hop in before the server fills up.`;
    join.href = live.link;
    join.hidden = false;
  } else if (next) {
    stage.dataset.state = 'next';
    pill.textContent = 'Next gamenight';
    title.textContent = 'Gamenight';
    target = next.at;
    when.textContent = `${fmtDay(next.at)} · ${fmtTime(next.at)} your time`;
  } else {
    const est = estimate(history);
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
      when.textContent = history.length
        ? `Last one was ${fmtDay(history[0].at)}. Turn on alerts and we'll ping you when it starts.`
        : "Turn on alerts and we'll ping you the moment it starts.";
    }
  }
  count.hidden = !target;
  tick();

  alertsBtn.setAttribute('aria-checked', String(!!state.alerts));
  autoBtn.setAttribute('aria-checked', String(store.get('gn_autojoin') === '1'));
  drawHint();
  drawHistory(history);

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

function drawHistory(history) {
  const past = $('gn-past');
  const list = $('gn-history');
  const items = history.filter(h => !state.live || h.at !== state.live.at).slice(0, 24);
  past.hidden = !items.length;
  list.replaceChildren(...items.map(h => {
    const li = document.createElement('li');
    const d = new Date(h.at);
    li.innerHTML = `<b>${d.toLocaleDateString([], { day: 'numeric' })}</b>
      <span>${d.toLocaleDateString([], { month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : '2-digit' })}</span>
      <small>${d.toLocaleDateString([], { weekday: 'short' })} ${fmtTime(h.at)}</small>`;
    return li;
  }));
}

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
