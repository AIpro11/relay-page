// **bold** and web links, drawn with DOM nodes only, so nothing a person writes can run as HTML.
//
// richText(node, text, { links })
//   Appends the formatted text to `node`.
//   **word** shows word in bold (an unmatched ** stays as typed).
//   links: true (default) turns http(s) addresses into tappable links; chat messages pass false.

const BOLD = /\*\*(.+?)\*\*/gs;
const URL_RE = /https?:\/\/[^\s<>"']+/g;

function plain(node, text, links) {
  if (!links) return void node.append(text);
  let last = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, ''); // closing punctuation is not part of the address
    node.append(text.slice(last, m.index));
    const a = document.createElement('a');
    a.href = url; a.textContent = url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
    node.append(a);
    last = m.index + url.length;
    URL_RE.lastIndex = last;
  }
  node.append(text.slice(last));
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
