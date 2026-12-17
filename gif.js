// GIF sharing over the encrypted channel.
// A GIF is never uploaded through the relay: only a small JSON payload with the GIF's URL travels,
// end-to-end encrypted like any other message. Searching happens on the Worker (device.gifs),
// and the receiver validates the URL before rendering it.

const TRUSTED_HOSTS = ['klipy.com']; // klipy.com and any subdomain, e.g. static.klipy.com
export const GIF_PREFIX = '\u0001gif:';

// https only, no credentials, no custom port, host must be a trusted GIF provider
export function trustedGifUrl(value) {
  try {
    const u = new URL(value);
    const ok = u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      TRUSTED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
    return ok ? u.href : null;
  } catch { return null; }
}

const dim = (n) => (Number.isFinite(+n) && +n >= 1 && +n <= 2000 ? Math.round(+n) : 0);

// → string sent through device.send()
export function makeGifMessage(g) {
  const url = trustedGifUrl(g.url);
  if (!url) throw new Error('GIF URL is not from a trusted provider');
  return GIF_PREFIX + JSON.stringify({ type: 'gif', url, provider: 'klipy', w: dim(g.w), h: dim(g.h) });
}

// → { url, w, h } or null. Never trust what a peer sends: check shape and URL every time.
export function parseGifMessage(text) {
  if (typeof text !== 'string' || !text.startsWith(GIF_PREFIX)) return null;
  try {
    const p = JSON.parse(text.slice(GIF_PREFIX.length));
    if (p?.type !== 'gif' || p.provider !== 'klipy') return null;
    const url = trustedGifUrl(p.url);
    return url ? { url, w: dim(p.w), h: dim(p.h) } : null;
  } catch { return null; }
}
