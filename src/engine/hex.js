// Flat-top axial hex math. Direction 0 = north, numbered clockwise.
// World: x = east, z = south (north is -z), hex circumradius = 1.
export const SQ3 = Math.sqrt(3);
export const DIRS = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
export const DIR_NAMES = ['N', 'NE', 'SE', 'S', 'SW', 'NW'];

export const key = (q, r) => q + ',' + r;
export function neighbor(q, r, d) {
  const v = DIRS[((d % 6) + 6) % 6];
  return { q: q + v[0], r: r + v[1] };
}
export function distance(a, b) {
  const dq = a.q - b.q, dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}
export function toPixel(q, r) { return { x: 1.5 * q, z: SQ3 * (r + q / 2) }; }
export function fromPixel(x, z) {
  const q = (2 / 3) * x;
  const r = (-1 / 3) * x + (SQ3 / 3) * z;
  return cubeRound(q, r);
}
export function offsetToAxial(col, row) { return { q: col, r: row - (col - (col & 1)) / 2 }; }
export function axialToOffset(q, r) { return { col: q, row: r + (q - (q & 1)) / 2 }; }

function cubeRound(fq, fr) {
  const fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr), s = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

// Hexes on the straight line from a to b (inclusive), nudged off vertices.
export function line(a, b) {
  const n = distance(a, b);
  const out = [];
  const aq = a.q + 1e-6, ar = a.r + 2e-6, bq = b.q + 1e-6, br = b.r + 2e-6;
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    out.push(cubeRound(aq + (bq - aq) * t, ar + (br - ar) * t));
  }
  return out;
}

// Bearing from a to b in degrees, clockwise from north.
export function bearing(a, b) {
  const pa = toPixel(a.q, a.r), pb = toPixel(b.q, b.r);
  return (Math.atan2(pb.x - pa.x, -(pb.z - pa.z)) * 180) / Math.PI;
}
// Angle of `to` relative to a unit at `from` facing `facing`, in -180..180.
export function relAngle(facing, from, to) {
  let a = bearing(from, to) - facing * 60;
  while (a > 180) a -= 360;
  while (a <= -180) a += 360;
  return a;
}
export function dirToward(a, b) {
  const br = bearing(a, b);
  return ((Math.round(br / 60) % 6) + 6) % 6;
}
export const wrapDir = (d) => ((d % 6) + 6) % 6;
