import { trustedGifUrl } from './gif.js';

const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// Renders a validated GIF. referrerpolicy keeps the page address from being sent to the provider.
export function renderGif(g, onLoad) {
  const img = make('img', { alt: 'GIF', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
  if (g.w && g.h) { img.width = g.w; img.height = g.h; }
  img.onload = () => onLoad?.();
  img.onerror = () => img.replaceWith(make('span', { textContent: 'GIF unavailable' }));
  if (trustedGifUrl(g.url)) img.src = g.url;
  return img;
}

// Bottom sheet with search + trending, two-column layout where every GIF keeps its own shape.
// search(query, page) → { items: [{ url, preview, w, h }], hasNext }. onPick receives the chosen item.
export function createGifPicker({ search, onPick, onError = console.error }) {
  const input = make('input', { type: 'search', placeholder: 'Search GIFs', autocomplete: 'off', enterKeyHint: 'search' });
  const cols = [make('div', { className: 'gifcol' }), make('div', { className: 'gifcol' })];
  const grid = make('div', { className: 'gifgrid' });
  const status = make('span', { className: 'gifstatus' });
  const more = make('button', { textContent: 'More', hidden: true });
  const foot = make('div', { className: 'giffoot' });
  const card = make('div', { className: 'card' });
  const sheet = make('div', { id: 'gifSheet', hidden: true });
  grid.append(...cols);
  foot.append(status, more, make('small', { textContent: 'Powered by KLIPY' }));
  card.append(input, grid, foot);
  sheet.append(card);
  document.body.append(sheet);

  let query = '', page = 1, token = 0, timer, count = 0, heights = [0, 0];

  // each new GIF goes into the shorter column, so the two columns stay even
  function cell(g) {
    const ratio = g.w && g.h ? g.h / g.w : 1;
    const b = make('button', { className: 'gifcell', type: 'button' });
    b.style.aspectRatio = g.w && g.h ? `${g.w} / ${g.h}` : '1 / 1';
    b.append(make('img', { src: g.preview, alt: 'GIF', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' }));
    b.onclick = () => { close(); Promise.resolve(onPick(g)).catch(onError); };
    const i = heights[0] <= heights[1] ? 0 : 1;
    heights[i] += ratio;
    cols[i].append(b);
  }

  async function load(reset) {
    const mine = ++token; // a newer search makes older answers be ignored
    if (reset) { page = 1; count = 0; heights = [0, 0]; cols.forEach((c) => c.replaceChildren()); grid.scrollTop = 0; }
    status.textContent = 'Loading…'; more.hidden = true;
    try {
      const r = await search(query, page);
      if (mine !== token) return;
      r.items.forEach(cell);
      count += r.items.length;
      more.hidden = !r.hasNext;
      status.textContent = count ? '' : 'No GIFs found';
    } catch (e) {
      if (mine !== token) return;
      status.textContent = e.message;
    }
  }

  function close() { sheet.hidden = true; token++; clearTimeout(timer); }
  function open(text = '') {
    input.value = query = text;
    sheet.hidden = false;
    load(true);
    input.focus();
  }

  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = input.value.trim(); load(true); }, 350);
  };
  more.onclick = () => { page++; load(false); };
  sheet.onclick = (e) => e.target === sheet && close();
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !sheet.hidden && close());

  return { open, close };
}
