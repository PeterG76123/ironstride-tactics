// Blueprint-style side views of every weapon, drawn as SVG from a few
// parametric parts so each family has its own silhouette and each size reads
// bigger or smaller. Used on the weapon info sheet and in the Mech Lab.
import { WEAPONS } from '../data/weapons.js';
import { CLASS_COLOR } from './icons.js';

const W = 320, H = 132;
let uid = 0, MINI = false; // MINI: just the weapon, no callouts or text (list thumbnails)

function frame(id, c, body, labels, dims) {
  const g = `bp${++uid}`;
  const d = WEAPONS[id];
  if (MINI) labels = [], dims = null;
  return `<svg class="wart${MINI ? ' mini' : ''}" viewBox="${MINI ? '18 26 284 80' : `0 0 ${W} ${H}`}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${d.name} schematic">
    <defs>
      <pattern id="${g}g" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="${c}" stroke-opacity="0.09" stroke-width="1"/></pattern>
      <radialGradient id="${g}r"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.35" stop-color="${c}" stop-opacity="0.8"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
      <linearGradient id="${g}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0.32"/><stop offset="1" stop-color="${c}" stop-opacity="0.08"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" rx="8" fill="#060d1c"/><rect width="${W}" height="${H}" rx="8" fill="url(#${g}g)"/>
    <g fill="url(#${g}m)" stroke="${c}" stroke-width="1.4" stroke-linejoin="round">${body.replace(/GLOW/g, `url(#${g}r)`)}</g>
    <g font-family="monospace" font-size="8" fill="${c}" fill-opacity="0.85">${labels.map(([x, y, tx, ty, t]) => `<path d="M${x} ${y}L${tx} ${ty}" stroke="${c}" stroke-opacity="0.6" stroke-width="0.8" fill="none"/><circle cx="${x}" cy="${y}" r="1.6"/><text x="${tx + (tx > x ? 2 : -2)}" y="${ty + 3}" text-anchor="${tx > x ? 'start' : 'end'}">${t}</text>`).join('')}</g>
    ${dims ? `<g stroke="${c}" stroke-opacity="0.55" stroke-width="0.8" fill="none"><path d="M${dims[0]} 118V112M${dims[1]} 118V112M${dims[0]} 115H${dims[1]}"/></g><text x="${(dims[0] + dims[1]) / 2}" y="126" font-family="monospace" font-size="8" fill="${c}" fill-opacity="0.7" text-anchor="middle">${dims[2]}</text>` : ''}
    ${MINI ? '' : `<text x="10" y="14" font-family="monospace" font-size="8" fill="${c}" fill-opacity="0.6">SPEC // ${WEAPONS[id]?.short || id}</text>
    <text x="${W - 10}" y="14" font-family="monospace" font-size="8" fill="${c}" fill-opacity="0.6" text-anchor="end">${d.tons} T · ${d.slots} SLOT${d.slots > 1 ? 'S' : ''}</text>`}
  </svg>`;
}
const rect = (x, y, w, h, r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const circ = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const len = (t) => `${(1.2 + t * 0.55).toFixed(1)} m`;

function laser(id, d, c) {
  const s = { SLAS: 0.55, SPL: 0.6, MLAS: 0.78, MPL: 0.8, LLAS: 1, LPL: 1 }[id];
  const pulse = !!d.mod;
  const x0 = 30, hw = 90 * s + 20, bl = 110 * s + 20, cy = 64, bh = 16 * s + 8;
  let b = rect(x0, cy - bh, hw, bh * 2, 5);
  for (let i = 0; i < 4; i++) b += `<path d="M${x0 + 10 + i * 9} ${cy - bh}v${bh * 2}" fill="none" stroke-opacity="0.5"/>`;
  const bx = x0 + hw;
  b += rect(bx, cy - 6, bl, 12, 3);
  if (pulse) for (let i = 0; i < 5; i++) b += rect(bx + 10 + i * (bl - 26) / 5, cy - 10, (bl - 26) / 5 - 4, 20, 2);
  for (let i = 0; i < 3; i++) b += rect(bx + bl - 22 + i * 6, cy - 9, 4, 18, 1);
  b += `<circle cx="${bx + bl + 6}" cy="${cy}" r="${12 * s + 6}" fill="GLOW" stroke="none"/>`;
  b += rect(x0 + 8, cy + bh, 26, 8, 2);
  return frame(id, c, b, [[bx + bl - 14, cy - 9, bx + bl + 66 < W ? bx + bl + 6 : bx + bl - 24, 26, 'FOCUS LENS'], pulse ? [bx + 20, cy + 10, Math.min(bx + 60, W - 92), 104, 'PULSE CAPACITORS'] : [x0 + 20, cy - bh, x0 + 34, 26, 'HEAT FINS'], [x0 + 20, cy + bh + 8, x0 + 40, 104, 'POWER FEED']], [x0, bx + bl + 6, len(d.tons)]);
}
function ion(id, d, c) {
  const s = id === 'HION' ? 1 : 0.82;
  const x0 = 24, cy = 64, bh = 24 * s, bl = 190 * s;
  let b = rect(x0, cy - bh, 60, bh * 2, 6);
  for (let i = 0; i < 10; i++) b += `<ellipse cx="${x0 + 70 + i * (bl - 70) / 10}" cy="${cy}" rx="5" ry="${bh - 4}"/>`;
  b += rect(x0 + 60, cy - 7, bl - 54, 14, 3);
  const mx = x0 + bl + 8;
  b += `<path d="M${mx} ${cy - 7}l22 -14l4 6l-18 12zM${mx} ${cy + 7}l22 14l4 -6l-18 -12z"/>`;
  b += `<path d="M${mx + 20} ${cy - 16}l-6 8l7 3l-8 9l6 3l-7 9" fill="none" stroke-width="1.6"/><circle cx="${mx + 16}" cy="${cy}" r="14" fill="GLOW" stroke="none"/>`;
  return frame(id, c, b, [[x0 + 100, cy - bh + 4, x0 + 112, 24, 'CONTAINMENT COILS'], [mx + 22, cy + 18, mx - 4, 106, 'EMITTER PRONGS'], [x0 + 30, cy + bh, x0 + 40, 108, 'ION CORE']], [x0, mx + 26, len(d.tons)]);
}
function flamer(id, d, c) {
  const cy = 66;
  let b = rect(30, cy - 24, 80, 48, 22) + rect(110, cy - 5, 70, 10, 3) + `<path d="M180 ${cy - 10}L214 ${cy - 6}V${cy + 6}L180 ${cy + 10}z"/>`;
  b += `<path d="M216 ${cy}c14 -18 30 -4 44 -16c-6 12 10 10 22 4c-8 14 -22 22 -36 18c-10 4 -22 2 -30 -6z" fill="GLOW" stroke-opacity="0.5"/>`;
  return frame(id, c, b, [[70, cy - 24, 60, 26, 'FUEL TANK'], [200, cy - 8, 196, 30, 'NOZZLE'], [140, cy + 5, 150, 104, 'FEED LINE']], [30, 214, len(d.tons)]);
}
function mg(id, d, c) {
  const cy = 60;
  let b = rect(40, cy - 16, 70, 32, 4) + rect(110, cy - 6, 140, 12, 3);
  for (let i = 0; i < 9; i++) b += circ(124 + i * 14, cy, 3);
  b += rect(250, cy - 8, 12, 16, 2) + rect(54, cy + 16, 34, 26, 3);
  for (let i = 0; i < 6; i++) b += rect(50 + i * 7, cy + 44, 5, 8, 1);
  return frame(id, c, b, [[180, cy - 6, 186, 30, 'COOLING JACKET'], [70, cy + 30, 106, 98, 'AMMO BOX'], [256, cy - 8, 262, 30, 'FLASH HIDER']], [40, 262, len(d.tons)]);
}
function cannon(id, d, c) {
  const k = { AC2: [0.55, 1.15], AC5: [0.75, 1], AC10: [0.95, 0.85], AC20: [1.2, 0.62] }[id];
  const [bore, reach] = k;
  const cy = 62, rx = 26, rw = 74 * (0.7 + bore * 0.35), rh = 22 + bore * 14;
  let b = rect(rx, cy - rh / 2, rw, rh, 5);
  const bx = rx + rw, bl = 170 * reach, bt = 6 + bore * 9;
  b += rect(bx, cy - bt / 2, bl, bt, 2);
  b += rect(bx + bl, cy - bt / 2 - 4, 18, bt + 8, 3);
  for (let i = 0; i < 3; i++) b += rect(bx + bl + 3 + i * 5, cy - bt / 2 - 2, 2.4, bt + 4, 1);
  b += circ(rx + rw * 0.45, cy + rh / 2 + 12, 10 + bore * 6);
  return frame(id, c, b, [[rx + 14, cy - rh / 2, rx + 4, 26, 'BREECH'], [bx + bl + 9, cy - bt / 2 - 4, bx + bl - 10, 26, 'MUZZLE BRAKE'], [rx + rw * 0.45 + 10, cy + rh / 2 + 12, rx + rw + 40, 104, `DRUM · ${d.ammo} SHOTS/T`]], [rx, bx + bl + 18, `${len(d.tons)} · ${Math.round(40 + bore * 80)} mm`]);
}
function rail(id, d, c) {
  const cy = 64;
  let b = rect(22, cy - 26, 66, 52, 6) + rect(88, cy - 14, 200, 6, 2) + rect(88, cy + 8, 200, 6, 2);
  for (let i = 0; i < 7; i++) b += rect(100 + i * 27, cy - 16, 12, 32, 2);
  b += `<path d="M290 ${cy - 4}h20M290 ${cy + 4}h14" stroke-width="1"/><circle cx="296" cy="${cy}" r="12" fill="GLOW" stroke="none"/>`;
  return frame(id, c, b, [[50, cy - 26, 60, 26, 'CAPACITOR BANK'], [160, cy - 16, 170, 26, 'FIELD MAGNETS'], [220, cy + 14, 228, 104, 'RAILS']], [22, 300, len(d.tons)]);
}
function rockets(id, d, c) {
  const n = d.count, cols = n <= 2 ? 2 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
  const bw = 34 + cols * 30, bh = 20 + rows * 28, x0 = 60, y0 = 64 - bh / 2;
  let b = rect(x0, y0, bw, bh, 6);
  for (let i = 0; i < n; i++) b += circ(x0 + 22 + (i % cols) * 30, y0 + 24 + Math.floor(i / cols) * 28, 10) + circ(x0 + 22 + (i % cols) * 30, y0 + 24 + Math.floor(i / cols) * 28, 4);
  b += rect(x0 + bw, 54, 70, 20, 4) + `<path d="M${x0 + bw + 70} 58l22 6l-22 6z"/>`;
  if (d.streak) b += `<path d="M${x0 + bw + 14} 54a18 18 0 0 1 36 0" fill="none"/>${circ(x0 + bw + 32, 42, 3)}`;
  return frame(id, c, b, [[x0 + 22, y0 + 24, x0 - 8, 24, `TUBES ×${n}`], [x0 + bw + 40, 54, x0 + bw + 50, 26, d.streak ? 'LOCK-ON HEAD' : 'SRM (SIDE)'], [x0 + bw / 2, y0 + bh, x0 + bw / 2 + 20, 106, `${d.ammo} VOLLEYS/T`]], null);
}
function seekers(id, d, c) {
  const n = d.count, rows = n / 5;
  const x0 = 48, y0 = 70 - rows * 9, bw = 170, bh = rows * 18 + 12;
  let b = `<path d="M${x0} ${y0 + bh}L${x0 + 20} ${y0}H${x0 + bw}L${x0 + bw - 14} ${y0 + bh}z"/>`;
  b += `<path d="M${x0 + 20} ${y0}l-8 -22h${bw - 30}l18 22" fill="none"/>`;
  for (let r = 0; r < rows; r++) for (let i = 0; i < 5; i++) b += circ(x0 + 40 + i * 26 - r * 3, y0 + 14 + r * 18, 6);
  b += rect(x0 + bw + 4, y0 + bh / 2 - 6, 50, 12, 3) + `<path d="M${x0 + bw + 54} ${y0 + bh / 2 - 6}l18 6l-18 6z"/>`;
  return frame(id, c, b, [[x0 + 40, y0 + 14, x0 + 6, y0 - 4, `TUBES ×${n}`], [x0 + 100, y0 - 22, x0 + 150, 24, 'ARMORED HATCH'], [x0 + bw + 30, y0 + bh / 2 + 6, x0 + bw + 20, 112, 'LRM (LONG RANGE)']], null);
}
function pd(id, d, c) {
  let b = rect(110, 80, 100, 24, 6) + rect(126, 58, 68, 24, 8) + rect(194, 64, 70, 5, 2) + rect(194, 72, 70, 5, 2);
  b += `<path d="M150 58c-6 -26 26 -38 40 -20" fill="none"/><path d="M160 52l14 -10" fill="none"/>${circ(160, 34, 14).replace('<circle', '<circle fill="GLOW" stroke="none"')}`;
  return frame(id, c, b, [[180, 40, 214, 26, 'TRACKING RADAR'], [230, 66, 244, 50, 'TWIN GUNS'], [160, 104, 120, 118, 'MOUNT']], null);
}

// small picture of the weapon itself, for lists (same drawing as the info sheet, minus the callouts)
export function weaponThumb(id) {
  MINI = true;
  try { return `<span class="wthumb">${weaponArt(id)}</span>`; } finally { MINI = false; }
}
export function weaponArt(id0) {
  const d = WEAPONS[id0];
  if (!d) return '';
  const id = d.base || id0;
  const c = CLASS_COLOR[d.cls] || '#2ef6ff';
  if (id === 'PD') return pd(id, d, c);
  if (id === 'FLAM') return flamer(id, d, c);
  if (id === 'MG') return mg(id, d, c);
  if (id === 'RAIL') return rail(id, d, c);
  if (id === 'ION' || id === 'HION') return ion(id, d, c);
  if (id.startsWith('AC')) return cannon(id, d, c);
  if (d.fx === 'seeker') return seekers(id, d, c); // LRMs
  if (d.cls === 'missile') return rockets(id, d, c);
  return laser(id, d, c);
}
