// link-preview.js — website and YouTube previews for message bubbles.
//
//   import { createLinkPreview } from './link-preview.js?v=1';
//   const preview = createLinkPreview({ endpoint: '' });   // endpoint is optional, see below
//   preview.attach(bubbleElement, messageText);            // adds a card under the text if it has a link
//
// YouTube   Works with no server. The thumbnail comes from i.ytimg.com and the title from YouTube's oEmbed
//           (if the browser is allowed to read it; if not, the card just says "YouTube video").
//           Tapping the card plays the video in a full-screen overlay (youtube-nocookie.com), so a chat
//           redraw never interrupts playback.
// Websites  Browsers cannot read other sites' pages (CORS), so a title/description/image needs a small proxy
//           that you run: GET {endpoint}?u=<encoded url>  ->  { title, description, image, site }.
//           Without an endpoint the card shows the site name and address only, and nothing is fetched.
//           NOTE: with an endpoint set, that server sees every previewed link. Leave it empty to keep links
//           private. Example Cloudflare Worker route:
//
//             if (url.pathname === '/preview') {
//               const t = new URL(url.searchParams.get('u'));            // throws on garbage
//               if (!/^https?:$/.test(t.protocol)) return new Response('bad', { status: 400 });
//               const r = await fetch(t, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview)' }, redirect: 'follow' });
//               const o = { site: t.hostname.replace(/^www\./, '') };
//               const meta = (k) => ({ element(e) { const n = e.getAttribute('property') || e.getAttribute('name');
//                 if (n === k && !o[k]) o[k] = e.getAttribute('content'); } });
//               await new HTMLRewriter().on('meta', meta('og:title')).on('meta', meta('og:description'))
//                 .on('meta', meta('og:image')).transform(r).text();
//               return Response.json({ title: o['og:title'], description: o['og:description'], image: o['og:image'], site: o.site },
//                 { headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=3600' } });
//             }
//
// Privacy: loading a card contacts YouTube (thumbnail, title) from this device. Turn previews off with
// preview.setEnabled(false); the choice is kept in localStorage under "linkpreview".

const KEY = 'linkpreview';
const URL_RE = /https?:\/\/[^\s<>"'`]+/i;
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be', 'www.youtu.be']);
const CACHE_MAX = 100;

// ── Finding and understanding links ──
export function findUrl(text) {
  const hit = URL_RE.exec(typeof text === 'string' ? text : '');
  if (!hit) return null;
  const s = hit[0].replace(/[.,!?;:'")\]}>]+$/, ''); // punctuation that ends a sentence is not part of the link
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return u;
  } catch { return null; }
}
function seconds(t) { // 90, 90s, 1m30s, 1h2m3s
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Math.min(+t, 86400);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? Math.min((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0), 86400) : 0;
}
export function parseYouTube(u) {
  const h = u.hostname.toLowerCase();
  if (!YT_HOSTS.has(h)) return null;
  const seg = u.pathname.split('/').filter(Boolean);
  let id = null;
  if (h.endsWith('youtu.be')) id = seg[0];
  else if (seg[0] === 'watch') id = u.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(seg[0])) id = seg[1];
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  return { id, start: seconds(u.searchParams.get('t') || u.searchParams.get('start')), short: seg[0] === 'shorts' };
}

// ── Styles (injected once; colours come from the bubble, so it fits every theme and wallpaper) ──
const CSS = `
.lp{display:block;width:260px;max-width:100%;margin:8px 0 2px;border-radius:14px;overflow:hidden;text-align:left;text-decoration:none;color:inherit;
  background:color-mix(in srgb,currentColor 10%,transparent);border:1px solid color-mix(in srgb,currentColor 18%,transparent);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
a.lp,.lp-link{cursor:pointer}
.lp-media{position:relative;display:block;width:100%;aspect-ratio:16/9;background:#0006;overflow:hidden}
.lp-media img{display:block;width:100%;height:100%;object-fit:cover}
.lp-play{position:absolute;inset:0;display:grid;place-items:center;width:100%;height:100%;margin:0;padding:0;border:0;border-radius:0;background:transparent;cursor:pointer}
.lp-play::before{content:"";width:54px;height:38px;border-radius:12px;background:#f00d;box-shadow:0 2px 10px #0008}
.lp-play::after{content:"";position:absolute;left:calc(50% - 5px);top:calc(50% - 9px);border-left:16px solid #fff;border-top:9px solid transparent;border-bottom:9px solid transparent}
.lp-body{display:block;padding:8px 11px 10px;color:inherit;text-decoration:none}
.lp-site{display:block;font-size:12px;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-title,.lp-desc{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;white-space:normal}
.lp-title{font-weight:650;font-size:14px;line-height:1.3;margin-top:2px;-webkit-line-clamp:2;line-clamp:2}
.lp-desc{font-size:13px;line-height:1.3;margin-top:3px;opacity:.8;-webkit-line-clamp:2;line-clamp:2}
.lp-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:#000e;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.lp-frame{width:min(100vw,900px);aspect-ratio:16/9;background:#000}
.lp-frame.tall{width:auto;height:min(92dvh,900px);aspect-ratio:9/16;max-width:100vw}
.lp-frame iframe{display:block;width:100%;height:100%;border:0}
.lp-unmute{position:absolute;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);width:auto;margin:0;padding:10px 18px;border:0;border-radius:22px;background:#000a;color:#fff;font-size:15px;cursor:pointer}
.lp-close{position:absolute;top:calc(12px + env(safe-area-inset-top));right:12px;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:50%;background:#ffffff26;color:#fff;font-size:22px;line-height:44px;text-align:center;cursor:pointer}
`;
function injectCss() {
  if (document.getElementById('lp-style')) return;
  const s = document.createElement('style');
  s.id = 'lp-style'; s.textContent = CSS;
  document.head.append(s);
}

// ── Small DOM helpers (spans and links only: the chat styles every <div> inside a bubble as a bubble) ──
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const clip = (s, n) => (typeof s === 'string' ? [...s.replace(/\s+/g, ' ').trim()].slice(0, n).join('') : '');
const httpsImage = (s) => { try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const prettyHost = (u) => u.hostname.replace(/^www\./, '');
function thumb(src) {
  const media = node('span', 'lp-media');
  const img = Object.assign(document.createElement('img'), { src, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', draggable: false });
  img.onerror = () => media.remove(); // no picture: the card still works without one
  media.append(img);
  return media;
}

export function createLinkPreview({ endpoint = '' } = {}) {
  const cache = new Map(); // address -> Promise of metadata; kept in memory only, never written to disk
  const remember = (key, p) => { if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); cache.set(key, p); return p; };

  const enabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
  const setEnabled = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode: the choice lasts until reload */ } };

  async function getJson(url) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }
  const youtubeMeta = (id) => cache.get('yt:' + id) || remember('yt:' + id, getJson(
    'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id),
  ).then((d) => ({ title: clip(d.title, 120), site: clip(d.author_name, 60) })).catch(() => ({})));
  const siteMeta = (u) => {
    if (!endpoint) return Promise.resolve({});
    return cache.get(u.href) || remember(u.href, getJson(endpoint + (endpoint.includes('?') ? '&' : '?') + 'u=' + encodeURIComponent(u.href))
      .then((d) => ({ title: clip(d.title, 120), description: clip(d.description, 200), image: httpsImage(d.image), site: clip(d.site, 60) }))
      .catch(() => ({})));
  };

  // ── Full-screen YouTube player: starts by itself; if the browser refuses sound, it starts muted with an unmute button ──
  const YT_ORIGIN = 'https://www.youtube-nocookie.com';
  let overlay = null, stopPlayer = () => {};
  function closePlayer() { stopPlayer(); stopPlayer = () => {}; overlay?.remove(); overlay = null; document.removeEventListener('keydown', onKey); }
  function onKey(e) { if (e.key === 'Escape') closePlayer(); }
  function play(yt) {
    closePlayer();
    const frame = node('span', 'lp-frame' + (yt.short ? ' tall' : ''));
    const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', enablejsapi: '1' });
    if (yt.start) q.set('start', String(yt.start));
    if (/^https?:$/.test(location.protocol)) q.set('origin', location.origin);
    const f = document.createElement('iframe');
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen'); // before src, so autoplay is allowed from the start
    Object.assign(f, { title: 'YouTube video', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin', src: `${YT_ORIGIN}/embed/${yt.id}?${q}` });
    frame.append(f);
    const close = Object.assign(node('button', 'lp-close', '✕'), { type: 'button' });
    close.setAttribute('aria-label', 'Close video');
    close.onclick = closePlayer;
    const mine = overlay = node('span', 'lp-overlay');
    mine.append(frame, close);
    mine.onclick = (e) => { if (e.target === mine) closePlayer(); };
    document.body.append(mine);
    document.addEventListener('keydown', onKey);

    // Talk to the player so it plays at once instead of waiting on YouTube's own play button
    const post = (m) => { try { f.contentWindow.postMessage(JSON.stringify(m), YT_ORIGIN); } catch { /* player not ready yet */ } };
    const cmd = (func, args = []) => post({ event: 'command', func, args });
    let ready = false, playing = false, timer = 0;
    const onMsg = (e) => {
      if (e.source !== f.contentWindow) return;
      let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!ready) { ready = true; cmd('playVideo'); } // the player has just woken up: ask again
      if ((d?.event === 'onStateChange' ? d.info : d?.info?.playerState) === 1) playing = true;
    };
    window.addEventListener('message', onMsg);
    f.addEventListener('load', () => {
      post({ event: 'listening', id: 1, channel: 'widget' });
      cmd('addEventListener', ['onStateChange']);
      cmd('playVideo');
      timer = setTimeout(() => { // still not playing: the browser blocks sound-on autoplay, so start muted
        if (overlay !== mine || playing) return;
        cmd('mute'); cmd('playVideo');
        const b = Object.assign(node('button', 'lp-unmute', '🔇 Tap to unmute'), { type: 'button' });
        b.onclick = () => { cmd('unMute'); cmd('setVolume', [100]); b.remove(); };
        mine.append(b);
      }, 1800);
    });
    stopPlayer = () => { clearTimeout(timer); window.removeEventListener('message', onMsg); };
  }

  // ── Cards ──
  function youtubeCard(u, yt) {
    const card = node('span', 'lp lp-yt');
    const media = thumb(`https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg`);
    const btn = Object.assign(node('button', 'lp-play'), { type: 'button' });
    btn.setAttribute('aria-label', 'Play video');
    media.append(btn);
    const body = Object.assign(node('a', 'lp-body'), { href: u.href, target: '_blank', rel: 'noopener noreferrer nofollow' });
    const site = node('span', 'lp-site', 'YouTube'), title = node('span', 'lp-title', 'YouTube video');
    body.append(site, title);
    card.append(media, body);
    card.onclick = (e) => { e.stopPropagation(); if (!body.contains(e.target)) play(yt); }; // the text opens YouTube, the picture plays
    youtubeMeta(yt.id).then((m) => { if (m.title) title.textContent = m.title; if (m.site) site.textContent = 'YouTube · ' + m.site; });
    return card;
  }
  function siteCard(u) {
    const card = Object.assign(node('a', 'lp'), { href: u.href, target: '_blank', rel: 'noopener noreferrer nofollow' });
    const body = node('span', 'lp-body');
    const site = node('span', 'lp-site', prettyHost(u));
    const title = node('span', 'lp-title', prettyHost(u) + (u.pathname.length > 1 ? u.pathname : ''));
    body.append(site, title);
    card.append(body);
    card.onclick = (e) => e.stopPropagation();
    siteMeta(u).then((m) => {
      if (m.image) card.prepend(thumb(m.image));
      if (m.site) site.textContent = m.site;
      if (m.title) title.textContent = m.title;
      if (m.description) body.append(node('span', 'lp-desc', m.description));
    });
    return card;
  }

  // Adds a card for the first link in `text` to the end of `box`. Returns the card, or null if there is nothing to show.
  function attach(box, text) {
    if (!enabled()) return null;
    const u = findUrl(text);
    if (!u) return null;
    injectCss();
    const yt = parseYouTube(u);
    const card = yt ? youtubeCard(u, yt) : siteCard(u);
    box.append(card);
    return card;
  }

  return { attach, enabled, setEnabled, closePlayer, findUrl, parseYouTube };
}
