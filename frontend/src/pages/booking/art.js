// Drawings of the campus buildings and the walking students.
// Plain SVG built with the DOM, so it can be dropped into any container.
const NS = 'http://www.w3.org/2000/svg';
const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
function mkApi() { const G = []; return { G, R: (role, x, y, w, h) => G.push({ k: 'r', role, x, y, w, h }), P: (role, pts) => G.push({ k: 'p', role, pts }), L: (role, x1, y1, x2, y2) => G.push({ k: 'l', role, x1, y1, x2, y2 }) }; }
function mk(o, a, p) {
  if (o.k === 'r') return el('rect', Object.assign({ x: o.x, y: o.y, width: o.w, height: o.h }, a), p);
  if (o.k === 'p') return el('polygon', Object.assign({ points: o.pts.map((q) => q.join(',')).join(' ') }, a), p);
  return el('line', Object.assign({ x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2 }, a), p);
}
const GLOW = '#f4cf8a';
const glowRect = (g, x, y, w, h, delay, dur) => el('rect', { x, y, width: w, height: h, fill: GLOW, style: 'opacity:0;animation:glow ' + (dur || 3.6) + 's ease-in-out infinite;animation-delay:' + delay + 's' }, g);

function adamjee() {
  const { G, R, P, L } = mkApi();
  R('recess', 180, 106, 380, 42); R('glass', 196, 112, 350, 28);
  for (let i = 1; i < 7; i++) L('ln', 196 + i * 50, 112, 196 + i * 50, 140);
  R('col', 268, 84, 10, 64); R('col', 460, 84, 10, 64);
  for (let i = 0; i < 12; i++) R('slat', 250 + i * 26, 84, 10, 22);
  R('roof', 180, 70, 380, 14);
  L('ln', 180, 138, 560, 138);
  for (let x = 190; x < 560; x += 30) L('ln', x, 138, x, 148);
  R('col', 300, 178, 12, 62); R('col', 430, 175, 12, 65); R('col', 520, 172, 12, 68);
  P('ramp', [[180, 148], [560, 148], [560, 170], [180, 184]]);
  R('tower', 40, 70, 140, 170); R('ledge', 40, 152, 140, 8); R('sign', 40, 70, 140, 28);
  for (let i = 0; i < 8; i++) R('slit', 58 + i * 13, 106, 8, 40);
  for (let i = 0; i < 8; i++) R('slit', 58 + i * 13, 172, 8, 52);
  const SY = (x) => 148 + (460 - x) * 0.2674;
  P('slope', [[460, 148], [460, 162], [170, 240], [118, 240]]);
  P('slopeshade', [[460, 156], [460, 162], [170, 240], [148, 240]]);
  L('ln', 460, 136, 118, 228);
  for (let x = 130; x <= 450; x += 28) L('ln', x, SY(x) - 12, x, SY(x));
  return { G, ground: 240,
    CF: { tower: '#ece7dc', recess: '#c4bfb3', glass: '#5d7a91', col: '#e7e2d6', slat: '#f6f3ec', roof: '#e4dfd3', ramp: '#dfd9cc', slope: '#e4dfd3', slopeshade: '#c7c1b3', ledge: '#d6d0c3', sign: '#fbfaf6', slit: '#3b4552' },
    cShade: ['tower', 'col'], signFill: '#6b2a33',
    sign(g, fill) {
      const a = el('text', { x: 110, y: 82, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 500, fill }, g); a.textContent = 'Adamjee';
      const b = el('text', { x: 110, y: 94, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 500, fill }, g); b.textContent = 'Academic Centre';
    },
    cAfter(o, g) {
      if (o.role === 'glass') [1, 3, 5].forEach((n) => glowRect(g, 198 + n * 50, 114, 46, 24, n * 0.7, 3.4));
      if (o.role === 'slit' && o.y === 172 && (o.x === 84 || o.x === 149)) glowRect(g, o.x, o.y, o.w, o.h, o.x % 5, 4);
    } };
}
function library() {
  const { G, R, P, L } = mkApi();
  const DX = -32, TOP = 135, FOOT = 245, CUT = Math.round(-DX / (FOOT - TOP) * (135 - 62));
  P('mass', [[80 + CUT, 62], [520, 62], [520, 135], [80, 135]]);
  P('rwall', [[520, 62], [570, 62], [570, 225], [520, 225]]);
  R('glass', 80, 135, 440, 90); R('shadow', 80, 135, 440, 8);
  P('floor', [[80, 225], [520, 225], [520 + DX, 245], [80 + DX, 245]]);
  const XS = []; for (let x = 100; x <= 500; x += 50) XS.push(x);
  XS.forEach((x) => P('rod', [[x, TOP], [x + 7, TOP], [x + 7 + DX, FOOT], [x + DX, FOOT]]));
  [0.18, 0.36, 0.54, 0.72].forEach((t) => { const y = TOP + (FOOT - TOP) * t, sh = DX * t; L('bar', XS[0] + 3.5 + sh, y, XS[XS.length - 1] + 3.5 + sh, y); });
  L('brick', 80 + DX, FOOT, 520 + DX, FOOT);
  for (let i = 0; i < XS.length - 1; i++) { const mid = (XS[i] + XS[i + 1]) / 2 + 3.5 + DX; R('bollard', mid - 3, FOOT - 13, 6, 13); }
  return { G, ground: 235,
    CF: { mass: '#efe7d3', rwall: '#d6ccb4', glass: '#46627a', shadow: 'rgba(30,40,50,.28)', floor: '#ebe3cf', rod: '#35435f', bollard: '#20252c' },
    LINE: { bar: ['#35435f', 2.2], brick: ['#b9766a', 3.5] }, stroke: { rod: 'rgba(20,28,48,.5)' }, noStroke: ['shadow'], noRx: ['shadow'],
    signFill: '#8a2a36',
    sign(g, fill) {
      el('rect', { x: 318, y: 73, width: 12, height: 12, fill: '#a34a4a' }, g);
      const t = el('text', { x: 336, y: 84, 'font-size': 13, 'font-weight': 500, fill }, g); t.textContent = 'Mian Abdullah Library';
    },
    cAfter(o, g) { if (o.role === 'glass') [0, 1, 2, 3, 4].forEach((n) => glowRect(g, 100 + n * 85, 160, 55, 44, n * 0.8, 3.6)); } };
}
const TW = { X: (k) => 425 + 40 * k, T: (x) => 150 - (x - 425) * 0.6125, B: (x) => 235 + (x - 425) * 0.16875, LV: [0, 0.34, 0.67, 1] };
TW.Y = (x, f) => TW.T(x) + f * (TW.B(x) - TW.T(x));
function tabba() {
  const { G, R, P, L } = mkApi();
  function landing(x, y, w) { R('stairshadow', x, y + 8, w, 6); R('stairfront', x, y, w, 8); P('stairtop', [[x, y], [x + w, y], [x + w + 6, y - 5], [x + 6, y - 5]]); L('ln', x, y - 13, x + w, y - 13); L('post', x, y - 13, x, y); L('post', x + w, y - 13, x + w, y); }
  function flight(x1, y1, x2, y2) {
    P('stairshadow', [[x1, y1 + 8], [x2, y2 + 8], [x2, y2 + 15], [x1, y1 + 15]]);
    P('stairfront', [[x1, y1], [x2, y2], [x2, y2 + 8], [x1, y1 + 8]]);
    P('stairtop', [[x1, y1], [x2, y2], [x2 + 6, y2 - 5], [x1 + 6, y1 - 5]]);
    for (let i = 1; i < 8; i++) { const t = i / 8, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; L('tread', x, y, x + 6, y - 5); }
    const m = Math.max(2, Math.round(Math.abs(x2 - x1) / 14));
    L('ln', x1, y1 - 13, x2, y2 - 13);
    for (let i = 0; i <= m; i++) { const t = i / m, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; L('post', x, y - 13, x, y); }
  }
  R('dark', 8, 92, 107, 143); landing(10, 126, 22); flight(32, 126, 90, 160); flight(88, 160, 36, 190); landing(10, 190, 26); flight(36, 190, 90, 222);
  R('wood', 105, 90, 130, 145);
  for (let y = 97; y < 235; y += 7) L('slat', 105, y, 235, y);
  P('woodside', [[235, 90], [262, 100], [262, 235], [235, 235]]);
  for (let y = 97; y < 235; y += 7) L('slat2', 235, y, 262, y + 10 * (235 - y) / 145);
  [128, 172, 214].forEach((y) => R('win', 113, y, 9, 17));
  R('sign', 201, 112, 34, 120); R('logo', 210, 116, 14, 14);
  landing(88, 160, 28); landing(88, 222, 28);
  R('far', 262, 192, 160, 43); R('farlight', 290, 205, 10, 8); R('farlight', 352, 208, 10, 8);
  R('slab', 262, 138, 160, 8); R('slab', 262, 172, 160, 6); R('slab', 262, 206, 160, 6);
  [262, 414].forEach((x) => R('pier', x, 138, 8, 97));
  [300, 338, 376].forEach((x) => R('pier', x, 118, 8, 117));
  P('wing', [[425, 150], [585, 52], [585, 262], [425, 235]]);
  P('parapet', [[425, 150], [585, 52], [585, 40], [425, 138]]);
  [0.34, 0.67].forEach((f) => L('wslab', 425, TW.Y(425, f), 585, TW.Y(585, f)));
  for (let k = 0; k < 5; k++) L('wpier', TW.X(k), TW.T(TW.X(k)), TW.X(k), TW.B(TW.X(k)));
  return { G, ground: 235,
    CF: { dark: '#464f5a', stairtop: '#fbfaf7', stairfront: '#d8d4ca', stairshadow: 'rgba(20,26,34,.34)', wood: '#c9ae80', woodside: '#aa9065', win: '#2b323d', sign: '#fbfaf6', logo: '#b5453a', far: '#bcc7d1', farlight: GLOW, slab: '#f3f1ec', pier: '#f3f1ec', wing: '#6b8ca6', parapet: '#3d444d' },
    LINE: { slat: ['#a98d5c', 0.9], slat2: ['#8f764d', 0.9], tread: ['#cfcbc0', 1], post: ['#aaa69c', 1.1], wslab: ['#f3f1ec', 3.2], wpier: ['#f3f1ec', 3], ln: ['#8e949b', 1.4] },
    noStroke: ['stairshadow'], noRx: ['stairshadow'], signFill: '#2f3640',
    sign(g, fill) {
      const inner = el('g', { transform: 'translate(216 228) rotate(-90)' }, g);
      const a = el('text', { x: 0, y: 0, 'font-size': 11, fill }, inner); a.textContent = 'Abdul Razak Tabba';
      const b = el('text', { x: 0, y: 13, 'font-size': 11, fill }, inner); b.textContent = 'Academic Block';
    },
    cShape(o, g) {
      if (o.role === 'farlight') { mk(o, { fill: GLOW, style: 'opacity:0;animation:glow 3.6s ease-in-out infinite' }, g); return true; }
      return false;
    },
    cAfter(o, g) {
      if (o.role !== 'wing') return;
      [[1, 1], [2, 2], [0, 2], [3, 1]].forEach((q, n) => {
        const k = q[0], j = q[1], x1 = TW.X(k) + 3, x2 = TW.X(k + 1) - 3, f1 = TW.LV[j] + 0.04, f2 = TW.LV[j + 1] - 0.04;
        const pts = [[x1, TW.Y(x1, f1)], [x2, TW.Y(x2, f1)], [x2, TW.Y(x2, f2)], [x1, TW.Y(x1, f2)]].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
        el('polygon', { points: pts, fill: GLOW, style: 'opacity:0;animation:glow 4.2s ease-in-out infinite;animation-delay:' + (n * 0.9) + 's' }, g);
      });
    } };
}
// A plain block, used for any building we have no drawing for.
function generic() {
  const { G, R, L } = mkApi();
  R('roof', 90, 76, 420, 12); R('body', 100, 88, 400, 152); R('glass', 116, 110, 368, 70);
  for (let i = 1; i < 6; i++) L('ln', 116 + i * 61.3, 110, 116 + i * 61.3, 180);
  R('door', 280, 190, 40, 50);
  return { G, ground: 240,
    CF: { roof: '#e4dfd3', body: '#ece7dc', glass: '#5d7a91', door: '#3b4552' }, signFill: '#2f3640', sign() {},
    cAfter(o, g) { if (o.role === 'glass') [1, 3].forEach((n) => glowRect(g, 118 + n * 61.3, 112, 57, 66, n * 0.6, 3.6)); } };
}
const DEFS = { adamjee: adamjee(), library: library(), tabba: tabba(), generic: generic() };
const VBX = { adamjee: [0, 20, 600, 245], library: [0, 50, 600, 205], tabba: [0, 30, 600, 240], generic: [0, 60, 600, 200] };

export function kindFor(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('adamjee')) return 'adamjee';
  if (n.includes('tabba')) return 'tabba';
  if (n.includes('library')) return 'library';
  return 'generic';
}
function drawBuilding(def, g) {
  const has = (a, r) => (a || []).includes(r);
  for (const o of def.G) {
    if (!(def.cShape && def.cShape(o, g))) {
      if (o.k === 'l') {
        const ls = (def.LINE && def.LINE[o.role]) || ['#c3bfb4', 1.2];
        mk(o, { stroke: ls[0], 'stroke-width': ls[1], 'stroke-linecap': 'round' }, g);
      } else {
        const a = { fill: def.CF[o.role], stroke: has(def.noStroke, o.role) ? 'none' : ((def.stroke && def.stroke[o.role]) || 'rgba(40,34,22,.16)'), 'stroke-width': 0.7 };
        if (o.k === 'r' && !has(def.noRx, o.role)) a.rx = 1.2;
        mk(o, a, g);
        if (o.k === 'r' && has(def.cShade, o.role)) el('rect', { x: o.x + o.w * 0.78, y: o.y, width: o.w * 0.22, height: o.h, fill: 'rgba(70,60,40,.10)' }, g);
      }
    }
    if (def.cAfter) def.cAfter(o, g);
  }
  def.sign(g, def.signFill);
}
// Returns { svg, W, H, gOff }: gOff is the height of the ground line inside the svg.
export function buildSvg(kind, W, label) {
  const def = DEFS[kind] || DEFS.generic, vb = VBX[kind] || VBX.generic, k = W / vb[2], H = vb[3] * k;
  const s = el('svg', { viewBox: vb.join(' '), width: W, height: H, role: 'img', 'aria-label': label || 'Building' });
  el('ellipse', { cx: vb[0] + vb[2] / 2, cy: def.ground + 7, rx: vb[2] * 0.46, ry: 11, fill: 'rgba(0,0,0,.5)' }, s);
  drawBuilding(def, el('g', {}, s));
  return { svg: s, W, H, gOff: (def.ground - vb[1]) * k };
}

/* ---------- walking students ---------- */
const SHIRT = ['#e5736b', '#4cc38a', '#e0b074', '#5aa0e6', '#b07be0', '#f2c14e', '#3fb8af', '#ef8fb0', '#ff9f68'];
const BAGC = ['#2b3a67', '#c0392b', '#2f9e6f', '#f2b134', '#7a5cff', '#222831'];
const SKIN = ['#f1c9a5', '#d9a47a', '#b97a56', '#8a5a3c', '#f5d3b3'];
const PANT = ['#2f3a4f', '#3b4a63', '#4a4f57', '#1f2a3a', '#59606b'];
const HAIR = ['#1d1a18', '#3a2a20', '#5a3b27', '#0f0f10'];
function fig(g, i) {
  const sk = SKIN[i % 5], sh = SHIRT[(i * 2 + 1) % 9], pn = PANT[i % 5], bg = BAGC[(i * 3) % 6], hr = HAIR[i % 4], kind = i % 4;
  el('ellipse', { cx: 0, cy: 0, rx: 8, ry: 2.4, fill: 'rgba(0,0,0,.38)' }, g);
  const b = el('g', { class: 'bob', style: '--sp:' + (0.62 + (i % 4) * 0.07) + 's' }, g);
  const arm = (cls, extra) => { const a = el('g', { class: cls }, b); el('rect', { x: -1.7, y: -33, width: 3.4, height: 13, rx: 1.7, fill: sk }, a); el('circle', { cx: 0, cy: -19.5, r: 1.9, fill: sk }, a); if (extra) extra(a); return a; };
  arm('armB');
  el('rect', { x: -2.3, y: -19, width: 4.6, height: 19, rx: 2, fill: pn, class: 'lgB' }, b);
  if (kind === 0 || kind === 3) el('rect', { x: -12, y: -33, width: 7, height: 14, rx: 3, fill: bg }, b);
  el('rect', { x: -6.5, y: -35, width: 13, height: 18, rx: 4.5, fill: sh }, b);
  el('rect', { x: -2.3, y: -19, width: 4.6, height: 19, rx: 2, fill: PANT[(i + 2) % 5], class: 'lgA' }, b);
  if (kind === 3) {
    el('circle', { cx: 0, cy: -40.5, r: 6.8, fill: SHIRT[(i * 5 + 4) % 9] }, b);
    el('circle', { cx: 2, cy: -40.5, r: 3.8, fill: sk }, b);
  } else {
    el('circle', { cx: 1, cy: -41, r: 5.4, fill: sk }, b);
    el('ellipse', { cx: 0.4, cy: -43.6, rx: 5.8, ry: 3.5, fill: hr }, b);
  }
  arm('armA', (a) => {
    if (kind === 1) el('rect', { x: -4, y: -23, width: 8, height: 9, rx: 2, fill: bg }, a);
    if (kind === 2) { el('rect', { x: 1, y: -25, width: 9, height: 6, rx: 1, fill: '#f2efe6' }, a); el('rect', { x: 1, y: -25, width: 2, height: 6, fill: SHIRT[(i * 3) % 9] }, a); }
  });
}
// Adds 14 students walking left and right across a 1000 x 500 stage.
export function showStudents(stage) {
  if (!stage || stage.querySelector('.ppl')) return;
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sv = el('svg', { class: 'ppl', viewBox: '0 0 1000 500', width: 1000, height: 500, 'aria-hidden': 'true' }, stage);
  const rows = [[418, 0.82], [434, 0.95], [450, 1.08]];
  for (let i = 0; i < 14; i++) {
    const r = rows[i % 3], dir = i % 2 ? -1 : 1, dur = 26 + ((i * 7) % 10) * 2.4, dl = -((i * 37) % 100) / 100 * dur;
    const w = el('g', { class: 'walker', style: '--x0:' + (dir > 0 ? -70 : 1070) + 'px;--x1:' + (dir > 0 ? 1070 : -70) + 'px;--dur:' + dur.toFixed(1) + 's;animation-delay:' + dl.toFixed(1) + 's' }, sv);
    fig(el('g', { transform: 'translate(0,' + r[0] + ') scale(' + (dir * r[1]).toFixed(2) + ',' + r[1] + ')' }, w), i);
  }
  requestAnimationFrame(() => sv.classList.add('on'));
}
