/**
 * PRIVATE: live file relay for videos, photos, audio, documents, any file. Deploy next to relay-worker.js.
 *
 * Nothing is stored on the server, not even for a moment on disk: encrypted chunks are forwarded from the
 * sender's WebSocket to the recipient's WebSocket and forgotten. Both devices must be online. The sender keeps
 * the original file where the user put it (no second copy) and starts sending when the recipient is online.
 *
 * Control messages are JSON, chunks are binary frames:
 *   [1 byte type = 1][4 bytes session id, big endian][4 bytes chunk index, big endian][encrypted chunk]
 *
 *   sender    liveOffer {to, mid, size, chunks, resume?}  -> {sid, chunk}; recipient gets liveOffer {from, sid, mid, size, chunks, resume}
 *   recipient liveAccept {sid, next}                      -> sender gets liveAccept; next = first chunk still needed (resume)
 *   recipient liveReject {sid}                            -> sender gets liveReject
 *   sender    binary chunk frames                         -> forwarded untouched to the recipient
 *   recipient liveAck {sid, upto}                         -> sender gets it; chunks below upto are saved. The sender must
 *                                                            keep a window (for example 16 chunks) ahead of the last ack
 *   either    liveEnd {sid, ok}                           -> the other side gets liveEnd; session removed
 *   server    liveBroken {sid}                            -> the other device went offline; send a new liveOffer with resume: true
 *
 * Optional var LIVE_MAX_MB (default 1024) caps one file (the app itself sends at most 64 MB, see LIVE_LIMIT in relay-client.js).
 */

const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const MID_RE = /^[\w-]{1,64}$/;
const CHUNK = 256 * 1024; // plaintext bytes per chunk
const TAG = 16;
const HEAD = 9;
const MAX_SESSIONS = 3;   // per sender
const STALE = 12 * 3600000;

export class Live {
  constructor({ state, env, send, find, sweep }) {
    Object.assign(this, { state, env, sendTo: send, find, sweepSoon: sweep });
    this.max = (Number(env.LIVE_MAX_MB) || 1024) * 1048576;
    this.cache = new Map(); // sid -> session; storage keeps it across Durable Object hibernation
  }

  async session(sid) {
    if (!this.cache.has(sid)) {
      const s = await this.state.storage.get('live:' + sid);
      if (!s) return null;
      this.cache.set(sid, s);
    }
    return this.cache.get(sid);
  }

  async save(sid, s) {
    this.cache.set(sid, s);
    await this.state.storage.put('live:' + sid, s);
  }

  async drop(sid) {
    this.cache.delete(sid);
    await this.state.storage.delete('live:' + sid);
  }

  async handle(ws, m) {
    const { id } = ws.deserializeAttachment();
    if (m.t === 'liveOffer') return this.offer(ws, id, m);
    const s = Number.isSafeInteger(m.sid) ? await this.session(m.sid) : null;
    if (!s) return;
    const forward = (to, obj) => { const p = this.find(to); if (p) this.sendTo(p, obj); };

    if (m.t === 'liveAccept' && s.to === id && !s.accepted) {
      const next = Number.isSafeInteger(m.next) && m.next >= 0 && m.next <= s.chunks ? m.next : 0;
      await this.save(m.sid, { ...s, accepted: true, at: Date.now() });
      forward(s.from, { t: 'liveAccept', sid: m.sid, next });
    } else if (m.t === 'liveReject' && s.to === id) {
      forward(s.from, { t: 'liveReject', sid: m.sid });
      await this.drop(m.sid);
    } else if (m.t === 'liveAck' && s.to === id && s.accepted) {
      if (Number.isSafeInteger(m.upto) && m.upto >= 0 && m.upto <= s.chunks)
        forward(s.from, { t: 'liveAck', sid: m.sid, upto: m.upto });
    } else if (m.t === 'liveEnd' && (s.from === id || s.to === id)) {
      forward(s.from === id ? s.to : s.from, { t: 'liveEnd', sid: m.sid, ok: !!m.ok });
      await this.drop(m.sid);
    }
  }

  async offer(ws, id, m) {
    const reply = (ok, data) => this.sendTo(ws, { t: 'adminResult', rid: m.rid, ok, data });
    const { to, mid, size, chunks } = m;
    if (!ID_RE.test(to || '') || to === id || !MID_RE.test(mid || '')) return reply(false, 'bad request');
    if (!Number.isSafeInteger(size) || size < 1 || size > this.max ||
        !Number.isSafeInteger(chunks) || chunks < 1 || chunks > Math.ceil(this.max / CHUNK))
      return reply(false, 'file is too big');
    const peer = this.find(to);
    if (!peer) return reply(false, 'offline');

    const mine = [];
    for (const [k, s] of await this.state.storage.list({ prefix: 'live:' })) {
      if (s.from !== id) continue;
      if (s.to === to && s.mid === mid) await this.drop(+k.slice(5)); // a resume replaces the broken session
      else mine.push(s);
    }
    if (mine.length >= MAX_SESSIONS) return reply(false, 'too many live transfers');

    let sid;
    do { sid = crypto.getRandomValues(new Uint32Array(1))[0]; } while (await this.session(sid));
    await this.save(sid, { from: id, to, mid, size, chunks, accepted: false, at: Date.now() });
    await this.sweepSoon();
    this.sendTo(peer, { t: 'liveOffer', from: id, sid, mid, size, chunks, resume: !!m.resume });
    reply(true, { sid, chunk: CHUNK });
  }

  // Binary chunk from the sender. Header is checked, the payload is never opened.
  async binary(ws, buf) {
    const { id } = ws.deserializeAttachment();
    if (!(buf instanceof ArrayBuffer) || buf.byteLength <= HEAD) return;
    if (buf.byteLength > HEAD + CHUNK + TAG) return ws.close(1009, 'chunk too big');
    const v = new DataView(buf);
    if (v.getUint8(0) !== 1) return;
    const sid = v.getUint32(1), index = v.getUint32(5);
    const s = await this.session(sid);
    if (!s || s.from !== id || !s.accepted || index >= s.chunks) return;
    const peer = this.find(s.to);
    if (!peer) {
      this.sendTo(ws, { t: 'liveBroken', sid });
      return this.drop(sid);
    }
    try { peer.send(buf); } catch {}
  }

  // The other device went offline: tell the one still here
  async gone(id) {
    for (const [k, s] of await this.state.storage.list({ prefix: 'live:' })) {
      if (s.from !== id && s.to !== id) continue;
      const sid = +k.slice(5);
      const peer = this.find(s.from === id ? s.to : s.from);
      if (peer) this.sendTo(peer, { t: 'liveBroken', sid });
      await this.drop(sid);
    }
  }

  // Called from the Room alarm. Returns true while sessions remain.
  async sweep() {
    let left = false;
    for (const [k, s] of await this.state.storage.list({ prefix: 'live:' })) {
      if (Date.now() - s.at > STALE) await this.drop(+k.slice(5)); else left = true;
    }
    return left;
  }
}
