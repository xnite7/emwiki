// One-off image import into R2 (Discord export pictures).
// Only works while app_settings has an 'import_key' row (32+ chars); the row
// is deleted right after the import, which switches this off again.
//   PUT /api/import/<gamenights|wiki-updates|team>/<id>   body = webp image
const PREFIX = { gamenights: 'gamenights/', 'wiki-updates': 'wiki/updates/', team: 'team/' };

export async function onRequestPut({ request, env, params }) {
  const [kind, id] = Array.isArray(params.path) ? params.path : [];
  const row = await env.DBA.prepare("SELECT value FROM app_settings WHERE key = 'import_key'").first().catch(() => null);
  const key = request.headers.get('X-Import-Key') || '';
  if (!row?.value || row.value.length < 32 || key !== row.value) return new Response('Forbidden', { status: 403 });
  if (!PREFIX[kind] || !/^\d{15,21}(-\d{1,2})?(-t)?$/.test(id || '')) return new Response('Bad path', { status: 400 });
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > 8e6) return new Response('Bad size', { status: 400 });
  await env.MY_BUCKET.put(PREFIX[kind] + id, body, { httpMetadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' } });
  return new Response('ok');
}

//   DELETE /api/import/<kind>/<id>   remove a picture (same key)
export async function onRequestDelete({ request, env, params }) {
  const [kind, id] = Array.isArray(params.path) ? params.path : [];
  const row = await env.DBA.prepare("SELECT value FROM app_settings WHERE key = 'import_key'").first().catch(() => null);
  const key = request.headers.get('X-Import-Key') || '';
  if (!row?.value || row.value.length < 32 || key !== row.value) return new Response('Forbidden', { status: 403 });
  if (!PREFIX[kind] || !/^\d{15,21}(-\d{1,2})?(-t)?$/.test(id || '')) return new Response('Bad path', { status: 400 });
  await env.MY_BUCKET.delete(PREFIX[kind] + id);
  return new Response('ok');
}
