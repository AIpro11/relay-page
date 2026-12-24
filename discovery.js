// Quote discovery: card editor, vertical feed, curses (friend requests) and blocking.
const BG = { dark: ['🌑 Classic dark', '#0a0a0a', '#0a0a0a'], light: ['☀️ Light', '#f5f4f0', '#f5f4f0'], aurora: ['🌌 Aurora gradient', '#2d145f', '#7d5aff'], sunset: ['🌅 Sunset gradient', '#370a2d', '#e65037'], ocean: ['🌊 Ocean gradient', '#051428', '#19827d'] };
const FONT = { classic: ['Classic', 'system-ui,sans-serif'], serif: ['Serif', 'Georgia,serif'], mono: ['Typewriter', 'ui-monospace,monospace'], hand: ['Handwritten', 'cursive'] };
const INK = ['', '#ffd84d', '#7ee7ff', '#ff9ad5'];
const CSS = `.dv{position:fixed;inset:0;z-index:60;background:#0d0820;color:#fff;display:flex;flex-direction:column;font:16px system-ui,sans-serif;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.dv button,.dv select{font:inherit;color:#fff;background:#2b1a5e;border:1px solid #8b5cf666;border-radius:12px;padding:10px 14px;margin:0;width:auto;box-shadow:none}
.dv button.on{background:#5865f2}
.dv-top{display:flex;gap:6px;overflow-x:auto;padding:8px;flex:none}.dv-top button{flex:none}
.dv-feed{flex:1;overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior:contain}
.dv-page{height:100%;box-sizing:border-box;scroll-snap-align:start;scroll-snap-stop:always;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:12px}
.dv-card{position:relative;border-radius:22px;min-height:46%;max-height:75%;overflow:auto;display:flex;align-items:center;padding:28px 22px;box-sizing:border-box;text-align:center;justify-content:flex-end}
.dv-card.flip{justify-content:flex-start}.dv-card::before{content:'“';font-size:110px;opacity:.25;position:absolute;left:18px;top:6px}.dv-card.flip::before{left:auto;right:18px}
.dv-q{width:80%;white-space:pre-wrap;overflow-wrap:anywhere;font-size:clamp(19px,6vw,30px);line-height:1.4;margin:auto 0}.dv-q.long{font-size:18px}.dv-q small{display:block;margin-top:14px;font-size:15px;opacity:.75}
.dv-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.dv-note{text-align:center;opacity:.7;font-size:13px}
.dv-list{padding:12px;overflow-y:auto}.dv-item{display:flex;gap:8px;align-items:center;margin:8px 0}.dv-item span{flex:1}`;

export function createDiscovery({ relay, me, name, log }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text ?? '' });
  const call = (t, data) => { const r = relay(); return r ? r.adminCall(t, data, 12000) : Promise.reject(new Error('Join first in Settings')); };
  const fail = (e) => { log('Error: ' + e.message); alert(e.message); };
  const btn = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = () => Promise.resolve(fn(b)).catch(fail); return b; };
  const row = (...kids) => { const d = el('div', 'dv-row'); d.append(...kids); return d; };
  const screen = () => { document.querySelector('.dv')?.remove(); const v = el('div', 'dv'); document.body.append(v); return v; };

  function card(q) {
    const s = q.style || {}, bg = BG[s.bg] || BG.ocean, c = el('div', 'dv-card' + (s.flip ? ' flip' : ''));
    c.style.background = `linear-gradient(135deg,${bg[1]},${bg[2]})`;
    c.style.color = INK[s.ink] || (s.bg === 'light' ? '#111' : '#fff');
    const t = el('div', 'dv-q' + (q.text.length > 160 ? ' long' : ''), q.text);
    t.style.fontFamily = (FONT[s.font] || FONT.classic)[1];
    t.style.fontWeight = s.bold ? 700 : 400;
    if (q.said) t.append(el('small', '', '— ' + q.said));
    c.append(t);
    return c;
  }

  function compose(text, said) {
    const v = screen(), style = { bg: 'ocean', font: 'classic', ink: 0, flip: false, bold: true };
    const q = { text: text.slice(0, 400), said, style }, page = el('div', 'dv-page');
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
        el('div', 'dv-note', 'Posts are public to everyone on this relay and are not encrypted.'));
    }
    v.append(row(btn('✕ Close', () => v.remove())), page);
    draw();
  }

  function header(v, current) {
    const top = el('div', 'dv-top');
    top.append(btn('✕', () => v.remove()), ...[['suggested', 'For you'], ['new', 'New'], ['top', 'Top'], ['liked', 'Liked'], ['mine', 'Mine']]
      .map(([k, label]) => btn(label, () => feed(k), k === current ? 'on' : '')), btn('Curses', curses, current === 'curses' ? 'on' : ''));
    v.append(top);
  }

  async function feed(sort = 'suggested') {
    const v = screen(), box = el('div', 'dv-feed');
    header(v, sort);
    v.append(box);
    let next = 0, busy = false, states = {};
    const friends = await call('discFriends').catch(() => null);
    for (const k of ['friends', 'sent', 'received']) for (const id of friends?.[k] || []) states[id] = k;
    const curseLabel = (id) => ({ friends: '🤝 Friends', sent: '⏳ Cursed', received: '🪄 Curse back' })[states[id]] || '🪄 Curse';

    function page(q) {
      const p = el('div', 'dv-page'), mine = q.by === me();
      const like = btn('', async () => { Object.assign(q, await call(q.liked ? 'discUnlike' : 'discLike', { qid: q.id })); paint(); });
      const paint = () => { like.textContent = (q.liked ? '❤️ ' : '🤍 ') + q.likes; };
      paint();
      const extra = mine
        ? [btn('🗑️ Delete', async () => { if (confirm('Delete this quote?')) { await call('discDelete', { qid: q.id }); p.remove(); } })]
        : [btn(curseLabel(q.by), async (b) => { states[q.by] = (await call('discFriend', { qid: q.id })).state; b.textContent = curseLabel(q.by); }),
          btn('🙈 Not for me', async () => { await call('discHide', { qid: q.id }); p.remove(); }),
          btn('🚫 Block', async () => { if (confirm('Block this person in Discovery?')) { await call('discBlock', { qid: q.id }); feed(sort); } })];
      p.append(el('div', 'dv-note', 'Posted by ' + name(q.by)), card(q), row(like, ...extra));
      return p;
    }

    async function more() {
      if (busy || next === null) return;
      busy = true;
      try {
        const d = await call('discFeed', { sort, offset: next });
        next = d.next;
        box.append(...d.items.map(page));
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

  return { compose, open: () => feed() };
}
