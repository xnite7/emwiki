// POST /api/push/register   { token, platform }  — this device gets my notifications
// POST /api/push/unregister { token }            — stop (called on sign-out)
import { getRequestUser } from '../_utils/users.js';
import { checkRateLimit } from '../_utils/rateLimit.js';
import { isValidPushToken, registerPushToken, unregisterPushToken } from '../_utils/push.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function onRequestPost({ request, env, params }) {
  const action = Array.isArray(params.path) ? params.path.join('/') : params.path || '';
  if (action !== 'register' && action !== 'unregister') return json({ error: 'Not found' }, 404);

  const user = await getRequestUser(request, env);
  if (!user) return json({ error: 'Sign in first' }, 401);

  if (!(await checkRateLimit(env, `push:${user.user_id}`, 20, 60))) return json({ error: 'Too many requests' }, 429);

  const body = await request.json().catch(() => null);
  const token = body?.token;
  if (!isValidPushToken(token)) return json({ error: 'Invalid push token' }, 400);

  if (action === 'register') await registerPushToken(env, user.user_id, token, body?.platform);
  else await unregisterPushToken(env, user.user_id, token);
  return json({ ok: true });
}
