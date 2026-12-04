// Display-only engagement boost for gallery + forum posts.
// Same idea as item flikes: real counts stay real in the DB, a seeded
// extra is added on top when we send it out. It ramps in over a week
// so a brand new post doesn't show 60 likes the second it goes up.

const RAMP_DAYS = 7;

const PRESETS = {
  gallery: { likes: [12, 70], viewsPerLike: [9, 18], viewsBase: [40, 160] },
  forum:   { likes: [2, 14],  viewsPerLike: [6, 12], viewsBase: [15, 60] },
};

// Small stable hash so the same post always gets the same boost
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(seed, [min, max]) {
  return min + (seed % (max - min + 1));
}

function toMs(createdAt) {
  if (createdAt == null) return 0;
  if (typeof createdAt === 'number') return createdAt < 1e12 ? createdAt * 1000 : createdAt;
  const n = Number(createdAt);
  if (!Number.isNaN(n)) return n < 1e12 ? n * 1000 : n;
  const parsed = Date.parse(createdAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

// Returns { likes, views } to ADD to the real numbers
export function getBoost(kind, id, createdAt) {
  const p = PRESETS[kind];
  if (!p || id == null) return { likes: 0, views: 0 };

  const ageDays = (Date.now() - toMs(createdAt)) / 86400000;
  const t = Math.min(1, Math.max(0, ageDays / RAMP_DAYS));
  const ramp = 1 - (1 - t) * (1 - t); // fast at first, eases off

  const h1 = hash(`${kind}:${id}:likes`);
  const h2 = hash(`${kind}:${id}:views`);
  const h3 = hash(`${kind}:${id}:base`);

  const likes = pick(h1, p.likes);
  const views = likes * pick(h2, p.viewsPerLike) + pick(h3, p.viewsBase);

  return {
    likes: Math.floor(likes * ramp),
    views: Math.floor(views * ramp),
  };
}

// Gallery item -> adds to likes_count + views
export function boostGallery(item) {
  if (!item) return item;
  const b = getBoost('gallery', item.id, item.created_at);
  item.likes_count = (item.likes_count || 0) + b.likes;
  item.views = (item.views || 0) + b.views;
  return item;
}

// Forum post -> adds to like_count + views
export function boostForum(post) {
  if (!post) return post;
  const b = getBoost('forum', post.id, post.created_at);
  post.like_count = (post.like_count || 0) + b.likes;
  post.views = (post.views || 0) + b.views;
  return post;
}
