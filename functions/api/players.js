// Player directory API (the /players page).
//
//   GET /api/players?q=&sort=&filter=&offset=&limit=
//
//   sort:   newest (default) | online | rating | trades | name
//   filter: all (default) | online | staff | vip | donator | traders
//   limit:  24 by default, at most 48. The page loads the next batch as you scroll.
//
// The first batch (offset 0, or summary=1) also carries the page's headline numbers:
// how many players there are, how many are online now, and how many are staff.

const ONLINE_MS = 10 * 60 * 1000;

const SORTS = {
    newest: 'u.created_at DESC',
    online: 'u.last_online DESC',
    rating: 'COALESCE(uts.average_rating, 0) DESC, COALESCE(uts.total_reviews, 0) DESC, COALESCE(uts.total_trades, 0) DESC',
    trades: 'COALESCE(uts.total_trades, 0) DESC, COALESCE(uts.average_rating, 0) DESC',
    name: 'LOWER(u.display_name) ASC'
};

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extra }
});

export async function onRequestGet({ request, env }) {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
    const sort = SORTS[url.searchParams.get('sort')] ? url.searchParams.get('sort') : 'newest';
    const filter = url.searchParams.get('filter') || 'all';
    const offset = Math.max(0, parseInt(url.searchParams.get('offset'), 10) || 0);
    const limit = Math.min(48, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 24));
    const now = Date.now();

    const where = [];
    const binds = [];
    if (q) {
        if (/^\d+$/.test(q)) {
            where.push('(u.user_id = ? OR u.username LIKE ? OR u.display_name LIKE ?)');
            binds.push(q, `%${q}%`, `%${q}%`);
        } else {
            where.push('(u.username LIKE ? OR u.display_name LIKE ?)');
            binds.push(`%${q}%`, `%${q}%`);
        }
    }
    if (filter === 'online') { where.push('u.last_online > ?'); binds.push(now - ONLINE_MS); }
    else if (filter === 'staff') where.push(`(u.role LIKE '%admin%' OR u.role LIKE '%moderator%')`);
    else if (filter === 'vip') where.push(`u.role LIKE '%vip%'`);
    else if (filter === 'donator') where.push(`u.role LIKE '%donator%'`);
    else if (filter === 'traders') where.push('COALESCE(uts.total_trades, 0) > 0');

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `FROM users u LEFT JOIN user_trade_stats uts ON uts.user_id = CAST(u.user_id AS TEXT) ${whereSql}`;

    try {
        // Page first, then count gallery posts for just these players.
        const rows = await env.DBA.prepare(`
            SELECT p.*,
                   (SELECT COUNT(*) FROM gallery_items g WHERE g.user_id = p.user_id AND g.status = 1) AS posts
            FROM (
                SELECT u.user_id, u.username, u.display_name, u.avatar_url, u.role,
                       u.created_at, u.last_online,
                       COALESCE(uts.total_trades, 0) AS total_trades,
                       COALESCE(uts.average_rating, 0) AS average_rating,
                       COALESCE(uts.total_reviews, 0) AS total_reviews,
                       ROW_NUMBER() OVER (ORDER BY ${SORTS[sort]}, u.user_id DESC) AS rn
                ${from}
                ORDER BY ${SORTS[sort]}, u.user_id DESC
                LIMIT ? OFFSET ?
            ) p
            ORDER BY p.rn
        `).bind(...binds, limit, offset).all();

        const total = await env.DBA.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...binds).first('n');

        let summary;
        if (offset === 0 || url.searchParams.get('summary') === '1') {
            summary = await env.DBA.prepare(`
                SELECT COUNT(*) AS players,
                       SUM(CASE WHEN last_online > ? THEN 1 ELSE 0 END) AS online,
                       SUM(CASE WHEN role LIKE '%admin%' OR role LIKE '%moderator%' THEN 1 ELSE 0 END) AS staff
                FROM users
            `).bind(now - ONLINE_MS).first();
        }

        const players = (rows.results || []).map(({ rn, ...r }) => ({
            ...r,
            online: Number(r.last_online) > now - ONLINE_MS
        }));

        return json({
            players,
            total: Number(total) || 0,
            offset,
            next: offset + players.length < total ? offset + players.length : null,
            summary
        }, 200, { 'Cache-Control': 'public, max-age=30' });
    } catch (e) {
        console.error('players API failed:', e);
        return json({ error: 'Failed to load players' }, 500);
    }
}
