// Game icons (game-icons.net, CC BY 3.0: Lorc, Delapouite & contributors),
// inlined so they take the colour of the text around them.
const RAW = import.meta.glob('../icons/*.svg', { query: '?raw', import: 'default', eager: true });
const SVG = {};
for (const [path, src] of Object.entries(RAW)) SVG[path.split('/').pop().replace('.svg', '')] = src.replace(/width="1em" height="1em"/, 'width="100%" height="100%" aria-hidden="true"');

export function icon(name, cls = '') {
  const s = SVG[name];
  return s ? `<span class="gi ${cls}">${s}</span>` : '';
}

export const WEAPON_ICON = {
  SLAS: 'laser-blast', MLAS: 'laser-burst', LLAS: 'laser-burst', SPL: 'laser-precision', MPL: 'laser-precision', LPL: 'laser-precision',
  ION: 'ion-cannon-blast', HION: 'heavy-lightning', FLAM: 'flamer', MG: 'minigun',
  AC2: 'cannon-shot', AC5: 'cannon-shot', AC10: 'cannon-shot', AC20: 'cannon-shot', RAIL: 'supersonic-bullet',
  SRM2: 'missile-pod', LRM5: 'missile-swarm', RKT4: 'missile-pod', RKT6: 'missile-pod', HRKT: 'incoming-rocket', SK10: 'missile-swarm', SK15: 'missile-swarm', SK20: 'missile-swarm', PD: 'radar-sweep',
};
export const CLASS_COLOR = { energy: '#39ff8f', ballistic: '#ffd23e', missile: '#ff8a3c', support: '#8fd8ff' };
export const weaponIcon = (id, cls = '') => icon(WEAPON_ICON[id] || WEAPON_ICON[String(id).split('~')[0]], cls);
// an icon as a nested <svg> for drawing inside other SVG graphics
export function iconSVG(name, x, y, size, color) {
  const s = SVG[name] || SVG[WEAPON_ICON[name]] || SVG[WEAPON_ICON[String(name).split('~')[0]]];
  if (!s) return '';
  return s.replace(/<svg[^>]*viewBox="([^"]+)"[^>]*>/, `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="$1" style="color:${color}">`);
}
