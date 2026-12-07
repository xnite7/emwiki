// Test run of the donations sync: reads the owner's Roblox sales and shows
// what the sync WOULD save, without saving anything. Only works while
// app_settings has an 'import_key' row (deleted after use), sent as X-Import-Key.
const json = (b, s = 200) => new Response(JSON.stringify(b, null, 1), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  const row = await env.DBA.prepare("SELECT value FROM app_settings WHERE key = 'import_key'").first().catch(() => null);
  const key = request.headers.get('X-Import-Key') || '';
  if (!row?.value || row.value.length < 32 || key !== row.value) return json({ error: 'Not found' }, 404);

  const owner = env.DONATIONS_OWNER_USER_ID;
  const cookie = env.ROBLOX_COOKIE;
  if (!owner || !cookie) return json({ error: 'missing env', owner: !!owner, cookie: !!cookie });
  const target = env.DONATIONS_UNIVERSE_NAME || '👤 EMWIKI Account Linker 🌐';
  const cookieValue = cookie.startsWith('.ROBLOSECURITY=') ? cookie : `.ROBLOSECURITY=${cookie}`;

  const all = [], pages = [];
  let cursor = '';
  for (let i = 0; i < 30; i++) {
    const u = new URL(`https://apis.roblox.com/transaction-records/v1/users/${owner}/transactions`);
    if (cursor) u.searchParams.set('cursor', cursor);
    u.searchParams.set('limit', '100');
    u.searchParams.set('transactionType', 'Sale');
    u.searchParams.set('itemPricingType', 'PaidAndLimited');
    const r = await fetch(u, { headers: { Cookie: cookieValue, 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' } });
    pages.push(r.status);
    if (!r.ok) { pages.push((await r.text()).slice(0, 200)); break; }
    const d = await r.json();
    all.push(...(d.data || []));
    cursor = d.nextPageCursor;
    if (!cursor) break;
    await new Promise(res => setTimeout(res, 400));
  }

  const byPlace = {};
  const totals = new Map();
  for (const tx of all) {
    if (tx.transactionType !== 'Sale' || tx.currency?.type !== 'Robux') continue;
    const place = tx.details?.place?.name || '(no place)';
    byPlace[place] = (byPlace[place] || 0) + 1;
    if (place !== target) continue;
    const id = String(tx.agent?.id || '');
    const amt = tx.currency?.amount || 0;
    if (!id || amt <= 0) continue;
    const t = totals.get(id) || { totalSpent: 0, purchases: 0 };
    t.totalSpent += Math.round(amt / 0.7);
    t.purchases += 1;
    totals.set(id, t);
  }

  const changes = [];
  for (const [id, t] of totals) {
    const cur = JSON.parse(await env.DONATIONS_KV.get(`purchase:${id}`) || 'null');
    if (!cur || cur.totalSpent !== t.totalSpent || cur.purchases !== t.purchases) {
      changes.push({ userId: id, now: cur ? cur.totalSpent : 0, would_be: t.totalSpent, purchases_now: cur?.purchases || 0, purchases_would_be: t.purchases });
    }
  }

  const recent = all.slice(0, 25).map(tx => ({
    at: tx.created, buyer: tx.agent?.id, buyerName: tx.agent?.name, robux_after_tax: tx.currency?.amount,
    place: tx.details?.place?.name, item: tx.details?.name, type: tx.details?.type,
  }));

  return json({ owner, target, pages, sales: all.length, byPlace, changes, recent });
}
