/**
 * PRIVATE: server-side voice calls (imported by relay-worker.js, deploy it next to that file).
 *
 * Every call is its own private group. A device can only be in a group if it started it or was
 * invited by someone already inside. Everything else gets `call-denied`.
 *
 *   call-join {to}   start a call with `to` (they are invited), or answer/rejoin a call with `to`
 *   call-join        answer or rejoin the newest call you were invited to, otherwise denied
 *   call-invite {to} a member adds one more person
 *   call-leave       leave the group
 *
 * Group record in storage: `cgroup:<id>` → { allowed: [device ids], at, idle }
 *   allowed  who may be in the group: the caller, whoever they called, and later invites
 *   at       last time someone joined or was invited (decides which call "join" picks)
 *   idle     0 while someone is inside, otherwise when the last person left.
 *            An empty group stays joinable for CALL_GRACE so a dropped connection can come back.
 *
 * Audio frames and keys are already encrypted by the devices; the server only passes them on.
 */

const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const PREFIX = 'cgroup:';
export const MAX_CALL = 8;
const MAX_ALLOWED = 16;
const MAX_AUDIO = 4000; // base64 characters in one 60 ms frame
const CALL_GRACE = 120000;

const newId = () => {
  let s = '';
  for (const b of crypto.getRandomValues(new Uint8Array(9))) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
};

export class Calls {
  // send(ws, obj) · find(id) → the ready socket of a device · sweep() → schedule the clean-up alarm
  constructor({ state, send, find, sweep }) {
    this.state = state;
    this.send = send;
    this.find = find;
    this.sweepSoon = sweep;
  }

  cert(id) { return this.state.storage.get('cert:' + id); }

  /* ───────────── who is in a group ───────────── */

  members(gid, except) {
    if (!gid) return [];
    return this.state.getWebSockets().filter((w) => {
      const a = w.deserializeAttachment();
      return w !== except && w.readyState === 1 && a.ready && a.call === gid;
    });
  }

  ids(gid, except) {
    return this.members(gid, except).map((w) => w.deserializeAttachment().id);
  }

  // Groups that still have someone inside, or were emptied a moment ago
  async live() {
    const now = Date.now(), out = [];
    for (const [k, g] of await this.state.storage.list({ prefix: PREFIX })) {
      const gid = k.slice(PREFIX.length);
      if (this.members(gid).length || now - g.idle < CALL_GRACE) out.push({ gid, g });
    }
    return out;
  }

  // Groups this device is allowed into, newest first
  async mine(id) {
    return (await this.live()).filter((x) => x.g.allowed.includes(id)).sort((a, b) => b.g.at - a.g.at);
  }

  // Sent in "welcome": who is in the call this device may join (empty if none)
  async roomFor(id) {
    const [best] = await this.mine(id);
    return best ? this.ids(best.gid) : [];
  }

  // Tells everyone allowed in the group (inside or still invited) who is inside now. Nobody else hears about it.
  tell(gid, g, except) {
    const ids = this.ids(gid, except);
    for (const w of this.state.getWebSockets()) {
      const a = w.deserializeAttachment();
      if (w.readyState === 1 && a.ready && g.allowed.includes(a.id)) this.send(w, { t: 'call-room', ids });
    }
  }

  /* ───────────── joining, inviting, leaving ───────────── */

  async join(ws, m) {
    const att = ws.deserializeAttachment();
    const id = att.id;
    if (att.call) return; // already inside a call on this connection
    const to = ID_RE.test(m.to || '') && m.to !== id ? m.to : null;
    const mine = await this.mine(id);

    let hit;
    if (to) {
      // answering or rejoining a call with `to`; otherwise this starts a new private call with them
      hit = mine.find((x) => x.g.allowed.includes(to) && this.ids(x.gid).includes(to)) ||
            mine.find((x) => x.g.allowed.includes(to));
      if (!hit) hit = { gid: newId(), g: { allowed: [id, to], at: 0, idle: 0 } };
    } else {
      hit = mine[0]; // no one named: only a call you were invited to will do
      if (!hit) return this.send(ws, { t: 'call-denied' });
    }

    const { gid, g } = hit;
    const others = this.members(gid).filter((w) => w.deserializeAttachment().id !== id);
    if (others.length >= MAX_CALL) return this.send(ws, { t: 'call-full' });

    g.at = Date.now();
    g.idle = 0;
    await this.state.storage.put(PREFIX + gid, g);
    ws.serializeAttachment({ ...att, call: gid });

    const peers = await Promise.all(others.map(async (w) => {
      const who = w.deserializeAttachment().id;
      return { id: who, cert: await this.cert(who) };
    }));
    this.send(ws, { t: 'call-peers', peers });
    const mineCert = await this.cert(id);
    for (const w of others) this.send(w, { t: 'call-joined', id, cert: mineCert });

    this.tell(gid, g);
    // ring the person being called, unless they are already inside
    if (to && !this.ids(gid).includes(to)) {
      const peer = this.find(to);
      if (peer) this.send(peer, { t: 'call-invited', from: id });
    }
    await this.sweepSoon();
  }

  // Only someone inside the call can add people, and only to their own call
  async invite(ws, m) {
    const { id, call: gid } = ws.deserializeAttachment();
    if (!gid || !ID_RE.test(m.to || '') || m.to === id) return;
    const g = await this.state.storage.get(PREFIX + gid);
    if (!g) return;
    if (!g.allowed.includes(m.to)) {
      if (g.allowed.length >= MAX_ALLOWED) return;
      g.allowed.push(m.to);
    }
    g.at = Date.now();
    await this.state.storage.put(PREFIX + gid, g);
    this.tell(gid, g);
    const peer = this.find(m.to);
    if (peer && !this.ids(gid).includes(m.to)) this.send(peer, { t: 'call-invited', from: id });
  }

  // Also used when a connection drops, so `gid` is passed in
  async leave(ws, id, gid) {
    if (this.ids(gid, ws).includes(id)) return; // same device already rejoined on a new connection
    const rest = this.members(gid, ws);
    for (const w of rest) this.send(w, { t: 'call-left', id });
    const g = await this.state.storage.get(PREFIX + gid);
    if (!g) return;
    if (!rest.length) g.idle = Date.now();
    await this.state.storage.put(PREFIX + gid, g);
    this.tell(gid, g, ws);
    if (!rest.length) await this.sweepSoon();
  }

  /* ───────────── relaying inside one group ───────────── */

  async relay(ws, m) {
    const { id, call: gid } = ws.deserializeAttachment();
    if (m.t === 'call-audio') {
      if (!Number.isSafeInteger(m.s) || typeof m.d !== 'string' || m.d.length > MAX_AUDIO) return;
      for (const w of this.members(gid, ws)) this.send(w, { t: 'call-audio', from: id, s: m.s, d: m.d });
    } else if (m.t === 'call-state') {
      for (const w of this.members(gid, ws)) this.send(w, { t: 'call-state', from: id, muted: !!m.muted });
    } else if (m.t === 'call-key') {
      const peer = this.members(gid, ws).find((w) => w.deserializeAttachment().id === m.to);
      if (peer) this.send(peer, { t: 'call-key', from: id, iv: m.iv, ct: m.ct, cert: await this.cert(id) });
    }
  }

  /* ───────────── clean-up (called from the Room alarm) ───────────── */

  // Deletes groups that have been empty longer than the grace time. Returns true if any group remains.
  async sweep() {
    const now = Date.now();
    let left = false;
    for (const [k, g] of await this.state.storage.list({ prefix: PREFIX })) {
      if (this.members(k.slice(PREFIX.length)).length || now - g.idle < CALL_GRACE) left = true;
      else await this.state.storage.delete(k);
    }
    return left;
  }
}
