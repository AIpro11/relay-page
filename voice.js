// Encrypted voice channel: mic → Opus → AES-GCM → your Worker → other members.
// Each person makes a fresh audio key per call and sends it to the others under the
// same pairwise ECDH key used for messages, so the server only ever sees ciphertext.

import { createInviteSheet } from './invite-sheet.js?v=1';

const FRAME = 2880; // 60 ms at 48 kHz
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

const WORKLET = `registerProcessor('mic', class extends AudioWorkletProcessor {
  buf = new Float32Array(${FRAME}); n = 0;
  process([input]) {
    for (const v of input[0] || []) {
      this.buf[this.n++] = v;
      if (this.n === ${FRAME}) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});`;

const CSS = `
#call{position:fixed;inset:0;z-index:12;display:flex;flex-direction:column;gap:12px;padding:calc(10px + env(safe-area-inset-top)) 12px calc(10px + env(safe-area-inset-bottom));color:#fff;background:linear-gradient(180deg,#0a0620,#140a36 55%,#0b0622)}
#callTop{display:flex;gap:14px;align-items:center}
#callTop #callMin{flex:none;width:52px;height:52px;padding:0;display:grid;place-items:center;border-radius:16px;color:#c9a2ff;background:#2a1a5a59;border:1.5px solid #6b44c2}
#callName{display:flex;align-items:center;gap:10px;font-size:22px;font-weight:500}
#callName svg{width:26px;height:26px;color:#b46dff;filter:drop-shadow(0 0 6px #b46dff99)}
#callTop svg,#callBar svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#callTop #callMin svg{width:26px;height:26px}
#call button{width:auto;margin:0}
#tiles{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:12px}
.tile{position:relative;display:grid;place-items:center;min-width:0;border-radius:14px;border:3px solid transparent;background:#1d1540}
#tiles[data-n="1"] .tile{flex:none;margin:auto;width:min(100%,70vh);aspect-ratio:1}
#tiles[data-n="2"] .tile{flex:1 1 0;min-height:150px}
#tiles[data-n="3"]{display:grid;grid-template-columns:1fr 1fr;align-content:start}
#tiles[data-n="3"] .tile{aspect-ratio:1}
.tile.talking{border-color:#23a55a}
.tile .av{width:88px;height:88px;font-size:34px}
.tile span{display:flex;align-items:center;gap:8px}
.tile .mutedmic{flex:none;width:20px;height:20px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
.tile span{position:absolute;bottom:8px;padding:6px 14px;border-radius:10px;background:#0009;color:#fff;font-weight:600;font-size:14px}
#callBar{display:flex;gap:12px;padding:14px;border-radius:30px;background:linear-gradient(160deg,#1c1040,#110a2e);border:1.5px solid #6b44c2}
#callBar button{position:relative;flex:1;min-width:0;height:76px;padding:0;display:grid;place-items:center;border-radius:20px;color:#c9a2ff;background:#2a1a5a59;border:1.5px solid #6b44c2}
#callBar button svg{width:32px;height:32px}
#callBar #micBtn{color:#fff;background:linear-gradient(160deg,#8b4ff0,#4f2aa8);border-color:#b48cff;box-shadow:0 0 18px #8b4ff055}
#callBar button.off{color:#ff7b93;background:#3d1424;border-color:#ff5a7a;box-shadow:none}
#callBar button.off::after{content:"";position:absolute;width:40px;height:3px;border-radius:2px;background:currentColor;transform:rotate(-45deg)}
#callBar #hang{color:#fff;background:linear-gradient(160deg,#ff3d7a,#c4194f);border-color:#ff8aae;box-shadow:0 0 22px #ff2d6f66}
#callPill{position:fixed;left:50%;transform:translateX(-50%);top:calc(60px + env(safe-area-inset-top));z-index:11;width:auto;background:#23a55a;color:#fff;font-size:14px;padding:8px 14px}
`;

// Small microphone with a slash, shown in front of the name of someone who is muted
const MUTED_MIC = '<svg class="mutedmic" viewBox="0 0 24 24" aria-label="Muted"><path d="M9 9v2a3 3 0 004.6 2.5M15 10.5V6a3 3 0 00-5.8-1.1M5.5 11a6.5 6.5 0 0010.6 5M18.5 11a6.500 6.500 0 01-.5 2.500M12 17.500V21M3.500 3.500l17 17"/></svg>';

export function createVoice({ name, avatar, blocked, log, members = () => [], invite = async () => {}, onActive = () => {} }) {
  let lastActive = false;
  let device, call = null, room = [], minimised = false, ringing = null; // ringing = who is calling you

  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
  const screen = html(`<div id="call" hidden>
    <div id="callTop"><button id="callMin" type="button" aria-label="Minimise call"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button><div id="callName"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg><span>Voice Channel</span></div></div>
    <div id="tiles"></div>
    <div id="callBar">
      <button id="micBtn" type="button" aria-label="Mute microphone"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></button>
      <button id="deafBtn" type="button" aria-label="Turn sound off"><svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="7" rx="2" fill="currentColor"/><rect x="17" y="14" width="4" height="7" rx="2" fill="currentColor"/></svg></button>
      <button id="addBtn" type="button" aria-label="Add member"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="4" fill="currentColor"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6z" fill="currentColor"/><path d="M19 8v6M16 11h6"/></svg></button>
      <button id="hang" type="button" aria-label="Leave call"><svg viewBox="0 0 24 24"><path transform="rotate(135 12 12)" fill="currentColor" d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A15 15 0 014 5a1 1 0 011-1z"/></svg></button>
    </div></div>`);
  const pill = html('<button id="callPill" type="button" hidden></button>');
  document.body.append(screen, pill);
  const q = (s) => screen.querySelector(s);
  // Only people who are online now, not blocked, and not already in the channel
  const sheet = createInviteSheet({
    members: () => members().filter((id) => !room.includes(id)),
    name, avatar, log,
    invite: async (id) => { device.emit({ t: 'call-invite', to: id }); await invite(id); }, // the server only lets invited people in, and only into this call
  });

  function draw() {
    if (!!call !== lastActive) { lastActive = !!call; try { onActive(lastActive); } catch {} } // tells the app when you enter or leave a call
    screen.hidden = !call || minimised;
    const others = room.filter((id) => id !== device?.id);
    pill.hidden = call ? !minimised : !others.length;
    if (!others.includes(ringing)) ringing = null;
    pill.textContent = call ? '🔊 Back to call'
      : ringing ? `📞 ${name(ringing)} is calling · Join`
      : `🔊 ${others.map(name).join(', ')} in voice · Join`;
    if (!call) return;
    q('#micBtn').classList.toggle('off', call.muted);
    q('#deafBtn').classList.toggle('off', call.deaf);
    const ids = [device.id, ...[...call.peers.keys()].filter((id) => !blocked(id))];
    q('#tiles').dataset.n = Math.min(ids.length, 3); // 3 means three or more
    q('#tiles').replaceChildren(...ids.map((id) => {
      const tile = html('<div class="tile"><div class="av"></div><span></span></div>');
      tile.dataset.id = id;
      avatar(tile.firstChild, id);
      const muted = id === device.id ? call.muted : call.peers.get(id).muted;
      const label = tile.lastChild;
      label.replaceChildren(...(muted ? [html(MUTED_MIC)] : []), id === device.id ? 'You' : name(id));
      return tile;
    }));
  }

  // Green border for half a second after sound is heard
  function talking(id, samples) {
    let sum = 0;
    for (const v of samples) sum += v * v;
    if (Math.sqrt(sum / samples.length) < 0.02) return;
    const tile = [...q('#tiles').children].find((t) => t.dataset.id === id);
    if (!tile) return;
    tile.classList.add('talking');
    clearTimeout(tile.timer);
    tile.timer = setTimeout(() => tile.classList.remove('talking'), 500);
  }

  // peer = the friend whose chat you pressed call in: the call is private to you and them.
  // Nobody else can join unless someone inside invites them; without an invite the server answers call-denied.
  async function join(peer) {
    if (call) {
      minimised = false;
      if (peer && !room.includes(peer)) device.emit({ t: 'call-invite', to: peer });
      return draw();
    }
    if (device?.ws?.readyState !== 1) throw new Error('Connect first');
    if (!window.AudioEncoder || !window.AudioDecoder) throw new Error('This browser is too old for voice. Update Chrome.');
    const ctx = new AudioContext({ sampleRate: 48000 }); // created inside the tap, or it stays silent
    const c = call = { ctx, peers: new Map(), muted: false, deaf: false, seq: 0, sending: Promise.resolve() };
    try {
      c.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      c.raw = crypto.getRandomValues(new Uint8Array(32));
      c.key = await aes(c.raw);
      c.out = ctx.createGain();
      c.out.connect(ctx.destination);

      c.encoder = new AudioEncoder({
        error: (e) => log('Voice: ' + e.message),
        output: (chunk) => {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const s = ++c.seq;
          c.sending = c.sending.then(async () => {
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const ct = new Uint8Array(await crypto.subtle.encrypt(
              { name: 'AES-GCM', iv, additionalData: enc.encode(`${device.id}|${s}`) }, c.key, data));
            const box = new Uint8Array(12 + ct.length);
            box.set(iv); box.set(ct, 12);
            if (call === c) device.emit({ t: 'call-audio', s, d: b64(box) });
          }).catch(console.error);
        },
      });
      c.encoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: 24000, opus: { frameDuration: 60000 } });

      let time = 0;
      const mic = new AudioWorkletNode(ctx, 'mic');
      mic.port.onmessage = ({ data }) => {
        time += 60000;
        if (call !== c || c.muted || !c.peers.size) return; // nothing is sent while muted or alone
        talking(device.id, data);
        const frame = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: FRAME, numberOfChannels: 1, timestamp: time, data });
        c.encoder.encode(frame);
        frame.close();
      };
      ctx.createMediaStreamSource(c.stream).connect(mic).connect(ctx.destination);
      await ctx.resume();
    } catch (e) { leave(); throw e; }
    if (call !== c) return;
    minimised = false;
    ringing = null;
    device.emit({ t: 'call-join', ...(peer ? { to: peer } : {}) });
    draw();
  }

  function leave(tellServer = true) {
    const c = call;
    if (!c) return;
    call = null;
    sheet.close();
    if (tellServer) device.emit({ t: 'call-leave' });
    c.stream?.getTracks().forEach((t) => t.stop());
    for (const id of [...c.peers.keys()]) drop(c, id);
    if (c.encoder?.state === 'configured') c.encoder.close();
    c.ctx.close();
    draw();
  }

  function drop(c, id) {
    const p = c.peers.get(id);
    if (p?.decoder.state === 'configured') p.decoder.close();
    c.peers.delete(id);
  }

  function addPeer(c, id) {
    drop(c, id);
    const p = { next: 0, last: 0, muted: false, queue: Promise.resolve() };
    p.decoder = new AudioDecoder({
      error: (e) => console.error(e),
      output: (audio) => {
        const samples = new Float32Array(audio.numberOfFrames);
        audio.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
        const buf = c.ctx.createBuffer(1, samples.length, audio.sampleRate);
        audio.close();
        buf.copyToChannel(samples, 0);
        const now = c.ctx.currentTime;
        if (p.next < now || p.next > now + 0.6) p.next = now + 0.12; // small buffer against network jitter
        const src = c.ctx.createBufferSource();
        src.buffer = buf; src.connect(c.out); src.start(p.next);
        p.next += buf.duration;
        talking(id, samples);
      },
    });
    p.decoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1 });
    c.peers.set(id, p);
    return p;
  }

  async function sendKey(c, { id, cert }) {
    if (blocked(id)) return; // without our key they cannot hear us
    const pair = await device.sharedKey(id, cert);
    if (!pair || call !== c) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`voice|${device.id}|${id}`) }, pair, c.raw);
    device.emit({ t: 'call-key', to: id, iv: b64(iv), ct: b64(ct) });
    if (c.muted) device.emit({ t: 'call-state', muted: true });
  }

  async function handle(m) {
    if (m.t === 'welcome') {
      room = m.call || [];
      if (call) { for (const id of [...call.peers.keys()]) drop(call, id); device.emit({ t: 'call-join' }); }
      return draw();
    }
    if (m.t === 'offline') { room = []; ringing = null; return draw(); }
    if (m.t === 'call-invited') { ringing = m.from; log(name(m.from) + ' is calling you'); return draw(); }
    if (m.t === 'call-denied') { leave(false); return log('This call is private: you need an invite to join'); }
    if (m.t === 'call-room') { room = m.ids; return draw(); }
    const c = call;
    if (!c) return;
    if (m.t === 'call-peers') for (const p of m.peers) await sendKey(c, p);
    else if (m.t === 'call-joined') { drop(c, m.id); await sendKey(c, m); draw(); }
    else if (m.t === 'call-left') { drop(c, m.id); draw(); }
    else if (m.t === 'call-full') { leave(false); log('The voice channel is full'); }
    else if (m.t === 'call-key') {
      if (blocked(m.from)) return;
      const pair = await device.sharedKey(m.from, m.cert);
      if (!pair) return;
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m.iv), additionalData: enc.encode(`voice|${m.from}|${device.id}`) }, pair, unb64(m.ct));
      const key = await aes(raw);
      if (call !== c) return;
      addPeer(c, m.from).key = key;
      draw();
    } else if (m.t === 'call-state') {
      const p = c.peers.get(m.from);
      if (p) { p.muted = m.muted; draw(); }
    } else if (m.t === 'call-audio') {
      const p = c.peers.get(m.from);
      if (!p || blocked(m.from)) return;
      p.queue = p.queue.then(async () => {
        if (m.s <= p.last) return; // replayed or out of order
        const box = unb64(m.d);
        const data = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: box.subarray(0, 12), additionalData: enc.encode(`${m.from}|${m.s}`) }, p.key, box.subarray(12));
        p.last = m.s;
        if (p.decoder.state === 'configured')
          p.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: m.s * 60000, data }));
      }).catch(console.error);
    }
  }

  q('#hang').onclick = () => leave();
  q('#addBtn').onclick = () => sheet.open();
  q('#callMin').onclick = () => { minimised = true; draw(); };
  q('#micBtn').onclick = () => {
    call.muted = !call.muted;
    call.stream?.getTracks().forEach((t) => t.enabled = !call.muted);
    device.emit({ t: 'call-state', muted: call.muted });
    draw();
  };
  q('#deafBtn').onclick = () => { call.deaf = !call.deaf; call.out.gain.value = call.deaf ? 0 : 1; draw(); };
  pill.onclick = () => join().catch((e) => log('Error: ' + e.message));

  return {
    join,
    active: () => !!call,
    attach(d) { device = d; d.onCall = (m) => handle(m).catch((e) => log('Voice: ' + e.message)); },
  };
}
