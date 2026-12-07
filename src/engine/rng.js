// Deterministic RNG. Battle state carries its own `rng` number so a saved
// game (or a future network peer) replays exactly the same dice.
export function nextRand(s) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const d6 = (s) => 1 + Math.floor(nextRand(s) * 6);
export function roll2d6(s) {
  const a = d6(s), b = d6(s);
  return { a, b, total: a + b };
}
export function pick(s, arr) { return arr[Math.floor(nextRand(s) * arr.length)]; }

// Stand-alone generator for map generation / cosmetic randomness.
export function makeRng(seed) {
  const s = { rng: seed | 0 };
  return () => nextRand(s);
}

// Probability that 2d6 >= n
const P2D6 = [1, 1, 1, 35 / 36, 33 / 36, 30 / 36, 26 / 36, 21 / 36, 15 / 36, 10 / 36, 6 / 36, 3 / 36, 1 / 36];
export function prob2d6(n) {
  if (n <= 2) return 1;
  if (n > 12) return 0;
  return P2D6[n];
}
