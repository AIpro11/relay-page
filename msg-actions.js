// Long-press on a message + the small action menu. No app logic in here:
// index.html decides which actions to show and what each one does.

const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// Touch: hold ~0.5 s without moving (moving means the person is scrolling). Mouse: right click.
export function onLongPress(node, fire, ms = 500) {
  let timer, x = 0, y = 0, fired = false;
  const cancel = () => clearTimeout(timer);
  node.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    fired = false; x = e.clientX; y = e.clientY;
    timer = setTimeout(() => { fired = true; fire(); }, ms);
  });
  node.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel(); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(type, cancel);
  node.addEventListener('contextmenu', (e) => { // phones also fire this on a long press: open only once
    e.preventDefault(); cancel();
    if (!fired) fire();
    fired = true;
  });
}

// Bottom menu. open([{ label, danger?, run }]) shows one button per action plus Cancel.
export function createActionSheet() {
  const card = make('div', { className: 'card' });
  const sheet = make('div', { id: 'msgSheet', hidden: true });
  sheet.append(card);
  document.body.append(sheet);
  const close = () => { sheet.hidden = true; };
  sheet.onclick = (e) => e.target === sheet && close();
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !sheet.hidden && close());
  return {
    close,
    open(actions) {
      card.replaceChildren(...actions.map((a) => {
        const b = make('button', { type: 'button', textContent: a.label, className: a.danger ? 'danger' : '' });
        b.onclick = () => { close(); a.run(); };
        return b;
      }), make('button', { type: 'button', textContent: 'Cancel', onclick: close }));
      sheet.hidden = false;
    },
  };
}
