// Mascot: a floating chip (and a bigger modal) that shows what a friend is doing.
//   offline            -> sleep
//   online             -> idle
//   listening to music -> listening  (the friend sets this by hand in Settings)
//   in a voice channel -> speaking
export const STATES = {
  idle:      { n: 'Online',             s: 'Chilling, free to chat', r: ['#b45cff', '#ff4fa8'] },
  listening: { n: 'Listening',          s: 'Vibing to music',        r: ['#a65cff', '#ff4fd8'] },
  speaking:  { n: 'In voice channel',   s: 'Talking in VC',          r: ['#b45cff', '#ff4fd0'] },
  thinking:  { n: 'Thinking',         s: 'Waiting on a reply', r: ['#8f5cff', '#ff35c8'] },
  error:     { n: 'Error',            s: 'Upload failed',      r: ['#ff3b6b', '#ff7a3b'] },
  dnd:       { n: 'Do not disturb',   s: 'Focusing right now',   r: ['#a63cff', '#ff25d0'], d: ['#ffd9f2', '#ff66c8', '#ff8c66'] },
  away:      { n: 'Idle',             s: 'Away for a bit', r: ['#3b6bff', '#8a5cff'], d: ['#fff', '#b57cff', '#6a6bff'] },
  offline:   { n: 'Offline',            s: 'Disconnected',           r: ['#3b6bff', '#8a5cff'], d: ['#fff', '#b57cff', '#6a6bff'] },
  sleep:     { n: 'Sleeping',           s: 'Resting / Dozing',   r: ['#3b6bff', '#8a5cff'], d: ['#fff', '#b57cff', '#6a6bff'] },
};
const INK = '#12081c';
const ICON = { idle: '🟢', listening: '🎧', speaking: '🔊', sleep: '🌙', offline: '📴', thinking: '🧠', error: '⚠️', dnd: '🌙' };

const CSS = `
#mcFloat{position:fixed;z-index:14;left:50%;top:0;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;pointer-events:none;color:#fff;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
#mcFloat[hidden]{display:none}
#mcStage{width:60px;height:60px;pointer-events:auto;cursor:grab;touch-action:none;filter:drop-shadow(0 6px 14px #0008);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#mcStage.drag{cursor:grabbing}
#mcFloat,#mcFloat *{-webkit-tap-highlight-color:transparent!important;outline:none!important;user-select:none;-webkit-user-select:none;-webkit-user-drag:none}
#mcFloat ::selection{background:transparent}
#mcStage:focus,#mcStage:active,#mcStage *{outline:none;background:none;border:0;box-shadow:none}
#mcStage *{pointer-events:none}
#mcStage svg{width:100%;height:100%;overflow:visible;display:block}
.mc-m{transform-box:view-box;transform-origin:100px 100px}
.mc-idle{animation:mcBreathe 4s ease-in-out infinite}
.mc-sleep{animation:mcSway 5.8s ease-in-out infinite}
@keyframes mcSway{0%,100%{transform:translateY(0) rotate(-1.2deg)}35%{transform:translateY(2px) rotate(1.4deg) scale(1.015,.99)}68%{transform:translateY(1px) rotate(-.5deg) scale(.995,1.01)}}
.mc-offline{animation:mcSettle .9s cubic-bezier(.2,.75,.25,1) both}
@keyframes mcSettle{0%{transform:scale(1,1)}22%{transform:scale(1.12,.82)}48%{transform:scale(.94,1.06)}72%{transform:scale(1.035,.96)}100%{transform:scale(1,1)}}
.mc-open,.mc-shut{transition:opacity .17s ease}
.mc-offline .mc-shut,.mc-sleep .mc-open{opacity:0}
.mc-offline .settled .mc-shut,.mc-sleep .awake .mc-open{opacity:1}
.mc-offline .settled .mc-open,.mc-sleep .awake .mc-shut{opacity:0}
.mc-listening{animation:mcTilt 2.2s ease-in-out infinite}
.mc-speaking{animation:mcPulse .7s ease-in-out infinite}
.mc-error{animation:mcShake .6s ease-in-out 3}
@keyframes mcShake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-4px)}40%,80%{transform:translateX(4px)}}
.mc-tc{opacity:0}
.mc-face.bl .mc-to{opacity:0}
.mc-face.bl .mc-tc{opacity:1}
.mc-look{transform-box:view-box;transform-origin:100px 100px}
.mc-listening .mc-look{animation:mcCounter 2.2s ease-in-out infinite}
.mc-sq{transform-box:view-box;transform-origin:100px 145px;animation:mcJelly 3.6s ease-in-out infinite}
.mc-sq.go{animation:mcSquish .55s ease-out}
.mc-blink{transform-box:fill-box;transform-origin:center;transition:transform .07s}
.mc-face.bl .mc-blink{transform:scaleY(.08)}
.mc-bar{transform-box:fill-box;transform-origin:50% 100%;transition:transform .14s ease-out;filter:drop-shadow(0 0 3px #ff78c8e6)}
.mc-wv{animation:mcWave 1s ease-in-out infinite}
.mc-fl{animation:mcFloat 3s ease-in-out infinite}
@keyframes mcBreathe{50%{transform:scale(1.03)}}
@keyframes mcPulse{50%{transform:scale(1.035)}}
@keyframes mcTilt{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}
@keyframes mcCounter{0%,100%{transform:rotate(8deg)}50%{transform:rotate(-8deg)}}
@keyframes mcWave{0%,100%{opacity:.2}50%{opacity:1}}
@keyframes mcFloat{50%{transform:translateY(-4px);opacity:.6}}
@keyframes mcJelly{0%,100%{transform:scale(1,1)}25%{transform:scale(1.04,.96)}50%{transform:scale(.98,1.03)}75%{transform:scale(1.02,.98)}}
@keyframes mcSquish{0%{transform:scale(1,1)}20%{transform:scale(1.18,.8)}45%{transform:scale(.9,1.13)}65%{transform:scale(1.06,.95)}85%{transform:scale(.98,1.02)}100%{transform:scale(1,1)}}
.mc-ring{transition:stroke .8s}
.mc-dnd .mc-sq:not(.go){animation:none}
.mc-dnd .mc-face{animation:mcNod 2.6s ease-in-out infinite}
.mc-dnd .mc-band{animation:mcBob 2.6s ease-in-out .06s infinite}
.mc-dnd .mc-scarf{animation:mcBob 2.6s ease-in-out .12s infinite}
@keyframes mcNod{0%,100%{transform:translateY(-6px)}50%{transform:translateY(4px)}}
@keyframes mcBob{0%,100%{transform:translateY(-3px)}50%{transform:translateY(3px)}}
@media (prefers-reduced-motion:reduce){.mc-face,.mc-band,.mc-scarf,.mc-m,.mc-look,.mc-sq,.mc-blink,.mc-bar,.mc-wv,.mc-fl{animation:none!important}}
`;

const eye = (x) => `<g class="mc-blink"><ellipse cx="${x}" cy="90" rx="5.5" ry="9" fill="${INK}"/><circle cx="${x + 1.5}" cy="85.5" r="2.2" fill="#fff"/></g>`;
const sleepEye = (x) => `<path d="M${x - 10} 92Q${x} 104 ${x + 10} 92" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;

function barsMarkup() {
  let s = '';
  for (let i = 0; i < 21; i++) {
    const t = i / 20, h = 16 + 25 * (1 - Math.pow(Math.abs(2 * t - 1), 1.1)), a = (145 - t * 110) * Math.PI / 180;
    const x = 100 + 86 * Math.cos(a) - 2.5, y = 100 + 86 * Math.sin(a) - h;
    s += `<rect class="mc-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="5" height="${h.toFixed(1)}" rx="2.5" fill="hsl(${((305 + t * 105) % 360).toFixed(0)},100%,58%)"/>`;
  }
  return s;
}

// Half-lidded eye with an angled brow; swaps to a closed curve while blinking
const thinkEye = (x, a, b, y1, y2, y) => `<path class="mc-to" d="M${x - 5.8} ${y1 + 2.1}Q${x - 6.4} ${y1 + 2.1} ${x - 6.4} ${y1 + 5.2}L${x - 6.4} ${y - 3.2}Q${x - 6.4} ${y + 6} ${x} ${y + 7.5}Q${x + 6.4} ${y + 6} ${x + 6.4} ${y - 3.2}L${x + 6.4} ${y2 + 5.2}Q${x + 6.4} ${y2 + 2.1} ${x + 5.8} ${y2 + 2.1}Z" fill="${INK}"/>`
  + `<path class="mc-to" d="M${a} ${y1}L${b} ${y2}" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/>`
  + `<path class="mc-tc" d="M${x - 5.8} ${y + 1}Q${x} ${y + 4} ${x + 5.8} ${y + 1}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;

// Do not disturb: headphones, muted bell and a scarf with a moon
const DND_GEAR = `<g class="mc-band"><path d="M46 86C50 52 74 39 100 39S148 52 154 80" fill="none" stroke="#7b3aa8" stroke-width="7" stroke-linecap="round"/><path d="M46 85C50 51 74 37.5 100 37.5S148 51 154 79" fill="none" stroke="#d58cf0" stroke-width="1.6" stroke-linecap="round"/>
<rect x="33" y="85" width="13" height="32" rx="6.5" fill="#ff3fb0"/><rect x="39" y="82" width="15" height="38" rx="7.5" fill="#4a1b70" stroke="#9b4fd0" stroke-width="2"/>
<path d="M141 80Q144 73 155 76Q171 80 171 96Q171 114 150 117Q139 118 139 105Z" fill="#3b145c" stroke="#9b4fd0" stroke-width="2.5"/><path d="M146 102Q150 98 150 92Q150 85 156 85Q162 85 162 92Q162 98 166 102Z" fill="#d7a6ee"/><circle cx="156" cy="104.5" r="2.5" fill="#d7a6ee"/><path d="M147 106L165 87" stroke="#ff1f75" stroke-width="3" stroke-linecap="round"/></g>
<g class="mc-scarf"><path d="M51 121Q53 117 60 120L103 134Q128 122 144 120Q153 119 150 130L148 143Q146 149 135 153L98 167Q90 170 81 163L55 140Q48 134 51 121Z" fill="#2c0f49" stroke="#8b35b8" stroke-width="2.5" stroke-linejoin="round"/><path d="M57 138Q76 148 92 147Q121 135 149 124" fill="none" stroke="#a945cf" stroke-width="3" stroke-linecap="round"/><path d="M92 168L140 151Q148 147 149 139" fill="none" stroke="#ff3fc0" stroke-width="2" stroke-linecap="round"/><path d="M126 131A8 8 0 1 0 133 144A7 7 0 0 1 126 131Z" fill="#ff9a5a"/></g>`;
const dndEye = (x) => `<path d="M${x - 13} 99Q${x} 106 ${x + 13} 99Q${x + 8} 111 ${x} 111Q${x - 8} 111 ${x - 13} 99Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;

const FACE = {
  dnd: () => dndEye(77) + dndEye(121) + `<path d="M95.5 111L102.5 118M102.5 111L95.5 118" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
  away: () => FACE.sleep(),
  thinking: () => thinkEye(85, 74, 96, 82.5, 81, 91) + thinkEye(126, 118, 134, 80.5, 79, 90)
    + '<text class="mc-fl" x="158" y="52" font-size="32" font-weight="800" fill="#fff" text-anchor="middle">?</text>'
    + [0, 1, 2].map((i) => `<circle class="mc-wv" cx="${157 + i * 10}" cy="136" r="3.2" fill="#fff" style="animation-delay:${i * .3}s"/>`).join(''),
  error: () => eye(84) + eye(116)
    + `<path d="M72 80L94 74M128 80L106 74" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><circle cx="160" cy="44" r="12" fill="#ff3b3b"/><text x="160" y="50" font-size="17" font-weight="800" fill="#fff" text-anchor="middle">!</text>`,
  idle: () => eye(84) + eye(116),
  listening: () => eye(84) + eye(116),
  speaking: () => eye(84) + eye(116)
    + '<path class="mc-wv" d="M146 88Q156 100 146 112" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
    + '<path class="mc-wv" d="M156 80Q172 100 156 120" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" style="animation-delay:.25s"/>',
  offline: () => `<g class="mc-open">${eye(84)}${eye(116)}</g><g class="mc-shut">${sleepEye(84)}${sleepEye(116)}</g>`,
  sleep: () => `<g class="mc-open">${eye(84)}${eye(116)}</g><g class="mc-shut">${sleepEye(84)}${sleepEye(116)}</g>`
    + '<text class="mc-fl" x="150" y="58" font-size="24" font-weight="800" fill="#6fd3ff">Z</text>'
    + '<text class="mc-fl" x="166" y="44" font-size="13" font-weight="800" fill="#6fd3ff" style="animation-delay:.6s">z</text>',
};

let uid = 0;
const roots = []; // every drawn mascot, so one timer blinks them all

// One mascot drawn into `host`. Returns { set(state) }.
function draw(host) {
  const u = 'mc' + ++uid;
  host.innerHTML = `<svg viewBox="0 0 200 200" role="img" aria-label="Mascot"><defs>
    <linearGradient id="${u}d" x1="0" y1="0" x2="1" y2="1"><stop class="d1" offset="0" stop-color="#fff"/><stop class="d2" offset=".5" stop-color="#ff7ac8"/><stop class="d3" offset="1" stop-color="#ffa03a"/></linearGradient>
    </defs><circle cx="100" cy="100" r="95" fill="#000"/>
    <g class="mc-m"><g class="mc-sq"><rect x="55" y="55" width="90" height="90" rx="24" fill="url(#${u}d)" transform="rotate(45 100 100)"/>
    <g class="mc-look"><g class="mc-face"></g></g><g class="mc-gear"></g></g></g><circle class="mc-ring" cx="100" cy="100" r="95" fill="none" stroke="#c43cff" stroke-width="5"/><g class="mc-bars"></g></svg>`;
  const q = (s) => host.querySelector(s);
  const m = q('.mc-m'), face = q('.mc-face'), look = q('.mc-look'), sq = q('.mc-sq'), bars = q('.mc-bars');
  let cur = '';
  let timer;
  // Sleeping: briefly wake, glance around three times, then close the eyes again
  function doze(n) {
    const wake = n < 3;
    face.classList.toggle('awake', wake);
    look.style.transform = wake ? `translate(${(Math.random() * 9 - 4.5).toFixed(1)}px,${(Math.random() * 5 - 2.5).toFixed(1)}px)` : '';
    timer = setTimeout(doze, wake ? 420 + Math.random() * 380 : 2600 + Math.random() * 2400, wake ? n + 1 : 0);
  }
  const api = {
    face, bars,
    get state() { return cur; },
    set(k) {
      if (!STATES[k] || k === cur) return;
      cur = k;
      const d = STATES[k].d || ['#fff', '#ff7ac8', '#ffa03a'];
      face.innerHTML = FACE[k]();
      face.classList.remove('awake', 'settled');
      q('.mc-gear').innerHTML = k === 'dnd' ? DND_GEAR : '';
      const ring = q('.mc-ring'), tone = STATES[k].r[0]; // ring takes the state's colour
      ring.setAttribute('stroke', tone);
      ring.style.filter = `drop-shadow(0 0 6px ${tone})`;
      clearTimeout(timer);
      if (k === 'offline') timer = setTimeout(() => face.classList.add('settled'), 560);
      if (k === 'sleep') timer = setTimeout(doze, 450, 0);
      bars.innerHTML = k === 'listening' ? barsMarkup() : '';
      m.setAttribute('class', 'mc-m mc-' + k);
      look.style.transform = '';
      ['d1', 'd2', 'd3'].forEach((c, i) => q('.' + c).setAttribute('stop-color', d[i]));
      sq.classList.remove('go'); void sq.getBoundingClientRect(); sq.classList.add('go');
      sq.onanimationend = (e) => e.animationName === 'mcSquish' && sq.classList.remove('go');
    },
    aim(x, y) { if (!['listening', 'sleep', 'offline', 'dnd'].includes(cur)) look.style.transform = `translate(${(x * 5).toFixed(1)}px,${(y * 4).toFixed(1)}px)`; },
    squish() { sq.classList.remove('go'); void sq.getBoundingClientRect(); sq.classList.add('go'); },
  };
  host.onclick = null;
  roots.push(api);
  return api;
}

let started = false;
function startLoops() {
  if (started) return; started = true;
  (function blink() { // shared blink
    roots.forEach((r) => r.face.classList.add('bl'));
    setTimeout(() => roots.forEach((r) => r.face.classList.remove('bl')), 150);
    setTimeout(blink, 1800 + Math.random() * 3000);
  })();
  setInterval(() => { // music bars bounce only while a listening mascot is on screen
    for (const r of roots) {
      const els = r.bars.children;
      if (!els.length || !r.bars.isConnected || r.bars.closest('[hidden]')) continue;
      const t = Date.now() / 1000;
      for (let i = 0; i < els.length; i++) {
        const beat = Math.pow(Math.max(0, Math.sin(t * 7 + (i % 3))), 2);
        const v = .45 + .55 * (.5 + .5 * Math.sin(t * (1.3 + (i % 5) * .31) + i * 1.7)) + beat * .5;
        els[i].style.transform = `scaleY(${v.toFixed(2)})`;
      }
    }
  }, 110);
}

export function createMascot() {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const box = document.createElement('div');
  box.id = 'mcFloat'; box.hidden = true;
  box.innerHTML = '<div id="mcStage" role="presentation"></div>';
  document.body.append(box);
  const stage = box.querySelector('#mcStage'), m = draw(stage);
  // Starts docked at the top centre of the chat header; once dragged, it stays where you leave it
  const SIZE = 60, KEY = 'mascotDrag';
  let pos = null, drag = null; // pos: { x, y } as fractions of the free space
  try { pos = JSON.parse(localStorage.getItem(KEY)); } catch {}
  const clamp = (v, hi) => Math.max(0, Math.min(hi, v));
  // More than 4 quick taps sends it to sleep for 10 seconds
  let taps = 0, lastTap = 0, napping = null, want = 'offline';
  function tap() {
    const now = Date.now();
    taps = now - lastTap < 1500 ? taps + 1 : 1;
    lastTap = now;
    m.squish();
    if (taps <= 4) return;
    taps = 0;
    clearTimeout(napping);
    m.set('sleep');
    napping = setTimeout(() => { napping = null; m.set(want); }, 10000);
  }
  function moveTo(x, y) {
    box.style.left = `${x}px`; box.style.top = `${y}px`; box.style.transform = 'none';
  }
  function place() {
    if (pos && typeof pos.x === 'number') return moveTo(clamp(pos.x, 1) * (innerWidth - SIZE), clamp(pos.y, 1) * (innerHeight - SIZE));
    const top = document.querySelector('#chat header')?.getBoundingClientRect().top;
    box.style.top = `${Math.max(4, top || 0) + 4}px`;
  }
  window.addEventListener('resize', place);
  stage.addEventListener('pointerdown', (e) => {
    const r = stage.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
    try { stage.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return; // small wobble is still a tap
    drag.moved = true;
    const w = innerWidth - SIZE, h = innerHeight - SIZE;
    const x = clamp(e.clientX - drag.dx, w), y = clamp(e.clientY - drag.dy, h);
    pos = { x: w ? x / w : 0, y: h ? y / h : 0 };
    moveTo(x, y);
  });
  const end = (e) => {
    if (!drag) return;
    const { moved } = drag; drag = null;
    if (moved) { try { localStorage.setItem(KEY, JSON.stringify(pos)); } catch {} }
    else if (e.type === 'pointerup') tap();
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  ['contextmenu', 'selectstart', 'dragstart'].forEach((t) => stage.addEventListener(t, (e) => e.preventDefault()));
  window.addEventListener('pointermove', (e) => {
    if (box.hidden) return;
    const r = stage.getBoundingClientRect(), cl = (v) => Math.max(-1, Math.min(1, v));
    m.aim(cl((e.clientX - r.left - r.width / 2) / (innerWidth / 2)), cl((e.clientY - r.top - r.height / 2) / (innerHeight / 2)));
  });
  startLoops();
  return {
    // name: friend's display name, or null to hide. state: idle | listening | speaking | sleep ...
    update(name, st) {
      box.hidden = !name;
      if (!name) return;
      const k = STATES[st] ? st : 'offline';
      want = k;
      if (!napping || k === 'error') m.set(k);
      stage.title = `${name}: ${STATES[k].n}`;
      box.style.zIndex = name === 'You' ? 40 : ''; // your own alerts sit above the Profile screen
      place();
    },
  };
}

// Works out the mascot state from what we know about a friend
export function stateFor(online, act) {
  if (!online) return 'offline';
  return { vc: 'speaking', music: 'listening', think: 'thinking', idle: 'away', sleep: 'sleep', dnd: 'dnd' }[act] || 'idle';
}
