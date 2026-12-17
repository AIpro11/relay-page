/**
 * PUBLIC: browser client for the private relay (index.html imports this file).
 * Holds the end-to-end encryption, the offline outbox and the certificate tools.
 * The server code is a separate, private file: relay-worker.js.
 *
 * Joining: a new device calls `await device.requestAccess()` and shows the code.
 *         An admin runs `await admin.listRequests()`, checks the code with that person,
 *         then `await admin.approve(request, caPrivateKey)` (or `admin.reject(id)`).
 *         The CA private key stays on the admin's device. The first admin device
 *         is still enrolled by hand, as below.
 *
 * Device certificates (run once on the admin machine, never on the server):
 *   const ca = await createCA();              // keep ca.privateKey offline
 *   const req  = await device.enrollRequest();               // on the device
 *   const cert = await issueCertificate(ca.privateKey, req); // admin, after checking the device
 *   await device.install(cert); await device.start();        // on the device
 */

const enc = new TextEncoder();
const dec = new TextDecoder();
const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;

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

// Short code the new person reads to the admin, so nobody else's request gets approved
export async function fingerprint(req) {
  const text = [req.sign.x, req.sign.y, req.dh.x, req.dh.y].join('|');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return [...h.slice(0, 6)].map((v) => v.toString(16).padStart(2, '0')).join('');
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
  constructor({ url, id, caPublicKey, onMessage, onPresence = () => {}, onUnsend = () => {}, ackTimeout = 5000 }) {
    Object.assign(this, { url, id, caPublicKey, onMessage, onPresence, onUnsend, ackTimeout });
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
      this.onCall?.({ t: 'offline' });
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
      this.onCall?.(m);
    } else if (m.t.startsWith('call-')) {
      this.onCall?.(m); // voice channel, handled by voice.js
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
    } else if (m.t === 'unsent') {
      // same queue as messages, so an unsend is never handled before the message it targets
      this.inbox = this.inbox.then(async () => {
        await this.onUnsend({ from: m.from, mid: m.mid });
        this.emit({ t: 'unsentAck', mid: m.mid });
      }).catch(console.error);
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
  unsend(to, mid) { return this.adminCall('unsend', { to, mid }); } // rejects with 'unknown', 'expired', 'denied'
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
