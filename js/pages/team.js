/* Who's behind EM (/team). Data: /api/team (functions/api/_data/team.json),
   gathered from the Typical Games Discord announcement channels. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const box = document.getElementById('tm-groups');

function years([a, b] = [], ended = false) {
  if (!a) return '';
  // "now" only for people still on staff ("ended": left this year)
  const now = b === new Date().getFullYear() && !ended;
  if (a === b) return now ? `${a}–now` : `${a}`;
  return `${a}–${now ? 'now' : b}`;
}

function facts(p) {
  const bits = [];
  if (p.maps) bits.push(`${p.maps} map${p.maps === 1 ? '' : 's'} made`);
  // spans: separate stints, e.g. [[2017, 2018], [2023, 2026]]
  if (p.spans?.length) bits.push(`${p.spans.map(s => years(s, p.ended)).join(', ')}`);
  else if (p.years) bits.push(years(p.years, p.ended));
  else if (p.yearsText) bits.push(p.yearsText); // dates nobody knows, e.g. "?–?"
  if (p.note) bits.push(p.note); // an extra line under the dates
  return bits;
}

// Zenkoina's profile says QcXgW9w4wQd (dQw4w9WgXcQ backwards), so his link plays along.
const rbxLink = (p) => p.name === 'Zenkoina'
  ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  : `https://www.roblox.com/users/${encodeURIComponent(p.roblox.id)}/profile`;

function rbx(p) {
  if (!p.roblox?.head) return `<span class="tm-rbx tm-rbx--unknown" title="Roblox account unknown"><img src="/imgs/team-unknown.webp?v=3" alt="" loading="lazy" decoding="async"></span>`;
  // rbxShift: push a wide avatar (wings etc.) further right, off the text
  const shift = Number.isFinite(p.rbxShift) ? ` style="right:${-18 - p.rbxShift}px"` : '';
  return `<a class="tm-rbx"${shift} href="${rbxLink(p)}" target="_blank" rel="noopener" title="${esc(p.roblox.name)} on Roblox">
    <img src="${esc(p.roblox.head)}" crossorigin="anonymous" alt="${esc(p.roblox.name)}'s Roblox avatar" loading="lazy" decoding="async" onerror="this.parentNode.remove()"></a>`;
}

// Role in the person's colour, with their role icon after it
function roleLine(p) {
  const color = /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? ` style="color:${p.color}"` : '';
  const icon = p.icon ? ` <img class="tm-role-icon" src="${esc(p.icon)}" alt="" width="20" height="20">` : '';
  // A country flag at the end of the role goes after the icon
  // two-letter flags (🇬🇧) and tag flags like Scotland's 🏴󠁧󠁢󠁳󠁣󠁴󠁿
  const m = p.role.match(/^(.*?)\s*((?:\p{Regional_Indicator}{2}|\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F})+)$/u);
  const [text, flag] = m ? [m[1], ` ${m[2]}`] : [p.role, ''];
  // roleLink: the role text opens a page (e.g. the scammers list Discord)
  const label = /^https:\/\//.test(p.roleLink || '')
    ? `<a class="tm-role-link" href="${esc(p.roleLink)}" target="_blank" rel="noopener">${esc(text)}</a>`
    : esc(text);
  // roleFill: a gradient on the role text (xnite's matches his picture)
  const fill = /^linear-gradient\([#0-9a-f,%\s.deg]+\)$/i.test(p.roleFill || '')
    ? `<span class="tm-role-fill" style="--tm-role-fill:${p.roleFill}">${label}</span>` : label;
  return `<p class="tm-role"${color}>${fill}${icon}${esc(flag)}</p>`;
}

function card(p) {
  // pic: a picture we chose for them (e.g. a GIF), over their Discord one
  const pic = /^\/imgs\//.test(p.pic || '') ? esc(p.pic) : p.id ? `/api/team/avatar/${esc(p.id)}` : '/imgs/placeholder.png';
  const f = facts(p);
  return `<article class="tm-card${p.wide ? ' tm-card--wide' : ''}">
    ${/^\/imgs\//.test(p.banner || '') || p.id ? `<img class="tm-banner" alt="" decoding="async" data-src="${/^\/imgs\//.test(p.banner || '') ? esc(p.banner) : `/api/team/banner/${esc(p.id)}`}">` : ''}
    <img class="tm-avatar" src="${pic}" alt="" loading="lazy" decoding="async" onerror="this.src='/imgs/placeholder.png'">
    <div class="tm-body">
      <h3 class="tm-name">${esc(p.name)}${p.badge ? ` <img class="tm-badge" src="${esc(p.badge)}" alt="" width="14" height="14">` : ''}</h3>
      ${p.roblox ? `<a class="tm-rbx-name" href="${rbxLink(p)}" target="_blank" rel="noopener">@${esc(p.roblox.name)}</a>` : ''}
      ${p.role ? roleLine(p) : ''}
      ${f.length || p.items ? `<p class="tm-facts">${[
        // items that credit them: opens the catalog filtered to their items
        ...(p.items && p.roblox?.id ? [`<a class="tm-items" href="/catalog?credits=${encodeURIComponent(p.roblox.id)}">${p.items} item${p.items === 1 ? '' : 's'} made</a>`] : []),
        ...f.map(esc)].join('<br>')}</p>` : ''}
    </div>
    ${rbx(p)}
  </article>`;
}

function chip(p) {
  const pic = p.id ? `/api/team/avatar/${esc(p.id)}` : null;
  const head = p.roblox?.head ? `<a href="${rbxLink(p)}" target="_blank" rel="noopener" title="${esc(p.roblox.name)} on Roblox"><img class="tm-chip-rbx" src="${esc(p.roblox.head)}" alt="" loading="lazy" onerror="this.remove()"></a>` : '';
  return `<li class="tm-chip">${pic ? `<img src="${pic}" alt="" loading="lazy" onerror="this.remove()">` : '<i aria-hidden="true"></i>'}${esc(p.name)}${head}</li>`;
}

/* Roblox renders each avatar at a different size inside its picture, so
   measure the character (its non-transparent pixels) and scale every one to
   the same height, with its bottom-right corner pinned to the same spot. */
function fitAvatar(img) {
  const box = img.closest('.tm-rbx');
  const H = parseFloat(getComputedStyle(box).getPropertyValue('--tm-rbx-h')) || 240;
  const W = H * 1.1;
  try {
    const n = img.naturalWidth, c = document.createElement('canvas');
    c.width = c.height = n;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, n, n).data;
    let x0 = n, y0 = n, x1 = -1, y1 = -1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (d[(y * n + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) { box.classList.add('is-fit'); return; }
    const k = Math.min(H / (y1 - y0 + 1), W / (x1 - x0 + 1));
    img.style.width = img.style.height = `${n * k}px`;
    img.style.marginRight = `${-(n - 1 - x1) * k}px`;
    img.style.marginBottom = `${-(n - 1 - y1) * k}px`;
    // Wide avatars (wings, big accessories) sit off-centre, so push them
    // 30% further right to keep the body in the usual spot.
    const w = (x1 - x0 + 1) * k;
    img.style.transform = (x1 - x0) / (y1 - y0) > 1.1 ? `translateX(${w * 0.3}px)` : '';
    box.classList.add('is-fit');
  } catch { box.classList.add('is-fit'); /* no CORS: show it unscaled */ }
}

async function load() {
  try {
    const res = await fetch('/api/team');
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    box.innerHTML = data.groups.map(g => `<section class="tm-group tm-group--${esc(g.key)}">
      <h2 class="tm-title">${esc(g.title)}</h2>
      ${g.key === 'trial'
        ? `<ul class="tm-chips">${g.people.map(chip).join('')}</ul>`
        : `<div class="tm-grid">${g.people.map(card).join('')}</div>`}
    </section>`).join('');
    box.querySelectorAll('.tm-rbx img').forEach(img => img.complete && img.naturalWidth ? fitAvatar(img) : img.addEventListener('load', () => fitAvatar(img), { once: true }));
    // Discord banners: asked for once the picture has loaded (the picture's
    // first fetch saves the banner too), shown behind the card if there is one.
    box.querySelectorAll('.tm-banner').forEach(b => {
      const card = b.closest('.tm-card');
      const av = card.querySelector('.tm-avatar');
      b.onload = () => card.classList.add('has-banner');
      b.onerror = () => b.remove();
      const go = () => { b.src = b.dataset.src; };
      av.complete ? go() : av.addEventListener('load', go, { once: true });
      av.addEventListener('error', go, { once: true });
    });
  } catch (e) {
    console.error('Team failed to load:', e);
    box.innerHTML = '<p class="tm-loading">Couldn’t load this page. Try again in a bit.</p>';
  }
  box.removeAttribute('aria-busy');
}

load();
