// The site's real home. The Pages production hostname redirects here so
// people (and their logins, which are per-domain) end up in one place.
import { maybeSync } from "./api/_utils/gamenights.js";
import { gameEmbed } from "./api/_utils/game-embed.js";
import { gamenightEmbed } from "./api/_utils/gn-embed.js";
import { listEmbed } from "./api/_utils/list-embed.js";

const CANONICAL_HOST = "emwiki.net";
const PAGES_HOST = "emwikirr.pages.dev";

export async function onRequest(context) {
  const url = new URL(context.request.url);

  // emwikirr.pages.dev → emwiki.net, for page visits only.
  //  - exact host match, so branch previews (xyz.emwikirr.pages.dev) still work
  //  - only browser navigations: assets, /api calls, webhooks and link-preview
  //    bots that still use the pages.dev address keep working unchanged
  if (url.hostname === PAGES_HOST && !url.pathname.startsWith("/api/")) {
    const req = context.request;
    const ua = (req.headers.get("user-agent") || "").toLowerCase();
    const isNavigation =
      !ua.includes("bot") && // link-preview bots go straight to the embed branch below
      (req.method === "GET" || req.method === "HEAD") &&
      (req.headers.get("sec-fetch-dest") === "document" ||
        (req.headers.get("accept") || "").includes("text/html"));
    if (isNavigation) {
      return Response.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301);
    }
  }

  // Page visits keep the gamenight feed fresh (read at most once a minute),
  // so alerts go out even when nobody has the Gamenights page open.
  if (!url.pathname.startsWith("/api/") && context.request.method === "GET" &&
      context.request.headers.get("sec-fetch-dest") === "document") {
    context.waitUntil(maybeSync(context.env));
  }

  // Allow all /api/* through without rerouting
  if (url.pathname.startsWith("/api/")) {
    return await context.next();
  }

  // Forum post permalinks: /forum/4, /forum/123 etc — serve forum.html (URL stays as /forum/:id)
  // Use ASSETS.fetch and follow redirects so we return HTML, not a redirect to /forum
  const forumIdMatch = url.pathname.match(/^\/forum\/(\d+)$/);
  if (forumIdMatch) {
    if (context.env.ASSETS) {
      let assetUrl = new URL("/forum.html", url.origin);
      for (let i = 0; i < 5; i++) {
        const res = await context.env.ASSETS.fetch(assetUrl);
        if (res.ok) return res;
        const loc = res.headers.get("location");
        if (!loc || res.status < 301 || res.status > 308) break;
        assetUrl = new URL(loc, assetUrl);
      }
    }
    // Fallback: rewrite request (may return redirect; ASSETS preferred)
    const rewriteUrl = new URL("/forum.html", url.origin);
    return context.next(new Request(rewriteUrl, context.request));
  }

  // Gamenights link previews: live now / next gamenight with its poster
  // (only for preview bots, and never holding the page up more than 2s)
  if (/^\/gamenights(\.html)?\/?$/.test(url.pathname) && context.request.method === "GET") {
    const ua = context.request.headers.get("user-agent") || "";
    if (/bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i.test(ua)) {
      const res = await context.next();
      if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;
      const timeout = new Promise((r) => setTimeout(() => r(null), 2000));
      const out = await Promise.race([gamenightEmbed(context.env, url.origin, res.clone()).catch(() => null), timeout]);
      return out || res;
    }
  }

  // Games wiki pages: /games/avalanche → games.html (the page reads the slug from the path)
  if (/^\/games\/[a-z0-9-]+\/?$/.test(url.pathname) && context.env.ASSETS) {
    let assetUrl = new URL("/games.html", url.origin);
    for (let i = 0; i < 5; i++) {
      const res = await context.env.ASSETS.fetch(assetUrl);
      if (res.ok) {
        // Link previews get the game's own title, text and picture
        // (only for preview bots, and never holding the page up more than 1.5s)
        const ua = context.request.headers.get("user-agent") || "";
        if (!/bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i.test(ua)) return res;
        const slug = url.pathname.split("/")[2];
        const timeout = new Promise((r) => setTimeout(() => r(null), 1500));
        const out = await Promise.race([gameEmbed(context.env, slug, url.origin, res.clone()).catch(() => null), timeout]);
        return out || res;
      }
      const loc = res.headers.get("location");
      if (!loc || res.status < 301 || res.status > 308) break;
      assetUrl = new URL(loc, assetUrl);
    }
  }

  // Your own lists: /list/<id> → list.html (the page reads the id from the path).
  // Link previews show a public list's name, who made it and its image.
  if (/^\/list\/[a-z0-9]{6,16}\/?$/.test(url.pathname) && context.env.ASSETS) {
    let assetUrl = new URL("/list.html", url.origin);
    for (let i = 0; i < 5; i++) {
      const res = await context.env.ASSETS.fetch(assetUrl);
      if (res.ok) {
        const ua = context.request.headers.get("user-agent") || "";
        if (!/bot|crawler|spider|facebookexternalhit|slack|discord|whatsapp|telegram|embed/i.test(ua)) return res;
        const id = url.pathname.split("/")[2];
        const timeout = new Promise((r) => setTimeout(() => r(null), 1500));
        const out = await Promise.race([listEmbed(context.env, id, url.origin, res.clone()).catch(() => null), timeout]);
        return out || res;
      }
      const loc = res.headers.get("location");
      if (!loc || res.status < 301 || res.status > 308) break;
      assetUrl = new URL(loc, assetUrl);
    }
  }

  // /players is the player directory, which lives in profile.html.
  if ((url.pathname === "/players" || url.pathname === "/players/") && context.env.ASSETS) {
    let assetUrl = new URL("/profile.html", url.origin);
    for (let i = 0; i < 5; i++) {
      const res = await context.env.ASSETS.fetch(assetUrl);
      if (res.ok) return res;
      const loc = res.headers.get("location");
      if (!loc || res.status < 301 || res.status > 308) break;
      assetUrl = new URL(loc, assetUrl);
    }
  }

  // Redirect old profile URLs to new format
  // /profile?user=X or /profile.html?user=X -> /profile/X
  if ((url.pathname === "/profile" || url.pathname === "/profile.html") && url.searchParams.has("user")) {
    const userId = url.searchParams.get("user").replace(/\.0$/, ''); // Remove .0 suffix
    return Response.redirect(`${url.origin}/profile/${userId}`, 301);
  }

  const item = url.searchParams.get("item");
  const userAgent = context.request.headers.get("user-agent")?.toLowerCase() || "";
  const isBot = userAgent.includes("discordbot") || userAgent.includes("bot");

  if (item && isBot) {
    return Response.redirect(`${url.origin}/api/embed/${encodeURIComponent(item)}`, 302);
  }

  return await context.next();
}
