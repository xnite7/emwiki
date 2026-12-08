// Donator perk: a custom name colour shown across the site.
// GET /api/name-colors -> { colors: { "<userId>": "#rrggbb" } }
// Only donators (and admins) count; the colour is read from their
// 'name_color' preference and checked to be a plain hex colour.
const HEX = /^#[0-9a-f]{6}$/i;

export async function onRequestGet({ env }) {
  const colors = {};
  try {
    const { results } = await env.DBA.prepare(`
      SELECT p.user_id, p.preference_value, u.role
      FROM user_preferences p
      JOIN users u ON u.user_id = p.user_id
      WHERE p.preference_key = 'name_color'
    `).all();
    for (const row of results || []) {
      let roles = [];
      try { roles = JSON.parse(row.role || '[]'); } catch {}
      if (!Array.isArray(roles) || !(roles.includes('donator') || roles.includes('admin'))) continue;
      let value = null;
      try { value = JSON.parse(row.preference_value); } catch {}
      if (typeof value === 'string' && HEX.test(value)) {
        colors[String(row.user_id).replace(/\.0+$/, '')] = value.toLowerCase();
      }
    }
  } catch (e) {
    console.error('name-colors failed:', e);
  }
  return new Response(JSON.stringify({ colors }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=120' },
  });
}
