// Side view of a blocked shot (in the weapons panel): the ground along the line between shooter and target, both mechs,
// and the sight line, which turns red where a hill gets in the way.
import { line } from '../engine/hex.js';
import { lineOfSight } from '../engine/rules.js';
import { TERRAIN } from '../data/terrain.js';

const hexAt = (map, q, r) => map.hexes[q + (r + (q - (q & 1)) / 2) * map.w];

export function losProfileHTML(state, a, b) {
  const los = lineOfSight(state, a, b);
  const hexes = line(a, b), n = hexes.length - 1;
  const W = 680, H = 200, padX = 44, base = 168, LV = 34;
  const X = (t) => padX + t * (W - padX * 2);
  const Y = (lv) => base - lv * LV;
  const lvOf = (h) => { const hx = hexAt(state.map, h.q, h.r); return hx.e - (TERRAIN[hx.t].water ? 0.5 : 0); };
  // ground: flat across each hex, short slopes between
  let g = `M ${X(0) - 30} ${H} L ${X(0) - 30} ${Y(lvOf(hexes[0]))}`;
  hexes.forEach((h, i) => {
    const l = lvOf(h), x0 = X(Math.max(0, (i - 0.5) / n)), x1 = X(Math.min(1, (i + 0.5) / n));
    g += ` L ${x0 + (i ? 7 : 0)} ${Y(l)} L ${x1 - (i < n ? 7 : 0)} ${Y(l)}`;
  });
  g += ` L ${X(1) + 30} ${Y(lvOf(hexes[n]))} L ${X(1) + 30} ${H} Z`;
  const eye = (u) => { const hx = hexAt(state.map, u.q, u.r); return hx.e + (u.prone ? 0 : 1) - (TERRAIN[hx.t].water === 2 ? 1 : 0); };
  const ya = eye(a), yb = eye(b);
  let tStop = 1, block = null;
  if (!los.ok && los.blockedAt) {
    const i = hexes.findIndex((h) => h.q === los.blockedAt.q && h.r === los.blockedAt.r);
    tStop = (i - 0.5) / n; block = { i, e: hexAt(state.map, hexes[i].q, hexes[i].r).e };
  }
  const sx = X(tStop), sy = Y(ya + (yb - ya) * tStop);
  const trees = hexes.map((h, i) => { const T = TERRAIN[hexAt(state.map, h.q, h.r).t]; if (!T.woods || i === 0 || i === n) return ''; const x = X(i / n), y = Y(lvOf(h)); return Array.from({ length: T.woods + 1 }, (_, k) => `<path d="M ${x - 14 + k * 12} ${y} l 6 -20 l 6 20 z" fill="#2f6a34"/>`).join(''); }).join('');
  const mech = (x, lv, color, flip) => `<g transform="translate(${x} ${Y(lv)}) scale(${flip ? -1.25 : 1.25} 1.25)"><rect x="-8" y="-30" width="16" height="15" rx="3" fill="${color}"/><rect x="-6" y="-16" width="5" height="16" fill="${color}"/><rect x="1" y="-16" width="5" height="16" fill="${color}"/><rect x="6" y="-27" width="12" height="5" fill="${color}"/></g>`;
  const why = los.ok ? 'Clear shot' : block ? `A level ${block.e} ${block.e >= 3 ? 'mountain' : 'hill'} is in the way` : 'Thick woods block the view';
  const tip = los.ok ? '' : block ? 'Climb higher, or move around it' : 'Find a gap in the trees';
  return `<div class="losprof ${los.ok ? 'ok' : 'no'}">
    <div class="lph"><b>${los.ok ? '✓ LINE OF SIGHT' : '✕ NO LINE OF SIGHT'}</b><span>${why}</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      ${[0, 1, 2, 3].map((l) => `<line x1="0" x2="${W}" y1="${Y(l)}" y2="${Y(l)}" stroke="rgba(255,255,255,.07)"/><text x="4" y="${Y(l) - 3}" font-size="14" fill="rgba(255,255,255,.4)">${l ? "L" + l : ""}</text>`).join('')}
      <path d="${g}" fill="#6b5a3e" stroke="#c9b48a" stroke-width="2"/>
      ${trees}
      ${block ? `<path d="M ${X((block.i - 0.5) / n) + 7} ${Y(block.e)} L ${X((block.i + 0.5) / n) - 7} ${Y(block.e)}" stroke="#ff3b5c" stroke-width="5"/>` : ''}
      ${mech(X(0), lvOf(hexes[0]), '#4fe3ff')}${mech(X(1), lvOf(hexes[n]), '#ff5a6e', true)}
      <line x1="${X(0)}" y1="${Y(ya)}" x2="${sx}" y2="${sy}" stroke="${los.ok ? '#39ff8f' : '#2ef6ff'}" stroke-width="4"/>
      ${los.ok ? '' : `<line x1="${sx}" y1="${sy}" x2="${X(1)}" y2="${Y(yb)}" stroke="#ff3b5c" stroke-width="3" stroke-dasharray="9 7" opacity=".8"/>
      <g transform="translate(${sx} ${sy})"><circle r="11" fill="none" stroke="#ff3b5c" stroke-width="4"/><path d="M -7 -7 L 7 7 M 7 -7 L -7 7" stroke="#ff3b5c" stroke-width="4"/></g>`}
    </svg>
    ${tip ? `<div class="lpt">${tip}</div>` : ''}
  </div>`;
}
