import {
    authenticateUser,
    isAuthorized,
    isTradeBanned,
    isBlockedBy,
    errorResponse,
    successResponse,
    validateFields,
    createNotification,
    getUserWithStats,
    normalizeUserId,
    userIdForms,
    isSameUser
} from '../_utils/helpers.js';

// Handle GET requests
async function handleGet(request, env, path, user) {
    if (!user || !isAuthorized(user)) {
        return errorResponse('Unauthorized', 401);
    }

    const url = new URL(request.url);

    // GET /api/trades/messages - List user's conversations
    if (!path || path === '') {
        const listingId = url.searchParams.get('listing_id');
        const offerId = url.searchParams.get('offer_id');
        const withUserId = url.searchParams.get('with_user_id');

        // Legacy rows can store ids as "123.0" (see helpers.userIdForms), so
        // every user-id match checks both encodings.
        const me = userIdForms(user.user_id);
        let query = 'SELECT * FROM trade_messages WHERE (from_user_id IN (?, ?) OR to_user_id IN (?, ?))';
        const bindings = [...me, ...me];

        if (listingId) {
            query += ' AND listing_id = ?';
            bindings.push(listingId);
        }

        if (offerId) {
            query += ' AND offer_id = ?';
            bindings.push(offerId);
        }

        if (withUserId) {
            const them = userIdForms(withUserId);
            query += ' AND (from_user_id IN (?, ?) OR to_user_id IN (?, ?))';
            bindings.push(...them, ...them);
        }

        query += ' ORDER BY created_at ASC';

        const { results } = await env.DBA.prepare(query).bind(...bindings).all();

        // Get user info for each message
        const messages = await Promise.all(results.map(async (msg) => {
            const fromUser = await getUserWithStats(env, msg.from_user_id);
            const toUser = await getUserWithStats(env, msg.to_user_id);

            return {
                ...msg,
                from_user_id: normalizeUserId(msg.from_user_id),
                to_user_id: normalizeUserId(msg.to_user_id),
                from_user: fromUser ? {
                    user_id: fromUser.user_id,
                    username: fromUser.username,
                    display_name: fromUser.display_name,
                    avatar_url: fromUser.avatar_url
                } : null,
                to_user: toUser ? {
                    user_id: toUser.user_id,
                    username: toUser.username,
                    display_name: toUser.display_name,
                    avatar_url: toUser.avatar_url
                } : null
            };
        }));

        // Mark messages as read that were sent to this user
        if (messages.length > 0) {
            const messageIds = messages
                .filter(m => isSameUser(m.to_user_id, user.user_id) && !m.read)
                .map(m => m.id);

            if (messageIds.length > 0) {
                const placeholders = messageIds.map(() => '?').join(',');
                await env.DBA.prepare(
                    `UPDATE trade_messages SET read = 1 WHERE id IN (${placeholders})`
                ).bind(...messageIds).run();
            }
        }

        return successResponse({ messages });
    }

    // GET /api/trades/messages/unread - Get unread message count
    if (path === 'unread') {
        const result = await env.DBA.prepare(
            'SELECT COUNT(*) as count FROM trade_messages WHERE to_user_id IN (?, ?) AND read = 0'
        ).bind(...userIdForms(user.user_id)).first();

        return successResponse({ unread_count: result.count });
    }

    // GET /api/trades/messages/conversations - Get list of conversations
    if (path === 'conversations') {
        // Get unique conversations with last message. The other party's id is
        // normalized in SQL (user ids are digit strings, so the only '.0' a
        // legacy value can contain is the float-artifact suffix) — otherwise
        // "123" and "123.0" would split one conversation into two.
        const me = userIdForms(user.user_id);
        const { results } = await env.DBA.prepare(`
            SELECT
                REPLACE(CASE
                    WHEN from_user_id IN (?, ?) THEN to_user_id
                    ELSE from_user_id
                END, '.0', '') as other_user_id,
                listing_id,
                MAX(offer_id) as offer_id,
                MAX(created_at) as last_message_at,
                COUNT(CASE WHEN to_user_id IN (?, ?) AND read = 0 THEN 1 END) as unread_count
            FROM trade_messages
            WHERE from_user_id IN (?, ?) OR to_user_id IN (?, ?)
            GROUP BY other_user_id, listing_id
            ORDER BY last_message_at DESC
        `).bind(...me, ...me, ...me, ...me).all();

        // Get details for each conversation
        const conversations = await Promise.all(results.map(async (conv) => {
            const otherUser = await getUserWithStats(env, conv.other_user_id);

            let listingTitle = null;
            if (conv.listing_id) {
                const listing = await env.DBA.prepare(
                    'SELECT title FROM trade_listings WHERE id = ?'
                ).bind(conv.listing_id).first();
                listingTitle = listing?.title;
            }

            // The last message in this conversation, for the preview line.
            const other = [String(conv.other_user_id), `${conv.other_user_id}.0`];
            const last = await env.DBA.prepare(`
                SELECT message, from_user_id FROM trade_messages
                WHERE ((from_user_id IN (?, ?) AND to_user_id IN (?, ?)) OR (from_user_id IN (?, ?) AND to_user_id IN (?, ?)))
                  AND (listing_id = ? OR (listing_id IS NULL AND ? IS NULL))
                ORDER BY created_at DESC LIMIT 1
            `).bind(...me, ...other, ...other, ...me, conv.listing_id, conv.listing_id).first();

            return {
                last_message: last ? String(last.message || '').slice(0, 140) : null,
                last_from_me: last ? me.includes(String(last.from_user_id)) : false,
                other_user: {
                    user_id: otherUser.user_id,
                    username: otherUser.username,
                    display_name: otherUser.display_name,
                    avatar_url: otherUser.avatar_url,
                    average_rating: otherUser.average_rating || 0
                },
                listing_id: conv.listing_id,
                listing_title: listingTitle,
                offer_id: conv.offer_id,
                last_message_at: conv.last_message_at,
                unread_count: conv.unread_count
            };
        }));

        return successResponse({ conversations });
    }

    return errorResponse('Invalid request', 400);
}

// Handle POST requests
async function handlePost(request, env, path, user) {
    if (!user || !isAuthorized(user)) {
        return errorResponse('Unauthorized', 401);
    }

    // POST /api/trades/messages - Send a message
    if (!path || path === '') {
        const data = await request.json();

        const error = validateFields(data, ['to_user_id', 'message']);
        if (error) {
            return errorResponse(error);
        }

        const { message, listing_id, offer_id } = data;
        const to_user_id = normalizeUserId(data.to_user_id);

        // Can't send message to self
        if (isSameUser(to_user_id, user.user_id)) {
            return errorResponse('Cannot send message to yourself', 400);
        }

        // Verify recipient exists
        const recipient = await env.DBA.prepare(
            'SELECT user_id FROM users WHERE user_id = ?'
        ).bind(to_user_id).first();

        if (!recipient) {
            return errorResponse('Recipient not found', 404);
        }

        // Banned players cannot send messages.
        if (await isTradeBanned(env, user.user_id)) {
            return errorResponse('You are banned from trading', 403);
        }

        // The recipient may have blocked this user.
        if (await isBlockedBy(env, to_user_id, user.user_id)) {
            return errorResponse('You cannot message this user', 403);
        }

        // If listing_id is provided, verify the users are involved in the listing
        if (listing_id) {
            const listing = await env.DBA.prepare(
                'SELECT user_id FROM trade_listings WHERE id = ?'
            ).bind(listing_id).first();

            if (!listing) {
                return errorResponse('Listing not found', 404);
            }

            // A listing conversation is between the owner and an interested trader.
            // Valid if: the sender owns the listing (replying to an interested party),
            // the sender is messaging the owner (asking about the listing before
            // offering), or either side already has an offer on it.
            const isListingOwner = isSameUser(listing.user_id, user.user_id);
            const messagingOwner = isSameUser(to_user_id, listing.user_id);
            const me = userIdForms(user.user_id);
            const hasOffer = await env.DBA.prepare(
                'SELECT id FROM trade_offers WHERE listing_id = ? AND (from_user_id IN (?, ?) OR to_user_id IN (?, ?))'
            ).bind(listing_id, ...me, ...me).first();

            if (!isListingOwner && !messagingOwner && !hasOffer) {
                return errorResponse('You are not involved in this listing', 403);
            }
        }

        const now = Date.now();

        const result = await env.DBA.prepare(
            `INSERT INTO trade_messages
            (listing_id, offer_id, from_user_id, to_user_id, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(
            listing_id || null,
            offer_id || null,
            user.user_id,
            to_user_id,
            message,
            now
        ).run();

        // Create notification for recipient
        await createNotification(
            env,
            to_user_id,
            'new_message',
            'New Message',
            `${user.username} sent you a message`,
            listing_id ? `/trading/${listing_id}` : '/messages'
        );

        return successResponse({
            id: result.meta.last_row_id,
            message: 'Message sent successfully'
        }, 201);
    }

    // POST /api/trades/messages/:id/read - Mark message as read
    const parts = path.split('/');
    const messageId = parts[0];
    const action = parts[1];

    if (messageId && action === 'read') {
        const message = await env.DBA.prepare(
            'SELECT * FROM trade_messages WHERE id = ?'
        ).bind(messageId).first();

        if (!message) {
            return errorResponse('Message not found', 404);
        }

        // Must be the recipient
        if (!isSameUser(message.to_user_id, user.user_id)) {
            return errorResponse('You can only mark your own messages as read', 403);
        }

        await env.DBA.prepare(
            'UPDATE trade_messages SET read = 1 WHERE id = ?'
        ).bind(messageId).run();

        return successResponse({ message: 'Message marked as read' });
    }

    return errorResponse('Invalid request', 400);
}

// Main handler
export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const prefix = '/api/trades/messages';
    const path = url.pathname.startsWith(prefix)
        ? url.pathname.slice(prefix.length).replace(/^\//, '')
        : '';

    // CORS headers
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    // Handle OPTIONS request
    if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsHeaders });
    }

    try {
        const user = await authenticateUser(request, env);

        let response;
        switch (request.method) {
            case 'GET':
                response = await handleGet(request, env, path, user);
                break;
            case 'POST':
                response = await handlePost(request, env, path, user);
                break;
            default:
                response = errorResponse('Method not allowed', 405);
        }

        // Add CORS headers to response
        const headers = new Headers(response.headers);
        Object.entries(corsHeaders).forEach(([key, value]) => {
            headers.set(key, value);
        });

        return new Response(response.body, {
            status: response.status,
            headers
        });
    } catch (error) {
        console.error('Trade messages error:', error);
        return new Response(JSON.stringify({ error: 'Internal server error' }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
}
