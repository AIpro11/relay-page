/**
 * Private-network E2E encrypted relay: Worker + Durable Object + browser client.
 *
 * wrangler.toml
 *   name = "private-relay"
 *   main = "relay-worker.js"
 *   compatibility_date = "2026-01-01"
 *   [[durable_objects.bindings]]
 *   name = "ROOM"
 *   class_name = "Room"
 *   [[migrations]]
 *   tag = "v1"
 *   new_sqlite_classes = ["Room"]
 *
 * Joining: a new device calls `await device.requestAccess()` and shows the code.
 *         An admin runs `await admin.listRequests()`, checks the code with that person,
 *         then `await admin.approve(request, caPrivateKey)` (or `admin.reject(id)`).
 *         The CA private key stays on the admin's device. The first admin device
 *         is still enrolled by hand, as below.
 *
 * Device certificates (run once on the admin machine, never on the server):
 *   const ca = await createCA();              // keep ca.privateKey offline
 *   npx wrangler secret put CA_PUB            // paste JSON of ca.publicKey
 *   const req  = await device.enrollRequest();               // on the device
 *   const cert = await issueCertificate(ca.privateKey, req); // admin, after checking the device
 *   await device.install(cert); await device.start();        // on the device
 * Admin devices (only these device ids ever see the admin section):
 *         npx wrangler secret put ADMIN_IDS   // e.g. arjit,arjit-laptop  (comma separated)
 *         Only these devices see the admin section, and only there is ca.json asked for.
 *         The CA private key never goes on the server.
 * GIFs:   npx wrangler secret put KLIPY_KEY   // KLIPY API key; devices ask the Worker, never KLIPY directly
 * Admin:  npx wrangler secret put ADMIN_TOKEN // 32+ random chars: openssl rand -base64 32
 *         then on an enrolled device: await device.adminLogin(token)
 */

const enc = new TextEncoder();
const dec = new TextDecoder();
const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_FRAME = 64 * 1024;

const b64 = (buf) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/* ───────────── Device certificates ───────────── */

const EC_SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
const EC_DH = { name: 'ECDH', namedCurve: 'P-256' };
const SHA = { name: 'ECDSA', hash: 'SHA-256' };

const sign = async (key, text) => b64(await crypto.subtle.sign(SHA, key, enc.encode(text)));
async function verify(jwk, sig, text) {
  const key = await crypto.subtle.importKey('jwk', jwk, EC_SIGN, false, ['verify']);
  return crypto.subtle.verify(SHA, key, unb64(sig), enc.encode(text));
}

export async function createCA() {
  const k = await crypto.subtle.generateKey(EC_SIGN, true, ['sign', 'verify']);
  return {
    publicKey: await crypto.subtle.exportKey('jwk', k.publicKey),
    privateKey: await crypto.subtle.exportKey('jwk', k.privateKey),
  };
}

export async function issueCertificate(caPrivateJwk, request, days = 365) {
  if (!ID_RE.test(request.id)) throw new Error('Bad device id');
  const key = await crypto.subtle.importKey('jwk', caPrivateJwk, EC_SIGN, false, ['sign']);
  const body = JSON.stringify({
    serial: crypto.randomUUID(), id: request.id, sign: request.sign, dh: request.dh,
    exp: Date.now() + days * 86400000,
  });
  return { body, sig: await sign(key, body) };
}

// Returns the certificate contents, or null if forged, expired or for another device
export async function readCertificate(caPublicJwk, cert, id) {
  try {
    if (!(await verify(caPublicJwk, cert.sig, cert.body))) return null;
    const c = JSON.parse(cert.body);
    return c.id === id && c.exp > Date.now() ? c : null;
  } catch {
    return null;
  }
}

// Compares hashes so response timing does not leak the token
async function sameSecret(a, b) {
  const h = async (x) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(x)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

// Short code the new person reads to the admin, so nobody else's request gets approved
export async function fingerprint(req) {
  const text = [req.sign.x, req.sign.y, req.dh.x, req.dh.y].join('|');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return [...h.slice(0, 6)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// GIF search runs here so the KLIPY key stays a secret and KLIPY never sees a device's IP
const GIF_HOSTS = ['klipy.com'];
const gifUrl = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      GIF_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h)) ? u.href : null;
  } catch { return null; }
};
const GIFS_PER_MINUTE = 30;

const MAX_PENDING = 50;
const PENDING_TTL = 24 * 3600000;

/* ───────────── Worker ───────────── */

export default {
  async fetch(req, env) {
    if (req.headers.get('Upgrade') !== 'websocket') {
      let ca = 'MISSING';
      if (env.CA_PUB) {
        try {
          const k = JSON.parse(env.CA_PUB);
          ca = k.kty === 'EC' && k.x && k.y && !k.d ? 'OK' : 'WRONG KEY';
        } catch { ca = 'NOT VALID JSON'; }
      }
      return new Response(`WebSocket only. CA_PUB: ${ca}`, { status: 426 });
    }
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!env.CA_PUB || !ID_RE.test(id)) return new Response('Unauthorized', { status: 401 });
    return env.ROOM.get(env.ROOM.idFromName('private-network')).fetch(req);
  },
};

/* ───────────── Durable Object: presence + relay (never sees plaintext) ───────────── */

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    const id = new URL(req.url).searchParams.get('id');
    const ip = req.headers.get('CF-Connecting-IP') || '';
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, [id]);
    const nonce = b64(crypto.getRandomValues(new Uint8Array(32)));
    server.serializeAttachment({ id, ready: false, nonce, ip });
    this.send(server, { t: 'challenge', nonce });
    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  isAdminId(id) {
    return (this.env.ADMIN_IDS || '').split(',').map((x) => x.trim()).filter(Boolean).includes(id);
  }

  find(id) {
    return this.state.getWebSockets(id)
      .find((w) => w.readyState === 1 && w.deserializeAttachment().ready);
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }

  broadcast(obj, except) {
    for (const w of this.state.getWebSockets())
      if (w !== except && w.deserializeAttachment().ready) this.send(w, obj);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_FRAME) return ws.close(1009, 'too big');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const { id, ready, nonce, exp } = ws.deserializeAttachment();

    if (m.t === 'hello' && !ready) {
      const c = await readCertificate(JSON.parse(this.env.CA_PUB), m.cert, id);
      const revoked = (this.env.REVOKED || '').split(',').map((x) => x.trim());
      // certificate proves identity; signed nonce proves this device holds its private key
      if (!c || revoked.includes(c.serial) || (await this.state.storage.get('revoked:' + c.serial)) ||
          !(await verify(c.sign, m.sig, `${nonce}|${id}`).catch(() => false)))
        return ws.close(4001, 'bad certificate');
      for (const old of this.state.getWebSockets(id))
        if (old !== ws && old.deserializeAttachment().ready) old.close(4000, 'replaced');
      await this.state.storage.put('cert:' + id, m.cert);
      ws.serializeAttachment({ id, ready: true, exp: c.exp, serial: c.serial });
      const online = [...new Set(this.state.getWebSockets()
        .filter((w) => w.readyState === 1 && w.deserializeAttachment().ready)
        .map((w) => w.deserializeAttachment().id))];
      this.send(ws, { t: 'welcome', online, admin: this.isAdminId(id) });
      this.broadcast({ t: 'presence', id, online: true }, ws);
      return;
    }
    if (!ready && m.t === 'enroll') return this.enroll(ws, id, m.req);
    if (ready && exp <= Date.now()) return ws.close(4001, 'certificate expired');
    if (!ready) return;
    if (m.t === 'profPut' || m.t === 'profGet') return this.profile(ws, m);
    if (m.t === 'gifs') return this.gifs(ws, m);
    if (typeof m.t === 'string' && m.t.startsWith('admin')) return this.admin(ws, m);
    if (m.t === 'vapid') return this.send(ws, { t: 'vapid', key: (await this.vapid()).k });
    if (m.t === 'sub') return this.subscribe(id, m.endpoint);
    if (m.t === 'unsub') return this.state.storage.delete('push:' + id);
    if (!ID_RE.test(m.to || '')) return;
    if (m.t === 'poke') return this.push(m.to);

    if (m.t === 'key') {
      const cert = await this.state.storage.get('cert:' + m.to);
      this.send(ws, { t: 'key', to: m.to, cert: cert || null });
    } else if (m.t === 'msg') {
      const peer = this.find(m.to);
      if (!peer) return this.send(ws, { t: 'offline', to: m.to, mid: m.mid });
      // "from" is set by the server, so a client cannot spoof it
      this.send(peer, {
        t: 'msg', from: id, mid: m.mid, iv: m.iv, ct: m.ct,
        cert: await this.state.storage.get('cert:' + id),
      });
    } else if (m.t === 'ack') {
      const peer = this.find(m.to);
      if (peer) this.send(peer, { t: 'ack', from: id, mid: m.mid });
    }
  }

  // Only enrolled devices get here (certificate checked above). Empty query = trending.
  async gifs(ws, m) {
    const reply = (ok, data) => this.send(ws, { t: 'adminResult', rid: m.rid, ok, data });
    const { id } = ws.deserializeAttachment();
    const now = Date.now();
    const hits = ((this.gifHits ??= new Map()).get(id) || []).filter((t) => now - t < 60000);
    if (hits.length >= GIFS_PER_MINUTE) return reply(false, 'Too many GIF searches, wait a minute');
    hits.push(now); this.gifHits.set(id, hits);
    if (!this.env.KLIPY_KEY) return reply(false, 'GIFs are not set up on the server');

    const q = typeof m.q === 'string' ? m.q.trim().slice(0, 80) : '';
    const page = Math.min(Math.max(parseInt(m.page, 10) || 1, 1), 20);
    const anon = b64(await crypto.subtle.digest('SHA-256', enc.encode('klipy|' + id))).slice(0, 32);
    const params = new URLSearchParams({ page, per_page: 24, customer_id: anon });
    if (q) params.set('q', q);
    try {
      const res = await fetch(
        `https://api.klipy.com/api/v1/${encodeURIComponent(this.env.KLIPY_KEY)}/gifs/${q ? 'search' : 'trending'}?${params}`,
        { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return reply(false, 'KLIPY error ' + res.status);
      const json = await res.json();
      if (json.result === false) return reply(false, 'KLIPY refused the request');
      const dim = (n) => (Number.isFinite(+n) && +n >= 1 && +n <= 2000 ? Math.round(+n) : 0);
      const items = [];
      for (const it of json.data?.data || []) {
        const f = it.file || {};
        const pick = (...sizes) => sizes.map((s) => f[s]?.gif).find((g) => g && gifUrl(g.url));
        const send = pick('md', 'sm', 'hd'), thumb = pick('sm', 'xs', 'md');
        if (send && thumb) items.push({ url: gifUrl(send.url), preview: gifUrl(thumb.url), w: dim(send.width), h: dim(send.height) });
      }
      reply(true, { items, hasNext: !!json.data?.has_next });
    } catch { reply(false, 'GIF search failed'); }
  }

  // Unauthenticated: can only file a request or collect an approved certificate
  async enroll(ws, id, req) {
    const store = this.state.storage;
    const pub = (k) => k && k.kty === 'EC' && k.crv === 'P-256' && !k.d &&
      typeof k.x === 'string' && typeof k.y === 'string' && k.x.length < 64 && k.y.length < 64;
    if (!req || req.id !== id || !pub(req.sign) || !pub(req.dh)) return ws.close(4001, 'bad request');

    const approved = await store.get('approved:' + id);
    if (approved) {
      const c = JSON.parse(approved.body);
      if (c.sign.x === req.sign.x && c.sign.y === req.sign.y)
        return this.send(ws, { t: 'approved', cert: approved });
    }
    const existing = await store.get('cert:' + id) || approved;
    if (existing && JSON.parse(existing.body).exp > Date.now()) return ws.close(4003, 'id taken');

    const all = await store.list({ prefix: 'pending:' });
    for (const [k, p] of all)
      if (Date.now() - p.at > PENDING_TTL) { await store.delete(k); all.delete(k); }
    const old = all.get('pending:' + id);
    if (old && (old.req.sign.x !== req.sign.x || old.req.sign.y !== req.sign.y))
      return ws.close(4003, 'id taken');
    if (!old && all.size >= MAX_PENDING) return ws.close(1013, 'try later');
    await store.put('pending:' + id, {
      req: { id, sign: req.sign, dh: req.dh }, at: old?.at || Date.now(),
    });
    this.send(ws, { t: 'pending' });
  }

  // Push keys are made once and kept in the Durable Object
  async vapid() {
    let v = await this.state.storage.get('vapid');
    if (!v) {
      const p = await crypto.subtle.generateKey(EC_SIGN, true, ['sign', 'verify']);
      v = {
        jwk: await crypto.subtle.exportKey('jwk', p.privateKey),
        k: b64(await crypto.subtle.exportKey('raw', p.publicKey)),
      };
      await this.state.storage.put('vapid', v);
    }
    return v;
  }

  async subscribe(id, endpoint) {
    let u;
    try { u = new URL(endpoint); } catch { return; }
    const known = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
    if (u.protocol === 'https:' && known.test(u.hostname)) await this.state.storage.put('push:' + id, u.href);
  }

  // Sends an empty push: no message text or sender name leaves the phones
  async push(to) {
    const store = this.state.storage;
    const endpoint = await store.get('push:' + to);
    if (!endpoint || Date.now() - ((await store.get('poked:' + to)) || 0) < 30000) return;
    await store.put('poked:' + to, Date.now());
    const v = await this.vapid();
    const part = (o) => b64(enc.encode(JSON.stringify(o)));
    const data = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({
      aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://github.com',
    });
    const key = await crypto.subtle.importKey('jwk', v.jwk, EC_SIGN, false, ['sign']);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { TTL: '86400', Urgency: 'high', Authorization: `vapid t=${data}.${await sign(key, data)}, k=${v.k}` },
    });
    if (res.status === 404 || res.status === 410) await store.delete('push:' + to);
    else if (!res.ok) console.log('push failed', res.status);
  }

  // Encrypted profile pictures: the Worker holds ciphertext only and never sees a key
  async profile(ws, m) {
    const { id } = ws.deserializeAttachment(); // you can only write your own
    const store = this.state.storage;
    const reply = (ok, data) => this.send(ws, { t: 'adminResult', rid: m.rid, ok, data });
    if (m.t === 'profPut') {
      const { ver, hash, iv, ct } = m;
      if (!Number.isSafeInteger(ver) || ![hash, iv, ct].every((x) => typeof x === 'string') ||
          ct.length > 40000 || iv.length > 32 || hash.length > 64) return reply(false, 'bad profile');
      const old = await store.get('prof:' + id);
      if (old && old.ver >= ver) return reply(false, 'old version');
      await store.put('prof:' + id, { ver, hash, iv, ct }); // replaces the previous one
      return reply(true);
    }
    const out = [];
    for (const [peer, ver] of Object.entries(m.have || {}).slice(0, 10)) {
      if (!ID_RE.test(peer)) continue;
      const p = await store.get('prof:' + peer);
      if (p && p.ver > ver) out.push({ id: peer, ...p });
    }
    reply(true, out);
  }

  async admin(ws, m) {
    const att = ws.deserializeAttachment();
    const reply = (ok, data) => this.send(ws, { t: 'adminResult', rid: m.rid, ok, data });
    const store = this.state.storage;

    if (m.t === 'adminLogin') {
      if (!this.isAdminId(att.id)) return reply(false, 'not an admin device');
      const key = 'fail:' + att.id; // 5 wrong tries locks this device for 15 minutes
      let f = (await store.get(key)) || { n: 0, at: 0 };
      if (Date.now() - f.at > 15 * 60000) f = { n: 0, at: 0 };
      if (f.n >= 5) return reply(false, 'locked');
      const secret = this.env.ADMIN_TOKEN || '';
      if (secret.length < 32 || !(await sameSecret(String(m.token), secret))) {
        await store.put(key, { n: f.n + 1, at: Date.now() });
        return reply(false, 'denied');
      }
      await store.delete(key);
      ws.serializeAttachment({ ...att, admin: true });
      return reply(true);
    }
    if (!att.admin) return reply(false, 'not admin');

    if (m.t === 'adminList') {
      const certs = await store.list({ prefix: 'cert:' });
      return reply(true, [...certs].map(([k, cert]) => {
        const c = JSON.parse(cert.body);
        return { id: c.id, serial: c.serial, exp: c.exp, online: !!this.find(c.id) };
      }));
    }
    if (m.t === 'adminPending') {
      const all = await store.list({ prefix: 'pending:' });
      return reply(true, [...all.values()].filter((p) => Date.now() - p.at <= PENDING_TTL));
    }
    if (m.t === 'adminApprove') {
      const pending = await store.get('pending:' + m.id);
      const cert = m.cert;
      const c = await readCertificate(JSON.parse(this.env.CA_PUB), cert, m.id);
      // the certificate must be CA-signed and match the keys that were requested
      if (!pending || !c || c.sign.x !== pending.req.sign.x || c.dh.x !== pending.req.dh.x)
        return reply(false, 'bad approval');
      await store.put('approved:' + m.id, cert);
      await store.delete('pending:' + m.id);
      for (const w of this.state.getWebSockets(m.id))
        if (!w.deserializeAttachment().ready) this.send(w, { t: 'approved', cert });
      return reply(true);
    }
    if (m.t === 'adminReject') {
      await store.delete('pending:' + m.id);
      for (const w of this.state.getWebSockets(m.id))
        if (!w.deserializeAttachment().ready) w.close(4003, 'rejected');
      return reply(true);
    }
    if (m.t === 'adminRevoke') {
      const cert = await store.get('cert:' + m.id) || await store.get('approved:' + m.id);
      if (!cert) return reply(false, 'unknown device');
      const { serial } = JSON.parse(cert.body);
      await store.put('revoked:' + serial, m.id);
      await store.delete('cert:' + m.id);
      await store.delete('approved:' + m.id);
      await store.delete('push:' + m.id);
      await store.delete('prof:' + m.id);
      for (const w of this.state.getWebSockets(m.id)) w.close(4001, 'revoked');
      this.broadcast({ t: 'presence', id: m.id, online: false });
      return reply(true, serial);
    }
    if (m.t === 'adminUnrevoke') return reply(await store.delete('revoked:' + m.serial));
    reply(false, 'unknown command');
  }

  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const { id } = ws.deserializeAttachment();
    const other = this.find(id);
    if (!other || other === ws) this.broadcast({ t: 'presence', id, online: false }, ws);
  }
}

/* ───────────── Client (browser): encryption + offline outbox ───────────── */

async function openStore(name) {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const run = (mode, fn) => new Promise((res, rej) => {
    const tx = db.transaction('kv', mode);
    const q = fn(tx.objectStore('kv'));
    tx.oncomplete = () => res(q.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
  return {
    get: (k) => run('readonly', (s) => s.get(k)),
    set: (k, v) => run('readwrite', (s) => s.put(v, k)),
    del: (k) => run('readwrite', (s) => s.delete(k)),
    keys: (p) => run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(p, p + '\uffff'))),
  };
}

const seal = async (key, text, aad) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(text));
  return { iv: b64(iv), ct: b64(ct) };
};
const unseal = async (key, box, aad) => dec.decode(await crypto.subtle.decrypt(
  { name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(aad) }, key, unb64(box.ct)));

export class RelayClient {
  constructor({ url, id, caPublicKey, onMessage, onPresence = () => {}, ackTimeout = 5000 }) {
    Object.assign(this, { url, id, caPublicKey, onMessage, onPresence, ackTimeout });
    this.online = new Set();
    this.waiting = new Map();   // mid -> resolve(delivered)
    this.keyWaits = new Map();  // peer -> resolve(pub)
    this.adminWaits = new Map();
    this.chains = new Map();    // peer -> promise (keeps order)
    this.inbox = Promise.resolve();
    this.count = 0;
  }

  async loadKeys() {
    this.store ??= await openStore('relay-' + this.id);
    this.keys = await this.store.get('keys');
    if (!this.keys) { // private keys are non-extractable and never leave the device
      this.keys = {
        sign: await crypto.subtle.generateKey(EC_SIGN, false, ['sign', 'verify']),
        dh: await crypto.subtle.generateKey(EC_DH, false, ['deriveKey']),
      };
      await this.store.set('keys', this.keys);
    }
  }

  async enrollRequest() {
    await this.loadKeys();
    const out = (k) => crypto.subtle.exportKey('jwk', k.publicKey);
    return { id: this.id, sign: await out(this.keys.sign), dh: await out(this.keys.dh) };
  }

  async install(cert) {
    await this.loadKeys();
    if (!(await readCertificate(this.caPublicKey, cert, this.id)))
      throw new Error('Invalid certificate');
    await this.store.set('cert', cert);
  }

  // New device: ask to join, wait for approval, then connect
  async requestAccess(onCode = console.log) {
    const req = await this.enrollRequest();
    onCode(await fingerprint(req));
    const cert = await new Promise((res, rej) => {
      const open = () => {
        const ws = new WebSocket(`${this.url}?id=${this.id}`);
        let done = false;
        const ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000);
        ws.onmessage = (e) => {
          if (e.data === 'pong') return;
          const m = JSON.parse(e.data);
          if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'enroll', req }));
          else if (m.t === 'approved') { done = true; ws.close(1000); res(m.cert); }
        };
        ws.onclose = (e) => {
          clearInterval(ping);
          if (done) return;
          if (e.code === 4001 || e.code === 4003) rej(new Error(e.reason));
          else setTimeout(open, 5000);
        };
      };
      open();
    });
    await this.install(cert);
    await this.start();
  }

  async start() {
    this.stopped = false;
    await this.loadKeys();
    this.cert = await this.store.get('cert');
    if (!this.cert) throw new Error('Device not enrolled');
    this.localKey = await this.store.get('local');
    if (!this.localKey) {
      this.localKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await this.store.set('local', this.localKey);
    }
    this.connect();
    this.retry = setInterval(() => this.flushAll(), 15000);
    this.ping = setInterval(() => this.ws?.readyState === 1 && this.ws.send('ping'), 25000);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.retry);
    clearInterval(this.ping);
    this.ws?.close(1000);
  }

  connect() {
    const ws = (this.ws = new WebSocket(`${this.url}?id=${this.id}`));
    ws.onmessage = (e) => e.data !== 'pong' && this.handle(JSON.parse(e.data));
    ws.onclose = (e) => {
      this.online.clear();
      for (const done of this.waiting.values()) done(false);
      if (!this.stopped && e.code !== 4000 && e.code !== 4001) setTimeout(() => this.connect(), 3000);
    };
  }

  emit(obj) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  handle(m) {
    if (m.t === 'challenge') {
      sign(this.keys.sign.privateKey, `${m.nonce}|${this.id}`)
        .then((sig) => this.emit({ t: 'hello', cert: this.cert, sig }));
    } else if (m.t === 'welcome') {
      this.online = new Set(m.online);
      this.flushAll();
    } else if (m.t === 'presence') {
      this.online[m.online ? 'add' : 'delete'](m.id);
      this.onPresence(m.id, m.online);
      if (m.online) this.flush(m.id);
    } else if (m.t === 'adminResult') {
      this.adminWaits.get(m.rid)?.(m);
    } else if (m.t === 'key') {
      this.keyWaits.get(m.to)?.(m.cert);
    } else if (m.t === 'ack') {
      this.waiting.get(m.mid)?.(true);
    } else if (m.t === 'offline') {
      this.online.delete(m.to);
      this.waiting.get(m.mid)?.(false);
    } else if (m.t === 'msg') {
      this.inbox = this.inbox.then(() => this.receive(m)).catch(console.error);
    }
  }

  adminCall(t, extra = {}, timeout = this.ackTimeout) {
    return new Promise((res, rej) => {
      const rid = crypto.randomUUID();
      const timer = setTimeout(() => { this.adminWaits.delete(rid); rej(new Error('timeout')); }, timeout);
      this.adminWaits.set(rid, (m) => {
        clearTimeout(timer);
        this.adminWaits.delete(rid);
        m.ok ? res(m.data) : rej(new Error(m.data || 'failed'));
      });
      this.emit({ t, rid, ...extra });
    });
  }

  gifs(query = '', page = 1) { return this.adminCall('gifs', { q: query, page }, 12000); }
  adminLogin(token) { return this.adminCall('adminLogin', { token }); }
  listDevices() { return this.adminCall('adminList'); }
  async listRequests() {
    const list = await this.adminCall('adminPending');
    return Promise.all(list.map(async (p) => ({ ...p, code: await fingerprint(p.req) })));
  }
  async approve(request, caPrivateJwk) {
    const cert = await issueCertificate(caPrivateJwk, request.req);
    return this.adminCall('adminApprove', { id: request.req.id, cert });
  }
  reject(id) { return this.adminCall('adminReject', { id }); }
  revoke(id) { return this.adminCall('adminRevoke', { id }); }
  unrevoke(serial) { return this.adminCall('adminUnrevoke', { serial }); }

  // Keys are accepted only from a certificate signed by our CA
  async sharedKey(peer, cert) {
    const c = cert && (await readCertificate(this.caPublicKey, cert, peer));
    if (!c) return null;
    const theirs = await crypto.subtle.importKey('jwk', c.dh, EC_DH, false, []);
    return crypto.subtle.deriveKey(
      { name: 'ECDH', public: theirs }, this.keys.dh.privateKey,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  fetchKey(peer) {
    return new Promise((res) => {
      const finish = (cert) => { clearTimeout(timer); this.keyWaits.delete(peer); res(cert); };
      const timer = setTimeout(() => finish(null), this.ackTimeout);
      this.keyWaits.set(peer, finish);
      this.emit({ t: 'key', to: peer });
    });
  }

  // Always save first, then deliver. Nothing is lost if the tab closes.
  async send(to, text) {
    if (!ID_RE.test(to)) throw new Error('Bad recipient id');
    if (enc.encode(text).length > 32 * 1024) throw new Error('Message too large');
    const mid = crypto.randomUUID();
    const seq = String(Date.now()).padStart(15, '0') + String(this.count++).padStart(6, '0');
    await this.store.set(`out:${to}:${seq}`, { mid, ...(await seal(this.localKey, text, mid)) });
    this.flush(to);
    return mid;
  }

  flush(peer) {
    const next = (this.chains.get(peer) || Promise.resolve())
      .then(() => this.drain(peer)).catch(console.error);
    this.chains.set(peer, next);
    return next;
  }

  async flushAll() {
    const keys = await this.store.keys('out:');
    for (const peer of new Set(keys.map((k) => k.split(':')[1])))
      if (this.online.has(peer)) this.flush(peer);
  }

  // Check the head of the queue, resend it, delete only after the recipient's ack
  async drain(peer) {
    while (this.ws?.readyState === 1) {
      const [head] = await this.store.keys(`out:${peer}:`);
      if (!head) return;
      const item = await this.store.get(head);
      const key = await this.sharedKey(peer, await this.fetchKey(peer));
      if (!key) return; // no valid certificate for this peer yet
      const text = await unseal(this.localKey, item, item.mid);
      const box = await seal(key, text, `${this.id}|${peer}|${item.mid}`);
      const delivered = await new Promise((res) => {
        const finish = (ok) => { clearTimeout(timer); this.waiting.delete(item.mid); res(ok); };
        const timer = setTimeout(() => finish(false), this.ackTimeout);
        this.waiting.set(item.mid, finish);
        this.emit({ t: 'msg', to: peer, mid: item.mid, ...box });
      });
      if (!delivered) return; // stays queued
      await this.store.del(head);
    }
  }

  async receive(m) {
    const seen = `seen:${m.from}:${m.mid}`;
    if (!(await this.store.get(seen))) {
      const key = await this.sharedKey(m.from, m.cert);
      if (!key) return; // invalid sender certificate
      const text = await unseal(key, m, `${m.from}|${this.id}|${m.mid}`);
      await this.onMessage({ from: m.from, text, mid: m.mid });
      await this.store.set(seen, 1);
    }
    this.emit({ t: 'ack', to: m.from, mid: m.mid });
  }
}
