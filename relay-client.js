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


/* ───────────── Forward secrecy ─────────────
   Every message is sealed with a fresh key from three Diffie-Hellman results:
     ephemeral(sender) x prekey(receiver), static(sender) x prekey(receiver), ephemeral(sender) x static(receiver)
   The sender throws its ephemeral key away at once. Each receiver makes a new signed prekey every 30 minutes and deletes
   its private half an hour after replacing it. After that, even someone who later steals both devices' long-term keys
   and holds a recording of the traffic cannot read the message. */
const PRE_ROTATE = 30 * 60000, PRE_KEEP = 30 * 60000;
const PRE_MAX_AGE = PRE_ROTATE + PRE_KEEP - 5 * 60000; // sender refuses a prekey the receiver may already have deleted
const pubJwk = (j) => ({ kty: 'EC', crv: 'P-256', x: j.x, y: j.y });

// ECDH result as bytes. The long-term key only allows deriveKey, so its result goes through an extractable AES key.
async function dhBytes(priv, pubKey) {
  if (priv.usages.includes('deriveBits'))
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pubKey }, priv, 256));
  const k = await crypto.subtle.deriveKey({ name: 'ECDH', public: pubKey }, priv, { name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  return new Uint8Array(await crypto.subtle.exportKey('raw', k));
}
async function fsKey(dhs, info) {
  const ikm = new Uint8Array(dhs.reduce((n, d) => n + d.length, 0));
  let at = 0; for (const d of dhs) { ikm.set(d, at); at += d.length; }
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('spaghetti-fs-v1|' + info) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const preText = (p) => `${p.id}|${p.at}|${p.jwk.x}|${p.jwk.y}`;

const MEDIA_PREFIX = '\u0001media:';
const LIVE_PREFIX = '\u0001live:'; // was never defined: every incoming message crashed in receive() and live transfers could not start
const MEDIA_LIMIT = 20 * 1024 * 1024;
const MEDIA_CHUNK = 256 * 1024;
const LIVE_LIMIT = 64 * 1024 * 1024; // live relay: nothing is stored on the server, but both phones hold the whole file in memory
const toB64Url = (buf) => b64(buf);
const fromB64Url = (s) => unb64(s);
const mediaKind = (file) => {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  const ext = file.name.toLowerCase().split('.').pop();
  if (['mp4','m4v','mov','webm','mkv','3gp','avi'].includes(ext)) return 'video'; // some phones give no MIME type
  if (['png','jpg','jpeg','gif','webp','avif','bmp','svg'].includes(ext)) return 'image';
  if (['mp3','wav','ogg','m4a','aac','flac','opus'].includes(ext)) return 'audio';
  if (['pdf','txt','md','doc','docx','xls','xlsx','ppt','pptx','csv','rtf','odt','ods'].includes(ext)) return 'document';
  return null;
};
const mediaIv = (base, index) => {
  const iv = new Uint8Array(base);
  const v = new DataView(iv.buffer);
  v.setUint32(8, v.getUint32(8) ^ index);
  return iv;
};
const digestB64 = async (buf) => b64(await crypto.subtle.digest('SHA-256', buf));

export class RelayClient {
  constructor({ url, id, caPublicKey, onMessage, onPresence = () => {}, onUnsend = () => {}, onLiveOffer = () => {}, onLiveComplete = () => {}, onLiveProgress = () => {}, onLiveFrame = () => {}, ackTimeout = 5000, requireFS = false }) {
    Object.assign(this, { url, id, caPublicKey, onMessage, onPresence, onUnsend, onLiveOffer, onLiveComplete, onLiveProgress, onLiveFrame, ackTimeout, requireFS });
    this.liveMeta = new Map(); this.livePending = new Map(); this.liveReceiving = new Map(); this.liveBlobs = new Map();
    this.liveAckWaits = new Map(); this.liveAcceptWaits = new Map(); this.liveAcceptResults = new Map(); this.acked = new Set();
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
  async requestAccess(onCode = console.log, onInfo = () => {}) {
    const req = await this.enrollRequest();
    onCode(await fingerprint(req));
    const cert = await new Promise((res, rej) => {
      const open = () => {
        const ws = new WebSocket(`${this.url}?id=${this.id}`);
        let done = false, opened = false;
        ws.onopen = () => { opened = true; onInfo('Connected to the server'); };
        const ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000);
        ws.onmessage = (e) => {
          if (e.data === 'pong') return;
          const m = JSON.parse(e.data);
          if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'enroll', req }));
          else if (m.t === 'pending') onInfo('The server has your request. Now the admin has to approve it.');
          else if (m.t === 'approved') { done = true; ws.close(1000); res(m.cert); }
        };
        ws.onclose = (e) => {
          clearInterval(ping);
          if (done) return;
          if (e.code === 4001 || e.code === 4003) rej(new Error(e.reason));
          else {
            // 1013 means the server asked him to wait, so hammering it only makes the limit worse
            onInfo(opened ? `Server closed the connection (${e.code} ${e.reason || 'no reason'}). Trying again soon.`
              : 'Could not reach the server (network blocked, or too many tries). Trying again soon.');
            setTimeout(open, e.code === 1013 ? 60000 : 5000);
          }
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
    await this.prekeys().catch(console.error);
    this.connect();
    this.retry = setInterval(() => { this.flushAll(); this.prekeys().catch(console.error); }, 15000);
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
    ws.binaryType = 'arraybuffer'; // default is Blob, which receiveLiveFrame ignores, so file chunks were dropped
    ws.onmessage = (e) => { if (e.data === 'pong') return; if (typeof e.data !== 'string') return this.receiveLiveFrame(e.data).catch((err) => console.error('Bad live frame', err)); try { this.handle(JSON.parse(e.data)); } catch (err) { console.error('Bad relay frame', err); } };
    ws.onclose = (e) => {
      if (this.ws !== ws) return; // a replaced socket must not wipe the new connection's state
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
      this.prekeys(true).catch(console.error);
      this.flushAll();
      for (const peer of this.online) this.flushLive(peer);
      this.onCall?.(m);
    } else if (m.t.startsWith('call-')) {
      this.onCall?.(m); // voice channel, handled by voice.js
    } else if (m.t === 'presence') {
      this.online[m.online ? 'add' : 'delete'](m.id);
      this.onPresence(m.id, m.online);
      if (m.online) { this.flush(m.id); this.flushLive(m.id); }
    } else if (m.t === 'adminResult') {
      this.adminWaits.get(m.rid)?.(m);
    } else if (m.t === 'key') {
      this.keyWaits.get(m.to)?.(m);
    } else if (m.t === 'ack') {
      this.acked.add(m.mid);
      this.waiting.get(m.mid)?.(true);
      this.liveAckWaits.get('msg:' + m.mid)?.();
    } else if (m.t === 'liveOffer') {
      this.onLiveOffer(m);
    } else if (m.t === 'liveAccept') {
      const waiter = this.liveAcceptWaits.get(m.sid);
      if (waiter) waiter(m); else this.liveAcceptResults.set(m.sid, m);
    } else if (m.t === 'liveAck') {
      this.liveAckWaits.get(m.sid)?.(m.upto);
    } else if (m.t === 'liveReject') {
      const waiter = this.liveAcceptWaits.get(m.sid);
      if (waiter) waiter(null); else this.liveAcceptResults.set(m.sid, null);
    } else if (m.t === 'liveBroken') {
      const pending = [...this.livePending.values()].find((x) => x.sid === m.sid);
      if (pending) { pending.running = false; pending.sid = null; }
    } else if (m.t === 'liveEnd') {
      this.finishLiveReceive(m).catch((e) => console.error('Live video receive failed', e));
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


  waitForAck(mid, timeout = 60000) {
    if (this.acked.has(mid)) { this.acked.delete(mid); return Promise.resolve(true); }
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.liveAckWaits.delete('msg:' + mid); resolve(false); }, timeout);
      this.liveAckWaits.set('msg:' + mid, () => { clearTimeout(timer); this.liveAckWaits.delete('msg:' + mid); resolve(true); });
    });
  }

  flushLive(peer) {
    for (const pending of this.livePending.values()) {
      if (pending.to === peer && !pending.running) {
        pending.running = true;
        this.runLiveVideo(pending).catch((e) => {
          pending.running = false;
          pending.error = e.message;
          console.error('Live video transfer paused', e);
        });
      }
    }
  }

  // Any file (video, photo, audio, document, zip...) goes through the live relay: encrypted here, forwarded, never stored
  async sendLiveVideo(to, file, onProgress = () => {}) {
    if (!ID_RE.test(to) || to === this.id) throw new Error('Bad recipient');
    if (!(file instanceof Blob) || !file.size) throw new Error('Choose a non-empty file');
    if (file.size > LIVE_LIMIT) throw new Error(`Maximum file size is ${LIVE_LIMIT / 1048576} MB`);
    if (this.ws?.readyState !== 1) throw new Error('Connect first');
    const chunks = Math.ceil(file.size / MEDIA_CHUNK);
    const rawKey = crypto.getRandomValues(new Uint8Array(32));
    const baseIv = crypto.getRandomValues(new Uint8Array(12));
    const meta = {
      live: true, key: toB64Url(rawKey), iv: toB64Url(baseIv), name: file.name || 'file',
      type: file.type || 'application/octet-stream', kind: mediaKind(file) || 'file', size: file.size,
      sha256: await digestB64(await file.arrayBuffer()), chunks,
    };
    const mid = crypto.randomUUID();
    const pending = { to, file, meta, mid, announced: false, running: false, sid: null, onProgress };
    this.livePending.set(mid, pending);
    if (this.online.has(to)) {
      pending.running = true;
      this.runLiveVideo(pending).catch((e) => { pending.running = false; pending.error = e.message; console.error('Live video transfer paused', e); });
    }
    return { ...meta, mid, queued: !this.online.has(to) };
  }

  async runLiveVideo(pending) {
    const { to, file, meta, mid, onProgress } = pending;
    if (!this.online.has(to) || this.ws?.readyState !== 1) { pending.running = false; return; }
    if (!pending.announced) {
      await this.send(to, LIVE_PREFIX + JSON.stringify(meta), mid);
      pending.announced = true;
    }
    const delivered = await this.waitForAck(mid);
    if (!delivered) { pending.running = false; return; }
    const offered = await this.adminCall('liveOffer', {
      to, mid, size: file.size, chunks: meta.chunks, resume: !!pending.sid,
    }, 15000);
    const sid = offered.sid;
    pending.sid = sid;
    const earlyAccept = this.liveAcceptResults.get(sid);
    this.liveAcceptResults.delete(sid);
    const accepted = earlyAccept !== undefined ? earlyAccept : await new Promise((resolve) => {
      const timer = setTimeout(() => { this.liveAcceptWaits.delete(sid); resolve(null); }, 90000); // the other person has to tap Accept
      this.liveAcceptWaits.set(sid, (m) => { clearTimeout(timer); this.liveAcceptWaits.delete(sid); resolve(m); });
    });
    if (!accepted) throw new Error('Recipient did not accept the file');
    const key = await crypto.subtle.importKey('raw', fromB64Url(meta.key), { name: 'AES-GCM' }, false, ['encrypt']);
    const baseIv = fromB64Url(meta.iv);
    for (let i = accepted.next || 0; i < meta.chunks; i++) {
      const plain = await file.slice(i * MEDIA_CHUNK, Math.min(file.size, (i + 1) * MEDIA_CHUNK)).arrayBuffer();
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: mediaIv(baseIv, i) }, key, plain);
      const frame = new Uint8Array(9 + ct.byteLength);
      const view = new DataView(frame.buffer);
      view.setUint8(0, 1); view.setUint32(1, sid); view.setUint32(5, i);
      frame.set(new Uint8Array(ct), 9);
      if (this.ws?.readyState !== 1) throw new Error('Connection lost during transfer');
      const ackPromise = new Promise((resolve) => {
        const timer = setTimeout(() => { this.liveAckWaits.delete(sid); resolve(null); }, 30000);
        this.liveAckWaits.set(sid, (n) => { clearTimeout(timer); this.liveAckWaits.delete(sid); resolve(n); });
      });
      this.ws.send(frame.buffer);
      const upto = await ackPromise;
      if (upto !== i + 1) throw new Error('Transfer paused; reconnect and retry');
      onProgress({ direction: 'live-upload', done: i + 1, total: meta.chunks, percent: Math.round((i + 1) / meta.chunks * 100) });
    }
    this.emit({ t: 'liveEnd', sid, ok: true });
    this.livePending.delete(mid);
    pending.running = false;
  }

  async acceptLiveVideo(offer) {
    const meta = this.liveMeta.get(offer.mid);
    if (!meta || meta.from !== offer.from || !meta.live) throw new Error('File details are missing or invalid');
    const key = await crypto.subtle.importKey('raw', fromB64Url(meta.key), { name: 'AES-GCM' }, false, ['decrypt']);
    this.liveReceiving.set(offer.sid, { meta, key, baseIv: fromB64Url(meta.iv), parts: [], next: 0 });
    this.emit({ t: 'liveAccept', sid: offer.sid, next: 0 });
  }

  rejectLiveVideo(sid) { this.emit({ t: 'liveReject', sid }); }

  async receiveLiveFrame(buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength <= 9) return;
    const view = new DataView(buf);
    if (view.getUint8(0) !== 1) return;
    const sid = view.getUint32(1), index = view.getUint32(5);
    const r = this.liveReceiving.get(sid);
    if (!r || index !== r.next || index >= r.meta.chunks) return;
    const ct = buf.slice(9);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: mediaIv(r.baseIv, index) }, r.key, ct);
    r.parts[index] = plain; r.next++;
    this.onLiveProgress({ direction: 'live-download', done: r.next, total: r.meta.chunks, percent: Math.round(r.next / r.meta.chunks * 100) });
    this.emit({ t: 'liveAck', sid, upto: r.next });
  }

  async finishLiveReceive(m) {
    const r = this.liveReceiving.get(m.sid);
    if (!r) return;
    this.liveReceiving.delete(m.sid);
    if (!m.ok || r.next !== r.meta.chunks) throw new Error('Transfer was incomplete');
    const blob = new Blob(r.parts, { type: r.meta.type || 'application/octet-stream' });
    if (blob.size !== r.meta.size || await digestB64(await blob.arrayBuffer()) !== r.meta.sha256)
      throw new Error('Integrity check failed');
    this.liveBlobs.set(r.meta.mid, blob);
    this.onLiveComplete(r.meta);
  }

  takeLiveVideo(mid) {
    const blob = this.liveBlobs.get(mid);
    if (blob) this.liveBlobs.delete(mid);
    return blob || null;
  }

  mediaUrl() {
    return this.url.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
  }

  async sendMedia(to, file, onProgress = () => {}) {
    if (!ID_RE.test(to) || to === this.id) throw new Error('Bad recipient');
    if (!(file instanceof Blob) || !file.size) throw new Error('Choose a non-empty file');
    if (file.size > MEDIA_LIMIT) throw new Error('Files must be 20 MB or smaller');
    const kind = mediaKind(file);
    if (!kind) throw new Error('Unsupported file type');
    if (kind === 'video') throw new Error('Video uses the live relay, not the stored-media endpoint');
    if (this.ws?.readyState !== 1) throw new Error('Connect first');

    const chunks = Math.ceil(file.size / MEDIA_CHUNK);
    const cipherSize = file.size + chunks * 16;
    const fingerprint = `${to}:${file.name}:${file.size}:${file.lastModified || 0}`;
    let pending = await this.store.get('media-upload:' + fingerprint);
    let offered;
    if (pending) {
      try {
        offered = await this.adminCall('mediaResume', { tid: pending.tid });
        pending.token = offered.token;
      } catch {
        pending = null;
      }
    }
    if (!pending) {
      offered = await this.adminCall('mediaOffer', { to, kind, size: cipherSize, chunks });
      const rawKey = crypto.getRandomValues(new Uint8Array(32));
      const baseIv = crypto.getRandomValues(new Uint8Array(12));
      pending = {
        tid: offered.tid, key: toB64Url(rawKey), iv: toB64Url(baseIv),
        name: file.name, type: file.type || 'application/octet-stream',
        size: file.size, sha256: await digestB64(await file.arrayBuffer()),
        kind, chunks, fingerprint,
      };
      await this.store.set('media-upload:' + fingerprint, pending);
      pending.token = offered.token;
    }
    const key = await crypto.subtle.importKey('raw', fromB64Url(pending.key), { name: 'AES-GCM' }, false, ['encrypt']);
    const baseIv = fromB64Url(pending.iv);
    const have = new Set((offered?.have || []).map((x) => x.i));
    for (let i = 0; i < chunks; i++) {
      if (have.has(i)) {
        onProgress({ direction: 'upload', done: i + 1, total: chunks, percent: Math.round((i + 1) / chunks * 100), resumed: true });
        continue;
      }
      const plain = await file.slice(i * MEDIA_CHUNK, Math.min(file.size, (i + 1) * MEDIA_CHUNK)).arrayBuffer();
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: mediaIv(baseIv, i) }, key, plain);
      const sum = await digestB64(ct);
      const response = await fetch(`${this.mediaUrl()}/media/${pending.tid}/${i}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${pending.token}`, 'Content-Type': 'application/octet-stream', 'X-Sha256': sum },
        body: ct,
      });
      if (!response.ok) throw new Error(`Upload chunk ${i + 1} failed (${response.status})`);
      onProgress({ direction: 'upload', done: i + 1, total: chunks, percent: Math.round((i + 1) / chunks * 100) });
    }
    await this.adminCall('mediaDone', { tid: pending.tid });
    const meta = { ...pending };
    delete meta.fingerprint;
    delete meta.token;
    const mid = await this.send(to, MEDIA_PREFIX + JSON.stringify(meta));
    await this.store.del('media-upload:' + fingerprint);
    return { ...meta, mid };
  }

  async downloadMedia(meta, onProgress = () => {}) {
    if (!meta || typeof meta.tid !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(meta.tid))
      throw new Error('Invalid attachment');
    if (!Number.isSafeInteger(meta.size) || meta.size < 1 || meta.size > MEDIA_LIMIT ||
        !Number.isSafeInteger(meta.chunks) || meta.chunks < 1 || meta.chunks > 80)
      throw new Error('Attachment size or chunk count is invalid');
    const info = await this.adminCall('mediaGet', { tid: meta.tid });
    const key = await crypto.subtle.importKey('raw', fromB64Url(meta.key), { name: 'AES-GCM' }, false, ['decrypt']);
    const baseIv = fromB64Url(meta.iv);
    const parts = [];
    for (let i = 0; i < info.chunks; i++) {
      let ct = await this.store.get(`media-download:${meta.tid}:${i}`);
      if (!ct) {
        const response = await fetch(`${this.mediaUrl()}/media/${meta.tid}/${i}`, {
          headers: { Authorization: `Bearer ${info.token}` },
        });
        if (!response.ok) throw new Error(`Download chunk ${i + 1} failed (${response.status})`);
        ct = await response.arrayBuffer();
        await this.store.set(`media-download:${meta.tid}:${i}`, ct);
      }
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: mediaIv(baseIv, i) }, key, ct);
      parts.push(plain);
      onProgress({ direction: 'download', done: i + 1, total: info.chunks, percent: Math.round((i + 1) / info.chunks * 100) });
    }
    const blob = new Blob(parts, { type: meta.type || 'application/octet-stream' });
    if (blob.size !== meta.size) throw new Error('File size verification failed');
    if (await digestB64(await blob.arrayBuffer()) !== meta.sha256) throw new Error('File integrity check failed');
    await this.adminCall('mediaAck', { tid: meta.tid });
    for (let i = 0; i < info.chunks; i++) await this.store.del(`media-download:${meta.tid}:${i}`);
    return blob;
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
  listBlocked() { return this.adminCall('adminBlocked'); }
  unblock(ip) { return this.adminCall('adminUnblock', { ip }); }
  unblockAll() { return this.adminCall('adminUnblock', { all: true }); }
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

  // Our prekeys: make a new one when the newest is 30 minutes old, delete private halves an hour after they were made
  prekeys(publish = false) {
    return (this.preLock = (this.preLock || Promise.resolve()).then(async () => {
      const now = Date.now(), recs = [];
      for (const k of await this.store.keys('pre:')) {
        const r = await this.store.get(k);
        if (!r || now - r.at > PRE_ROTATE + PRE_KEEP) await this.store.del(k); else recs.push(r);
      }
      let cur = recs.sort((a, b) => b.at - a.at)[0], fresh = false;
      if (!cur || now - cur.at >= PRE_ROTATE) {
        const kp = await crypto.subtle.generateKey(EC_DH, false, ['deriveBits']);
        const jwk = pubJwk(await crypto.subtle.exportKey('jwk', kp.publicKey));
        cur = { id: toB64Url(crypto.getRandomValues(new Uint8Array(9))), at: now, jwk, priv: kp.privateKey };
        await this.store.set('pre:' + cur.id, cur);
        fresh = true;
      }
      if ((fresh || publish) && this.ws?.readyState === 1) {
        const pre = { id: cur.id, at: cur.at, jwk: cur.jwk };
        pre.sig = await sign(this.keys.sign.privateKey, preText(pre));
        this.emit({ t: 'prekey', pre });
      }
    }).catch(console.error));
  }

  // Returns the peer's prekey only if it is signed by their certified key and recent
  async checkPrekey(pre, cert) {
    try {
      if (!pre || typeof pre.id !== 'string' || !pre.jwk || Math.abs(Date.now() - pre.at) > PRE_MAX_AGE) return null;
      if (pre.at > Date.now() + 5 * 60000 || !(await verify(cert.sign, pre.sig, preText(pre)))) return null;
      return { id: pre.id, key: await crypto.subtle.importKey('jwk', pubJwk(pre.jwk), EC_DH, false, []) };
    } catch { return null; }
  }

  fetchKey(peer) {
    return new Promise((res) => {
      const finish = (reply) => { clearTimeout(timer); this.keyWaits.delete(peer); res(reply); };
      const timer = setTimeout(() => finish(null), this.ackTimeout);
      this.keyWaits.set(peer, finish);
      this.emit({ t: 'key', to: peer });
    });
  }

  // Used by voice.js: lock a short secret (the call key) for one friend with the same forward-secret method as messages.
  // Returns { iv, ct, epk, pid } (or { iv, ct } without a fresh prekey), or null if we cannot protect it yet.
  async fsSeal(peer, text, aad) {
    try {
      if (!ID_RE.test(peer)) return null;
      const reply = await this.fetchKey(peer);
      const cert = reply?.cert && (await readCertificate(this.caPublicKey, reply.cert, peer));
      if (!cert) return null;
      const pre = await this.checkPrekey(reply.pre, cert);
      if (pre) {
        const eph = await crypto.subtle.generateKey(EC_DH, false, ['deriveBits']);
        const epk = pubJwk(await crypto.subtle.exportKey('jwk', eph.publicKey));
        const theirs = await crypto.subtle.importKey('jwk', cert.dh, EC_DH, false, []);
        const key = await fsKey([
          await dhBytes(eph.privateKey, pre.key), await dhBytes(this.keys.dh.privateKey, pre.key), await dhBytes(eph.privateKey, theirs),
        ], `${this.id}|${peer}|${pre.id}|${epk.x}|${epk.y}`);
        return { ...(await seal(key, text, aad)), epk, pid: pre.id };
      }
      if (this.requireFS) return null;
      const key = await this.sharedKey(peer, reply.cert);
      return key ? await seal(key, text, aad) : null;
    } catch (e) { console.error('fsSeal failed', e); return null; }
  }

  // The other half: open a box made by fsSeal. Returns the text, or null if it is forged, old or not for us.
  async fsOpen(from, certBox, m, aad) {
    try {
      const cert = certBox && (await readCertificate(this.caPublicKey, certBox, from));
      if (!cert) return null;
      let key;
      if (m.epk && m.pid) {
        const rec = await this.store.get('pre:' + m.pid);
        if (!rec) return null; // that prekey is already deleted
        const epk = await crypto.subtle.importKey('jwk', pubJwk(m.epk), EC_DH, false, []);
        const theirs = await crypto.subtle.importKey('jwk', cert.dh, EC_DH, false, []);
        key = await fsKey([
          await dhBytes(rec.priv, epk), await dhBytes(rec.priv, theirs), await dhBytes(this.keys.dh.privateKey, epk),
        ], `${from}|${this.id}|${m.pid}|${m.epk.x}|${m.epk.y}`);
      } else {
        if (this.requireFS) return null;
        key = await this.sharedKey(from, certBox);
      }
      return key ? await unseal(key, m, aad) : null;
    } catch (e) { console.error('fsOpen failed', e); return null; }
  }

  // Always save first, then deliver. Nothing is lost if the tab closes.
  async send(to, text, messageId = crypto.randomUUID()) {
    if (!ID_RE.test(to)) throw new Error('Bad recipient id');
    if (enc.encode(text).length > 32 * 1024) throw new Error('Message too large');
    const mid = messageId;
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
      const reply = await this.fetchKey(peer);
      const cert = reply?.cert && (await readCertificate(this.caPublicKey, reply.cert, peer));
      if (!cert) return; // no valid certificate for this peer yet
      const text = await unseal(this.localKey, item, item.mid);
      const pre = await this.checkPrekey(reply.pre, cert);
      let box;
      if (pre) { // forward-secret: a new ephemeral key for every attempt, never stored
        const eph = await crypto.subtle.generateKey(EC_DH, false, ['deriveBits']);
        const epk = pubJwk(await crypto.subtle.exportKey('jwk', eph.publicKey));
        const theirs = await crypto.subtle.importKey('jwk', cert.dh, EC_DH, false, []);
        const key = await fsKey([
          await dhBytes(eph.privateKey, pre.key), await dhBytes(this.keys.dh.privateKey, pre.key), await dhBytes(eph.privateKey, theirs),
        ], `${this.id}|${peer}|${pre.id}|${epk.x}|${epk.y}`);
        box = { ...(await seal(key, text, `${this.id}|${peer}|${item.mid}`)), epk, pid: pre.id };
      } else {
        if (this.requireFS) return; // stays queued until the friend has a fresh prekey
        const key = await this.sharedKey(peer, reply.cert);
        if (!key) return;
        box = await seal(key, text, `${this.id}|${peer}|${item.mid}`);
      }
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
      let key;
      if (m.epk && m.pid) {
        const cert = m.cert && (await readCertificate(this.caPublicKey, m.cert, m.from));
        const rec = await this.store.get('pre:' + m.pid);
        if (!cert || !rec) return; // unknown or already deleted prekey: no ack, so the sender retries with a fresh one
        const epk = await crypto.subtle.importKey('jwk', pubJwk(m.epk), EC_DH, false, []);
        const theirs = await crypto.subtle.importKey('jwk', cert.dh, EC_DH, false, []);
        key = await fsKey([
          await dhBytes(rec.priv, epk), await dhBytes(rec.priv, theirs), await dhBytes(this.keys.dh.privateKey, epk),
        ], `${m.from}|${this.id}|${m.pid}|${m.epk.x}|${m.epk.y}`);
      } else {
        if (this.requireFS) return;
        key = await this.sharedKey(m.from, m.cert);
      }
      if (!key) return; // invalid sender certificate
      const text = await unseal(key, m, `${m.from}|${this.id}|${m.mid}`);
      if (text.startsWith(LIVE_PREFIX)) {
        try { this.liveMeta.set(m.mid, { ...JSON.parse(text.slice(LIVE_PREFIX.length)), from: m.from, mid: m.mid }); }
        catch { /* the UI will display an invalid attachment warning */ }
      }
      await this.onMessage({ from: m.from, text, mid: m.mid });
      await this.store.set(seen, 1);
    }
    this.emit({ t: 'ack', to: m.from, mid: m.mid });
  }
}
