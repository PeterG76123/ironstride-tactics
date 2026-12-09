// Transfer progress between the website and the Android app (or another phone): every saved
// key is packed into one text code, which is copied on one side and pasted on the other.
import { esc } from './ui/hud.js';
import { play } from './audio.js';

const PREFIX = 'ironstride-tactics';
const TAG = 'IRONSTRIDE';

const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

function savedKeys() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) out[k] = localStorage.getItem(k); }
  return out;
}

export async function makeCode() {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, at: Date.now(), keys: savedKeys() }));
  if (typeof CompressionStream === 'function') return `${TAG}1:${toB64(await pipe(json, new CompressionStream('gzip')))}`;
  return `${TAG}0:${toB64(json)}`;
}

export async function readCode(text) {
  const m = String(text || '').replace(/\s+/g, '').match(new RegExp(`${TAG}([01]):([A-Za-z0-9+/=]+)`));
  if (!m) throw new Error("That isn't a progress code. Copy the whole code, starting with IRONSTRIDE.");
  let bytes;
  try { bytes = fromB64(m[2]); } catch { throw new Error('The code is damaged or cut short. Copy it again.'); }
  if (m[1] === '1') {
    if (typeof DecompressionStream !== 'function') throw new Error("This device's browser is too old to read the code.");
    try { bytes = await pipe(bytes, new DecompressionStream('gzip')); } catch { throw new Error('The code is damaged or cut short. Copy it again.'); }
  }
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || typeof data.keys !== 'object') throw new Error('The code is damaged. Copy it again.');
  return data;
}

function summary(keys) {
  const lines = [];
  try {
    const c = JSON.parse(keys[`${PREFIX}-career`] || 'null');
    if (c) lines.push(`Career <b>${esc(String(c.callsign || '').toUpperCase())}</b>: ${Math.round(c.credits || 0).toLocaleString()} cr, ${(c.mechs || []).filter((m) => !m.loaner).length} mechs, ${c.pilots?.length || 0} pilots, ${c.won || 0}W/${c.lost || 0}L`);
  } catch { /* */ }
  if (keys[`${PREFIX}-battle`]) lines.push('A battle in progress');
  if (keys[`${PREFIX}-settings`]) lines.push('Your options');
  if (!lines.length) lines.push('No career yet');
  return lines.map((l) => `<li>${l}</li>`).join('');
}

function copyText(ta) {
  ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* */ }
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(ta.value).then(() => {}, () => {});
  return ok || !!navigator.clipboard?.writeText;
}

const STEPS = `<ol class="xsteps"><li>Tap <b>Copy code</b> here.</li><li>Open the game where you want your progress (the Android app, or the website in your browser).</li><li>Go to <b>Options → Transfer progress → Paste a code</b>, paste and tap <b>Load progress</b>.</li></ol>`;

// Options → Transfer progress
export function transferMenu(screens) {
  const layer = screens.overlay('Transfer progress', `
    <div class="hint">The Android app and the website keep separate saves, even on the same phone. Move your career, a battle in progress and your options from one to the other with a code.</div>
    <div class="xbtns"><button class="btn primary" data-x="out">⬆ Copy my progress</button><button class="btn" data-x="in">⬇ Paste a code</button></div>`);
  layer.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    play('ui'); layer.remove();
    if (b.dataset.x === 'out') exportScreen(screens); else importScreen(screens);
  });
}

async function exportScreen(screens) {
  let code;
  try { code = await makeCode(); } catch (err) { screens.overlay('Transfer progress', `<div class="hint">Couldn't make a code: ${esc(err.message)}</div>`); return; }
  const layer = screens.overlay('Copy my progress', `
    ${STEPS}
    <ul class="xsum">${summary(savedKeys())}</ul>
    <textarea class="xcode" readonly rows="5">${esc(code)}</textarea>
    <div class="xbtns"><button class="btn primary" data-x="copy">📋 Copy code</button></div>
    <div class="hint xmsg">${code.length.toLocaleString()} characters. It holds a copy: your progress here stays as it is.</div>`);
  const ta = layer.querySelector('.xcode');
  layer.addEventListener('click', (e) => {
    if (!e.target.closest('[data-x="copy"]')) return;
    const ok = copyText(ta);
    play(ok ? 'confirm' : 'error');
    layer.querySelector('.xmsg').innerHTML = ok ? '✓ Copied. Now paste it in the other version of the game.' : 'Copy was blocked. Press and hold the code, choose Select all, then Copy.';
  });
}

function importScreen(screens) {
  const layer = screens.overlay('Paste a code', `
    <div class="hint">Paste the code you copied from the other version of the game. <b>Loading it replaces the progress on this device.</b></div>
    <textarea class="xcode" rows="5" placeholder="IRONSTRIDE1:…"></textarea>
    <div class="xbtns">${navigator.clipboard?.readText ? '<button class="btn" data-x="paste">📋 Paste</button>' : ''}<button class="btn primary" data-x="check">Check code</button></div>
    <div class="xmsg"></div>`);
  const ta = layer.querySelector('.xcode'), msg = layer.querySelector('.xmsg');
  let data = null;
  ta.addEventListener('input', () => { data = null; msg.innerHTML = ''; });
  layer.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    if (b.dataset.x === 'paste') {
      try { ta.value = await navigator.clipboard.readText(); data = null; msg.innerHTML = ''; } catch { msg.innerHTML = '<div class="hint">Paste was blocked. Press and hold in the box and choose Paste.</div>'; }
      return;
    }
    if (b.dataset.x === 'check') {
      try { data = await readCode(ta.value); } catch (err) { play('error'); msg.innerHTML = `<div class="hint" style="color:var(--amber)">${esc(err.message)}</div>`; return; }
      play('ui');
      msg.innerHTML = `<div class="hint">This code holds:</div><ul class="xsum">${summary(data.keys)}</ul><div class="hint">Made ${esc(new Date(data.at).toLocaleString())}. It replaces everything saved on this device.</div><div class="xbtns"><button class="btn danger" data-x="load">Load progress</button></div>`;
      return;
    }
    if (b.dataset.x === 'load' && data) {
      for (const k of Object.keys(savedKeys())) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(data.keys)) if (k.startsWith(PREFIX) && typeof v === 'string') localStorage.setItem(k, v);
      play('confirm');
      msg.innerHTML = '<div class="hint">✓ Progress loaded. Restarting…</div>';
      setTimeout(() => location.reload(), 700);
    }
  });
}
