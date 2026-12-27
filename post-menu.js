// Bottom sheet behind the three dots on a Discovery post. It takes its colours from that post's background.
const CSS = `
#postMenu{position:fixed;inset:0;z-index:61;display:flex;align-items:flex-end;justify-content:center;background:#0006;font:16px system-ui,sans-serif;padding:0 10px calc(10px + env(safe-area-inset-bottom))}
#postMenu .sheet{width:100%;max-width:540px;box-sizing:border-box;padding:12px;display:flex;flex-direction:column;gap:9px;border-radius:30px;border:1px solid color-mix(in srgb,var(--accent) 70%,transparent);animation:pmUp .22s ease-out}
@keyframes pmUp{from{transform:translateY(40px);opacity:0}}
#postMenu .grip{width:40px;height:5px;margin:0 auto 3px;border-radius:3px;background:var(--accent)}
#postMenu button{display:flex;align-items:center;gap:22px;width:100%;min-height:58px;margin:0;padding:10px 22px;box-sizing:border-box;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 22%,transparent);background:color-mix(in srgb,currentColor 9%,transparent);color:inherit;font:600 17px/1.25 system-ui,sans-serif;text-align:left;box-shadow:none}
#postMenu button small{display:block;font-size:13px;font-weight:400;opacity:.75}
#postMenu button.danger{background:#e0245e2e;border-color:#e0245e80}
#postMenu svg{width:28px;height:28px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#postMenu .danger svg{stroke:#ff3b4f}
`;
const ICON = {
  hide: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6zM4 4l16 16',
  block: 'M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.800 12.800',
  cancel: 'M6 6l12 12M18 6L6 18',
};

// colors: the post's [name, from, to] theme. light: true for the light theme.
export function openPostMenu({ colors, light, onHide, onBlock, onError }) {
  if (!document.getElementById('postMenuCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'postMenuCss', textContent: CSS }));
  document.getElementById('postMenu')?.remove();
  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls || '' });
  const shade = el('div'), sheet = el('div', 'sheet'), close = () => shade.remove();
  shade.id = 'postMenu';
  const [, from, to] = colors;
  sheet.style.background = light ? from : `linear-gradient(#0d0820b3,#0d0820cc),linear-gradient(135deg,${from},${to}),#0d0820`;
  sheet.style.color = light ? '#111' : '#fff';
  sheet.style.setProperty('--accent', light ? '#777' : `color-mix(in srgb,${to} 65%,#fff)`);
  const item = (icon, title, note, fn, cls) => {
    const b = el('button', cls), label = el('span');
    b.type = 'button';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[icon]}"/></svg>`;
    label.textContent = title;
    if (note) label.append(Object.assign(el('small'), { textContent: note }));
    b.append(label);
    b.onclick = () => { close(); Promise.resolve(fn?.()).catch(onError); };
    return b;
  };
  sheet.append(el('div', 'grip'),
    item('hide', 'Not for me', 'Show fewer posts like this', onHide),
    item('block', 'Block', 'Stop seeing posts from this user', onBlock, 'danger'),
    item('cancel', 'Cancel'));
  shade.append(sheet);
  shade.onclick = (e) => { if (e.target === shade) close(); };
  document.body.append(shade);
}
