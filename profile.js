// Profile page + edit page (display name, pronouns, bio).
//
// The bio and pronouns are packed as JSON, compressed (deflate), then encrypted with the same
// key friends already hold for your profile picture, and stored on the relay as ciphertext
// (relay-bio.js). Friends fetch it, check its hash and decrypt it on their own device.
//
// createProfile(deps) → { open(id), sync(ids), republish(), forget(id), redraw() }
//   deps.device()      current RelayClient        deps.people()   the saved people object
//   deps.nick(id)      name to show               deps.urls       { id: picture url }
//   deps.hue(id)       fallback avatar colour    deps.tintOf(url)  average colour of a picture     deps.aes/b64/unb/sha   crypto helpers from index.html
//   deps.friendData()  makes sure myKey exists    deps.save()     saves the encrypted local data
//   deps.ready()       signed in and connected    deps.log(text)
//   deps.setName(text) saves the display name     deps.setStatus()  opens the status editor
//   deps.setPicture(file)  resizes, encrypts and uploads a new profile picture
//   deps.message(id)   opens the chat with id

import { richText, emojiText } from './rich.js?v=3';

const MAX_BIO = 500;
const MAX_NAME = 32;
const MAX_PRON = 24;

const CSS = `
#prof,#pedit{position:fixed;inset:0;z-index:15;overflow-y:auto;color:#fff;background:#0a0720;font:16px system-ui;padding-bottom:calc(30px + env(safe-area-inset-bottom))}
#prof[hidden],#pedit[hidden]{display:none}
.pf-ban{position:absolute;left:0;right:0;top:0;height:230px;z-index:0;
  background-color:#3b1a7a;
  background-image:radial-gradient(circle at 78% 100%,#ffffff40 0,transparent 60%),linear-gradient(#0000008c,#0000 55%)}
.pf-ban::after{content:"";position:absolute;inset:auto 0 0 0;height:90px;background:linear-gradient(transparent,#0a0720)}
#pedit .pf-ban{height:190px}
.pf-top{position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;padding:calc(14px + env(safe-area-inset-top)) 14px 0}
.pf-top b{font-size:22px;font-weight:600;margin-left:12px;flex:1}
.pf-top .ic{width:44px;height:44px;padding:0;margin:0;border-radius:50%;display:grid;place-items:center;color:#fff;background:#1a1240b3;border:1px solid #ffffff2e}
.pf-top svg,.pf-card svg,.pf-main svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pf-top .ic{flex:none}
#pedit .pf-top .ic{width:48px;height:48px;border-radius:14px}
.pf-top .pf-save{flex:none;width:auto;height:48px;display:flex;align-items:center;gap:8px;padding:0 22px;margin:0;border-radius:24px;white-space:nowrap;color:#fff;font-size:18px;font-weight:600;background:linear-gradient(120deg,#5b36c8,#8b3fe0);border:1.5px solid #b48cff}
.pf-top .pf-save svg{width:22px;height:22px}
.pf-top .pf-save:disabled{opacity:.6}
.pf-body{position:relative;z-index:1;padding:0 16px}
.pf-head{display:flex;align-items:flex-start;gap:14px;margin-top:38px}
.pf-av{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;outline:none;position:relative;flex:none;width:96px;height:96px;border-radius:50%;border:3px solid #0a0720;background-size:cover;background-position:center;display:grid;place-items:center;font-size:40px;font-weight:700}
.pf-av i{position:absolute;right:2px;bottom:2px;width:22px;height:22px;border-radius:50%;background:#23a55a;border:4px solid #0a0720}
.pf-av i[hidden]{display:none}
.pf-av.own{cursor:pointer}
.pf-av.own #pfDot{cursor:pointer}
.pf-av.own #pfDot::before{content:'';position:absolute;inset:-12px;border-radius:50%}
#pfDot[data-mood=invisible]{background:radial-gradient(circle,#0a0720 30%,#8a8799 36%)!important}
#pfDot[data-mood=away]{background:#facc15!important;-webkit-mask:radial-gradient(circle at 25% 25%,#0000 40%,#000 43%);mask:radial-gradient(circle at 25% 25%,#0000 40%,#000 43%)}
#pfDot[data-mood=dnd]{background:linear-gradient(#fff,#fff) center/60% 18% no-repeat,#e5354b!important}
.pf-cam{position:absolute;right:-2px;bottom:-2px;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#5b36c8;border:3px solid #0a0720}
.pf-cam svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pf-bw{position:relative;margin-top:42px;flex:0 1 auto;max-width:100%;min-width:0;filter:drop-shadow(0 0 .5px #b194ff) drop-shadow(0 0 .5px #b194ff) drop-shadow(0 5px 9px #0008)}
.pf-bw[hidden]{display:none}
.pf-bw::before,.pf-bw::after{content:"";position:absolute;border-radius:50%;background:#2b1a5e;pointer-events:none}
.pf-bw::before{width:13px;height:13px;left:0;top:-17px}
.pf-bw::after{width:24px;height:24px;left:16px;top:-15px}
.pf-bub{display:block;width:auto;max-width:100%;min-width:64px;box-sizing:border-box;margin:0;padding:12px 20px;border-radius:24px;background:#2b1a5e;border:0;font-size:17px;line-height:1.3;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;line-clamp:4;overflow:hidden;text-align:left;color:#fff}
.pf-bub[hidden]{display:none}
.pf-name{margin:16px 0 4px;font-size:30px;font-weight:700;overflow-wrap:anywhere}
.pf-sub{opacity:.75;font-size:18px;margin-bottom:16px;overflow-wrap:anywhere}
.pf-main{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;margin:0 0 22px;padding:15px;border-radius:30px;color:#fff;font-size:19px;font-weight:600;background:linear-gradient(120deg,#4a2fb0,#8b3fe0);border:1.5px solid #b48cff}
.pf-card{margin:0 0 16px;padding:14px;border-radius:24px;background:linear-gradient(160deg,#241046cc,#120e2bcc);border:1.5px solid #6b44c2}
.pf-card .ct{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:600;margin:0 0 12px 4px}
.pf-bio{padding:14px 16px;border-radius:20px;border:1.5px solid #5a3aa6;background:#ffffff08;font-size:18px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left}
.pf-bio.empty{opacity:.55}
.pf-bio a{color:#d98cff}
.pf-body.edit{margin-top:12px}
.pf-mini{display:flex;align-items:center;gap:14px;margin:14px 0 22px}
.pf-mini .pf-av{width:88px;height:88px;font-size:36px}
.pf-mini b{display:block;font-size:26px;overflow-wrap:anywhere}
.pf-mini small{opacity:.75;font-size:17px}
.pf-field{position:relative;display:block;width:100%;margin:0;padding:15px 44px 15px 16px;border-radius:20px;color:#fff;font:inherit;font-size:19px;background:#ffffff0a;border:1.5px solid #6b44c2;outline:0}
.pf-field:focus{border-color:#b48cff}
.pf-wrap{position:relative}
.pf-wrap .x{position:absolute;right:12px;top:50%;transform:translateY(-50%);width:32px;height:32px;padding:0;margin:0;border-radius:50%;background:#ffffff26;color:#fff;font-size:15px}
textarea.pf-field{min-height:260px;resize:none;padding-right:16px;line-height:1.5}
.pf-count{text-align:right;opacity:.7;font-size:16px;margin:6px 6px 0}
.pf-err{color:#ff7b8a;font-size:15px;margin:0 4px 12px;min-height:0}
`;

const ICON = {
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
  male: '<svg viewBox="0 0 24 24"><circle cx="10" cy="14" r="5"/><path d="M14 10l6-6M15 4h5v5"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/></svg>',
};

// Only plain text: control and invisible formatting characters are dropped, line breaks stay
const cut = (t, n) => [...t].slice(0, n).join(''); // by character, so an emoji is never split
const initial = (t) => (Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(String(t))][0]?.segment : [...String(t)][0] || '?').toUpperCase();
const tidy = (t, max) => cut(String(t ?? '').replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? c : '')), max);

// **bold** and links, as DOM nodes only (rich.js)
function fill(node, text, links = true) {
  node.replaceChildren();
  richText(node, text, { links });
}

const pron = (t) => tidy(t, MAX_PRON).replace(/\n/g, ' ').trim(); // one typed line

// First byte says how the rest is packed (1 = deflate, 0 = plain), so a browser without
// CompressionStream can still read and write profiles
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') return Uint8Array.of(0, ...raw);
  const z = await pipe(raw, new CompressionStream('deflate-raw'));
  return Uint8Array.of(1, ...z);
}
async function unpack(bytes) {
  const body = bytes.slice(1);
  const raw = bytes[0] === 1 ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  const o = JSON.parse(new TextDecoder().decode(raw));
  return { pron: pron(o.pron), bio: tidy(o.bio, MAX_BIO) };
}

export function createProfile(d) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.innerHTML = `
<section id="prof" hidden>
  <div class="pf-ban" id="pfBan"></div>
  <div class="pf-top"><button class="ic" id="pfX" type="button" aria-label="Close">${ICON.x}</button></div>
  <div class="pf-body">
    <div class="pf-head"><div class="pf-av" id="pfAv"><i id="pfDot"></i></div><div class="pf-bw" id="pfBw"><button class="pf-bub" id="pfBub" type="button"></button></div></div>
    <div class="pf-name" id="pfName"></div>
    <div class="pf-sub" id="pfSub"></div>
    <div class="pf-err" id="pfErr"></div>
    <button class="pf-main" id="pfMain" type="button"></button>
    <div class="pf-card"><div class="ct">${ICON.info}<span>Bio</span></div><div class="pf-bio" id="pfBio"></div></div>
  </div>
</section>
<section id="pedit" hidden>
  <div class="pf-ban" id="peBan"></div>
  <div class="pf-top"><button class="ic" id="peX" type="button" aria-label="Close">${ICON.x}</button><b>Profile</b><button class="pf-save" id="peSave" type="button">${ICON.check}<span>Save</span></button></div>
  <div class="pf-body edit">
    <div class="pf-mini"><div class="pf-av own" id="peAv"><span class="pf-cam">${ICON.cam}</span></div><div><b id="peName"></b><small id="peSub"></small></div></div>
    <div class="pf-card"><div class="ct">${ICON.user}<span>Display Name</span></div>
      <div class="pf-wrap"><input class="pf-field" id="peDn" maxlength="${MAX_NAME}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="x" id="peClr" type="button" aria-label="Clear name">${ICON.x.replace('<svg', '<svg width="16" height="16"')}</button></div></div>
    <div class="pf-card"><div class="ct">${ICON.male}<span>Pronouns</span></div>
      <input class="pf-field" id="pePron" maxlength="${MAX_PRON}" placeholder="Type your pronouns, e.g. he/him" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="pf-card"><div class="ct">${ICON.doc}<span>Bio</span></div>
      <textarea class="pf-field" id="peBio" maxlength="${MAX_BIO}" placeholder="Tell people about yourself" spellcheck="true"></textarea>
      <div class="pf-count" id="peCount"></div></div>
    <div class="pf-err" id="peErr"></div>
  </div>
</section>`;
  document.body.append(...root.children);
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  document.body.append(picker);
  const $ = (id) => document.getElementById(id);

  const mem = {}; // id → { pron, bio } once decrypted
  let cur = null;

  const myId = () => d.device()?.id;
  const keyFor = (id) => (id === myId() ? d.people().myKey : d.people().keys?.[id]);
  const aad = (id, ver) => new TextEncoder().encode(`bio|${id}|${ver}`);
  const paint = (node, id) => {
    const url = d.urls[id];
    node.style.background = url ? `center/cover url("${url}")` : `hsl(${d.hue(id)} 65% 50%)`;
    node.querySelector(':scope > .ini')?.remove();
    const label = id === myId() ? (d.people().mine || id) : d.nick(id);
    if (!url) { const ini = document.createElement('span'); ini.className = 'ini'; emojiText(ini, initial(label) || '?'); node.prepend(ini); }
  };

  // The banner takes the average colour of the profile picture (same tint as the call tiles)
  async function banner(node, id) {
    node.style.backgroundColor = '';
    const url = d.urls[id];
    if (!url) return; // no picture: the default purple from the CSS
    try {
      const c = await d.tintOf(url);
      if (d.urls[id] === url && (node.id === 'peBan' || cur === id)) node.style.backgroundColor = c;
    } catch {}
  }

  /* ───────────── storage: pack → encrypt → relay ───────────── */

  async function publish(data) {
    const dev = d.device(), id = dev.id;
    d.friendData();
    const ver = Math.max(Date.now(), ((await dev.store.get('bio:' + id))?.ver || 0) + 1);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = d.b64(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad(id, ver) }, await d.aes(d.people().myKey), await pack(data)));
    const rec = { ver, hash: await d.sha(ct), iv: d.b64(iv), ct };
    await dev.adminCall('bioPut', rec);
    await dev.store.set('bio:' + id, rec);
    mem[id] = data;
  }

  async function openRec(id, rec, key) {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: d.unb(rec.iv), additionalData: aad(id, rec.ver) }, await d.aes(key), d.unb(rec.ct));
    mem[id] = await unpack(new Uint8Array(plain));
  }

  async function sync(ids) {
    const dev = d.device();
    if (!dev) return;
    const have = {};
    for (const id of ids) {
      const rec = await dev.store.get('bio:' + id);
      const key = keyFor(id);
      have[id] = rec?.ver || 0;
      if (rec && !mem[id] && key) await openRec(id, rec, key).catch(() => { have[id] = 0; });
    }
    for (let i = 0; i < ids.length; i += 10) {
      const got = await dev.adminCall('bioGet', { have: Object.fromEntries(ids.slice(i, i + 10).map((id) => [id, have[id]])) });
      for (const { id, ...rec } of got) {
        const key = keyFor(id);
        if (!key || rec.ver <= have[id] || rec.hash !== await d.sha(rec.ct)) continue;
        try { await openRec(id, rec, key); await dev.store.set('bio:' + id, rec); } catch {} // old key: wait for the new one
      }
    }
    if (cur && !$('prof').hidden) draw();
  }

  // After the key changes (someone was blocked) the bio is encrypted again under the new key
  async function republish() {
    const me = myId();
    if (me && mem[me]) await publish(mem[me]).catch((e) => d.log('Bio update: ' + e.message));
  }

  function forget(id) {
    delete mem[id];
    d.device()?.store.del('bio:' + id);
  }

  /* ───────────── profile page ───────────── */

  function draw() {
    const dev = d.device(), p = d.people(), id = cur;
    if (!dev || !id) return;
    const own = id === dev.id, info = mem[id];
    paint($('pfAv'), id);
    banner($('pfBan'), id);
    $('pfAv').classList.toggle('own', own);
    $('pfAv').onclick = own ? (e) => { if (e.target.id === 'pfDot') d.openPresence(); } : null; // pictures change only in Edit profile
    const mood = own ? d.people().mood : d.people().act?.[id];
    $('pfDot').dataset.mood = mood === 'idle' ? (own ? 'invisible' : 'away') : mood || '';
    $('pfDot').hidden = !(own || dev.online.has(id));
    const status = own ? p.myStatus : p.status?.[id];
    $('pfBw').hidden = $('pfBub').hidden = !status && !own;
    fill($('pfBub'), status || 'Set a status', false);
    $('pfBub').style.opacity = status ? 1 : 0.6;
    $('pfBub').onclick = own ? () => d.setStatus() : null;
    $('pfBub').style.pointerEvents = own ? 'auto' : 'none';
    emojiText($('pfName'), own ? (p.mine || id) : d.nick(id));
    emojiText($('pfSub'), '@' + id + (info?.pron ? ' • ' + info.pron : ''));
    $('pfMain').innerHTML = own ? ICON.pen + '<span>Edit Profile</span>' : ICON.chat + '<span>Message</span>';
    $('pfMain').onclick = own ? edit : () => { close(); d.message(id); };
    const bio = $('pfBio');
    bio.classList.toggle('empty', !info?.bio);
    if (info?.bio) fill(bio, info.bio);
    else bio.textContent = own ? 'Add a bio. Tap Edit Profile.' : 'No bio yet.';
  }

  function open(id) {
    cur = id;
    draw();
    $('prof').hidden = false;
    $('prof').scrollTop = 0;
    d.device()?.online && sync([...new Set([d.device().id, id])]).catch(() => {});
  }
  function close() { $('prof').hidden = true; $('pedit').hidden = true; cur = null; }
  $('pfX').onclick = close;

  /* ───────────── edit page ───────────── */

  function edit() {
    const dev = d.device(), p = d.people(), info = mem[dev.id];
    paint($('peAv'), dev.id);
    banner($('peBan'), dev.id);
    emojiText($('peName'), p.mine || dev.id);
    emojiText($('peSub'), '@' + dev.id + (info?.pron ? ' • ' + info.pron : ''));
    $('peDn').value = p.mine || '';
    $('pePron').value = info?.pron || '';
    $('peBio').value = info?.bio || '';
    $('peErr').textContent = '';
    count();
    $('pedit').hidden = false;
    $('pedit').scrollTop = 0;
  }
  const count = () => { $('peCount').textContent = `${[...$('peBio').value].length} / ${MAX_BIO}`; };
  $('peBio').oninput = count;
  $('peClr').onclick = () => { $('peDn').value = ''; $('peDn').focus(); };
  $('peX').onclick = () => { $('pedit').hidden = true; };
  $('peAv').onclick = () => picker.click();

  // Tapping your own picture opens the gallery straight away
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    $('pfErr').textContent = $('peErr').textContent = '';
    try {
      await d.setPicture(file);
      const me = myId();
      if (!$('prof').hidden) draw();
      if (!$('pedit').hidden) { paint($('peAv'), me); banner($('peBan'), me); }
    } catch (e) {
      $('pfErr').textContent = $('peErr').textContent = 'Could not update the picture: ' + e.message;
      d.failed();
    }
  };
  $('peDn').oninput = () => emojiText($('peName'), $('peDn').value.trim() || d.device().id);
  $('pePron').oninput = () => { const t = pron($('pePron').value); emojiText($('peSub'), '@' + d.device().id + (t ? ' • ' + t : '')); };

  $('peSave').onclick = async () => {
    const btn = $('peSave'), err = $('peErr');
    err.textContent = '';
    try {
      if (!d.ready()) throw new Error('Connect first, then save.');
      btn.disabled = true;
      const data = { pron: pron($('pePron').value), bio: tidy($('peBio').value, MAX_BIO).trim() };
      await publish(data);
      const name = cut($('peDn').value.trim(), MAX_NAME);
      if (name !== (d.people().mine || '')) await d.setName(name);
      d.log('Profile saved');
      $('pedit').hidden = true;
      draw();
    } catch (e) {
      err.textContent = 'Could not save: ' + e.message;
      d.failed();
    } finally { btn.disabled = false; }
  };

  const redraw = () => { if (cur && !$('prof').hidden) draw(); };
  return { open, sync, republish, forget, redraw, pron: (id) => mem[id]?.pron || '' };
}
