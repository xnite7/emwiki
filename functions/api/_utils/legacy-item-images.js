/**
 * Item pictures that were never on Cloudflare Images (old cdn.emwiki.com and
 * r2.dev uploads). cdn.emwiki.com no longer resolves, so these were copied
 * into /imgs/items/ once, by hand. Stored URL -> file name (without .webp).
 * New uploads go to Cloudflare Images and are handled by
 * scripts/sync-item-images.mjs, so this list should not need to grow.
 */
export const LEGACY_ITEM_IMAGES = new Map([
    [
        "https://cdn.emwiki.com/uploads/1757770965586-Screenshot_2025-09-13_at_12.11.26_AM-removebg-preview.png",
        "legacy-9562f169316c376d"
    ],
    [
        "https://cdn.emwiki.com/uploads/1757787622319-BiggerHead_Potion_130567848940850.png",
        "legacy-094d3bf684910a38"
    ],
    [
        "https://cdn.emwiki.com/uploads/1757789374111-Party_Executive_Briefcase_314612564.png",
        "legacy-e496f5879e024cd0"
    ],
    [
        "https://cdn.emwiki.com/uploads/1757789548659-Cyber_Dragon_86655386291825.png",
        "legacy-3977276c212c1ad8"
    ],
    [
        "https://cdn.emwiki.com/uploads/1758419704317-Part2_diff.png",
        "legacy-360bc11a53e98c0c"
    ],
    [
        "https://cdn.emwiki.com/uploads/1758419796403-Part2_diff.png",
        "legacy-b6e7d55a87e7b741"
    ],
    [
        "https://cdn.emwiki.com/uploads/1758420052932-Part2_diff.png",
        "legacy-63e8196c815327cc"
    ],
    [
        "https://cdn.emwiki.com/uploads/1758423461081-Part2_diff.png",
        "legacy-3d474efeb70994b4"
    ],
    [
        "https://cdn.emwiki.com/uploads/1759018406883-Part2_diff.png",
        "legacy-36b423488415c632"
    ],
    [
        "https://cdn.emwiki.com/uploads/1759018609292-Part2_diff.png",
        "legacy-0db4ce3326ec595d"
    ],
    [
        "https://cdn.emwiki.com/uploads/1759018907587-Part2_diff.png",
        "legacy-16d48a875f08ccee"
    ],
    [
        "https://pub-49351598fde84dec89feb871921190e9.r2.dev/uploads/1760836853801-Part2_diff.png",
        "legacy-c4881df20ccff01d"
    ],
    [
        "https://pub-49351598fde84dec89feb871921190e9.r2.dev/uploads/1760837043722-Part2_diff.png",
        "legacy-f032be7780ef17c5"
    ]
]);
