// Quote discovery: card editor, vertical feed, curses (friend requests) and blocking.
const BG = { dark: ['Classic dark', '#0a0a0a', '#0a0a0a'], light: ['Light', '#f5f4f0', '#f5f4f0'], aurora: ['Aurora gradient', '#2d145f', '#7d5aff'], sunset: ['Sunset gradient', '#370a2d', '#e65037'], ocean: ['Ocean gradient', '#051428', '#19827d'] };
const FONT = { classic: ['Classic', 'system-ui,sans-serif'], serif: ['Serif', 'Georgia,serif'], mono: ['Typewriter', 'ui-monospace,monospace'], hand: ['Handwritten', 'cursive'] };
const INK = ['', '#ffd84d', '#7ee7ff', '#ff9ad5'];
const WATERMARK = 'Minecraft Community wishes you a Merry Christmas';
const CSS = `.dv{position:fixed;inset:0;z-index:60;background:radial-gradient(circle at 30% 20%,#1a1030,#05030c);color:#fff;display:flex;flex-direction:column;font:16px system-ui,sans-serif;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.dv button,.dv select{font:inherit;color:#fff;background:#ffffff1a;border:1px solid #ffffff47;border-radius:30px;padding:10px 16px;margin:0;width:auto;box-shadow:none}
.dv select{background:#2b1a5e}.dv button.on{background:#5865f2}
.dv-nav{flex:none}
.dv-nav.float{position:absolute;left:0;right:0;top:env(safe-area-inset-top);z-index:6;padding-top:1px;background:#140e2859;border-bottom:1px solid #ffffff26;border-radius:0 0 28px 28px;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);transition:transform .22s ease-out,visibility .22s}
.dv-nav.away{transform:translateY(calc(-100% - env(safe-area-inset-top)));visibility:hidden}
.dv-feed .dv-page:first-child{padding-top:calc(var(--nav,190px) + 8px)}
.dv-page{touch-action:manipulation;contain:layout paint}.dv-heart{position:absolute;z-index:5;pointer-events:none;width:96px;height:96px;margin:-48px 0 0 -48px;animation:dvh .9s ease-out forwards}@keyframes dvh{20%{transform:scale(1.3)}100%{transform:translateY(-150px);opacity:0}}
.dv-head{display:flex;justify-content:space-between;align-items:center;margin:10px 12px 0;padding:10px 18px;border-radius:26px;background:#ffffff14;border:1px solid #ffffff40;font-size:24px;font-weight:700}
.dv-head small{display:block;font-size:12px;font-weight:400;opacity:.75}
.dv-top{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding:10px 8px;flex:none}.dv-top button{display:flex;align-items:center;gap:6px;padding:8px 13px;font-size:14px;font-weight:600}
.dv svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.dv button.on,.dv button.dv-curse{background:linear-gradient(#2f8bff,#0a55d6);border-color:#69a8ff}
.dv-feed{flex:1;min-height:0;overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior:contain;scrollbar-width:none}
.dv-page{height:100%;box-sizing:border-box;scroll-snap-align:start;scroll-snap-stop:always;display:flex;flex-direction:column;gap:10px;padding:4px 12px 10px}
.dv-card{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;border-radius:26px;overflow:hidden;border:1px solid #ffffff4d}
.dv-main{flex:1;min-height:0;display:flex;flex-direction:column}.flip .dv-main{flex-direction:column-reverse}
.dv-art{height:52%;flex:none;margin:12px 12px 0;border-radius:18px;display:grid;place-items:center;font-size:96px;font-weight:700;background:#0004 center/cover}
.dv-body{position:relative;flex:1;min-height:0;display:flex}
.dv-q{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;justify-content:safe center;padding:8px 58px 18px;text-align:center;white-space:pre-wrap;overflow-wrap:anywhere;font-style:italic;font-size:clamp(20px,6vw,30px);line-height:1.35}.dv-q.long{font-size:17px}
.dv-q::before{content:'“';position:absolute;left:14px;top:4px;font:700 54px Georgia,serif;opacity:.8}
.dv-q small{display:block;margin-top:10px;padding-top:8px;border-top:1px solid #fff5;font:700 15px system-ui,sans-serif}
.dv-q small+small{margin:0;padding:0;border:0;font-weight:400;font-size:12px;opacity:.7}
.dv-mark{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-size:8px;font-style:italic;opacity:.55}
.dv-actions{position:absolute;right:8px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:12px}
.dv .dv-actions button,.dv button.dv-dots{border:0;background:none;backdrop-filter:none;padding:4px;min-width:40px}.dv-actions svg{width:30px;height:30px}.dv-actions small{display:block;font-size:12px}.dv-actions .liked svg{fill:#ff3b6b;stroke:#ff3b6b}
.dv-foot{display:flex;align-items:center;gap:10px;padding:10px 12px;border-top:1px solid #fff4;background:#0003;color:#fff}
.dv-foot b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}.dv-foot small{display:block;font-weight:400;font-size:12px;opacity:.7}
.dv-pfp{width:46px;height:46px;flex:none;border-radius:50%;display:grid;place-items:center;font-weight:700;background:linear-gradient(135deg,#00ff88,#00bfff) center/cover}
.dv-dot{display:flex;justify-content:center;gap:8px;flex:none}.dv-dot i{width:30px;height:4px;border-radius:4px;background:#fff4}.dv-dot i.on{background:#2f8bff}
.dv-edit{overflow-y:auto}.dv-edit .dv-card{flex:none;height:60vh}
.dv-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.dv-note{text-align:center;opacity:.7;font-size:13px}
.dv button.dv-pick{display:flex;justify-content:space-between;gap:12px;width:100%;border-radius:18px;padding:14px 18px;flex:none}
.dv.dv-shade{z-index:61;background:#07051599;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);justify-content:center;align-items:center;padding:20px}
.dv-pop{width:100%;max-width:380px;max-height:100%;overflow-y:auto;box-sizing:border-box;padding:16px;border-radius:28px;background:#2a2448d9;border:1px solid #ffffff59}
.dv-pop-head{display:flex;align-items:center;gap:12px;font-size:21px;margin-bottom:8px}.dv-pop-head b{flex:1;font-weight:600}.dv .dv-pop-head button{border:0;background:none;padding:6px 10px}
.dv button.dv-opt{display:flex;align-items:center;gap:16px;width:100%;margin-top:10px;padding:14px 16px;border-radius:18px;text-align:left;font-size:18px}
.dv button.dv-opt.on{background:linear-gradient(#24478f,#142a66);border-color:#4f8dff}
.dv-thumb{width:48px;height:36px;flex:none;border-radius:9px;display:grid;place-items:center;border:1px solid #ffffff40}
.dv-opt .dv-label{flex:1}.dv-radio{width:22px;height:22px;flex:none;box-sizing:border-box;border-radius:50%;border:2px solid #fffc}.on .dv-radio{background:#fff;box-shadow:inset 0 0 0 4px #1d55b8}
.dv .dv-heart svg{width:100%;height:100%;fill:#ff3b6b;stroke:none}
.dv button.dv-curse{position:relative;flex:none;display:flex;align-items:center;justify-content:center;gap:6px;padding:7px 14px;font-size:14px;font-weight:700;border:2px solid #d9668f;background:radial-gradient(120% 90% at 50% 115%,#e0243f 0%,#7a1433 42%,#2a1038 100%);box-shadow:0 0 14px #ff2d5599,inset 0 0 10px #ff6b8166}
.dv button.dv-curse svg{width:17px;height:17px;color:#ff9a8b}
.dv button.dv-curse.sent{border-color:#8d4a68;background:linear-gradient(#3a1730,#220f2b);box-shadow:inset 0 0 12px #ff2d5540;color:#ffc2cc}
.dv button.dv-curse.friends{border-color:#9b7bff;background:linear-gradient(#3b2a78,#211650);box-shadow:0 0 12px #8b5cf680}.dv button.dv-curse.friends svg{color:#d6c7ff}
.dv-list{padding:12px;overflow-y:auto}.dv-item{display:flex;gap:8px;align-items:center;margin:8px 0}.dv-item span{flex:1}`;

export function createDiscovery({ relay, me, name, avatar, log, send, addFriends, dropFriend, gotCurse, gotPost }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text ?? '' });
  const request = (t, data) => { const r = relay(); return r ? r.adminCall(t, data, 12000) : Promise.reject(new Error('Join first in Settings')); };
  const call = async (t, data) => {
    const r = await request(t, data);
    if (t === 'discFriends') { remember(r); for (const [id, n] of Object.entries(r?.notes || {})) gotCurse(id, n); }
    return r;
  };
  const fail = (e) => { log('Error: ' + e.message); alert(e.message); };
  const btn = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = () => Promise.resolve(fn(b)).catch(fail); return b; };
  const row = (...kids) => { const d = el('div', 'dv-row'); d.append(...kids); return d; };
  const screen = () => { document.querySelector('.dv')?.remove(); const v = el('div', 'dv'); document.body.append(v); return v; };

  const initial = (id) => (name(id) || '?')[0].toUpperCase();
  const pics = {}; // public copies, by device id
  async function loadPics(ids) {
    const need = [...new Set(ids)].filter((id) => id && !(id in pics)).slice(0, 40);
    for (let i = 0; i < need.length; i += 4) {
      const batch = need.slice(i, i + 4), got = await call('discPfpGet', { ids: batch }).catch(() => null);
      if (got) for (const id of batch) pics[id] = got[id] ? URL.createObjectURL(await (await fetch(got[id])).blob()) : ''; // short links are much cheaper to redraw than long data: text
    }
  }
  // Publishes only this device's own picture
  async function sharePfp(url, large) {
    let img = url && large ? large : '';
    if (url && !img) {
      const blob = await (await fetch(url)).blob();
      img = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.replace(/^data:[^;]*;/, 'data:image/webp;')); f.onerror = rej; f.readAsDataURL(blob); });
    }
    await call('discPfpPut', { img });
    delete pics[me()];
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
      if (small.naturalWidth >= 400) return; // already a large picture
      let from = small;
      for (const n of [256, 512]) {
        const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(from, 0, 0, n, n);
        if (n === 512) sharpen(ctx, n);
        const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
        ready.set(url, URL.createObjectURL(blob));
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
    c.style.background = s.bg === 'light' ? bg[1] : `linear-gradient(#0d082099,#0d0820b3),linear-gradient(135deg,${bg[1]},${bg[2]})`;
    c.style.color = INK[s.ink] || (s.bg === 'light' ? '#111' : '#fff');
    const t = el('div', 'dv-q' + (q.text.length > 120 ? ' long' : ''), q.text);
    t.style.fontFamily = (FONT[s.font] || FONT.serif)[1];
    t.style.fontWeight = s.bold ? 700 : 400;
    if (q.said) t.append(el('small', '', '— ' + q.said));
    if (q.of) t.append(el('small', '', '@' + q.of));
    const main = el('div', 'dv-main'), body = el('div', 'dv-body');
    body.append(t, el('div', 'dv-mark', WATERMARK));
    main.append(picture(el('div', 'dv-art'), q.of, q.said), body);
    c.append(main);
    return c;
  }

  function compose(text, said, of, chat) {
    const v = screen(), style = { bg: 'ocean', font: 'serif', ink: 0, flip: false, bold: true };
    const q = { text: text.slice(0, 400), said, of, style }, page = el('div', 'dv-page dv-edit');
    const GLYPH = { dark: '🌙', light: '☀️' };
    // A button that opens a glass popup of choices
    function pick(map, key, title, symbol) {
      return btn('', () => {
        const shade = el('div', 'dv dv-shade'), pop = el('div', 'dv-pop'), head = el('div', 'dv-pop-head');
        head.append(el('span', '', symbol), el('b', '', title), btn('✕', () => shade.remove()));
        pop.append(head);
        for (const k in map) {
          const sample = el('span', key === 'bg' ? 'dv-thumb' : '', key === 'bg' ? GLYPH[k] || '' : 'Aa');
          if (key === 'bg') sample.style.background = `linear-gradient(135deg,${map[k][1]},${map[k][2]})`;
          else sample.style.fontFamily = map[k][1];
          const label = el('span', 'dv-label', map[k][0]);
          if (key === 'font') label.style.fontFamily = map[k][1];
          const opt = btn('', () => { style[key] = k; shade.remove(); draw(); }, 'dv-opt' + (style[key] === k ? ' on' : ''));
          opt.append(sample, label, el('span', 'dv-radio'));
          pop.append(opt);
        }
        shade.append(pop);
        shade.onclick = (e) => { if (e.target === shade) shade.remove(); };
        document.body.append(shade);
      }, 'dv-pick');
    }
    function chooser(map, key, title, symbol) {
      const b = pick(map, key, title, symbol);
      b.append(el('span', '', `${symbol}  ${map[style[key]][0]}`), el('span', '', '▾'));
      return b;
    }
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
          }),
          ...(chat ? [btn('💬 Message', async (b) => {
            b.disabled = true;
            try { await send(chat, `“${q.text}” — ${q.said || name(of)}`); v.remove(); } finally { b.disabled = false; }
          })] : [])),
        chooser(BG, 'bg', 'Background Theme', '🎨'), chooser(FONT, 'font', 'Font Style', 'Aa'),
        el('div', 'dv-note', 'Posts and profile pictures in Discovery are public to everyone on this relay.'));
    }
    v.append(row(btn('✕ Close', () => v.remove())), page);
    draw();
    loadPics([of]).then(() => { draw(); const u = page.querySelector('.dv-art')?.dataset.small; if (u) enhance(u); });
  }

  const PATH = {
    suggested: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', new: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', top: 'M4 20v-7h4v7M10 20V4h4v16M16 20v-10h4v10',
    liked: 'M12 20S3 14.500 3 8.500C3 3.500 10 3 12 7.500 14 3 21 3.500 21 8.500c0 6-9 11.500-9 11.500z', mine: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-8 15-8 16 0',
    curses: 'M10 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM18 3v5M15.500 5.500h5', spark: 'M12 3l2.5 6.500L21 12l-6.500 2.500L12 21l-2.500-6.500L3 12l6.500-2.500z', share: 'M14 5l7 6-7 6v-4C8 13 5 15 3 19c0-7 4-10 11-10z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  };
  function icon(key) {
    const box = el('span');
    box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATH[key]}"/></svg>`;
    return box.firstChild;
  }

  function header(v, current) {
    const head = el('div', 'dv-head'), title = el('div', '', 'Discovery'), top = el('div', 'dv-top');
    title.append(el('small', '', 'Explore public quotes from the community'));
    head.append(title, btn('✕', () => v.remove()));
    top.append(...[['suggested', 'For You'], ['new', 'New'], ['top', 'Top'], ['liked', 'Liked'], ['mine', 'Mine'], ['curses', 'Curses']].map(([k, label]) => {
      const b = btn('', () => (k === 'curses' ? curses() : feed(k)), k === current ? 'on' : '');
      b.append(icon(k), label);
      return b;
    }));
    const nav = el('div', current === 'curses' ? 'dv-nav' : 'dv-nav float');
    nav.append(head, top);
    v.append(nav);
  }

  async function feed(sort = 'suggested', pin = null) {
    const v = screen(), box = el('div', 'dv-feed');
    const watch = new IntersectionObserver((seen) => seen.forEach((e) => {
      clearTimeout(e.target.wait); // only once the swipe has settled
      if (e.isIntersecting) e.target.wait = setTimeout(() => prepare(e.target), 350);
    }), { root: box, threshold: 0.6 });
    header(v, sort);
    v.append(box);
    v.style.setProperty('--nav', v.querySelector('.dv-nav').offsetHeight + 'px'); // first page starts below the floating header
    let next = 0, busy = false, states = {};
    const friends = await call('discFriends').catch(() => null);
    addFriends(friends?.friends || []);
    for (const k of ['friends', 'sent', 'received']) for (const id of friends?.[k] || []) states[id] = k;
    const shows = []; // repaint every card when a curse changes
    live = { states, shows };
    const curseLabel = (id) => ({ friends: 'Friends', sent: 'Cursed', received: 'Curse back' })[states[id]] || 'Curse';
    async function share(q) {
      const text = `“${q.text}” — ${q.said || name(q.by)}`;
      if (navigator.share) await navigator.share({ text }).catch(() => {});
      else { await navigator.clipboard.writeText(text); alert('Quote copied'); }
    }
    // Not for me and Block live behind the three dots
    function menu(q, p) {
      const shade = el('div', 'dv'), close = () => shade.remove();
      shade.style.cssText = 'background:#000b;justify-content:flex-end;gap:8px;padding:16px;z-index:61';
      shade.append(btn('🙈 Not for me', async () => { close(); await call('discHide', { qid: q.id }); p.remove(); }),
        btn('🚫 Block', async () => { close(); if (confirm('Block this person in Discovery?')) { await call('discBlock', { qid: q.id }); feed(sort); } }),
        btn('Cancel', close));
      shade.onclick = (e) => { if (e.target === shade) close(); };
      document.body.append(shade);
    }

    function page(q) {
      const p = el('div', 'dv-page'), mine = q.by === me(), c = card(q), side = el('div', 'dv-actions'), foot = el('div', 'dv-foot');
      const setLike = async (on) => { Object.assign(q, await call(on ? 'discLike' : 'discUnlike', { qid: q.id })); paint(); };
      const like = btn('', () => setLike(!q.liked));
      const paint = () => { like.className = q.liked ? 'liked' : ''; like.replaceChildren(icon('liked'), el('small', '', q.likes)); };
      paint();
      const action = (key, label, fn) => { const b = btn('', fn); b.setAttribute('aria-label', label); b.append(icon(key)); return b; };
      side.append(like, action('share', 'Share', () => share(q)));
      if (mine) side.append(action('trash', 'Delete', async () => { if (confirm('Delete this quote?')) { await call('discDelete', { qid: q.id }); p.remove(); } }));
      c.querySelector('.dv-body').append(side);
      const who = el('b', '', name(q.by));
      who.append(el('small', '', '@' + q.by));
      foot.append(picture(el('div', 'dv-pfp'), q.by, initial(q.by)), who);
      if (!mine) {
        const curse = btn('', async () => {
          const was = states[q.by];
          const remove = was === 'sent' || was === 'friends'; // press again to remove
          if (was === 'friends' && !confirm(`Remove ${name(q.by)} from friends?`)) return;
          const set = (state) => { if (state) states[q.by] = state; else delete states[q.by]; note(q.by, state || ''); shows.forEach((paint) => paint()); };
          set(guess(was));
          try {
            if (remove) { await call('discUnfriend', { to: q.by }); dropFriend(q.by); return; }
            const next = (await call('discFriend', { qid: q.id })).state;
            set(next);
            if (next === 'friends') addFriends([q.by]);
          } catch (e) { set(was); throw e; }
        }, 'dv-curse');
        const show = () => { curse.className = 'dv-curse ' + (states[q.by] || ''); curse.replaceChildren(icon('spark'), curseLabel(q.by)); };
        shows.push(show);
        show();
        const dots = btn('⋮', () => menu(q, p), 'dv-dots');
        dots.setAttribute('aria-label', 'More');
        foot.append(curse, dots);
      }
      c.append(foot);
      const bar = el('div', 'dv-dot');
      bar.append(...Array.from({ length: 5 }, () => el('i')));
      p.append(c, bar);
      let tapped = 0; // two quick taps like the quote (phones do not always send dblclick)
      p.onclick = (e) => {
        if (e.target.closest('button')) return;
        const now = Date.now();
        if (now - tapped > 350) { tapped = now; return; }
        tapped = 0;
        const heart = el('span', 'dv-heart'), r = p.getBoundingClientRect();
        heart.append(icon('liked'));
        heart.style.left = e.clientX - r.left + 'px';
        heart.style.top = e.clientY - r.top + 'px';
        p.style.position = 'relative';
        p.append(heart);
        setTimeout(() => heart.remove(), 900);
        if (!q.liked) setLike(true).catch(fail);
      };
      return p;
    }

    async function more() {
      if (busy || next === null) return;
      busy = true;
      try {
        const d = await call('discFeed', { sort, offset: next });
        next = d.next;
        let items = d.items;
        if (pin) { // opened from a notification: that quote goes first
          const want = pin; pin = null;
          try { const q = await call('discGet', { qid: want }); items = [q, ...items.filter((x) => x.id !== q.id)]; }
          catch { alert('That quote has expired'); }
        }
        await loadPics(items.flatMap((q) => [q.of, q.by]));
        const pages = items.map(page);
        box.append(...pages);
        pages.forEach((p) => watch.observe(p));
        [...box.querySelectorAll('.dv-dot')].forEach((bar, n) => bar.children[n % 5].classList.add('on'));
        if (!box.children.length) box.append(el('div', 'dv-page dv-note', 'No quotes yet. Long press a message and tap Quote.'));
      } catch (e) { fail(e); } finally { busy = false; }
    }
    let last = 0;
    box.onscroll = () => {
      const top = box.scrollTop, move = top - last;
      if (Math.abs(move) > 24) { // the header floats over the feed, so cards never resize
        v.querySelector('.dv-nav').classList.toggle('away', move > 0 && top > 40);
        last = top;
      }
      if (top + box.clientHeight * 2 > box.scrollHeight) more();
    };
    more();
  }

  async function curses() {
    const v = screen(), list = el('div', 'dv-list');
    header(v, 'curses');
    v.append(list);
    const [f, blocked] = await Promise.all([call('discFriends'), call('discBlocks')]).catch((e) => { fail(e); return []; });
    if (!f) return;
    addFriends(f.friends);
    const section = (title, ids, actions) => {
      list.append(el('h3', '', title));
      if (!ids.length) list.append(el('div', 'dv-note', 'Nobody yet'));
      for (const id of ids) {
        const item = el('div', 'dv-item');
        item.append(el('span', '', name(id)), ...actions.map(([label, t]) => btn(label, async () => { await call(t, { to: id }); if (t === 'discFriend') addFriends([id]); else if (t === 'discUnfriend') dropFriend(id); curses(); })));
        list.append(item);
      }
    };
    section('Waiting for you', f.received, [['Curse back', 'discFriend'], ['Decline', 'discUnfriend']]);
    section('Friends', f.friends, [['Remove', 'discUnfriend']]);
    section('Sent', f.sent, [['Cancel', 'discUnfriend']]);
    section('Blocked', blocked, [['Unblock', 'discUnblock']]);
  }

  // For the chat menu: 'friends', 'sent', 'received' or ''. peek answers at once from the last server reply (null if none yet)
  let known = null, live = null;
  const peek = (id) => known && (known[id] || '');
  const guess = (state) => state === 'friends' || state === 'sent' ? '' : state === 'received' ? 'friends' : 'sent';
  const note = (id, state) => { if (known) known[id] = state; };
  function remember(f) {
    known = {};
    for (const k of ['sent', 'received', 'friends']) for (const id of f?.[k] || []) known[id] = k;
  }
  async function refresh() {
    const f = await call('discFriends');
    addFriends(f?.friends || []);
    call('discInbox').then((items) => (items || []).forEach(gotPost)).catch(() => {}); // posts that came while the app was closed
  }
  async function toggle(id, state) {
    note(id, guess(state)); // show the change now, undo it if the server says no
    try {
      if (state === 'friends' || state === 'sent') { await call('discUnfriend', { to: id }); note(id, ''); dropFriend(id); return; }
      const next = (await call('discFriend', { to: id })).state;
      note(id, next);
      if (next === 'friends') addFriends([id]);
    } catch (e) { note(id, state); throw e; }
  }

  // The server tells the other phone at once when a curse is sent, accepted or removed
  function event(m) {
    if (typeof m?.from !== 'string') return;
    if (m.t === 'discPostEvent') return gotPost(m);
    const state = ['friends', 'sent', 'received'].includes(m.state) ? m.state : '';
    note(m.from, state);
    if (live) { if (state) live.states[m.from] = state; else delete live.states[m.from]; live.shows.forEach((paint) => paint()); }
    if (state === 'friends') addFriends([m.from]);
    else if (state === 'received') gotCurse(m.from, { at: m.at || Date.now(), quote: m.quote || null });
    else dropFriend(m.from);
  }

  return { compose, sharePfp, peek, guess, refresh, toggle, event, open: (qid) => feed('suggested', typeof qid === 'string' ? qid : null) };
}
