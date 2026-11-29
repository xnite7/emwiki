/**
 * Item pictures are served from this site's own static files (/imgs/items/)
 * instead of Cloudflare Images, which bills for every image delivered.
 *
 * The database keeps the Cloudflare Images URL. On the way out, a picture that
 * has a copy in the repo (see scripts/sync-item-images.mjs) is pointed at that
 * copy; anything not copied yet keeps its original URL and still works.
 */
import { LOCAL_ITEM_IMAGES } from './local-item-images.js';

const CF_IMAGE = /^https:\/\/imagedelivery\.net\/([^/]+)\/([A-Za-z0-9-]+)\/public$/;
const LOCAL_IMAGE = /^https?:\/\/[^/]+\/imgs\/items\/(?:t\/)?([A-Za-z0-9-]+)\.webp(?:\?.*)?$/;
const ACCOUNT_HASH = 'I2Jsf9fuZwSztWJZaX0DJA';

/** URL to hand to clients. `origin` is the site origin the request came in on. */
export function localItemImage(url, origin) {
    if (!url || !origin) return url;
    const match = CF_IMAGE.exec(url);
    return match && LOCAL_ITEM_IMAGES.has(match[2]) ? `${origin}/imgs/items/${match[2]}.webp` : url;
}

/** Reverse of localItemImage, so a saved item never stores a per-deployment URL. */
export function storedItemImage(url, env) {
    if (typeof url !== 'string') return url;
    const match = LOCAL_IMAGE.exec(url);
    return match ? `https://imagedelivery.net/${(env && env.CF_ACCOUNT_HASH) || ACCOUNT_HASH}/${match[1]}/public` : url;
}
