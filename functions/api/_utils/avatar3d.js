/**
 * Roblox 3D avatars.
 *
 * Roblox's 3D thumbnail API (thumbnails.roblox.com/v1/users/avatar-3d) now
 * rejects requests that are not signed in, so the site can no longer fetch a
 * player's 3D model on its own. What still works:
 *   - at login we hold the player's own Roblox access token for a moment, so
 *     we try the 3D API with it and keep the answer for a few hours;
 *   - the flat 2D avatar picture, which needs no sign-in, as the fallback.
 */

const TTL_SECONDS = 6 * 60 * 60; // avatars change; don't keep a model for long
const key = (userId) => `avatar3d:${userId}`;
const isUserId = (userId) => /^\d{1,20}$/.test(String(userId));

/** Best effort, never throws: fetch the 3D model info with the player's token and cache it. */
export async function cacheAvatar3d(env, userId, accessToken) {
    if (!env.DONATIONS_KV || !accessToken || !isUserId(userId)) return false;
    try {
        const signal = AbortSignal.timeout(3000); // must not hold up the login
        const res = await fetch(`https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${userId}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal,
        });
        if (!res.ok) return false;
        const data = await res.json();
        if (data.state !== 'Completed' || !data.imageUrl) return false;
        const metaRes = await fetch(data.imageUrl, { signal });
        if (!metaRes.ok) return false;
        const metadata = await metaRes.json();
        if (!metadata || !metadata.obj || !metadata.mtl) return false;
        await env.DONATIONS_KV.put(key(userId), JSON.stringify(metadata), { expirationTtl: TTL_SECONDS });
        return true;
    } catch (error) {
        console.error('avatar-3d cache failed:', error);
        return false;
    }
}

/** The cached 3D model info for a player, or null. */
export async function readAvatar3d(env, userId) {
    if (!env.DONATIONS_KV || !isUserId(userId)) return null;
    try {
        return await env.DONATIONS_KV.get(key(userId), 'json');
    } catch {
        return null;
    }
}

/** URL of the player's flat full-body avatar picture, or null. */
export async function avatar2d(userId) {
    if (!isUserId(userId)) return null;
    try {
        const res = await fetch(
            `https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
            { signal: AbortSignal.timeout(4000) }
        );
        if (!res.ok) return null;
        const data = await res.json();
        const entry = data && data.data && data.data[0];
        return entry && entry.state === 'Completed' && entry.imageUrl ? entry.imageUrl : null;
    } catch {
        return null;
    }
}
