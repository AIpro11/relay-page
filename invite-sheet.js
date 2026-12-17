// "Add Member" sheet for the voice channel.
// Lists only people who are really online right now (from the relay's presence list).
// Nobody online → a plain text message instead of a list.
//
// members()  → array of ids that may be invited (online, not blocked, not already in the call)
// name(id)   → display name
// avatar(node, id) → fills an avatar element
// invite(id) → async, sends the invite

const CSS = `
#invSheet{position:fixed;inset:0;z-index:14;display:flex;align-items:flex-end;justify-content:center;background:#0008}
#invSheet[hidden]{display:none}
#invSheet .card{width:100%;max-width:560px;max-height:78dvh;display:flex;flex-direction:column;color:#fff;
  background:linear-gradient(160deg,#241046,#0f0c26 55%,#131a45);border:1px solid color-mix(in srgb,var(--wa,#8b5cf6) 55%,transparent);
  border-radius:30px 30px 0 0;padding:10px 16px calc(16px + env(safe-area-inset-bottom));animation:invUp .22s ease-out}
@keyframes invUp{from{transform:translateY(40px);opacity:0}}
#invSheet .grip{width:44px;height:5px;margin:0 auto 12px;border-radius:3px;background:#fff5}
#invSheet .head{display:flex;gap:14px;align-items:center;margin-bottom:12px}
#invSheet .head>div{flex:1;min-width:0}
#invSheet .head b{display:block;font-size:20px}
#invSheet .head small{opacity:.75}
#invSheet #invX{width:42px;height:42px;padding:0;border-radius:50%;background:#ffffff1a;color:#fff;font-size:18px;margin:0}
#invSheet #invQ{margin:0 0 12px;padding:13px 16px;border-radius:24px;background:#ffffff14;color:#fff;border:1.5px solid #ffffff3d;outline:0}
#invSheet #invQ::placeholder{color:#fff9}
#invSheet .cnt{display:flex;align-items:center;gap:8px;font-weight:600;margin:0 4px 8px}
#invSheet .cnt i{width:10px;height:10px;border-radius:50%;background:#23a55a}
#invSheet .list{overflow-y:auto;display:flex;flex-direction:column;gap:8px}
#invSheet .row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:18px;background:#ffffff0f;border:1px solid #ffffff22;text-align:left}
#invSheet .row .nm{flex:1;min-width:0}
#invSheet .row .nm b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#invSheet .row .nm small{opacity:.7}
#invSheet .row .wrap{position:relative;flex:none;width:46px;height:46px;border-radius:50%}
#invSheet .row .wrap::after{content:"";position:absolute;right:-1px;bottom:-1px;width:13px;height:13px;border-radius:50%;background:#23a55a;border:2px solid #141030}
#invSheet .row .go{width:auto;margin:0;padding:10px 16px;border-radius:14px;color:#fff;background:#ffffff14;border:1.5px solid var(--wa,#8b5cf6);font-weight:600}
#invSheet .row .go:disabled{opacity:.6;border-color:#ffffff40}
#invSheet .none{text-align:center;opacity:.8;padding:26px 12px}
`;

export function createInviteSheet({ members, name, avatar, invite, log = () => {} }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const t = document.createElement('template');
  t.innerHTML = `<div id="invSheet" hidden><div class="card">
    <div class="grip"></div>
    <div class="head"><div><b>Add Member</b><small>Invite someone to this voice channel</small></div>
      <button id="invX" type="button" aria-label="Close">✕</button></div>
    <input id="invQ" type="search" placeholder="Search users..." autocomplete="off">
    <div class="cnt"><i></i><span id="invCnt"></span></div>
    <div class="list" id="invList"></div></div></div>`;
  const sheet = t.content.firstElementChild;
  document.body.append(sheet);
  const $ = (s) => sheet.querySelector(s);
  const invited = new Set();
  let timer = 0, shown = '';

  function draw() {
    const term = $('#invQ').value.trim().toLowerCase();
    const all = members();
    const ids = all.filter((id) => !term || name(id).toLowerCase().includes(term));
    $('#invCnt').textContent = `Online (${all.length})`;
    const key = JSON.stringify([ids, [...invited], term]);
    if (key === shown) return; // nothing changed: keep scroll position and avoid flicker
    shown = key;
    if (!ids.length) {
      const p = document.createElement('p');
      p.className = 'none';
      p.textContent = all.length ? 'No matching users.' : 'No one is online right now.';
      return $('#invList').replaceChildren(p);
    }
    $('#invList').replaceChildren(...ids.map((id) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="wrap"><div class="av"></div></div><div class="nm"><b></b><small>Online</small></div><button type="button" class="go"></button>';
      row.querySelector('b').textContent = name(id);
      avatar(row.querySelector('.av'), id);
      const go = row.querySelector('.go');
      go.textContent = invited.has(id) ? 'Invited ✓' : 'Invite';
      go.disabled = invited.has(id);
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'Inviting…';
        try { await invite(id); invited.add(id); }
        catch (e) { log('Error: ' + (e?.message || e)); }
        shown = ''; draw();
      };
      return row;
    }));
  }

  function open() { invited.clear(); shown = ''; $('#invQ').value = ''; sheet.hidden = false; draw(); clearInterval(timer); timer = setInterval(draw, 1500); }
  function close() { sheet.hidden = true; clearInterval(timer); }
  $('#invX').onclick = close;
  $('#invQ').oninput = () => { shown = ''; draw(); };
  sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
  return { open, close, refresh: () => !sheet.hidden && draw() };
}
