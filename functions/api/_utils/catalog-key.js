// Key for the in-game catalog tool: lets it add NEW items and upload their
// pictures without an admin login. The key is a row in app_settings
// ('catalog_key', 32+ characters); remove the row to switch it off.
export async function hasCatalogKey(request, env) {
  const key = request.headers.get('X-Catalog-Key') || '';
  if (key.length < 32) return false;
  const row = await env.DBA.prepare("SELECT value FROM app_settings WHERE key = 'catalog_key'").first().catch(() => null);
  const real = row?.value || '';
  if (real.length < 32 || real.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}
