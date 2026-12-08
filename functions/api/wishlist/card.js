/**
 * POST /api/wishlist/card — save the signed-in user's wishlist share card.
 *
 * The card is drawn in the owner's browser (js/components/wishlist-card.js)
 * and uploaded here as a PNG. It goes to Cloudflare Images and its URL is kept
 * in user_preferences under `wishlist_card`; functions/wishlist/[userId].js
 * serves it to link-preview bots (Discord etc.).
 */
import { getRequestUser } from '../_utils/users.js';
import { checkRateLimit } from '../_utils/rateLimit.js';

const MAX_BYTES = 2 * 1024 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// form field `list`: 'wishlist' (default) or 'favorites' (Liked). Each keeps
// its own card under `<list>_card`; saving a Liked card is also what makes the
// /favorites/<id> link public.
const PREFIX = { wishlist: 'wishcard', favorites: 'favcard' };
const cardId = (userId, list = 'wishlist') => `${PREFIX[list]}-${userId}-${Date.now()}`;
const ownsCard = (id, userId, list = 'wishlist') => typeof id === 'string' && new RegExp(`^${PREFIX[list]}-${Number(userId)}-\\d{10,16}$`).test(id);

/** Upload under an id that names its owner (see ownsCard). */
async function uploadCard(file, id, env) {
  const accountId = env.CF_ACCOUNT_ID || 'd9fecb3357660ea0fcfee5b23d5dd2f6';
  const accountHash = env.CF_ACCOUNT_HASH || 'I2Jsf9fuZwSztWJZaX0DJA';
  if (!env.CF_IMAGES_API_TOKEN) throw new Error('Cloudflare Images not configured');
  const body = new FormData();
  body.append('file', file, `${id}.png`);
  body.append('id', id);
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/images/v1`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_IMAGES_API_TOKEN}` },
    body,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(`Cloudflare Images upload failed (${res.status})`);
  return { id: data.result.id, url: `https://imagedelivery.net/${accountHash}/${data.result.id}/public` };
}

/** Best-effort delete; never throws. */
async function deleteCard(id, env) {
  if (!env.CF_IMAGES_API_TOKEN) return;
  const accountId = env.CF_ACCOUNT_ID || 'd9fecb3357660ea0fcfee5b23d5dd2f6';
  try {
    await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/images/v1/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${env.CF_IMAGES_API_TOKEN}` },
    });
  } catch (e) {
    console.warn('Could not delete wishlist card image:', e);
  }
}

export async function onRequestPost({ request, env }) {
  const user = await getRequestUser(request, env);
  if (!user) return json({ error: 'Sign in to share your wishlist' }, 401);

  if (!(await checkRateLimit(env, `wishcard:${user.user_id}`, 6, 60))) {
    return json({ error: 'Too many shares, try again in a minute' }, 429);
  }

  // Refuse oversized bodies before buffering them (the PNG plus form overhead).
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BYTES + 64 * 1024) return json({ error: 'Image is too large' }, 413);

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'Expected a form upload' }, 400);
  }

  const list = form.get('list') === 'favorites' ? 'favorites' : 'wishlist';
  const prefKey = `${list}_card`;
  const file = form.get('file');
  if (!file || typeof file === 'string') return json({ error: 'No image uploaded' }, 400);
  if (file.size > MAX_BYTES) return json({ error: 'Image is too large' }, 413);

  // Only accept a real PNG (the card is always exported as one).
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (head.length < 8 || !PNG_MAGIC.every((b, i) => head[i] === b)) {
    return json({ error: 'Image must be a PNG' }, 415);
  }

  let previous = null;
  try {
    const row = await env.DBA.prepare(
      'SELECT preference_value FROM user_preferences WHERE user_id = ? AND preference_key = ?'
    ).bind(user.user_id, prefKey).first();
    if (row?.preference_value) previous = JSON.parse(row.preference_value);
  } catch { /* first share, or unreadable old value */ }

  let uploaded;
  try {
    uploaded = await uploadCard(file, cardId(user.user_id, list), env);
  } catch (e) {
    console.error('Wishlist card upload failed:', e);
    return json({ error: 'Could not save the image' }, 502);
  }

  const count = Math.max(0, Math.min(9999, parseInt(form.get('count'), 10) || 0));
  const now = Date.now();
  const value = JSON.stringify({ id: uploaded.id, url: uploaded.url, count, updated_at: now });

  try {
    await env.DBA.prepare(`
      INSERT INTO user_preferences (user_id, preference_key, preference_value, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, preference_key) DO UPDATE SET
        preference_value = excluded.preference_value,
        updated_at = excluded.updated_at
    `).bind(user.user_id, prefKey, value, now).run();
  } catch (e) {
    // Don't leave an unreferenced image behind; the previous card stays as it was.
    console.error('Wishlist card save failed:', e);
    await deleteCard(uploaded.id, env);
    return json({ error: 'Could not save the card' }, 500);
  }

  // Best effort: remove the card this one replaces so they don't pile up.
  // Only ever delete an image this endpoint created for this same user: the id
  // embeds the user id, so a tampered preference can't point at anyone else's image.
  if (previous?.id && previous.id !== uploaded.id && ownsCard(previous.id, user.user_id, list)) {
    await deleteCard(previous.id, env);
  }

  return json({ ok: true, url: uploaded.url, link: `${new URL(request.url).origin}/${list}/${user.user_id}` });
}
