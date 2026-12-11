// Persistent user settings.
const KEY = 'ironstride-tactics-settings';
const DEFAULTS = {
  master: 0.8, music: 0.6, sfx: 0.85,
  killCam: true, // replay window for limbs blown off and kills
  animSpeed: 1, // 1 normal, 2 fast, 4 very fast
  showDice: true,
  combatReports: false, // per-volley summary cards (kept, off by default)
  diceMode: 'auto', // auto | manual (tap to roll your own dice)
  aiSpeed: 1,
  quality: 'auto', // auto | low | high
  glow: true,
  shadows: true,
  confirmEnd: true,
  autoCamera: true,
  showGrid: true,
  difficulty: 'veteran',
  haptics: true,
  trainingDone: false,
  lessonsDone: [], // academy lessons completed (ids)
  voice: true, // radio chatter
  voiceVol: 0.9,
  playerName: '',
  perfHud: false, // frame rate / busy / battery readout
  perfPos: null, // where the player dragged it: { x, y } as fractions of the screen
};
export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* ignore */ }
// One-time switch-on: the kill cam was off by default while in testing; turn it on once for everyone.
if (!settings.killCamOn) { settings.killCam = true; settings.killCamOn = 1; try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ } }
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ } }
export function resetSettings() {
  const keep = { freeUnlocked: settings.freeUnlocked, trainingDone: settings.trainingDone, lessonsDone: settings.lessonsDone, playerName: settings.playerName };
  Object.assign(settings, DEFAULTS, keep);
  saveSettings();
}
export const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
if (settings.scanlines === undefined) settings.scanlines = !isMobile;
export function effectiveQuality() { return settings.quality === 'auto' ? (isMobile ? 'low' : 'high') : settings.quality; }
