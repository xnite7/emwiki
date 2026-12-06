/* Who's behind EM (/team). Data: /api/team (functions/api/_data/team.json),
   gathered from the Typical Games Discord announcement channels. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const box = document.getElementById('tm-groups');

function years([a, b] = []) {
  if (!a) return '';
  return a === b ? `${a}` : `${a}–${b === new Date().getFullYear() ? 'now' : b}`;
}

function facts(p) {
  const bits = [];
  const games = Object.entries(p.updates || {});
  if (p.hosted) bits.push(`${p.hosted} gamenight${p.hosted === 1 ? '' : 's'} hosted`);
  if (games.length && p.announcements > 3) bits.push(`${p.announcements} announcements`);
  if (p.years) bits.push(`Active ${years(p.years)}`);
  return bits;
}

function card(p) {
  const pic = p.avatar && p.id ? `/api/team/avatar/${esc(p.id)}` : '/imgs/placeholder.png';
  const f = facts(p);
  return `<article class="tm-card">
    <img class="tm-avatar" src="${pic}" alt="" loading="lazy" decoding="async" onerror="this.src='/imgs/placeholder.png'">
    <div class="tm-body">
      <h3 class="tm-name">${esc(p.name)}</h3>
      ${p.role ? `<p class="tm-role">${esc(p.role)}</p>` : ''}
      ${p.line ? `<p class="tm-line">${esc(p.line)}</p>` : ''}
      ${f.length ? `<p class="tm-facts">${f.map(esc).join(' · ')}</p>` : ''}
    </div>
  </article>`;
}

function chip(p) {
  const pic = p.avatar && p.id ? `/api/team/avatar/${esc(p.id)}` : null;
  return `<li class="tm-chip">${pic ? `<img src="${pic}" alt="" loading="lazy" onerror="this.remove()">` : '<i aria-hidden="true"></i>'}${esc(p.name)}</li>`;
}

async function load() {
  try {
    const res = await fetch('/api/team');
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    box.innerHTML = data.groups.map(g => `<section class="tm-group tm-group--${esc(g.key)}">
      <h2 class="tm-title">${esc(g.title)}</h2>
      ${g.note ? `<p class="tm-note">${esc(g.note)}</p>` : ''}
      ${g.key === 'trial'
        ? `<ul class="tm-chips">${g.people.map(chip).join('')}</ul>`
        : `<div class="tm-grid">${g.people.map(card).join('')}</div>`}
    </section>`).join('');
    document.getElementById('tm-source').textContent = `From the ${data.source}.`;
  } catch (e) {
    console.error('Team failed to load:', e);
    box.innerHTML = '<p class="tm-loading">Couldn’t load this page. Try again in a bit.</p>';
  }
  box.removeAttribute('aria-busy');
}

load();
