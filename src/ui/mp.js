// Local multiplayer: QR pairing (no internet) + lobby. The battle itself runs in
// Battle with a Net link; both phones run the same deterministic engine.
import { Net } from '../net/net.js';
import { qrDataUrl, startCamera, stopCamera, scanQR } from '../net/qr.js';
import { MECHS, MECH_ORDER } from '../data/mechs.js';
import { BIOMES, BIOME_ORDER } from '../data/terrain.js';
import { generateMap } from '../engine/mapgen.js';
import { settings, saveSettings } from '../settings.js';
import { play } from '../audio.js';
import { esc } from './hud.js';
import { mechCard } from './screens.js';
import { loadCareer, freeUnlocked, FREE_UNLOCK_MECHS } from '../career.js';

const MP_SAVE = 'ironstride-tactics-mp';
const COLORS = [
  { primary: 0x283a6c, secondary: 0x1a1d26, accent: 0x2ef6ff },
  { primary: 0x8c2e1c, secondary: 0x2b2522, accent: 0xff3b5c },
];
const PILOT_NAMES = ['Ace', 'Bolt', 'Cinder', 'Dash'];

export class Multiplayer {
  constructor(app) {
    this.app = app;
    this.net = null;
    this.reset();
  }
  get screens() { return this.app.screens; }
  // Until Free Battle is unlocked you fight with the mechs in your career hangar
  // (each as many times as you own it). Duels never damage career mechs.
  hangar() {
    if (freeUnlocked()) return null;
    const c = loadCareer();
    const pool = {};
    for (const m of c?.mechs || []) if (!m.wrecked) pool[m.chassis] = (pool[m.chassis] || 0) + 1;
    return pool;
  }
  reset() {
    const pool = this.hangar();
    const start = pool ? Object.entries(pool).flatMap(([id, n]) => Array(n).fill(id)).sort((a, b) => MECHS[b].tons - MECHS[a].tons).slice(0, 4) : ['halberd', 'mantis', 'warden', 'needle'];
    this.me = { name: settings.playerName || 'Pilot', lance: start, ready: false };
    this.opp = null;
    this.map = { biome: 'random', size: 'medium' };
    this.inBattle = false;
  }
  leave() {
    stopCamera();
    this.scan?.stop?.();
    if (this.net) { this.net.send({ t: 'bye' }); this.net.close(); }
    this.net = null;
    this.inBattle = false;
  }

  // ---------------------------------------------------------------- menus
  menu() {
    this.leave();
    this.reset();
    this.screens.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Local Multiplayer</h2><button class="btn small" data-go="back">Back</button></div>
      <p class="brief">Two phones, one battle, <b>no internet needed</b>.</p>
      <div class="help">
        <p>1. Put both phones on the <b>same Wi-Fi</b>, or turn on a <b>hotspot</b> on one phone and join it from the other (mobile data can stay off).</p>
        <p>2. One player taps <b>Host</b>, the other taps <b>Join</b>, and you scan each other's QR codes. Allow camera access when asked.</p>
        <p>3. Pick your lances in the lobby and fight. The host's lance deploys at the south edge.</p>
      </div>
      <div class="actions"><button class="btn" data-go="join">Join game</button><button class="btn primary" data-go="host">Host game</button></div>
    </div></div>`, { back: () => this.screens.title(), host: () => this.host(), join: () => this.join() });
  }

  async host() {
    this.leave();
    this.net = new Net();
    this.role = 'host';
    this.hook();
    this.busyScreen('Preparing pairing code…');
    let cam = true;
    try { await startCamera(); } catch { cam = false; }
    let code;
    try { code = await this.net.host(); } catch (e) { return this.fail('Could not start a connection: ' + e.message); }
    this.code = code;
    const img = await qrDataUrl(code);
    this.screens.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Host · Step 1 of 2</h2><button class="btn small" data-go="back">Cancel</button></div>
      <p class="brief">Your opponent taps <b>Join game</b> and scans this code.</p>
      <div class="qrbox"><img src="${img}" alt="Pairing code"></div>
      <div class="actions" style="justify-content:center"><button class="btn small" data-go="copy">Copy code</button>${navigator.share ? '<button class="btn small" data-go="share">Share code</button>' : ''}</div>
      <p class="brief">Then their phone shows a reply code. <b>Scan it</b> to finish pairing.</p>
      <div class="actions"><button class="btn primary" data-go="scan">Scan reply ▸</button></div>
      ${cam ? '' : '<div class="hint">Camera unavailable. Use Copy/Share and paste the reply instead.</div>'}
    </div></div>`, {
      back: () => this.menu(),
      copy: () => this.copy(code),
      share: () => navigator.share({ text: code }).catch(() => {}),
      scan: () => this.scanner('Scan the reply code on your opponent\'s phone', async (c) => {
        this.busyScreen('Connecting…');
        try { await this.net.accept(c); } catch (e) { return this.fail(e.message, () => this.host()); }
        this.waitOpen();
      }, () => this.host()),
    });
  }

  async join() {
    this.leave();
    this.net = new Net();
    this.role = 'guest';
    this.hook();
    this.scanner('Scan the code on the host\'s phone', async (c) => {
      this.busyScreen('Creating reply code…');
      let answer;
      try { answer = await this.net.join(c); } catch (e) { return this.fail(e.message, () => this.join()); }
      this.code = answer;
      const img = await qrDataUrl(answer);
      stopCamera();
      this.screens.set(`<div class="screen scroll"><div class="sheet panel">
        <div class="row between"><h2 class="neon">Join · Step 2 of 2</h2><button class="btn small" data-go="back">Cancel</button></div>
        <p class="brief">Show this reply code to the host. They tap <b>Scan reply</b>.</p>
        <div class="qrbox"><img src="${img}" alt="Reply code"></div>
        <div class="actions" style="justify-content:center"><button class="btn small" data-go="copy">Copy code</button>${navigator.share ? '<button class="btn small" data-go="share">Share code</button>' : ''}</div>
        <div class="hint conn">Waiting for the host…</div>
      </div></div>`, { back: () => this.menu(), copy: () => this.copy(answer), share: () => navigator.share({ text: answer }).catch(() => {}) });
      this.waitOpen(false);
    }, () => this.menu());
  }

  // Camera scanner with a paste-code fallback
  async scanner(title, onCode, back) {
    let cam = true;
    try { await startCamera(); } catch { cam = false; }
    this.screens.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">${esc(title)}</h2><button class="btn small" data-go="back">Back</button></div>
      ${cam ? '<div class="scanbox"><video playsinline muted autoplay></video><div class="scanframe"></div></div>' : '<div class="hint">No camera access. Paste the code instead.</div>'}
      <details ${cam ? '' : 'open'}><summary class="label">Paste a code instead</summary>
        <textarea class="codein" rows="3" placeholder="IRS1|…"></textarea>
        <div class="actions"><button class="btn small primary" data-go="paste">Use code</button></div></details>
    </div></div>`, {
      back: () => { this.scan?.stop?.(); back(); },
      paste: () => {
        const v = this.screens.el.querySelector('.codein').value.trim();
        if (!v.startsWith('IRS1|')) { play('error'); return; }
        this.scan?.stop?.();
        onCode(v);
      },
    });
    if (cam) {
      const video = this.screens.el.querySelector('video');
      video.srcObject = await startCamera();
      video.play().catch(() => {});
      this.scan = scanQR(video, (t) => t.startsWith('IRS1|'));
      const code = await this.scan;
      if (code) { play('confirm'); onCode(code); }
    }
  }
  waitOpen(showScreen = true) {
    if (showScreen) this.busyScreen('Connecting…');
    clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => {
      if (this.net?.open) return;
      const el = this.screens.el.querySelector('.conn, .busy');
      if (el) el.innerHTML = 'Still connecting… Make sure both phones are on the <b>same Wi-Fi or hotspot</b>, both allowed camera access, and the codes were scanned in order (host → join → host). If it doesn\'t connect, cancel and try again.';
    }, 15000);
  }
  busyScreen(text) {
    this.screens.set(`<div class="screen"><div class="sheet panel"><h2 class="neon">Local Multiplayer</h2><div class="hint busy">${esc(text)}</div>
      <div class="actions"><button class="btn small" data-go="back">Cancel</button></div></div></div>`, { back: () => this.menu() });
  }
  fail(msg, retry = () => this.menu()) {
    play('error');
    this.screens.set(`<div class="screen"><div class="sheet panel"><h2 class="neon-m">Pairing problem</h2><p class="brief">${esc(msg)}</p>
      <div class="actions"><button class="btn" data-go="back">Back</button><button class="btn primary" data-go="retry">Try again</button></div></div></div>`, { back: () => this.menu(), retry });
  }
  copy(code) {
    navigator.clipboard?.writeText(code).then(() => this.app.hud.banner('CODE COPIED', 'pl', 900)).catch(() => {});
  }

  // ---------------------------------------------------------------- network events
  hook() {
    const net = this.net;
    net.addEventListener('open', () => {
      clearTimeout(this.slowTimer);
      stopCamera();
      play('phase');
      net.send({ t: 'hello', v: 1, name: this.me.name });
      this.lobby();
    });
    net.addEventListener('close', () => {
      if (this.net !== net) return;
      this.app.battle.netLost();
      if (!this.inBattle) this.fail('Connection lost.', () => this.menu());
    });
    net.addEventListener('message', (e) => this.onMessage(e.detail));
  }
  onMessage(m) {
    switch (m.t) {
      case 'hello': this.opp = { name: m.name, lance: [], ready: false }; this.lobbyRender(); break;
      case 'lobby':
        this.opp = { name: m.name, lance: m.lance, ready: m.ready };
        if (m.map && this.role === 'guest') this.map = m.map;
        if (!this.inBattle) this.lobbyRender();
        break;
      case 'start': this.startBattle(m); break;
      case 'bye':
        this.net?.close();
        if (this.inBattle) this.app.battle.netLost('Your opponent left the battle.');
        else this.fail('Your opponent left.', () => this.menu());
        break;
      default: this.app.battle.onNet(m);
    }
  }

  // ---------------------------------------------------------------- lobby
  lobby() {
    this.inBattle = false;
    this.me.ready = false;
    this.lobbyRender();
    this.sendLobby();
  }
  sendLobby() {
    this.net?.send({ t: 'lobby', name: this.me.name, lance: this.me.lance, ready: this.me.ready, map: this.role === 'host' ? this.map : undefined });
  }
  lobbyRender() {
    if (this.inBattle || !this.net?.open) return;
    const me = this.me, opp = this.opp;
    const host = this.role === 'host';
    const tons = me.lance.reduce((t, id) => t + MECHS[id].tons, 0);
    const oppTons = opp ? opp.lance.reduce((t, id) => t + MECHS[id].tons, 0) : 0;
    const saved = host && loadMpSave();
    const seg = (key, opts) => `<div class="seg${opts.length > 5 ? ' grid3' : ''}">${opts.map(([v, l]) => `<button class="btn small ${this.map[key] === v ? 'on' : ''}" data-go="map" data-arg="${key}:${v}" ${host ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
    const canStart = host && me.ready && opp?.ready && me.lance.length && opp.lance.length;
    const pool = this.hangar();
    if (pool) me.lance = me.lance.filter((id, i) => me.lance.slice(0, i + 1).filter((x) => x === id).length <= (pool[id] || 0)); // never more than you own
    this.screens.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Lobby · ${host ? 'Host' : 'Guest'}</h2><button class="btn small" data-go="leave">Leave</button></div>
      <div class="row"><span class="label">Callsign</span><input class="namein" maxlength="14" value="${esc(me.name)}"></div>
      <div class="panel" style="padding:10px"><span class="label">Opponent</span>
        <div class="row between"><b class="neon-m">${esc(opp?.name || 'Connecting…')}</b><span class="mono">${opp ? `${opp.lance.length} mechs · ${oppTons}t` : ''}</span><span class="${opp?.ready ? 'res ok' : 'hint'}">${opp?.ready ? 'READY' : 'choosing…'}</span></div>
        <div class="lance" style="margin-top:6px">${(opp?.lance || []).map((id) => `<span class="chip"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t</span>`).join('')}</div></div>
      <div class="row between"><h3>Your lance (${me.lance.length}/4 · ${tons} tons)</h3><button class="btn small" data-go="compare">Compare all</button></div>
      <div class="lance">${me.lance.map((id, i) => `<span class="chip"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t ${me.ready ? '' : `<span class="x" data-go="rm" data-arg="${i}">✕</span>`}</span>`).join('')}</div>
      ${this.lobbyMsg ? `<div class="hint" style="color:var(--amber)">${esc(this.lobbyMsg)}</div>` : ''}
      ${pool ? `<div class="hint">Using <b>your career hangar</b>: each mech you own can go once (duels don't damage them). Own <b>${FREE_UNLOCK_MECHS} mechs</b> to pick <b>any</b> mech, any number of times.</div>` : ''}
      ${me.ready ? '' : `<div class="cards">${(pool ? MECH_ORDER.filter((id) => pool[id]) : MECH_ORDER).map((id) => { const n = me.lance.filter((x) => x === id).length; return mechCard(id, `${n ? `<span class="badge">×${n}</span>` : ''}${pool ? `<div class="cl" style="color:var(--dim)">You own ${pool[id]}</div>` : ''}`, n > 0, 'add'); }).join('')}</div>`}
      <h3>Battlefield ${host ? '' : '(host chooses)'}</h3>
      ${seg('biome', [['random', 'Random'], ...BIOME_ORDER.map((b) => [b, BIOMES[b].name.split(' ').pop()])])}
      ${seg('size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']])}
      <div class="actions">
        ${saved ? '<button class="btn" data-go="resume">Resume saved battle</button>' : ''}
        <button class="btn ${me.ready ? 'on' : ''}" data-go="ready" ${me.lance.length ? '' : 'disabled'}>${me.ready ? 'Ready ✓' : 'Ready?'}</button>
        ${host ? `<button class="btn primary" data-go="start" ${canStart ? '' : 'disabled'}>Start battle ▸</button>` : '<span class="hint">The host starts the battle.</span>'}
      </div>
    </div></div>`, {
      leave: () => this.menu(),
      add: (id) => {
        const p = this.hangar();
        this.lobbyMsg = '';
        if (me.lance.length >= 4) { play('error'); this.lobbyMsg = 'A lance holds 4 mechs: tap ✕ on one to remove it first.'; }
        else if (p && me.lance.filter((x) => x === id).length >= (p[id] || 0)) { play('error'); this.lobbyMsg = `You only own ${p[id]} ${MECHS[id].name}${p[id] > 1 ? 's' : ''}, and ${p[id] > 1 ? 'they are' : 'it is'} already in your lance. Own ${FREE_UNLOCK_MECHS} mechs to pick freely.`; }
        else { me.lance.push(id); play('select'); }
        this.lobbyRender(); this.sendLobby();
      },
      rm: (i) => { me.lance.splice(+i, 1); this.lobbyMsg = ''; this.lobbyRender(); this.sendLobby(); },
      map: (arg) => { const [k, v] = arg.split(':'); this.map[k] = v; this.lobbyRender(); this.sendLobby(); },
      ready: () => { me.ready = !me.ready; play('toggle'); this.lobbyRender(); this.sendLobby(); },
      start: () => this.hostStart(),
      resume: () => this.hostResume(),
    });
    const inp = this.screens.el.querySelector('.namein');
    inp?.addEventListener('change', () => { me.name = inp.value.trim() || 'Pilot'; settings.playerName = me.name; saveSettings(); this.sendLobby(); });
  }

  // ---------------------------------------------------------------- battle start
  hostStart() {
    const seed = (Date.now() % 1e9) | 0;
    const biome = this.map.biome === 'random' ? BIOME_ORDER[seed % BIOME_ORDER.length] : this.map.biome;
    const cfg = {
      seed, map: generateMap({ size: this.map.size, biome, seed }), objective: { type: 'destroy', maxTurns: 30 }, meta: { mode: 'mp' },
      sides: [
        { name: this.me.name, colors: COLORS[0], units: this.me.lance.map((c, i) => ({ chassis: c, pilot: { name: `${this.me.name}-${PILOT_NAMES[i]}`, gunnery: 4, piloting: 5 } })) },
        { name: this.opp.name, colors: COLORS[1], units: this.opp.lance.map((c, i) => ({ chassis: c, pilot: { name: `${this.opp.name}-${PILOT_NAMES[i]}`, gunnery: 4, piloting: 5 } })) },
      ],
    };
    this.net.send({ t: 'start', cfg });
    this.startBattle({ cfg });
  }
  hostResume() {
    const state = loadMpSave();
    if (!state) return;
    state.sides[0].name = this.me.name;
    state.sides[1].name = this.opp?.name || state.sides[1].name;
    this.net.send({ t: 'start', state });
    this.startBattle({ state });
  }
  startBattle(m) {
    this.inBattle = true;
    const side = this.role === 'host' ? 0 : 1;
    const onEnd = (st) => {
      localStorage.removeItem(MP_SAVE);
      this.screens.results(st, () => { if (this.net?.open) this.lobby(); else this.menu(); }, [st.winner === side ? 'You won the duel!' : st.winner === -1 ? 'Mutual destruction.' : 'Your lance was defeated.', this.net?.open ? 'Continue to return to the lobby for a rematch.' : 'Connection closed.'], side);
    };
    this.app.startNetBattle(m, this.net, side, onEnd);
  }
}

export function loadMpSave() { try { return JSON.parse(localStorage.getItem(MP_SAVE) || 'null'); } catch { return null; } }
export function saveMp(state) { try { localStorage.setItem(MP_SAVE, JSON.stringify(state)); } catch { /* quota */ } }
