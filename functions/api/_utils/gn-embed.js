// Link previews (Discord etc.) for /gamenights: says whether a gamenight is
// live or when the next one is, with its poster as the picture.
import { getState } from './gamenights.js';

const when = (ms) => {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  return `${day} · ${time} UTC`;
};

export async function gamenightEmbed(env, origin, res) {
  const s = await getState(env);
  const ev = s.live?.event || s.next;
  const hosts = (ev?.hosts || []).map(id => s.users?.[id]?.name).filter(Boolean);
  const named = ev?.title && ev.title.startsWith('#') ? `${ev.title} ` : '';
  let title, desc;
  if (s.live) {
    title = `🔴 ${named}Gamenight is live!`;
    desc = 'Join the server now from EM Wiki.';
  } else if (s.next) {
    title = `🌙 Next ${named}gamenight: ${when(s.next.at)}`;
    desc = `${s.next.prizes ? 'With prizes! ' : ''}Countdown, join button and alerts on EM Wiki.`;
  } else {
    return res; // nothing announced: keep the page's normal preview
  }
  if (hosts.length) desc = `Hosted by ${hosts.slice(0, 3).join(', ')}. ${desc}`;
  const image = ev?.poster?.src ? `${origin}${ev.poster.src}` : null;
  const set = (v) => ({ element(el) { el.setAttribute('content', v); } });
  let rw = new HTMLRewriter()
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc))
    .on('meta[name="description"]', set(desc));
  if (image) {
    rw = rw.on('meta[property="og:image"]', set(image))
      .on('head', { element(el) { el.append('<meta name="twitter:card" content="summary_large_image">', { html: true }); } });
  }
  return rw.transform(res);
}
