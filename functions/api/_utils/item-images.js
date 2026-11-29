/**
 * Item pictures are served from this site's own static files (/imgs/items/)
 * instead of Cloudflare Images, which bills for every image delivered.
 *
 * The database keeps the Cloudflare Images URL. On the way out, a picture that
 * has a copy in the repo (see scripts/sync-item-images.mjs) is pointed at that
 * copy; anything not copied yet keeps its original URL and still works.
 */
import { LOCAL_ITEM_IMAGES } from './local-item-images.js';
import { LEGACY_ITEM_IMAGES } from './legacy-item-images.js';

// file name -> stored URL, for turning a local legacy URL back into what the database holds
const LEGACY_BY_FILE = new Map([...LEGACY_ITEM_IMAGES].map(([url, file]) => [file, url]));

const CF_IMAGE = /^https:\/\/imagedelivery\.net\/([^/]+)\/([A-Za-z0-9-]+)\/public$/;
const LOCAL_IMAGE = /^https?:\/\/[^/]+\/imgs\/items\/(?:t\/)?([A-Za-z0-9-]+)\.webp(?:\?.*)?$/;
const ACCOUNT_HASH = 'I2Jsf9fuZwSztWJZaX0DJA';

/** URL to hand to clients. `origin` is the site origin the request came in on. */
export function localItemImage(url, origin) {
    if (!url || !origin) return url;
    const legacy = LEGACY_ITEM_IMAGES.get(url);
    if (legacy) return `${origin}/imgs/items/${legacy}.webp`;
    const match = CF_IMAGE.exec(url);
    return match && LOCAL_ITEM_IMAGES.has(match[2]) ? `${origin}/imgs/items/${match[2]}.webp` : url;
}

/** Reverse of localItemImage, so a saved item never stores a per-deployment URL. */
export function storedItemImage(url, env) {
    if (typeof url !== 'string') return url;
    const match = LOCAL_IMAGE.exec(url);
    if (match && LEGACY_BY_FILE.has(match[1])) return LEGACY_BY_FILE.get(match[1]);
    return match ? `https://imagedelivery.net/${(env && env.CF_ACCOUNT_HASH) || ACCOUNT_HASH}/${match[1]}/public` : url;
}
