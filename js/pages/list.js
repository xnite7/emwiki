/* One of someone's own lists (/list/<id>): name, image, description, who made
   it, the items and (if they chose) the total value. Private lists only open
   for their owner. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seg = location.pathname.split('/').filter(Boolean);
const id = seg[1] || new URLSearchParams(location.search).get('id') || '';
// /favorites/<userId> is someone's shared Liked items, shown like a list.
const api = seg[0] === 'favorites' ? `/api/lists/liked/${encodeURIComponent(id)}` : `/api/lists/${encodeURIComponent(id)}`;
const head = document.getElementById('ul-head');
const grid = document.getElementById('ul-grid');

class ListPage extends window.BaseApp {}

async function start() {
  const app = new ListPage();
  window.catalog = app;
  const token = localStorage.getItem('auth_token');
  const [res] = await Promise.all([
    fetch(api, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    app.loadData(),
    app.loadPreferences().catch(() => {}),
  ]);
  const data = await res.json().catch(() => ({}));
  document.getElementById('ul-page').removeAttribute('aria-busy');
  if (!res.ok) {
    head.innerHTML = `<div class="ul-missing"><div aria-hidden="true">🔒</div><strong>${res.status === 403 ? 'This list is private' : 'List not found'}</strong>
      <span>${res.status === 403 ? 'Only the person who made it can see it.' : 'It may have been deleted.'}</span>
      <a class="list-empty-cta" href="/catalog">Browse the Catalog</a></div>`;
    return;
  }
  const { list, mine } = data;
  document.title = `${list.name} - EM Wiki`;
  const items = list.items.map(n => app.allItems.find(i => i.name === n)).filter(Boolean);
  let total = 0;
  for (const it of items) if (it.price && it.price !== '0') total += app.parsePriceValue(it.price) || 0;
  const o = list.owner;
  head.innerHTML = `
    ${app.listCoverHTML(list, 'ul-cover', 160)}
    <div class="ul-text">
      <h1>${esc(list.name)}</h1>
      ${list.description ? `<p class="ul-desc">${esc(list.description)}</p>` : ''}
      <div class="ul-meta">
        ${o ? `<a class="ul-owner" href="/profile/${esc(o.userId)}">${o.avatarUrl ? `<img src="${esc(o.avatarUrl)}" alt="">` : ''}${esc(o.displayName || o.username)}</a>` : ''}
        <span>${list.items.length} item${list.items.length === 1 ? '' : 's'}</span>
        ${list.show_value ? `<span class="ul-total">${total.toLocaleString()}</span>` : ''}
        ${mine ? `<span class="custom-list-badge${list.is_public ? ' is-public' : ''}">${list.is_public ? 'Public' : 'Private · only you'}</span>` : ''}
      </div>
    </div>
    ${mine ? '<button type="button" class="ul-edit" id="ul-edit">Edit in My Lists</button>' : ''}`;
  document.getElementById('ul-edit')?.addEventListener('click', async () => {
    await app.loadCustomLists();
    app.currentListMode = `list:${list.id}`;
    app.openStats({ view: 'list' });
  });
  if (!items.length) {
    grid.innerHTML = '<div class="empty list-empty"><div class="list-empty-icon" aria-hidden="true">📋</div><strong>Nothing here yet</strong></div>';
    return;
  }
  for (const it of items) grid.appendChild(app.createItemElement(it));
}

start().catch((e) => {
  console.error(e);
  window.__ulErr = String(e && e.stack || e);
  head.innerHTML = '<p class="ul-loading">Could not load this list.</p>';
});
