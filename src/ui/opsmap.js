// Career operations map: the whole frontier as a zoomed-out 3D hex map with the
// story path (flags, your lead mech) and the job board as pins in matching terrain.
import * as THREE from 'three';
import { MECHS } from '../data/mechs.js';
import { BIOMES } from '../data/terrain.js';
import { FACTIONS, CAMPAIGNS } from '../data/campaign.js';
import { regionMap, pinSpots } from '../engine/region.js';
import { buildUnit } from '../engine/unit.js';
import { dirToward } from '../engine/hex.js';
import { hexWorld } from '../render/board.js';
import { settings, saveSettings } from '../settings.js';
import { play, playMusic, MUSIC } from '../audio.js';
import { esc } from './hud.js';
import * as K from '../career.js';

const cr = (n) => `${Math.round(n).toLocaleString()} cr`;
const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : Math.round(n / 1000) + 'k');
const TYPE_COLOR = { destroy: 0x2ef6ff, survive: 0x2ef6ff, breakthrough: 0x2ef6ff, rescue: 0x39ff8f, headhunter: 0xff3b5c, duel: 0xff3b5c, recon: 0x8fd8ff, raid: 0xffa42b, zone: 0xb05cff, salvage: 0xffd23e };
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, ...extra });

export class OpsMap {
  constructor(app, ui) {
    this.app = app; this.ui = ui;
    this.group = new THREE.Group();
    app.view.add(this.group);
    this.filter = null;
    this.sel = null;
    app.view.onUpdate((dt) => this.frame(dt));
    this.t = 0;
  }
  get c() { return K.loadCareer(); }

  // ---------------------------------------------------------------- 3D
  build(c) {
    const C = CAMPAIGNS[c.faction];
    const R = regionMap(c.seed, C.missions);
    const { board, units, view } = this.app;
    this.app.showBackdrop(false);
    this.app.objmarks?.clear();
    if (board.map !== R.map) board.build(R.map);
    board.setGridVisible(true);
    this.R = R;
    // the lead mech stands at the last flag you reached
    const here = (i) => (i <= 0 ? R.hq : R.flags[Math.min(i, R.flags.length) - 1]);
    const shown = Math.min(c.mapStory ?? c.story, c.story);
    const lead = c.mechs.filter((m) => !m.wrecked).sort((a, b) => MECHS[b.chassis].tons - MECHS[a.chassis].tons)[0] || c.mechs[0];
    const u = buildUnit(lead.chassis, { id: 0, side: 0 });
    const pos = here(shown);
    Object.assign(u, { q: pos.q, r: pos.r, facing: 0 });
    units.build({ map: R.map, units: [u] }, [FACTIONS[c.faction].colors]);
    this.lead = u;
    units.get(0)?.root.scale.setScalar(2.4); // a game piece on a big map
    view.scene.fog.density = 0.0045; // see the whole frontier
    this.drawMarks(c);
    // walk to the new flag after a story win
    if (shown < c.story) {
      const leg = R.legs[c.story - 1] || [];
      const path = leg.map((p, i) => ({ q: p.q, r: p.r, f: i ? dirToward(leg[i - 1], p) : u.facing }));
      c.mapStory = c.story; K.saveCareer(c);
      setTimeout(() => {
        if (this.app.board.map !== R.map) return;
        this.follow = true;
        units.animateMove(0, path, 'run', (kind) => { if (kind === 'step') play('step', { vol: 0.35 }); }).then(() => { const end = path[path.length - 1]; if (end) Object.assign(u, { q: end.q, r: end.r }); this.follow = false; play('confirm'); this.app.hud.banner('NEW OBJECTIVE', 'pl', 1400); });
      }, 900);
    } else if (c.mapStory !== c.story) { c.mapStory = c.story; K.saveCareer(c); }
    const w = hexWorld(R.map, pos.q, pos.r);
    view.rig.auto = null;
    view.rig.yaw = view.rig.yawGoal = 0;
    view.rig.jump(w.x, w.z - 4);
    view.rig.distGoal = window.innerWidth < window.innerHeight ? 52 : 40;
    view.rig.pitchGoal = 1.05;
  }
  clearMarks() {
    this.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); });
    this.group.clear();
  }
  drawMarks(c) {
    this.clearMarks();
    const R = this.R, map = R.map;
    const W = (p, y = 0) => hexWorld(map, p.q, p.r).add(new THREE.Vector3(0, y, 0));
    const add = (o, p, y = 0) => { o.position.copy(W(p, y)); this.group.add(o); return o; };
    // path legs: walked (solid cyan), next (amber), later (faint)
    // breadcrumb dots along each leg
    const dot = new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2);
    R.legs.forEach((leg, i) => {
      const done = i < c.story, next = i === c.story;
      const mat = basic(done ? 0x2ef6ff : next ? 0xffd23e : 0xcfd6e6, { opacity: done ? 0.95 : next ? 0.95 : 0.4, depthTest: false });
      leg.forEach((p, j) => {
        if (j === 0 || j === leg.length - 1) return;
        const m = add(new THREE.Mesh(dot, mat), p, 0.1);
        m.renderOrder = 4;
        if (next) m.userData.blink = j;
      });
    });
    // HQ pad
    const hq = add(new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), basic(0x2ef6ff, { opacity: 0.85, side: THREE.DoubleSide })), R.hq, 0.08);
    hq.renderOrder = 3;
    // story flags
    R.flags.forEach((f, i) => {
      const col = i < c.story ? 0x39ff8f : i === c.story ? 0xffd23e : 0x8a93a8;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6).translate(0, 1.1, 0), new THREE.MeshStandardMaterial({ color: 0xb8bcc8, metalness: 0.7, roughness: 0.3 })), f);
      const banner = add(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55).translate(0.45, 0, 0), basic(col, { opacity: 1, side: THREE.DoubleSide })), f, 1.85);
      banner.userData.wave = true;
      const ring = add(new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), basic(col, { opacity: 0.9, side: THREE.DoubleSide, depthTest: false })), f, 0.08);
      ring.renderOrder = 3;
      if (i === c.story) ring.userData.pulse = 4;
    });
    // contract pins
    this.pins = pinSpots(R, c.contracts);
    for (const k of c.contracts) {
      const p = this.pins.get(k.id);
      const col = TYPE_COLOR[k.type] || 0x2ef6ff;
      const dim = this.filter && this.filter !== k.type;
      const beam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6, 1, true).translate(0, 1.2, 0), basic(col, { opacity: dim ? 0.08 : 0.5, blending: THREE.AdditiveBlending })), p);
      beam.userData.pin = k.id;
      const ring = add(new THREE.Mesh(new THREE.RingGeometry(0.6, 0.8, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), basic(col, { opacity: dim ? 0.15 : 0.9, side: THREE.DoubleSide, depthTest: false })), p, 0.08);
      ring.renderOrder = 3;
      if (this.sel?.id === k.id) ring.userData.pulse = 6;
    }
  }
  frame(dt) {
    this.t += dt;
    if (!this.R || this.app.board.map !== this.R.map) { if (this.group.children.length) { this.clearMarks(); this.R = null; } return; }
    for (const o of this.group.children) {
      if (o.userData.pulse) { const k = 1 + Math.sin(this.t * o.userData.pulse) * 0.15; o.scale.set(k, 1, k); }
      if (o.userData.wave) o.rotation.y = Math.sin(this.t * 1.7) * 0.35;
      if (o.userData.blink) { const k = 0.75 + 0.45 * Math.max(0, Math.sin(this.t * 4 - o.userData.blink * 0.6)); o.scale.set(k, 1, k); }
    }
    if (this.follow) { const v = this.app.units.get(0); if (v) this.app.view.rig.focus(v.root.position.x, v.root.position.z - 4); }
    // DOM pins follow their hexes on screen
    const layer = this.layer;
    if (!layer || !layer.isConnected) return;
    const cam = this.app.view.camera;
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const el of layer.children) {
      const p = el._at;
      if (!p) continue;
      const v = hexWorld(this.R.map, p.q, p.r).add(new THREE.Vector3(0, el._y || 2.5, 0)).project(cam);
      const on = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1;
      el.style.display = on ? '' : 'none';
      if (on) el.style.transform = `translate(${((v.x + 1) / 2) * vw}px, ${((1 - v.y) / 2) * vh}px) translate(-50%, -100%)`;
    }
  }

  // ---------------------------------------------------------------- screen
  open() {
    const c = this.c;
    if (!c) return this.ui.newCareer();
    if (K.ensureLoaner(c)) this.app.hud.banner('LOANER MECH ISSUED', 'pl', 1500);
    playMusic(MUSIC.menu);
    if (!this.R || this.app.board.map !== this.R?.map || this.builtFor !== c.seed + ':' + c.story + ':' + c.contracts.map((k) => k.id).join()) {
      this.build(c);
      this.builtFor = c.seed + ':' + c.story + ':' + c.contracts.map((k) => k.id).join();
    } else this.drawMarks(c);
    this.render();
  }
  render() {
    const c = this.c;
    const F = FACTIONS[c.faction];
    const C = CAMPAIGNS[c.faction];
    const st = K.storyContract(c);
    const types = [...new Set(c.contracts.map((k) => k.type))];
    const tabs = [['contracts', 'Contracts'], ['hangar', 'Hangar'], ['market', 'Market'], ['pilots', 'Pilots']];
    const pin = (k) => `<button class="opin tier-${k.tier} t-${k.type} ${this.filter && this.filter !== k.type ? 'dim' : ''} ${this.sel?.id === k.id ? 'sel' : ''}" data-go="pin" data-arg="${k.id}"><span class="oi">${K.OBJ_TYPES[k.type]?.icon || '✖'}</span>${short(k.pay)}</button>`;
    const flag = (m, i) => `<button class="oflag ${i < c.story ? 'done' : i === c.story ? 'next' : 'later'} ${this.sel?.flag === i ? 'sel' : ''}" data-go="flag" data-arg="${i}">${i < c.story ? '✓' : '★'} ${i + 1}</button>`;
    const sheet = this.sheetHTML(c, st);
    this.ui.s.set(`<div class="screen ops">
      <div class="opstop panel">
        <div class="row between"><div><div class="label" style="color:${F.colors.css}">${esc(F.short)} · ${esc(K.rankOf(c))}</div><b class="neon">${esc(c.callsign.toUpperCase())}</b></div><div class="row" style="gap:8px"><div style="text-align:right"><b class="neon">${cr(c.credits)}</b><div class="label">${K.ownedCount(c)} mechs · ${c.won}W/${c.lost}L</div></div><button class="btn small" data-go="menu">Menu</button></div></div>
        <div class="seg tabs">${tabs.map(([k, l]) => `<button class="btn small ${k === 'contracts' ? 'on' : ''}" data-go="tab" data-arg="${k}">${l}</button>`).join('')}</div>
        <div class="ofilters"><button class="ochip ${!this.filter ? 'on' : ''}" data-go="filter" data-arg="">All</button>${types.map((t) => `<button class="ochip t-${t} ${this.filter === t ? 'on' : ''}" data-go="filter" data-arg="${t}">${K.OBJ_TYPES[t].icon} ${esc(K.OBJ_TYPES[t].label)}</button>`).join('')}<button class="ochip" data-go="list">☰ List</button></div>
      </div>
      <div class="opins">${C.missions.map(flag).join('')}${c.contracts.map(pin).join('')}</div>
      <div class="opsfoot">${sheet || `<div class="row" style="gap:6px;justify-content:center"><button class="btn small" data-go="newboard">↻ Look for other work</button><button class="btn small" data-go="home">◎ Recentre</button></div><div class="hint" style="text-align:center">Tap a pin for the job, or a ★ flag for the story. Drag to pan, pinch to zoom.</div>`}</div>
    </div>`, {
      tab: (t) => { this.sel = null; this.ui.hub(t); },
      menu: () => { this.app.showBackdrop(true); this.ui.s.title(); },
      list: () => { settings.opsView = 'list'; saveSettings(); this.sel = null; this.app.showBackdrop(true); this.ui.hub('contracts'); },
      filter: (t) => { this.filter = t || null; if (this.sel && !this.sel.flag && this.filter && this.sel.type !== this.filter) this.sel = null; play('ui'); this.drawMarks(this.c); this.render(); },
      pin: (id) => { const k = this.c.contracts.find((x) => x.id === id); this.select(k ? { id, type: k.type } : null, this.pins.get(id)); },
      flag: (i) => { i = +i; this.select({ flag: i }, this.R.flags[i]); },
      close: () => { this.sel = null; this.drawMarks(this.c); this.render(); },
      brief: (id) => { this.sel = null; this.ui.contractScreen(id); },
      newboard: () => { play('ui'); K.newBoard(this.c); this.sel = null; this.open(); },
      home: () => { const p = { q: this.lead.q, r: this.lead.r }; const w = hexWorld(this.R.map, p.q, p.r); this.app.view.rig.focus(w.x, w.z - 4, 52); play('ui'); },
    });
    this.layer = this.ui.s.el.querySelector('.opins');
    const btns = [...this.layer.children];
    C.missions.forEach((m, i) => { btns[i]._at = this.R.flags[i]; btns[i]._y = 2.9; });
    c.contracts.forEach((k, i) => { btns[C.missions.length + i]._at = this.pins.get(k.id); btns[C.missions.length + i]._y = 2.7; });
    this.frame(0);
  }
  select(sel, at) {
    play('select');
    this.sel = sel;
    this.follow = false;
    if (at) { const w = hexWorld(this.R.map, at.q, at.r); this.app.view.rig.focus(w.x, w.z + 3); }
    this.drawMarks(this.c);
    this.render();
  }
  sheetHTML(c, st) {
    const s = this.sel;
    if (!s) return '';
    const close = '<button class="btn small" data-go="close">✕</button>';
    if (s.flag !== undefined) {
      const C = CAMPAIGNS[c.faction];
      const m = C.missions[s.flag];
      const i = s.flag;
      let status, btn = '';
      if (i < c.story) status = '<span style="color:var(--green)">Completed ✓</span>';
      else if (i > c.story) status = `<span class="k">Complete ${esc(C.missions[c.story]?.title || 'the previous mission')} first.</span>`;
      else if (st?.locked) status = `<span style="color:var(--amber)">Unlocks when you own ${st.needs} mechs (you own ${K.ownedCount(c)}). Buy or salvage more to continue the story.</span>`;
      else { status = `<span style="color:var(--amber)">Your next story contract · ${cr(st.pay)}</span>`; btn = `<button class="btn primary" data-go="brief" data-arg="${st.id}">Briefing ▸</button>`; }
      return `<div class="opsheet panel story"><div class="row between"><div><div class="label">STORY ${i + 1} of ${C.missions.length} · ${esc(BIOMES[m.biome].name)}</div><b class="neon-m">★ ${esc(m.title)}</b><div class="k">${esc(m.location)}</div></div>${close}</div><div class="brief" style="font-size:14px">${status}</div><div class="actions flow">${btn}</div></div>`;
    }
    const k = c.contracts.find((x) => x.id === s.id);
    if (!k) return '';
    return `<div class="opsheet panel"><div class="row between"><div><div class="label">${esc(k.employer)} · ${esc(BIOMES[k.biome].name)}</div><b class="neon">${esc(K.OBJ_TYPES[k.type].icon)} ${esc(k.title)}</b></div>${close}</div>
      <div class="row between"><span class="cl">${esc(K.OBJ_TYPES[k.type].label)} · <span class="tier ${k.tier}">${({ easy: 'Easy', normal: 'Standard', hard: 'Hard' })[k.tier]}</span>${k.salvage ? ' · Salvage' : ''}</span><b class="pay">${cr(k.pay)}</b></div>
      <div class="k" style="font-size:13px">${esc(K.OBJ_TYPES[k.type].blurb)}</div>
      ${k.limit ? `<div class="climit">⚖ ${esc(K.limitText(k.limit))}</div>` : ''}${this.ui.odds(k.myPow, k.ePow)}
      <div class="lance" style="margin-top:4px">${k.enemies.map((id) => `<span class="chip"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t</span>`).join('')}</div>
      <div class="actions flow"><button class="btn primary" data-go="brief" data-arg="${k.id}">Briefing ▸</button></div></div>`;
  }
}
