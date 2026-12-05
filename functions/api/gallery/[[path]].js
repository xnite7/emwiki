// Gallery API - Handles media submissions and moderation
import { verifySession } from '../_utils/auth.js';
import { lookupSong } from '../music.js';
import { boostGallery, getBoost } from '../_utils/boost.js';

// CORS headers helper
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

// Helper to determine media type from URL
function getMediaType(url) {
  if (!url) return 'image';

  // Check for Cloudflare Stream URLs (videos)
  if (url.includes('cloudflarestream.com') ||
      url.includes('videodelivery.net') ||
      url.includes('.m3u8')) {
    return 'video';
  }

  // Check file extension
  const ext = url.split('.').pop().toLowerCase().split('?')[0]; // Handle query params
  const videoExts = ['mp4', 'webm', 'mov', 'avi', 'mkv'];
  return videoExts.includes(ext) ? 'video' : 'image';
}

// Animated filters and built-in soundtracks a post can carry. Ids only: the
// effects are CSS (css/gallery-fx.css) and the tracks are generated in the
// browser (js/gallery-sound.js), so nothing here is a file or a URL.
const GALLERY_EFFECTS = ['zoom', 'pulse', 'glitch', 'vhs', 'rainbow', 'sparkle', 'snow', 'float'];
const GALLERY_TRACKS = ['lobby', 'chill', 'boss', 'victory', 'spooky', 'arcade'];

// The effect/music columns arrive with migrations/022_gallery_effect_music.sql.
// Until that has been run the API keeps working without them: posts simply
// don't carry a filter or a soundtrack. Checked once per isolate.
let extrasReady = null;
async function hasGalleryExtras(env) {
  if (extrasReady === true) return true;
  try {
    await env.DBA.prepare('SELECT effect, music FROM gallery_items LIMIT 1').first();
    extrasReady = true;
  } catch {
    extrasReady = false;
  }
  return extrasReady;
}

// Helper to safely parse likes JSON with fallback to empty array
function parseLikes(likesStr) {
  if (!likesStr) return [];
  try {
    const parsed = JSON.parse(likesStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    console.error('Failed to parse likes JSON:', likesStr);
    return [];
  }
}

// Helper to get user from session token
async function getUserFromToken(token, env) {
  if (!token) return null;

  const session = await env.DBA.prepare(
    'SELECT user_id FROM sessions WHERE token = ? AND expires_at > ?'
  ).bind(token, Date.now()).first();

  if (!session) return null;

  const user = await env.DBA.prepare(
    'SELECT user_id, username, display_name, role FROM users WHERE user_id = ?'
  ).bind(session.user_id).first();

  return user;
}

// Check if user is admin
function isAdmin(user) {
  if (!user || !user.role) return false;
  try {
    const roles = JSON.parse(user.role);
    return roles.includes('admin') || roles.includes('moderator');
  } catch {
    return false;
  }
}

// Check if user should have submissions auto-approved (VIP, admin, or moderator)
function shouldAutoApprove(user) {
  if (!user || !user.role) return false;
  try {
    const roles = JSON.parse(user.role);
    return roles.includes('vip') || roles.includes('admin') || roles.includes('moderator') || roles.includes('mod');
  } catch {
    return false;
  }
}

/* Gallery videos live in the R2 bucket (binding MY_BUCKET) under
   gallery/videos/, as the file the member uploaded. They used to go to
   Cloudflare Stream, which is a paid add-on that is no longer enabled; posts
   already on Stream keep their Stream links. */
const VIDEO_PREFIX = 'gallery/videos/';
const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const VIDEO_NAME = /^gallery-[A-Za-z0-9_-]+\.(mp4|webm|mov)$/;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const STORED_VIDEO_URL = /^\/api\/gallery\/video\/([^/?#]+)$/;
const OWN_HOSTS = new Set(['emwiki.net', 'www.emwiki.net', 'emwikirr.pages.dev']);

/* A post's media link comes from the browser. If it points at this site's
   video route in any spelling (absolute, with a query string, ...), this
   returns the one canonical form, `/api/gallery/video/<file>`; a link under
   that route that isn't a valid file gives ''. Anything else (Cloudflare
   Images, old Stream links) comes back untouched. */
function canonicalMediaUrl(mediaUrl) {
  if (typeof mediaUrl !== 'string') return mediaUrl;
  let parsed;
  try {
    parsed = new URL(mediaUrl.trim(), 'https://emwiki.net');
  } catch {
    return mediaUrl;
  }
  const ours = OWN_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith('.emwikirr.pages.dev');
  if (!ours || !parsed.pathname.toLowerCase().startsWith('/api/gallery/video')) return mediaUrl;
  return STORED_VIDEO_URL.test(parsed.pathname) && VIDEO_NAME.test(parsed.pathname.split('/').pop())
    ? parsed.pathname
    : '';
}

/* The file name of a stored video if `mediaUrl` (canonical form) is one that
   `userId` uploaded, else null. The uploader is read from the object's own
   metadata, written at upload time, so the link's spelling can't claim
   somebody else's file. */
async function ownStoredVideo(env, mediaUrl, userId) {
  const match = STORED_VIDEO_URL.exec(mediaUrl || '');
  if (!match || !VIDEO_NAME.test(match[1]) || !env.MY_BUCKET) return null;
  const head = await env.MY_BUCKET.head(VIDEO_PREFIX + match[1]);
  if (!head || head.customMetadata?.user_id !== String(userId)) return null;
  return match[1];
}

/* R2 hands back no body when any condition in the request did not hold. HTTP
   checks If-Match, then If-Unmodified-Since, before the cache validators, and
   a failure of either of those is 412 whatever else was sent. */
function preconditionFailed(headers, object) {
  const ifMatch = headers.get('if-match');
  if (ifMatch !== null) {
    const tags = ifMatch.split(',').map(t => t.trim());
    return !(tags.includes('*') || tags.includes(object.httpEtag));
  }
  const since = headers.get('if-unmodified-since');
  if (since !== null) {
    const limit = Date.parse(since);
    return Number.isFinite(limit) && object.uploaded instanceof Date && object.uploaded.getTime() > limit + 999;
  }
  return false;
}

/* Streams a stored video. Phones (Safari above all) will only play a video
   that answers byte-range requests, so those are passed through to R2. */
async function serveVideo(request, env, name) {
  if (!VIDEO_NAME.test(name)) return new Response('Not found', { status: 404 });
  if (!env.MY_BUCKET) return new Response('Video storage is not set up', { status: 503 });

  let object;
  try {
    object = await env.MY_BUCKET.get(VIDEO_PREFIX + name, { range: request.headers, onlyIf: request.headers });
  } catch {
    // An unsatisfiable Range header.
    return new Response('Range not satisfiable', { status: 416 });
  }
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  // No body means a condition in the request did not hold. For a cache check
  // (If-None-Match / If-Modified-Since) that is "your copy is still good";
  // for If-Match / If-Unmodified-Since it is a failed precondition.
  if (!object.body) {
    return new Response(null, { status: preconditionFailed(request.headers, object) ? 412 : 304, headers });
  }

  if (object.range) {
    const start = object.range.offset ?? Math.max(0, object.size - (object.range.suffix ?? 0));
    const length = object.range.length ?? (object.size - start);
    headers.set('Content-Range', `bytes ${start}-${start + length - 1}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

// GET /api/gallery - List gallery items
async function handleGet({ request, env, params }) {
  const url = new URL(request.url);
  const path = params.path ? params.path.join('/') : '';

  // Get auth token - only fetch user if token exists (saves 2 DB queries for public requests)
  const authHeader = request.headers.get('Authorization');
  const token = authHeader?.replace('Bearer ', '').trim();
  // Defer user lookup until actually needed, cache result
  let userCache = { fetched: false, user: null };
  const getUser = async () => {
    if (!userCache.fetched && token) {
      userCache.user = await getUserFromToken(token, env);
      userCache.fetched = true;
    }
    return userCache.user;
  };

  // GET /api/gallery/video/<file> - a gallery video kept in R2
  if (path.startsWith('video/')) {
    return serveVideo(request, env, path.slice('video/'.length));
  }

  const extraCols = (await hasGalleryExtras(env)) ? ', g.effect, g.music' : '';

  // GET /api/gallery/pending - Get pending items (admin only)
  if (path === 'pending') {
    const user = await getUser();
    if (!user || !isAdmin(user)) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 403,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }

    const items = await env.DBA.prepare(
      `SELECT g.id, g.user_id, u.username, u.display_name, g.title, g.description, g.media_url, g.thumbnail_url,
              g.status, g.created_at, g.views, g.likes, u.avatar_url, u.role${extraCols}
       FROM gallery_items g
       LEFT JOIN users u ON g.user_id = u.user_id
       WHERE g.status = 2
       ORDER BY g.created_at DESC`
    ).all();

    // Parse JSON fields and add computed fields
    const processedItems = (items.results || []).map(item => {
      const likes = parseLikes(item.likes);
      const mediaType = getMediaType(item.media_url);
      return {
        ...item,
        username: item.username || 'Unknown',
        media_type: mediaType,
        views: item.views || 0,
        likes_count: likes.length,
        status: 'pending' // For backwards compatibility
      };
    });

    return new Response(JSON.stringify({ items: processedItems }), {
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // GET /api/gallery/my-submissions - Get user's own submissions
  if (path === 'my-submissions') {
    const currentUser = await getUser();
    if (!currentUser) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }

    const items = await env.DBA.prepare(
      `SELECT g.id, g.title, g.description, g.media_url, g.thumbnail_url, g.status,
              g.created_at, g.views, g.likes, g.rejection_reason, u.avatar_url, u.role${extraCols}
       FROM gallery_items g
       LEFT JOIN users u ON g.user_id = u.user_id
       WHERE g.user_id = ?
       ORDER BY g.created_at DESC`
    ).bind(currentUser.user_id).all();

    // Parse JSON fields and add computed fields
    const processedItems = (items.results || []).map(item => {
      const likes = parseLikes(item.likes);
      const mediaType = getMediaType(item.media_url);
      const statusText = item.status === 1 ? 'approved' : item.status === 0 ? 'rejected' : 'pending';
      return {
        ...item,
        media_type: mediaType,
        views: item.views || 0,
        likes_count: likes.length,
        status: statusText // For backwards compatibility
      };
    }).map(item => item.status === 'approved' ? boostGallery(item) : item);

    return new Response(JSON.stringify({ items: processedItems }), {
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // GET /api/gallery/:id - Get single gallery item and increment views
  if (path && path.match(/^\d+$/)) {
    const itemId = parseInt(path, 10);

    try {
      // Get item first
      const item = await env.DBA.prepare(
        `SELECT g.id, g.user_id, u.username, u.display_name, g.title, g.description, g.media_url, g.thumbnail_url,
                g.created_at, g.views, g.likes, u.avatar_url, u.role${extraCols}
         FROM gallery_items g
         LEFT JOIN users u ON g.user_id = u.user_id
         WHERE g.id = ? AND g.status = 1`
      ).bind(itemId).first();

      if (!item) {
        return new Response(JSON.stringify({ error: 'Item not found' }), {
          status: 404,
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
          }
        });
      }

      // Increment views (don't await to speed up response)
      env.DBA.prepare(
        'UPDATE gallery_items SET views = views + 1 WHERE id = ?'
      ).bind(itemId).run().catch(err => console.error('View increment failed:', err));

      // Parse likes array
      const likes = parseLikes(item.likes);

      // Check if current user liked this item (only fetch user if token exists)
      const currentUser = await getUser();
      const userLiked = currentUser ? likes.includes(currentUser.user_id) : false;
      const mediaType = getMediaType(item.media_url);

      const processedItem = boostGallery({
        ...item,
        username: item.username || 'Unknown',
        media_type: mediaType,
        views: (item.views || 0) + 1,
        likes_count: likes.length,
        user_liked: userLiked
      });

      return new Response(JSON.stringify({ item: processedItem }), {
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    } catch (error) {
      console.error('Error fetching gallery item:', error.message, error.stack);
      return new Response(JSON.stringify({ 
        error: 'Failed to fetch item',
        details: error.message 
      }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }
  }

  // GET /api/gallery - Get approved items (public)
  const limit = parseInt(url.searchParams.get('limit')) || 50;
  const offset = parseInt(url.searchParams.get('offset')) || 0;
  const sortBy = url.searchParams.get('sort') || 'likes'; // 'likes' or 'newest'

  // Get total count of approved items
  const countResult = await env.DBA.prepare(
    'SELECT COUNT(*) as total FROM gallery_items WHERE status = 1'
  ).first();
  const total = countResult?.total || 0;

  // Get user info only if token exists (skip 2 DB queries for unauthenticated requests)
  const currentUser = await getUser();

  // For likes sorting, we need to fetch all items, sort them, then paginate
  // For newest sorting, we can sort in SQL and paginate efficiently
  let processedItems;

  if (sortBy === 'likes') {
    // Use likes_count column for efficient SQL-based sorting and pagination
    const items = await env.DBA.prepare(
      `SELECT g.id, g.user_id, u.username, u.display_name, g.title, g.description, g.media_url, g.thumbnail_url,
              g.created_at, g.views, g.likes, g.likes_count, u.avatar_url, u.role${extraCols}
       FROM gallery_items g
       LEFT JOIN users u ON g.user_id = u.user_id
       WHERE g.status = 1
       ORDER BY g.likes_count DESC, g.created_at DESC
       LIMIT ? OFFSET ?`
    ).bind(limit, offset).all();

    // Process items
    processedItems = (items.results || []).map(item => {
      const likes = parseLikes(item.likes);
      const mediaType = getMediaType(item.media_url);
      const userLiked = currentUser ? likes.includes(currentUser.user_id) : false;

      return {
        ...item,
        username: item.username || 'Unknown',
        media_type: mediaType,
        views: item.views || 0,
        likes_count: item.likes_count || likes.length,
        user_liked: userLiked
      };
    });
  } else {
    // For newest, we can paginate in SQL efficiently
    const items = await env.DBA.prepare(
      `SELECT g.id, g.user_id, u.username, u.display_name, g.title, g.description, g.media_url, g.thumbnail_url,
              g.created_at, g.views, g.likes, u.avatar_url, u.role${extraCols}
       FROM gallery_items g
       LEFT JOIN users u ON g.user_id = u.user_id
       WHERE g.status = 1
       ORDER BY g.created_at DESC
       LIMIT ? OFFSET ?`
    ).bind(limit, offset).all();

    // Process items
    processedItems = (items.results || []).map(item => {
      const likes = parseLikes(item.likes);
      const mediaType = getMediaType(item.media_url);
      const userLiked = currentUser ? likes.includes(currentUser.user_id) : false;

      return {
        ...item,
        username: item.username || 'Unknown',
        media_type: mediaType,
        views: item.views || 0,
        likes_count: likes.length,
        user_liked: userLiked
      };
    });
  }

  processedItems = processedItems.map(boostGallery);

  // `extras` tells the page whether filters and sounds can be saved yet, so it
  // doesn't offer pickers whose choice would be dropped.
  return new Response(JSON.stringify({ items: processedItems, total, extras: !!extraCols, video_uploads: !!env.MY_BUCKET }), {
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS
    }
  });
}

// POST /api/gallery - Submit new media
async function handlePost({ request, env, params }) {
  const path = params.path ? params.path.join('/') : '';

  // Get auth token
  const authHeader = request.headers.get('Authorization');
  const token = authHeader?.replace('Bearer ', '');
  const user = await getUserFromToken(token, env);

  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // POST /api/gallery/upload - Upload media file to Cloudflare Images/Stream
  if (path === 'upload') {
    try {
      const formData = await request.formData();
      const file = formData.get('file');

      if (!file) {
        return new Response(JSON.stringify({ error: 'No file uploaded' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }

      // Validate file type
      const validImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      const validVideoTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
      const isImage = validImageTypes.includes(file.type);
      const isVideo = validVideoTypes.includes(file.type);

      if (!isImage && !isVideo) {
        return new Response(JSON.stringify({
          error: 'Invalid file type. Only images (JPEG, PNG, GIF, WebP) and videos (MP4, WebM, MOV) are allowed.'
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }

      // Validate file size (max 50MB for videos, 10MB for images)
      const maxSize = isVideo ? VIDEO_MAX_BYTES : 10 * 1024 * 1024;
      if (file.size > maxSize) {
        return new Response(JSON.stringify({
          error: `File too large. Maximum size is ${isVideo ? '50MB' : '10MB'}.`
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }

      const accountId = env.CLOUDFLARE_ACCOUNT_ID;
      const apiToken = env.CLOUDFLARE_STREAM_TOKEN;

      // Pictures go to Cloudflare Images (needs the API token); videos go to R2.
      if (isImage && (!accountId || !apiToken)) {
        return new Response(JSON.stringify({
          error: 'Cloudflare credentials not configured'
        }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }

      // Generate unique ID for the upload
      const customId = `gallery-${user.user_id}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      if (isImage) {
        // Upload to Cloudflare Images
        const uploadForm = new FormData();
        uploadForm.append('file', file, file.name);
        uploadForm.append('id', customId);
        uploadForm.append('metadata', JSON.stringify({
          user_id: user.user_id,
          username: user.username,
          uploaded_at: Date.now()
        }));

        const uploadRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/images/v1`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiToken}` },
            body: uploadForm
          }
        );

        if (!uploadRes.ok) {
          const error = await uploadRes.text();
          throw new Error(`Images upload failed: ${error}`);
        }

        const result = await uploadRes.json();
        if (!result.success) {
          throw new Error(result.errors?.[0]?.message || 'Upload failed');
        }

        // Return the public variant URL
        const url = result.result.variants[0];
        return new Response(JSON.stringify({ 
          url, 
          type: file.type,
          cf_id: customId,
          provider: 'cloudflare-images'
        }), {
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });

      } else {
        // Keep the video in R2 and hand back a link this site serves itself.
        if (!env.MY_BUCKET) {
          throw new Error('Video uploads are switched off right now. Pictures still work. (Staff: the R2 bucket binding MY_BUCKET is missing.)');
        }
        const name = `${customId}.${VIDEO_TYPES[file.type]}`;
        await env.MY_BUCKET.put(VIDEO_PREFIX + name, file.stream(), {
          httpMetadata: { contentType: file.type },
          customMetadata: { user_id: String(user.user_id), username: String(user.username || '') }
        });

        return new Response(JSON.stringify({
          url: `/api/gallery/video/${name}`,
          type: file.type,
          provider: 'r2'
        }), {
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }
    } catch (err) {
      console.error('Gallery upload error:', err);
      return new Response(JSON.stringify({ error: 'Upload failed: ' + err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
      });
    }
  }

  // POST /api/gallery/submit - Submit gallery item
  if (path === 'submit') {
    try {
      const data = await request.json();
      const { title, description, thumbnail_url } = data;
      const media_url = canonicalMediaUrl(data.media_url);
      // Unknown ids are dropped rather than rejected: an old page or a typo
      // shouldn't cost someone their upload.
      const effect = GALLERY_EFFECTS.includes(data.effect) ? data.effect : null;
      // A sound is either a built-in track id, or a real song picked from
      // search ("song|<id>|..."). A song is looked up again here and its
      // label rebuilt from the catalogue, so the page can't save made-up text.
      let music = GALLERY_TRACKS.includes(data.music) ? data.music : null;
      const songId = /^song\|(d?\d{1,14})(\||$)/.exec(String(data.music || ''))?.[1];
      if (songId) {
        const song = await lookupSong(songId).catch(() => undefined);
        if (song && !song.explicit) {
          const label = `${song.name} · ${song.artist}`.replace(/\|/g, '/').slice(0, 110);
          music = `song|${song.id}|${label}`;
        } else if (song === undefined) {
          // The catalogue couldn't be reached from here. Keep the pick with
          // the page's own label, cleaned up (it is escaped wherever shown).
          const given = String(data.music).split('|').slice(2).join('/');
          const label = given.replace(/[\u0000-\u001f<>|]/g, ' ').trim().slice(0, 110) || 'Song';
          music = `song|${songId}|${label}`;
        }
      }

      // A link to a stored video must be to one this member uploaded.
      if (STORED_VIDEO_URL.test(media_url || '') && !(await ownStoredVideo(env, media_url, user.user_id))) {
        return new Response(JSON.stringify({ error: 'That video was not uploaded from your account.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
        });
      }

      if (!title || !media_url) {
        return new Response(JSON.stringify({
          error: 'Missing required fields: title, media_url'
        }), {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
          }
        });
      }

      // Determine status based on user roles (VIP, admin, mod get auto-approved)
      // 0=rejected, 1=approved, 2=pending
      const status = shouldAutoApprove(user) ? 1 : 2;
      const autoApproved = status === 1;

      // Insert into database with thumbnail_url (and the filter / soundtrack
      // when the columns exist; see hasGalleryExtras)
      const withExtras = await hasGalleryExtras(env);
      const result = await env.DBA.prepare(
        `INSERT INTO gallery_items (user_id, title, description, media_url, thumbnail_url, status, created_at, views, likes${withExtras ? ', effect, music' : ''})
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, '[]'${withExtras ? ', ?, ?' : ''})`
      ).bind(
        user.user_id,
        title,
        description || '',
        media_url,
        thumbnail_url || null,
        status,
        Date.now(),
        ...(withExtras ? [effect, music] : [])
      ).run();

      return new Response(JSON.stringify({
        success: true,
        id: result.meta.last_row_id,
        message: autoApproved
          ? 'Submission approved! Your art is now live in the gallery.'
          : 'Submission received! It will be reviewed by admins before appearing in the gallery.'
      }), {
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: 'Submission failed: ' + err.message }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }
  }

 

  // POST /api/gallery/moderate/:id - Moderate item (admin only)
  if (path.startsWith('moderate/')) {
    if (!isAdmin(user)) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 403,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }

    const itemId = path.split('/')[1];
    const data = await request.json();
    const { action, reason } = data; // action: 'approve' or 'reject'

    if (!action || !['approve', 'reject'].includes(action)) {
      return new Response(JSON.stringify({
        error: 'Invalid action. Must be "approve" or "reject"'
      }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }

    // 0=rejected, 1=approved, 2=pending
    const status = action === 'approve' ? 1 : 0;

    await env.DBA.prepare(
      `UPDATE gallery_items
       SET status = ?, moderated_by = ?, moderated_at = ?, rejection_reason = ?
       WHERE id = ?`
    ).bind(status, user.username, Date.now(), reason || null, itemId).run();

    return new Response(JSON.stringify({
      success: true,
      message: `Item ${action}d successfully`
    }), {
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // POST /api/gallery/like/:id - Toggle like on item
  if (path.startsWith('like/')) {
    const itemId = path.split('/')[1];

    try {
      // Check if item exists and is approved
      const item = await env.DBA.prepare(
        'SELECT id, likes, created_at FROM gallery_items WHERE id = ? AND status = 1'
      ).bind(itemId).first();

      if (!item) {
        return new Response(JSON.stringify({ error: 'Item not found or not approved' }), {
          status: 404,
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
          }
        });
      }

      // Parse likes array
      const likes = parseLikes(item.likes);
      const likeIndex = likes.indexOf(user.user_id);

      if (likeIndex > -1) {
        // Unlike - remove user_id from array
        likes.splice(likeIndex, 1);

        await env.DBA.prepare(
          'UPDATE gallery_items SET likes = ?, likes_count = ? WHERE id = ?'
        ).bind(JSON.stringify(likes), likes.length, itemId).run();

        return new Response(JSON.stringify({
          success: true,
          liked: false,
          message: 'Like removed',
          likes_count: likes.length + getBoost('gallery', item.id, item.created_at).likes
        }), {
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
          }
        });
      } else {
        // Like - add user_id to array
        likes.push(user.user_id);

        await env.DBA.prepare(
          'UPDATE gallery_items SET likes = ?, likes_count = ? WHERE id = ?'
        ).bind(JSON.stringify(likes), likes.length, itemId).run();

        return new Response(JSON.stringify({
          success: true,
          liked: true,
          message: 'Like added',
          likes_count: likes.length + getBoost('gallery', item.id, item.created_at).likes
        }), {
          headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS
          }
        });
      }
    } catch (error) {
      console.error('Error toggling like:', error);
      return new Response(JSON.stringify({
        error: 'Failed to toggle like',
        details: error.message
      }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...CORS_HEADERS
        }
      });
    }
  }

  return new Response(JSON.stringify({ error: 'Invalid endpoint' }), {
    status: 404,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS
    }
  });
}

// DELETE /api/gallery/:id - Delete item (owner or admin only)
async function handleDelete({ request, env, params }) {
  const path = params.path ? params.path.join('/') : '';

  if (!path) {
    return new Response(JSON.stringify({ error: 'Item ID required' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // Get auth token
  const authHeader = request.headers.get('Authorization');
  const token = authHeader?.replace('Bearer ', '');
  const user = await getUserFromToken(token, env);

  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  const itemId = path;

  // Get item to check ownership
  const item = await env.DBA.prepare(
    'SELECT user_id, media_url FROM gallery_items WHERE id = ?'
  ).bind(itemId).first();

  if (!item) {
    return new Response(JSON.stringify({ error: 'Item not found' }), {
      status: 404,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // Check if user is owner or admin
  if (item.user_id !== user.user_id && !isAdmin(user)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS
      }
    });
  }

  // Delete from database
  await env.DBA.prepare('DELETE FROM gallery_items WHERE id = ?').bind(itemId).run();

  // Delete from Cloudflare Images or Stream
  // A video kept in R2: remove the file too, but only one the post's owner
  // uploaded, and only when no other post still shows it.
  try {
    const storedName = await ownStoredVideo(env, item.media_url, item.user_id);
    if (storedName) {
      const others = await env.DBA.prepare(
        'SELECT COUNT(*) AS n FROM gallery_items WHERE media_url = ?'
      ).bind(item.media_url).first();
      if (!others?.n) await env.MY_BUCKET.delete(VIDEO_PREFIX + storedName);
    }
  } catch (err) {
    console.error('Failed to delete video from R2:', err);
  }

  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_STREAM_TOKEN;
  
  if (accountId && apiToken && item.media_url) {
    try {
      // Check if it's a Cloudflare Images URL
      if (item.media_url.includes('imagedelivery.net')) {
        // Extract image ID from URL (format: .../imagedelivery.net/{account_hash}/{image_id}/...)
        const parts = item.media_url.split('/');
        const imageId = parts[parts.length - 2]; // Second to last segment
        if (imageId && imageId.startsWith('gallery-')) {
          await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/images/v1/${imageId}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${apiToken}` }
            }
          );
          console.log(`Deleted image: ${imageId}`);
        }
      }
      // Check if it's a Cloudflare Stream URL
      else if (item.media_url.includes('videodelivery.net') || item.media_url.includes('cloudflarestream.com')) {
        // Extract stream UID from URL
        const streamToken = env.CLOUDFLARE_STREAM_TOKEN || apiToken;
        const parts = item.media_url.split('/');
        // Try to find the UID (usually after videodelivery.net/)
        const uidIndex = parts.findIndex(p => p.includes('videodelivery.net') || p.includes('cloudflarestream.com'));
        const streamUid = uidIndex >= 0 ? parts[uidIndex + 1] : null;
        if (streamUid) {
          await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream/${streamUid}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${streamToken}` }
            }
          );
          console.log(`Deleted video: ${streamUid}`);
        }
      }
    } catch (err) {
      console.error('Failed to delete from Cloudflare:', err);
    }
  }

  return new Response(JSON.stringify({
    success: true,
    message: 'Item deleted successfully'
  }), {
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

export async function onRequestGet(context) {
  try {
    return await handleGet(context);
  } catch (error) {
    console.error('Gallery GET error:', error.message, error.stack);
    return new Response(JSON.stringify({ 
      error: 'Internal server error',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
    });
  }
}

export async function onRequestPost(context) {
  try {
    return await handlePost(context);
  } catch (error) {
    console.error('Gallery POST error:', error.message, error.stack);
    return new Response(JSON.stringify({ 
      error: 'Internal server error',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
    });
  }
}

export async function onRequestDelete(context) {
  try {
    return await handleDelete(context);
  } catch (error) {
    console.error('Gallery DELETE error:', error.message, error.stack);
    return new Response(JSON.stringify({ 
      error: 'Internal server error',
      details: error.message 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
    });
  }
}

export async function onRequestOptions(context) {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS
  });
}