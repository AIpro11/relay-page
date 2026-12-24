// Quote discovery: card editor, vertical feed, curses (friend requests) and blocking.
const BG = { dark: ['🌑 Classic dark', '#0a0a0a', '#0a0a0a'], light: ['☀️ Light', '#f5f4f0', '#f5f4f0'], aurora: ['🌌 Aurora gradient', '#2d145f', '#7d5aff'], sunset: ['🌅 Sunset gradient', '#370a2d', '#e65037'], ocean: ['🌊 Ocean gradient', '#051428', '#19827d'] };
const FONT = { classic: ['Classic', 'system-ui,sans-serif'], serif: ['Serif', 'Georgia,serif'], mono: ['Typewriter', 'ui-monospace,monospace'], hand: ['Handwritten', 'cursive'] };
const INK = ['', '#ffd84d', '#7ee7ff', '#ff9ad5'];
const WATERMARK = 'Minecraft Community wishes you a Merry Christmas';
const CSS = `.dv{position:fixed;inset:0;z-index:60;background:radial-gradient(circle at 30% 20%,#1a1030,#05030c);color:#fff;display:flex;flex-direction:column;font:16px system-ui,sans-serif;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.dv button,.dv select{font:inherit;color:#fff;background:#ffffff1a;border:1px solid #ffffff47;border-radius:30px;padding:10px 16px;margin:0;width:auto;box-shadow:none;backdrop-filter:blur(20px)}
.dv select{background:#2b1a5e}.dv button.on{background:#5865f2}
.dv-head{display:flex;justify-content:space-between;align-items:center;margin:10px 14px 0;padding:10px 16px;border-radius:24px;background:linear-gradient(135deg,#ffffff2e,#ffffff0a);border:1px solid #ffffff40;font-size:20px;font-weight:700}
.dv-top{display:flex;gap:10px;overflow-x:auto;padding:10px 14px;flex:none;scrollbar-width:none}.dv-top button{flex:none;font-weight:600}
.dv-feed{flex:1;overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior:contain;scrollbar-width:none}
.dv-page{height:100%;box-sizing:border-box;position:relative;overflow:hidden;scroll-snap-align:start;scroll-snap-stop:always;display:flex;flex-direction:column;gap:12px;padding:12px}
.dv-card{position:relative;flex:1;display:flex;flex-direction:column;min-height:0;border-radius:24px;overflow:hidden;box-shadow:0 15px 35px #0008}
.dv-card.flip{flex-direction:column-reverse}
.dv-art{height:55%;flex:none;display:grid;place-items:center;font-size:110px;font-weight:700;background:#0004 center/cover;-webkit-mask-image:linear-gradient(to bottom,#000 70%,transparent);mask-image:linear-gradient(to bottom,#000 70%,transparent)}
.flip .dv-art{-webkit-mask-image:linear-gradient(to top,#000 70%,transparent);mask-image:linear-gradient(to top,#000 70%,transparent)}
.dv-q{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;justify-content:safe center;padding:10px 58px 28px;text-align:center;white-space:pre-wrap;overflow-wrap:anywhere;font-style:italic;font-size:clamp(22px,7vw,34px);line-height:1.35}.dv-q.long{font-size:18px}
.dv-edit{overflow-y:auto}.dv-edit .dv-card{flex:none;height:56vh}
.dv-q small{display:block;margin-top:12px;font-size:14px}.dv-q small+small{margin:2px 0 0;font-size:11px;opacity:.6}
.dv-mark{position:absolute;right:12px;bottom:8px;font-size:9px;font-style:italic;opacity:.65}
.dv-actions{position:absolute;right:14px;bottom:80px;text-shadow:0 1px 6px #000;display:flex;flex-direction:column;gap:10px;align-items:center}
.dv-actions button{border:0;background:none;backdrop-filter:none;padding:0;font-size:28px;line-height:1.1;min-width:56px}.dv-actions small{display:block;font-size:12px}
.dv-by{display:flex;flex:none;align-items:center;gap:10px;font-weight:700}
.dv-pfp{width:44px;height:44px;flex:none;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#00ff88,#00bfff) center/cover;color:#0a0a0f}
.dv-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.dv-note{text-align:center;opacity:.7;font-size:13px}
.dv-list{padding:12px;overflow-y:auto}.dv-item{display:flex;gap:8px;align-items:center;margin:8px 0}.dv-item span{flex:1}`;

export function createDiscovery({ relay, me, name, avatar, log }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text ?? '' });
  const call = (t, data) => { const r = relay(); return r ? r.adminCall(t, data, 12000) : Promise.reject(new Error('Join first in Settings')); };
  const fail = (e) => { log('Error: ' + e.message); alert(e.message); };
  const btn = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = () => Promise.resolve(fn(b)).catch(fail); return b; };
  const row = (...kids) => { const d = el('div', 'dv-row'); d.append(...kids); return d; };
  const screen = () => { document.querySelector('.dv')?.remove(); const v = el('div', 'dv'); document.body.append(v); return v; };

  const initial = (id) => (name(id) || '?')[0].toUpperCase();
  const pics = {}; // public copies, by device id
  async function loadPics(ids) {
    const need = [...new Set(ids)].filter((id) => id && !(id in pics)).slice(0, 40);
    for (let i = 0; i < need.length; i += 10) {
      const batch = need.slice(i, i + 10), got = await call('discPfpGet', { ids: batch }).catch(() => null);
      if (got) for (const id of batch) pics[id] = got[id] || '';
    }
  }
  // Publishes only this device's own picture
  async function sharePfp(url) {
    let img = '';
    if (url) {
      const blob = await (await fetch(url)).blob();
      img = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.replace(/^data:[^;]*;/, 'data:image/webp;')); f.onerror = rej; f.readAsDataURL(blob); });
    }
    await call('discPfpPut', { img });
    pics[me()] = img;
  }

  // The server only holds small pictures; this phone enlarges them in two steps (256, then 512 and sharpened)
  const ready = new Map(), working = new Map(); // small url → best version so far / job
  function sharpen(ctx, n) {
    const img = ctx.getImageData(0, 0, n, n), d = img.data, src = d.slice(), w = n * 4;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) for (let c = 0; c < 3; c++) {
      const i = y * w + x * 4 + c;
      d[i] = src[i] + 0.35 * (4 * src[i] - src[i - 4] - src[i + 4] - src[i - w] - src[i + w]);
    }
    ctx.putImageData(img, 0, 0);
  }
  function enhance(url) {
    if (!working.has(url)) working.set(url, (async () => {
      const small = new Image();
      small.src = url;
      await small.decode();
      let from = small;
      for (const n of [256, 512]) {
        const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(from, 0, 0, n, n);
        if (n === 512) sharpen(ctx, n);
        ready.set(url, c.toDataURL('image/webp', 0.92));
        for (const e of document.querySelectorAll('.dv-art')) if (e.dataset.small === url) e.style.backgroundImage = `url("${ready.get(url)}")`;
        from = c;
        await new Promise((r) => setTimeout(r, 30)); // let the screen draw between steps
      }
    })().catch(() => working.delete(url))); // the small picture stays if this fails
    return working.get(url);
  }
  // The quote on screen first, then the next two, so they are ready before you swipe to them
  async function prepare(page) {
    for (let p = page, i = 0; p && i < 3; p = p.nextElementSibling, i++) {
      const url = p.querySelector('.dv-art')?.dataset.small;
      if (url) await enhance(url);
    }
  }

  function picture(box, id, label) {
    const url = id && (pics[id] || avatar(id));
    if (url) {
      box.dataset.small = url;
      box.style.backgroundImage = `url("${ready.get(url) || url}")`;
    }
    else box.textContent = (label || '?')[0].toUpperCase();
    return box;
  }

  function card(q) {
    const s = q.style || {}, bg = BG[s.bg] || BG.ocean, c = el('div', 'dv-card' + (s.flip ? ' flip' : ''));
    c.style.background = `linear-gradient(135deg,${bg[1]},${bg[2]})`;
    c.style.color = INK[s.ink] || (s.bg === 'light' ? '#111' : '#fff');
    const t = el('div', 'dv-q' + (q.text.length > 120 ? ' long' : ''), q.text);
    t.style.fontFamily = (FONT[s.font] || FONT.serif)[1];
    t.style.fontWeight = s.bold ? 700 : 400;
    if (q.said) t.append(el('small', '', '— ' + q.said));
    if (q.of) t.append(el('small', '', '@' + q.of));
    c.append(picture(el('div', 'dv-art'), q.of, q.said), t, el('div', 'dv-mark', WATERMARK));
    return c;
  }

  function compose(text, said, of) {
    const v = screen(), style = { bg: 'ocean', font: 'serif', ink: 0, flip: false, bold: true };
    const q = { text: text.slice(0, 400), said, of, style }, page = el('div', 'dv-page dv-edit');
    const pick = (map, key) => {
      const sel = el('select');
      for (const k in map) sel.add(new Option(map[k][0], k));
      sel.value = style[key];
      sel.onchange = () => { style[key] = sel.value; draw(); };
      return sel;
    };
    const any = (o) => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; };
    function draw() {
      page.replaceChildren(card(q),
        row(btn('🎨 Colour', () => { style.ink = (style.ink + 1) % INK.length; draw(); }, style.ink ? 'on' : ''),
          btn('↔️ Flip', () => { style.flip = !style.flip; draw(); }, style.flip ? 'on' : ''),
          btn('🅱️ Bold', () => { style.bold = !style.bold; draw(); }, style.bold ? 'on' : '')),
        row(btn('🎲 Surprise me', () => { Object.assign(style, { bg: any(BG), font: any(FONT), ink: +any(INK), flip: Math.random() < 0.5 }); draw(); }),
          btn('📌 Post', async (b) => {
            b.disabled = true;
            try { await call('discPost', q); feed('new'); } finally { b.disabled = false; }
          })),
        pick(BG, 'bg'), pick(FONT, 'font'),
        el('div', 'dv-note', 'Posts and profile pictures in Discovery are public to everyone on this relay.'));
    }
    v.append(row(btn('✕ Close', () => v.remove())), page);
    draw();
    loadPics([of]).then(() => { draw(); const u = page.querySelector('.dv-art')?.dataset.small; if (u) enhance(u); });
  }

  function header(v, current) {
    const head = el('div', 'dv-head', 'Discovery'), top = el('div', 'dv-top');
    head.append(btn('✕', () => v.remove()));
    top.append(...[['suggested', '✨ For you'], ['new', '🆕 New'], ['top', '🔥 Top'], ['liked', '❤️ Liked'], ['mine', '🙂 Mine']]
      .map(([k, label]) => btn(label, () => feed(k), k === current ? 'on' : '')), btn('🪄 Curses', curses, current === 'curses' ? 'on' : ''));
    v.append(head, top);
  }

  async function feed(sort = 'suggested') {
    const v = screen(), box = el('div', 'dv-feed');
    const watch = new IntersectionObserver((seen) => seen.forEach((e) => e.isIntersecting && prepare(e.target)), { root: box, threshold: 0.6 });
    header(v, sort);
    v.append(box);
    let next = 0, busy = false, states = {};
    const friends = await call('discFriends').catch(() => null);
    for (const k of ['friends', 'sent', 'received']) for (const id of friends?.[k] || []) states[id] = k;
    const curseIcon = (id) => ({ friends: ['🤝', 'Friends'], sent: ['⏳', 'Cursed'], received: ['🪄', 'Curse back'] })[states[id]] || ['🪄', 'Curse'];
    const face = (b, icon, label) => b.replaceChildren(icon, el('small', '', label));
    const action = (icon, label, fn) => { const b = btn('', fn); face(b, icon, label); return b; };
    async function share(q) {
      const text = `“${q.text}” — ${q.said || name(q.by)}`;
      if (navigator.share) await navigator.share({ text }).catch(() => {});
      else { await navigator.clipboard.writeText(text); alert('Quote copied'); }
    }

    function page(q) {
      const p = el('div', 'dv-page'), mine = q.by === me(), side = el('div', 'dv-actions'), by = el('div', 'dv-by');
      const setLike = async (on) => { Object.assign(q, await call(on ? 'discLike' : 'discUnlike', { qid: q.id })); paint(); };
      const like = btn('', () => setLike(!q.liked));
      const paint = () => face(like, q.liked ? '❤️' : '🤍', q.likes);
      paint();
      side.append(like);
      if (!mine) side.append(action(...curseIcon(q.by), async (b) => { states[q.by] = (await call('discFriend', { qid: q.id })).state; face(b, ...curseIcon(q.by)); }));
      side.append(action('↗️', 'Share', () => share(q)));
      if (mine) side.append(action('🗑️', 'Delete', async () => { if (confirm('Delete this quote?')) { await call('discDelete', { qid: q.id }); p.remove(); } }));
      else side.append(action('🙈', 'Not for me', async () => { await call('discHide', { qid: q.id }); p.remove(); }),
        action('🚫', 'Block', async () => { if (confirm('Block this person in Discovery?')) { await call('discBlock', { qid: q.id }); feed(sort); } }));
      by.append(picture(el('div', 'dv-pfp'), q.by, initial(q.by)), name(q.by));
      p.append(card(q), by, side);
      p.ondblclick = (e) => { if (!e.target.closest('button') && !q.liked) setLike(true).catch(fail); };
      return p;
    }

    async function more() {
      if (busy || next === null) return;
      busy = true;
      try {
        const d = await call('discFeed', { sort, offset: next });
        next = d.next;
        await loadPics(d.items.flatMap((q) => [q.of, q.by]));
        const pages = d.items.map(page);
        box.append(...pages);
        pages.forEach((p) => watch.observe(p));
        if (!box.children.length) box.append(el('div', 'dv-page dv-note', 'No quotes yet. Long press a message and tap Quote.'));
      } catch (e) { fail(e); } finally { busy = false; }
    }
    box.onscroll = () => { if (box.scrollTop + box.clientHeight * 2 > box.scrollHeight) more(); };
    more();
  }

  async function curses() {
    const v = screen(), list = el('div', 'dv-list');
    header(v, 'curses');
    v.append(list);
    const [f, blocked] = await Promise.all([call('discFriends'), call('discBlocks')]).catch((e) => { fail(e); return []; });
    if (!f) return;
    const section = (title, ids, actions) => {
      list.append(el('h3', '', title));
      if (!ids.length) list.append(el('div', 'dv-note', 'Nobody yet'));
      for (const id of ids) {
        const item = el('div', 'dv-item');
        item.append(el('span', '', name(id)), ...actions.map(([label, t]) => btn(label, async () => { await call(t, { to: id }); curses(); })));
        list.append(item);
      }
    };
    section('Waiting for you', f.received, [['Curse back', 'discFriend'], ['Decline', 'discUnfriend']]);
    section('Friends', f.friends, [['Remove', 'discUnfriend']]);
    section('Sent', f.sent, [['Cancel', 'discUnfriend']]);
    section('Blocked', blocked, [['Unblock', 'discUnblock']]);
  }

  return { compose, sharePfp, open: () => feed() };
}
