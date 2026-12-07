/* One of someone's own lists (/list/<id>): name, image, description, who made
   it, the items and (if they chose) the total value. Private lists only open
   for their owner. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = location.pathname.split('/').filter(Boolean)[1] || new URLSearchParams(location.search).get('id') || '';
const head = document.getElementById('ul-head');
const grid = document.getElementById('ul-grid');

class ListPage extends window.BaseApp {}

async function start() {
  const app = new ListPage();
  window.catalog = app;
  const token = localStorage.getItem('auth_token');
  const [res] = await Promise.all([
    fetch(`/api/lists/${encodeURIComponent(id)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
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
  const coverItem = app.allItems.find(i => i.name === (list.image || list.items[0]));
  const cover = coverItem?.img ? (Utils.getOptimizedImage(coverItem.img, { width: 160, height: 160, format: 'webp', fit: 'scale-down' }) || coverItem.img) : '';
  let total = 0;
  for (const it of items) if (it.price && it.price !== '0') total += app.parsePriceValue(it.price) || 0;
  const o = list.owner;
  head.innerHTML = `
    ${cover ? `<img class="ul-cover" src="${esc(cover)}" alt="">` : '<span class="ul-cover ul-cover--empty" aria-hidden="true">📋</span>'}
    <div class="ul-text">
      <h1>${esc(list.name)}</h1>
      ${list.description ? `<p class="ul-desc">${esc(list.description)}</p>` : ''}
      <div class="ul-meta">
        ${o ? `<a class="ul-owner" href="/profile/${esc(o.userId)}">${o.avatarUrl ? `<img src="${esc(o.avatarUrl)}" alt="">` : ''}${esc(o.displayName || o.username)}</a>` : ''}
        <span>${list.items.length} item${list.items.length === 1 ? '' : 's'}</span>
        ${list.show_value ? `<span class="ul-total">Total ${total.toLocaleString()}</span>` : ''}
        ${mine ? `<span class="custom-list-badge${list.is_public ? ' is-public' : ''}">${list.is_public ? 'Public' : 'Private · only you'}</span>` : ''}
      </div>
    </div>
    ${mine ? '<button type="button" class="ul-edit" id="ul-edit">Edit in My Lists</button>' : ''}`;
  document.getElementById('ul-edit')?.addEventListener('click', async () => {
    await app.loadCustomLists();
    app.currentListMode = `list:${list.id}`;
    app.openStats();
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
