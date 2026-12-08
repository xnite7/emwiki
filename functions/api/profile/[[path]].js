// Profile API endpoints
import { sendPush } from '../_utils/push.js';
import { normalizeUserId, userIdForms, isSameUser, updateUserStats } from '../trades/_utils/helpers.js';
import { boostGallery } from '../_utils/boost.js';

// The image a player has set behind their avatar on their Roblox profile
// (Roblox Plus "avatar backgrounds"). Best effort: any failure, or no background
// equipped, is just null and the page falls back to a colour wash.
async function robloxProfileBackground(userId) {
    try {
        const res = await fetch('https://apis.roblox.com/profile-platform-api/v1/profiles/get', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                profileType: 'User',
                profileId: String(userId),
                components: [{ component: 'ProfileBackground' }],
                includeCredentials: false
            }),
            signal: AbortSignal.timeout(2500)
        });
        if (!res.ok) return null;
        const assetId = Number((await res.json())?.components?.ProfileBackground?.assetId);
        if (!Number.isSafeInteger(assetId) || assetId <= 0) return null;

        const thumb = await fetch(
            `https://thumbnails.roblox.com/v1/assets?assetIds=${assetId}&size=768x432&format=Png&isCircular=false`,
            { signal: AbortSignal.timeout(2500) }
        );
        if (!thumb.ok) return null;
        const entry = (await thumb.json())?.data?.[0];
        const url = entry?.state === 'Completed' ? entry.imageUrl : null;
        return typeof url === 'string' && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(url) ? url : null;
    } catch {
        return null;
    }
}

// Cosmetic badges people can earn on the site (easter eggs). Only these ids
// can be claimed.
const CLAIMABLE_BADGES = new Set(['map-explorer']);

async function readBadges(env, userId) {
    try {
        const row = await env.DBA.prepare(`
            SELECT preference_value FROM user_preferences
            WHERE user_id IN (?, ?) AND preference_key = 'badges'
        `).bind(String(userId), `${String(userId).replace(/\.0+$/, '')}.0`).first();
        const list = row?.preference_value ? JSON.parse(row.preference_value) : [];
        return Array.isArray(list) ? list.filter(b => b && CLAIMABLE_BADGES.has(b.id)) : [];
    } catch {
        return [];
    }
}

/* POST /api/profile/me/badges { badge } — the signed-in user earns a badge.
   Earning one twice is fine; it just keeps the first date. */
async function handleClaimBadge(request, env) {
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
        status, headers: { 'Content-Type': 'application/json' }
    });
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);
    const session = await env.DBA.prepare(`
        SELECT u.user_id FROM sessions s
        JOIN users u ON s.user_id = u.user_id
        WHERE s.token = ? AND s.expires_at > ?
    `).bind(authHeader.substring(7), Date.now()).first();
    if (!session) return json({ error: 'Invalid or expired session' }, 401);

    let badge;
    try { badge = (await request.json())?.badge; } catch { badge = null; }
    if (!CLAIMABLE_BADGES.has(badge)) return json({ error: 'Unknown badge' }, 400);

    const userId = session.user_id;
    const badges = await readBadges(env, userId);
    const already = badges.some(b => b.id === badge);
    if (!already) badges.push({ id: badge, at: Date.now() });
    await env.DBA.prepare(`
        INSERT INTO user_preferences (user_id, preference_key, preference_value, updated_at)
        VALUES (?, 'badges', ?, ?)
        ON CONFLICT(user_id, preference_key) DO UPDATE SET
            preference_value = excluded.preference_value,
            updated_at = excluded.updated_at
    `).bind(userId, JSON.stringify(badges), Date.now()).run();
    return json({ ok: true, badges, new: !already });
}

async function handleGetProfile(request, env) {
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/api/profile/').filter(Boolean);
    let userId = pathParts[0];

    if (!userId) {
        return new Response(JSON.stringify({ error: 'User ID required' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Try with both userId and userId.0 to handle database inconsistencies
    const userIdWithSuffix = userId.includes('.') ? userId : `${userId}.0`;

    // Get user basic info
    const user = await env.DBA.prepare(`
        SELECT
            user_id,
            username,
            display_name,
            avatar_url,
            role,
            created_at,
            last_online
        FROM users
        WHERE user_id = ? OR user_id = ?
    `).bind(userId, userIdWithSuffix).first();

    if (!user) {
        return new Response(JSON.stringify({ error: 'User not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // The id as text ("4966089530"). users.user_id is an integer, which D1
    // hands back as a JS number and binds as a float (4966089530.0); the
    // reviews / trade stats tables store the id as text, so a float never
    // matched them and a new review "saved" but never showed on the profile.
    const actualUserId = String(user.user_id).replace(/\.0+$/, '');
    // Older rows keep the id as "4966089530.0", so text lookups try both.
    const legacyUserId = `${actualUserId}.0`;

    // Get user trade stats
    let stats = null;
    try {
        stats = await env.DBA.prepare(`
            SELECT
                total_trades,
                successful_trades,
                average_rating,
                total_reviews,
                last_trade_at
            FROM user_trade_stats
            WHERE user_id IN (?, ?)
        `).bind(actualUserId, legacyUserId).first();
    } catch (e) {
        console.error('Failed to fetch user_trade_stats (table might not exist):', e);
        stats = null;
    }

    // Get user reviews
    let reviews = [];
    try {
        const reviewsResult = await env.DBA.prepare(`
            SELECT
                r.*,
                u.username as reviewer_username,
                u.display_name as reviewer_display_name,
                u.avatar_url as reviewer_avatar
            FROM trade_reviews r
            JOIN users u ON r.reviewer_id = u.user_id
            WHERE r.reviewed_user_id IN (?, ?)
            ORDER BY r.created_at DESC
            LIMIT 10
        `).bind(actualUserId, legacyUserId).all();
        reviews = reviewsResult.results || [];
    } catch (e) {
        console.error('Failed to fetch trade_reviews (table might not exist):', e);
        reviews = [];
    }

    // Get recent completed trades (limited info for privacy).
    // completed_trades stores the traded items as JSON in seller_items/buyer_items
    // (there is no `item_name` column — selecting it used to throw and silently
    // leave this empty). We derive a short display name from the seller's items.
    let recentTrades = [];
    try {
        const tradesResult = await env.DBA.prepare(`
            SELECT
                ct.id,
                ct.seller_items,
                ct.buyer_items,
                ct.completed_at,
                CASE
                    WHEN ct.seller_id = ? THEN 'seller'
                    ELSE 'buyer'
                END as role
            FROM completed_trades ct
            WHERE ct.seller_id = ? OR ct.buyer_id = ?
            ORDER BY ct.completed_at DESC
            LIMIT 5
        `).bind(actualUserId, actualUserId, actualUserId).all();

        const summarize = (json) => {
            let items;
            try { items = JSON.parse(json || '[]'); } catch (e) { return 'Trade'; }
            if (!Array.isArray(items) || items.length === 0) return 'Trade';
            const first = items[0];
            let name;
            if (first.type === 'robux') name = `${first.amount} R$`;
            else if (first.type === 'other-game') name = `${first.game_name}: ${first.item_name}`;
            else name = first.item_name || 'Item';
            if (items.length > 1) name += ` +${items.length - 1} more`;
            return name;
        };

        recentTrades = (tradesResult.results || []).map(t => ({
            id: t.id,
            role: t.role,
            completed_at: t.completed_at,
            // The subject of the trade is the seller's items in both directions
            // ("Sold X" for the seller, "Bought X" for the buyer).
            item_name: summarize(t.seller_items)
        }));
    } catch (e) {
        console.error('Failed to fetch completed_trades (table might not exist):', e);
        recentTrades = [];
    }

    // Parse roles
    let roles;
    try {
        roles = user.role ? JSON.parse(user.role) : ['user'];
    } catch (e) {
        roles = ['user'];
    }

    // Get donation status if available (check KV)
    let donationData = null;
    try {
        // Check if DONATIONS_KV binding exists
        if (env.DONATIONS_KV) {
            const donationKey = `purchase:${userId}`;
            const donationKV = await env.DONATIONS_KV.get(donationKey);
            if (donationKV) {
                const data = JSON.parse(donationKV);
                donationData = {
                    totalSpent: data.totalSpent || 0,
                    purchases: data.purchases || 0
                };
            }
        }
    } catch (e) {
        console.error('Failed to fetch donation data:', e);
    }

    // Get user's approved gallery posts
    let galleryPosts = [];
    try {
        const postsResult = await env.DBA.prepare(`
            SELECT
                g.id,
                g.title,
                g.description,
                g.media_url,
                g.thumbnail_url,
                g.created_at,
                g.views,
                g.likes
            FROM gallery_items g
            WHERE g.user_id = ? AND g.status = 1
            ORDER BY g.created_at DESC
            LIMIT 12
        `).bind(actualUserId).all();

        // Helper to determine media type from URL
        const getMediaType = (url) => {
            if (!url) return 'image';
            const ext = url.split('.').pop().toLowerCase();
            const videoExts = ['mp4', 'webm', 'mov'];
            return videoExts.includes(ext) ? 'video' : 'image';
        };

        // Parse JSON fields and add computed fields
        galleryPosts = (postsResult.results || []).map(item => {
            const likes = JSON.parse(item.likes || '[]');
            let viewCount = item.views || 0;
            return {
                ...item,
                media_type: getMediaType(item.media_url),
                views: viewCount,
                likes_count: likes.length
            };
        }).map(boostGallery);
    } catch (e) {
        console.error('Failed to fetch gallery posts:', e);
        galleryPosts = [];
    }

    // Get user's wishlist
    let wishlist = [];
    try {
        const wishlistPref = await env.DBA.prepare(`
            SELECT preference_value
            FROM user_preferences
            WHERE user_id IN (?, ?) AND preference_key = 'wishlist'
        `).bind(actualUserId, legacyUserId).first();

        if (wishlistPref && wishlistPref.preference_value) {
            wishlist = JSON.parse(wishlistPref.preference_value);
            // Ensure it's an array
            if (!Array.isArray(wishlist)) {
                wishlist = [];
            }
        }
    } catch (e) {
        console.error('Failed to fetch wishlist:', e);
        wishlist = [];
    }

    const bannerUrl = await robloxProfileBackground(user.user_id);
    // Donator perk: their own banner colours (set in Donator Settings).
    let profileColor = null;
    if (Array.isArray(roles) && (roles.includes('donator') || roles.includes('admin'))) {
        try {
            const pc = await env.DBA.prepare(
                `SELECT preference_value FROM user_preferences WHERE user_id IN (?, ?) AND preference_key = 'profile_color'`
            ).bind(actualUserId, legacyUserId).first();
            const v = pc && JSON.parse(pc.preference_value);
            const hex = /^#[0-9a-f]{6}$/i;
            if (v && hex.test(v.a) && hex.test(v.b)) profileColor = { a: v.a, b: v.b };
        } catch {}
    }
    const badges = await readBadges(env, actualUserId);

    return new Response(JSON.stringify({
        user: {
            userId: user.user_id,
            username: user.username,
            displayName: user.display_name,
            avatarUrl: user.avatar_url,
            roles: roles,
            createdAt: user.created_at,
            lastOnline: user.last_online,
            bannerUrl,
            profileColor,
            badges
        },
        stats: stats || {
            total_trades: 0,
            successful_trades: 0,
            average_rating: 0,
            total_reviews: 0,
            last_trade_at: null
        },
        reviews: reviews,
        recentTrades: recentTrades,
        donationData: donationData,
        galleryPosts: galleryPosts,
        wishlist: wishlist
    }), {
        headers: { 'Content-Type': 'application/json' }
    });
}

// Handle POST review for a user profile
async function handlePostReview(request, env) {
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/api/profile/').filter(Boolean);
    const pathSegments = pathParts[0].split('/');
    // Canonicalize the reviewed user id so it stores/compares consistently with
    // the rest of the codebase (trade tables can carry a "123.0" float artifact).
    const userId = normalizeUserId(pathSegments[0]);

    if (!userId) {
        return new Response(JSON.stringify({ error: 'User ID required' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Authenticate the reviewer
    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    const token = authHeader.substring(7);

    // Verify session by querying sessions table (same as other endpoints)
    const session = await env.DBA.prepare(`
        SELECT s.*, u.* FROM sessions s
        JOIN users u ON s.user_id = u.user_id
        WHERE s.token = ? AND s.expires_at > ?
    `).bind(token, Date.now()).first();

    if (!session) {
        return new Response(JSON.stringify({ error: 'Invalid or expired session' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Get reviewer user from session (already joined above).
    // The SELECT s.*, u.* join returns user_id as a number; normalize it so the
    // self-review check and the stored reviewer_id match the canonical form.
    const reviewer = {
        user_id: normalizeUserId(session.user_id),
        username: session.username,
        display_name: session.display_name,
        avatar_url: session.avatar_url,
        role: session.role
    };

    if (!reviewer) {
        return new Response(JSON.stringify({ error: 'User not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Check if user is banned/scammer
    let roles;
    try {
        roles = reviewer.role ? JSON.parse(reviewer.role) : ['user'];
    } catch (e) {
        roles = ['user'];
    }

    if (roles.includes('scammer')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Parse request body
    const data = await request.json();
    const { rating, comment } = data;

    // Validate rating
    if (!rating || rating < 1 || rating > 5) {
        return new Response(JSON.stringify({ error: 'Rating must be between 1 and 5' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Prevent self-review
    if (isSameUser(reviewer.user_id, userId)) {
        return new Response(JSON.stringify({ error: 'You cannot review yourself' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Check if user being reviewed exists (tolerate the legacy "123.0" form)
    const reviewedUser = await env.DBA.prepare(
        'SELECT user_id FROM users WHERE user_id IN (?, ?)'
    ).bind(...userIdForms(userId)).first();

    if (!reviewedUser) {
        return new Response(JSON.stringify({ error: 'User not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    // Check if reviewer has already reviewed this user (limit one profile review
    // per user pair). Match either historic id encoding on both sides.
    const existingReview = await env.DBA.prepare(
        'SELECT id FROM trade_reviews WHERE reviewer_id IN (?, ?) AND reviewed_user_id IN (?, ?) AND trade_id IS NULL'
    ).bind(...userIdForms(reviewer.user_id), ...userIdForms(userId)).first();

    if (existingReview) {
        return new Response(JSON.stringify({ error: 'You have already reviewed this user' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
        });
    }

    const now = Date.now();

    // Insert review (trade_id will be NULL for profile reviews)
    const result = await env.DBA.prepare(
        `INSERT INTO trade_reviews
        (trade_id, reviewer_id, reviewed_user_id, rating, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(
        null, // No trade_id for profile reviews
        reviewer.user_id,
        userId,
        rating,
        comment || null,
        now
    ).run();

    // Update user stats
    await updateUserStats(env, userId);

    // Create notification
    const ratingText = rating === 5 ? 'excellent' :
                      rating === 4 ? 'good' :
                      rating === 3 ? 'okay' :
                      rating === 2 ? 'poor' : 'bad';

    // The review is already saved: a failed notification must not fail the request
    // (the client would retry and be told it already reviewed this user).
    try {
        await env.DBA.prepare(
            'INSERT INTO trade_notifications (user_id, type, title, message, link, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(
            userId,
            'review_received',
            'New Review',
            `${reviewer.username} gave you a ${ratingText} review (${rating}/5 stars)`,
            `/profile/${userId}`,
            now
        ).run();
        await sendPush(env, userId, {
            title: 'New Review',
            body: `${reviewer.username} gave you a ${ratingText} review (${rating}/5 stars)`,
            link: `/profile/${userId}`,
            type: 'review_received',
        });
    } catch (error) {
        console.error('Review notification failed:', error);
    }

    return new Response(JSON.stringify({
        id: result.meta.last_row_id,
        message: 'Review submitted successfully'
    }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' }
    });
}

export async function onRequest(context) {
    const { request, env } = context;

    // CORS headers
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsHeaders });
    }

    try {
        let response;
        const url = new URL(request.url);
        const pathParts = url.pathname.split('/api/profile/').filter(Boolean);
        const pathSegments = pathParts[0] ? pathParts[0].split('/') : [];

        if (request.method === 'POST' && pathSegments[0] === 'me' && pathSegments[1] === 'badges') {
            response = await handleClaimBadge(request, env);
        } else if (request.method === 'GET') {
            response = await handleGetProfile(request, env);
        } else if (request.method === 'POST' && pathSegments[1] === 'review') {
            response = await handlePostReview(request, env);
        } else {
            response = new Response(JSON.stringify({ error: 'Method not allowed' }), {
                status: 405,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        // Add CORS headers to response
        Object.entries(corsHeaders).forEach(([key, value]) => {
            response.headers.set(key, value);
        });

        return response;
    } catch (error) {
        console.error('Profile API error:', error);
        console.error('Error stack:', error.stack);
        console.error('Request URL:', request.url);
        return new Response(JSON.stringify({
            error: 'Internal server error',
            details: error.message
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
}
