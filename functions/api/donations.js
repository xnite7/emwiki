/**
 * ============================================================================
 * DONATIONS API - Handles donation tracking with webhook and scheduled updates
 * ============================================================================
 * 
 * Endpoints:
 * - POST /api/donations - Legacy endpoint (backward compatibility)
 * - POST /api/donations/webhook - Webhook endpoint from Roblox game
 * - GET /api/donations?mode=fetch - Scheduled fetch from Roblox API (for cron)
 * - GET /api/donations - Returns donation leaderboard
 * 
 * Storage Structure:
 * - purchase:{userId} - Aggregated totals per user (userId, totalSpent, purchases)
 * - token:{purchaseToken} - Lookup to prevent duplicate processing
 * ============================================================================
 */

const PROFILE_TTL_MS = 24 * 60 * 60 * 1000;
// A name we could not re-check for this long is dropped rather than shown forever.
const PROFILE_MAX_STALE_MS = 30 * PROFILE_TTL_MS;
// Roblox lookups (and the KV writes that follow) allowed per leaderboard request.
const PROFILE_REFRESH_BUDGET = 60;

/**
 * Replace aggregated totals for a user (used when recalculating from scratch)
 */
async function replaceUserTotals(kv, userId, totalSpent, purchases) {
  const userIdStr = String(userId);
  const purchaseKey = `purchase:${userIdStr}`;
  
  await kv.put(purchaseKey, JSON.stringify({
    userId: parseInt(userIdStr),
    totalSpent,
    purchases
  }));

  return { totalSpent, purchases };
}

/**
 * Process Roblox transaction API response and replace totals (recalculate from scratch)
 * Filters by universe name: "👤 EMWIKI Account Linker 🌐"
 */
async function processRobloxTransactionsReplace(kv, transactions, allowedUniverseName) {
  // Group transactions by buyer (agent.id)
  const userTotals = new Map(); // userId -> { totalSpent, purchases }
  const foundUniverseNames = new Set(); // For debugging
  let skippedCount = 0;
  let processedCount = 0;

  // Default universe name if not specified
  const targetUniverseName = allowedUniverseName || "👤 EMWIKI Account Linker 🌐";

  for (const tx of transactions) {
    // Only process "Sale" transactions with currency type "Robux"
    if (tx.transactionType !== 'Sale' || tx.currency?.type !== 'Robux') {
      skippedCount++;
      continue;
    }

    // Filter by universe name
    const universeName = tx.details?.place?.name;
    if (universeName) {
      foundUniverseNames.add(universeName);
    }

    // Check if universe name matches
    if (universeName !== targetUniverseName) {
      skippedCount++;
      continue; // Skip transactions not from our universe
    }

    // Extract user ID from agent (the buyer)
    const userId = tx.agent?.id;
    if (!userId) {
      skippedCount++;
      continue;
    }

    // Extract price (in Robux, after Roblox takes 30% tax)
    // Add back the 30% tax to get the actual amount the user paid
    const priceAfterTax = tx.currency?.amount || 0;
    if (priceAfterTax <= 0) {
      skippedCount++;
      continue;
    }
    // Calculate actual price: priceAfterTax / 0.7 = priceBeforeTax
    // Example: 70 Robux after tax = 100 Robux before tax
    const price = Math.round(priceAfterTax / 0.7);

    // Accumulate totals per user
    const userIdStr = String(userId);
    if (!userTotals.has(userIdStr)) {
      userTotals.set(userIdStr, { totalSpent: 0, purchases: 0 });
    }
    
    const totals = userTotals.get(userIdStr);
    totals.totalSpent += price;
    totals.purchases += 1;
    processedCount++;
  }

  // Replace all user totals in KV
  const processed = [];
  for (const [userIdStr, totals] of userTotals.entries()) {
    await replaceUserTotals(kv, userIdStr, totals.totalSpent, totals.purchases);
    processed.push({
      userId: userIdStr,
      totalSpent: totals.totalSpent,
      purchases: totals.purchases
    });
  }

  // Add debug info to response
  return {
    processed,
    debug: {
      totalTransactions: transactions.length,
      processedCount,
      skippedCount,
      targetUniverseName,
      foundUniverseNames: Array.from(foundUniverseNames) // Show all found universe names
    }
  };
}

/**
 * Fetch transactions from Roblox API for a specific user (requires authentication cookie)
 */
async function fetchUserTransactions(userId, robloxCookie, cursor = '') {
  try {
    const url = new URL(`https://apis.roblox.com/transaction-records/v1/users/${userId}/transactions`);
    if (cursor) {
      url.searchParams.set('cursor', cursor);
    }
    url.searchParams.set('limit', '100');
    url.searchParams.set('transactionType', 'Sale');
    url.searchParams.set('itemPricingType', 'PaidAndLimited');

    // Format cookie header correctly: .ROBLOSECURITY=<value>
    // Handle both cases: if user provides just the value or the full cookie string
    const cookieValue = robloxCookie.startsWith('.ROBLOSECURITY=') 
      ? robloxCookie 
      : `.ROBLOSECURITY=${robloxCookie}`;

    const headers = {
      'Cookie': cookieValue,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    };

    const response = await fetch(url.toString(), { headers });
    if (!response.ok) {
      console.error(`Failed to fetch transactions for user ${userId}: ${response.status} ${response.statusText}`);
      return null;
    }

    return await response.json();
  } catch (e) {
    console.error(`Error fetching transactions for user ${userId}:`, e);
    return null;
  }
}

/**
 * Scheduled fetch mode - processes transactions from Roblox API
 * Only fetches for owner's user ID using their cookie
 * Filters by specific developer product IDs and replaces totals
 */
async function handleScheduledFetch(request, env, kv) {
  try {
    // Get owner's user ID and Roblox cookie from environment variables
    const ownerUserId = env.DONATIONS_OWNER_USER_ID;
    const robloxCookie = env.ROBLOX_COOKIE;
    const universeName = env.DONATIONS_UNIVERSE_NAME; // Optional: universe name to filter by

    if (!ownerUserId) {
      return new Response(JSON.stringify({ error: 'DONATIONS_OWNER_USER_ID not configured' }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    if (!robloxCookie) {
      return new Response(JSON.stringify({ error: 'ROBLOX_COOKIE not configured' }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // Use universe name from env or default to "👤 EMWIKI Account Linker 🌐"
    const targetUniverseName = universeName || "👤 EMWIKI Account Linker 🌐";

    // Fetch all transactions for owner's account
    let allTransactions = [];
    let cursor = '';
    let hasMore = true;

    while (hasMore) {
      const data = await fetchUserTransactions(ownerUserId, robloxCookie, cursor);
      if (!data || !data.data || data.data.length === 0) {
        hasMore = false;
        break;
      }

      allTransactions.push(...data.data);

      cursor = data.nextPageCursor || null;
      hasMore = !!cursor;

      // Rate limiting: wait between API calls
      if (hasMore) {
        await new Promise(r => setTimeout(r, 500));
      }
    }

    // Process all transactions and replace totals
    const result = await processRobloxTransactionsReplace(kv, allTransactions, targetUniverseName);
    const processed = result.processed;
    const debug = result.debug;

    return new Response(JSON.stringify({
      status: 'ok',
      ownerUserId,
      totalTransactions: allTransactions.length,
      processedUsers: processed.length,
      targetUniverseName: debug.targetUniverseName,
      results: processed,
      debug: {
        processedCount: debug.processedCount,
        skippedCount: debug.skippedCount,
        foundUniverseNames: debug.foundUniverseNames
      }
    }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (e) {
    console.error('Scheduled fetch error:', e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}

/**
 * Webhook endpoint - receives transaction data from Roblox game
 */
async function handleWebhook(request, env, kv) {
  try {
    const data = await request.json();

    // Support multiple formats:
    // 1. Game format: {userId, productId, price}
    // 2. Full Roblox API format: {transactionType: 'Sale', agent: {id}, currency: {amount}, ...}
    // 3. Array of either format
    let transactions = [];
    
    if (Array.isArray(data)) {
      transactions = data;
    } else if (data.transactions && Array.isArray(data.transactions)) {
      transactions = data.transactions;
    } else if (data.userId && data.price !== undefined) {
      // Game format: simple {userId, productId, price}
      transactions = [data];
    } else if (data.transactionType === 'Sale') {
      // Full Roblox API format
      transactions = [data];
    } else {
      return new Response(JSON.stringify({ error: 'Invalid webhook format' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // Process transactions (handles both formats)
    const processed = [];
    const seenTokens = new Set();

    for (const tx of transactions) {
      let userId, price;

      // Check if it's the game format (simple: {userId, productId, price})
      if (tx.userId !== undefined && tx.price !== undefined) {
        userId = tx.userId;
        price = tx.price;
        
        // Validate
        if (!userId || price <= 0) continue;
      }
      // Check if it's the full Roblox API format
      else if (tx.transactionType === 'Sale' && tx.currency?.type === 'Robux') {
        // Skip if already processed (check by purchaseToken)
        if (tx.purchaseToken && seenTokens.has(tx.purchaseToken)) {
          continue;
        }
        if (tx.purchaseToken) {
          seenTokens.add(tx.purchaseToken);
        }

        // Extract user ID from agent (the buyer)
        userId = tx.agent?.id;
        if (!userId) continue;

        // Extract price (in Robux, after Roblox takes 30% tax)
        // Add back the 30% tax to get the actual amount the user paid
        const priceAfterTax = tx.currency?.amount || 0;
        if (priceAfterTax <= 0) continue;
        // Calculate actual price: priceAfterTax / 0.7 = priceBeforeTax
        // Example: 70 Robux after tax = 100 Robux before tax
        price = Math.round(priceAfterTax / 0.7);
      } else {
        // Unknown format, skip
        continue;
      }

      // Increment totals for this user
      const userIdStr = String(userId);
      const purchaseKey = `purchase:${userIdStr}`;
      const existing = await kv.get(purchaseKey);
      
      let totalSpent = price;
      let purchases = 1;
      
      if (existing) {
        try {
          const existingData = JSON.parse(existing);
          totalSpent = (existingData.totalSpent || 0) + price;
          purchases = (existingData.purchases || 0) + 1;
        } catch (e) {
          console.error('Failed to parse existing purchase data:', e);
        }
      }

      await replaceUserTotals(kv, userId, totalSpent, purchases);
      processed.push({
        userId: userIdStr,
        price,
        totalSpent,
        purchases
      });
    }

    return new Response(JSON.stringify({
      status: 'ok',
      processed: processed.length,
      transactions: processed
    }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (e) {
    console.error('Webhook processing error:', e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.DONATIONS_KV;
  const url = new URL(request.url);

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // Scheduled fetch mode (for cron trigger)
  const mode = url.searchParams.get('mode');
  if (mode === 'fetch' && request.method === 'GET') {
    return handleScheduledFetch(request, env, kv);
  }

  // Webhook endpoint via query parameter (from Roblox game)
  // Can also be called as /api/donations/webhook via donations/webhook.js
  const isWebhook = url.searchParams.get('webhook') === 'true' || url.pathname.endsWith('/webhook');
  if (isWebhook && request.method === 'POST') {
    return handleWebhook(request, env, kv);
  }

  // Legacy POST endpoint (backward compatibility)
  if (request.method === 'POST') {
    try {
      const { userId, productId, price } = await request.json();
      if (!userId || !productId || typeof price !== 'number') {
        return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Legacy endpoint still increments (for backward compatibility)
      const userIdStr = String(userId);
      const purchaseKey = `purchase:${userIdStr}`;
      const existing = await kv.get(purchaseKey);
      
      let totalSpent = price;
      let purchases = 1;
      
      if (existing) {
        try {
          const data = JSON.parse(existing);
          totalSpent = (data.totalSpent || 0) + price;
          purchases = (data.purchases || 0) + 1;
        } catch (e) {
          console.error('Failed to parse existing purchase data:', e);
        }
      }

      const result = await replaceUserTotals(kv, userId, totalSpent, purchases);

      return new Response(JSON.stringify({ status: 'ok', ...result }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }

  // GET endpoint - returns leaderboard
  if (request.method === 'GET') {
    try {
      const list = await kv.list({ prefix: 'purchase:', limit: 1000 });
      let refreshBudget = PROFILE_REFRESH_BUDGET;

      const users = await Promise.all(
        list.keys.map(async (entry) => {
          const raw = await kv.get(entry.name);
          if (!raw) return null;

          try {
            const data = JSON.parse(raw);
            const userId = data.userId;

            // Name and picture, kept for a day. Asking Roblox about every
            // donator on every page view got some of them rate-limited, and
            // those came back as "null" with no picture. A failed lookup now
            // falls back to the last answer we had.
            const profileKey = `profile:${userId}`;
            let cached = null;
            try { cached = JSON.parse(await kv.get(profileKey) || 'null'); } catch { cached = null; }
            const age = cached ? Date.now() - (cached.at || 0) : Infinity;
            let profile = cached && age <= PROFILE_MAX_STALE_MS ? cached : {};
            if (age > PROFILE_TTL_MS && refreshBudget-- > 0) {
              try {
                const res = await fetch(`https://emwikirr.pages.dev/api/roblox-proxy?userId=${userId}&mode=lite`);
                const fresh = res.ok ? await res.json() : null;
                if (fresh?.name) {
                  profile = { name: fresh.name, displayName: fresh.displayName || fresh.name, avatar: fresh.avatar || cached?.avatar || null, at: Date.now() };
                  await kv.put(profileKey, JSON.stringify(profile));
                }
              } catch (err) {
                console.error('Donator profile lookup failed:', userId, err);
              }
            }

            return {
              userId,
              totalSpent: data.totalSpent || 0,
              purchases: data.purchases || 0,
              name: profile.name || null,
              displayName: profile.displayName || null,
              avatar: profile.avatar || null,
            };
          } catch (err) {
            console.error('Failed to parse user data:', err);
            return null;
          }
        })
      );

      const filtered = users.filter(Boolean);
      filtered.sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));

      const limit = parseInt(url.searchParams.get('limit') || '50');
      return new Response(JSON.stringify(filtered.slice(0, limit)), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }

  return new Response(JSON.stringify({ error: 'Not found' }), {
    status: 404,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}