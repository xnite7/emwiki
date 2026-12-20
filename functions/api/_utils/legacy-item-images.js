/**
 * Item pictures that were never on Cloudflare Images (old r2.dev uploads). These were copied
 * into /imgs/items/ once, by hand. Stored URL -> file name (without .webp).
 * New uploads go to Cloudflare Images and are handled by
 * scripts/sync-item-images.mjs, so this list should not need to grow.
 */
export const LEGACY_ITEM_IMAGES = new Map([
    [
        "https://pub-49351598fde84dec89feb871921190e9.r2.dev/uploads/1760836853801-Part2_diff.png",
        "legacy-c4881df20ccff01d"
    ],
    [
        "https://pub-49351598fde84dec89feb871921190e9.r2.dev/uploads/1760837043722-Part2_diff.png",
        "legacy-f032be7780ef17c5"
    ]
]);
