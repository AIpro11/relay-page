// **bold** and web links, drawn with DOM nodes only, so nothing a person writes can run as HTML.
//
// richText(node, text, { links })
//   Appends the formatted text to `node`.
//   **word** shows word in bold (an unmatched ** stays as typed).
//   links: true (default) turns http(s) addresses into tappable links; chat messages pass false.

// Emoji are drawn as small Twemoji images, so they look the same on every device, even ones whose
// system font has no glyph for them. If an image cannot load (offline), the plain character is shown.
const TWEMOJI = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/';
const EL = '(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F)\\uFE0F?\\p{Emoji_Modifier}?';
const EMOJI = new RegExp(`\\p{RI}{2}|[#*0-9]\\uFE0F?\\u20E3|${EL}(?:\\u200D${EL})*`, 'gu');

function emojiFile(ch) {
  const raw = ch.includes('\u200D') ? ch : ch.replace(/\uFE0F/g, ''); // same naming rule as Twemoji
  return [...raw].map((c) => c.codePointAt(0).toString(16)).join('-');
}

function withEmoji(node, text) {
  let last = 0, m;
  EMOJI.lastIndex = 0;
  while ((m = EMOJI.exec(text))) {
    if (m.index > last) node.append(text.slice(last, m.index));
    const img = document.createElement('img');
    img.className = 'emoji'; img.alt = m[0]; img.draggable = false;
    img.src = TWEMOJI + emojiFile(m[0]) + '.svg';
    const ch = m[0];
    img.onerror = () => img.replaceWith(ch);
    node.append(img);
    last = m.index + m[0].length;
  }
  if (last < text.length) node.append(text.slice(last));
}

const HAS_EMOJI = new RegExp(EMOJI.source, 'u');

// Replaces everything inside `node` with `text`, drawing emoji as images (used for names, statuses, previews)
export function emojiText(node, text) {
  text = String(text ?? '');
  node.textContent = '';
  if (!HAS_EMOJI.test(text)) return void (node.textContent = text);
  withEmoji(node, text);
}

const BOLD = /\*\*(.+?)\*\*/gs;
const URL_RE = /https?:\/\/[^\s<>"']+/g;

function plain(node, text, links) {
  if (!links) return void withEmoji(node, text);
  let last = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, ''); // closing punctuation is not part of the address
    withEmoji(node, text.slice(last, m.index));
    const a = document.createElement('a');
    a.href = url; a.textContent = url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
    node.append(a);
    last = m.index + url.length;
    URL_RE.lastIndex = last;
  }
  withEmoji(node, text.slice(last));
}

export function richText(node, text, { links = true } = {}) {
  let last = 0, m;
  BOLD.lastIndex = 0;
  while ((m = BOLD.exec(text))) {
    plain(node, text.slice(last, m.index), links);
    const b = document.createElement('b');
    plain(b, m[1], links);
    node.append(b);
    last = m.index + m[0].length;
  }
  plain(node, text.slice(last), links);
}

// The same text without the ** marks, for chat list previews
export const unbold = (text) => String(text).replace(BOLD, '$1');
