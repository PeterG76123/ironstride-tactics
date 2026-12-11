// Mech Lab: refit an owned mech. Weapons per body section (with one mod each),
// armor, heat sinks, jump jets, ammo and mech-wide upgrades, all limited by
// tonnage and critical slots. Changes are drafted, priced, then applied.
import { dollOf, primsSVG, primBox, locName } from './dolls.js';
import { MECHS, weightClass } from '../data/mechs.js';
import { WEAPONS, WEAPON_MODS, WEAPON_GROUPS, modAllowed, weaponPrice, ammoPrice, baseId } from '../data/weapons.js';
import { LOCS, LOC_NAMES, buildUnit, walkMP, runMP } from '../engine/unit.js';
import { UPGRADES, analyze, refitQuote, designOf, defaultDesign, upgradeTons, upgradeSlots, ARMOR_PRICE, SINK_PRICE, JET_PRICE, CORE_SINK_TONS, enginePrice, engineRange } from '../engine/design.js';
import { engineTons } from '../engine/unit.js';
import { mechPower } from '../engine/power.js';
import { weaponInfoHTML } from './weaponinfo.js';
import { weaponIcon, icon, iconSVG, CLASS_COLOR } from './icons.js';
import { play } from '../audio.js';
import { esc } from './hud.js';
import * as K from '../career.js';
import { openSimulator } from './simulator.js';

const cr = (n) => `${Math.round(n).toLocaleString()} cr`;
const t = (n) => `${Math.round(n * 2) / 2} t`;
const unlockAt = (id) => K.weaponUnlockAt(id);
const RANK_AT = K.RANK_AT;

export class MechLab {
  constructor(app, ui) { this.app = app; this.ui = ui; }
  get s() { return this.ui.s; }
  get c() { return K.loadCareer(); }

  open(uid, back) {
    const c = this.c;
    const m = c.mechs.find((x) => x.uid === uid);
    if (!m) return back();
    this.uid = uid; this.back = back;
    this.draft = JSON.parse(JSON.stringify(designOf(m)));
    this.store = JSON.parse(JSON.stringify(K.storageOf(c)));
    this.sel = null; this.picker = null; this.pickTab = null;
    this.loc = this.draft.weapons[0]?.[1] || 'CT';
    this.fresh = true;
    this.render(false);
    this.fresh = false;
  }
  render(keepScroll = true) {
    const c = this.c;
    const m = c.mechs.find((x) => x.uid === this.uid);
    const M = MECHS[m.chassis];
    const D = this.draft;
    const A = analyze(m.chassis, D);
    const cur = designOf(m);
    const ST = this.store;
    const q = refitQuote(m.chassis, cur, D, K.price(m.chassis), K.storageOf(c), ST);
    const blocked = m.wrecked ? 'This mech is wrecked. Rebuild it in the Hangar first.' : K.repairCost(m) ? `Repair it first (${cr(K.repairCost(m))} in the Hangar): the lab only refits mechs in full working order.` : null;
    const pilot = c.pilots[0];
    const powNow = Math.round(mechPower(m, pilot)), powNew = Math.round(mechPower({ chassis: m.chassis, design: D }, pilot));
    const u = buildUnit(m.chassis, { design: D });
    const why = blocked || A.errors[0] || (!q.changed ? 'No changes yet.' : q.total > c.credits ? `You need ${cr(q.total)}; you have ${cr(c.credits)}.` : null);
    const pct = Math.min(100, (A.used / A.max) * 100);
    const locs = LOCS.filter((l) => M.arms || (l !== 'LA' && l !== 'RA'));
    const sc = this.s.el.querySelector('.screen.scroll');
    const keep = keepScroll && sc ? sc.scrollTop : 0;
    const wrow = (w, i) => {
      const d = WEAPONS[w[0]];
      const on = this.sel === i;
      return `<div class="lw ${on ? 'on' : ''}" data-go="selw" data-arg="${i}">${weaponIcon(w[0], 'wic c-' + d.cls)}<b>${esc(WEAPONS[baseId(w[0])].short)}</b>${d.wmod ? `<span class="tag">${esc(WEAPON_MODS[d.wmod].short)}</span>` : ''}${w[2] ? '<span class="tag">rear</span>' : ''}<span class="k">${t(d.tons)} · ${d.slots} sl</span></div>
        ${on ? this.weaponPanel(m, w, i, A, locs) : ''}`;
    };
    const stepper = (label, val, go, sub = '', minus = true, plus = true) => `<div class="lstep"><div><b>${label}</b>${sub ? `<div class="k">${sub}</div>` : ''}</div><div class="row" style="gap:6px"><button class="btn small" data-go="${go}" data-arg="-1" ${minus ? '' : 'disabled'}>−</button><b class="lnum">${val}</b><button class="btn small" data-go="${go}" data-arg="1" ${plus ? '' : 'disabled'}>+</button></div></div>`;
    const ammoIds = [...new Set(D.weapons.map(([id]) => baseId(id)).filter((id) => WEAPONS[id].ammo))];
    this.s.set(`<div class="screen scroll ${this.fresh ? '' : 'noanim'}"><div class="sheet panel lab">
      <div class="row between"><div><div class="label">MECH LAB · ${esc(M.code)} · ${weightClass(M.tons)} ${M.tons}t</div><h2 class="neon">${esc(M.name.toUpperCase())}</h2>${m.name ? `<div class="k" style="color:var(--cyan)">Variant: ${esc(K.variantName(m))}</div>` : ''}</div><button class="btn small labback" data-go="back" title="Leave the Mech Lab">◀ Back to<br>Hangar</button></div>
      <div class="row" style="gap:6px"><button class="btn small" data-go="sim">🎯 Simulator</button><button class="btn small" data-go="rename">✎ Variant</button></div>
      ${blocked ? `<div class="climit big" style="color:var(--red);border-color:rgba(255,59,92,.5)">${esc(blocked)}</div>` : ''}
      <div class="lbar"><div class="row between"><span class="label">Weight</span><b class="${A.used > A.max ? 'bad' : ''}">${t(A.used)} / ${A.max} t${A.spare > 0.01 ? ` <span class="k">(${t(A.spare)} free)</span>` : ''}</b></div><div class="mini big"><i style="width:${pct}%;background:${A.used > A.max ? 'var(--red)' : 'var(--cyan)'}"></i></div>
        <div class="row between" style="margin-top:4px"><span class="label">Free slots</span><b class="${A.flexNeed > A.flexFree ? 'bad' : ''}">${A.flexNeed} / ${A.flexFree}</b></div></div>
      <div class="dgrid lstats"><div><span class="k">Move</span><b>${walkMP(u)}/${runMP(u)}${u.jump ? '/' + u.jump : ''}</b></div><div><span class="k">Armor</span><b>${A.armorPts}</b>/${A.maxArmor}</div><div><span class="k">Heat</span><b class="${A.heat - A.diss > 6 ? 'bad' : A.heat - A.diss > 2 ? 'warn' : 'good'}">${A.heat}</b> vs <b>${A.diss}</b> sinks</div><div><span class="k">Strength</span><b>${powNew.toLocaleString()}</b>${powNew !== powNow ? ` <span class="${powNew > powNow ? 'good' : 'bad'}">${powNew > powNow ? '+' : ''}${(powNew - powNow).toLocaleString()}</span>` : ''}</div></div>
      ${A.errors.map((e) => `<div class="lerr">✖ ${esc(e)}</div>`).join('')}${A.warns.map((e) => `<div class="lwarn">⚠ ${esc(e)}</div>`).join('')}
      <h3>Weapons</h3>
      <div class="hint">Tap a body section to see and change its weapons. Colours show how much armor each section carries.</div>
      ${this.dollMap(M, D, A, u, locs)}
      ${(() => {
        const l = locs.includes(this.loc) ? this.loc : locs[0];
        const list = D.weapons.map((w, i) => [w, i]).filter(([w]) => w[1] === l);
        const freeL = A.free[l] - A.wslots[l];
        const arm = (u.armor[l] || 0), rear = u.armor[l + 'R'];
        return `<div class="lloc sel"><div class="row between"><span><b>${esc(locName(m.chassis, l))}</b> <span class="k">${A.wslots[l]}/${A.free[l]} weapon slots · armor ${arm}${rear !== undefined ? ` + ${rear} rear` : ''}</span></span><button class="btn small" data-go="add" data-arg="${l}" ${blocked || freeL <= 0 ? 'disabled' : ''}>+ Add</button></div>
          ${list.map(([w, i]) => wrow(w, i)).join('') || `<div class="k" style="padding:2px 0 4px">${A.free[l] ? 'No weapons here yet.' : 'This section has no free slots for weapons.'}</div>`}
          ${this.picker === l ? this.pickerHTML(l, freeL, A, c) : ''}</div>`;
      })()}
      <div class="hint">Ammo, heat sinks, jump jets and upgrades share whatever slots the weapons leave free.</div>
      <h3>Armor</h3>
      ${(() => {
        // the most armor that still fits the tonnage: everything past it is overweight
        const fit = Math.max(0, Math.min(A.maxArmorTons, Math.floor((D.armor + A.spare) * 2 + 1e-6) / 2));
        const f = A.maxArmorTons ? fit / A.maxArmorTons : 0;
        const pos = (x) => `calc(${x} * (100% - 22px) + 11px)`;
        return `<div class="lstep"><div><b data-av>${t(D.armor)}</b> <span class="k" data-ap>= ${A.armorPts} of ${A.maxArmor} points · ${cr(ARMOR_PRICE)}/t</span></div><button class="btn small" data-go="armfit" ${blocked || fit === D.armor ? 'disabled' : ''}>Max fit ${t(fit)}</button></div>
        <div class="armwrap">
          <div class="armtrack" style="background:linear-gradient(to right, rgba(196,206,216,.6) 0, rgba(196,206,216,.6) ${pos(f)}, rgba(255,59,92,.55) ${pos(f)}, rgba(255,59,92,.55) 100%)"></div>
          ${fit < A.maxArmorTons ? `<div class="armmark" style="left:${pos(f)}"><span>${t(fit)} max</span></div>` : ''}
          <input class="lrange armr" type="range" min="0" max="${A.maxArmorTons}" step="0.5" value="${D.armor}" data-armor data-fit="${fit}" ${blocked ? 'disabled' : ''}>
        </div>
        <div class="armlive" data-aw></div>`;
      })()}
      <div class="hint">Lighter armor frees weight for bigger guns, but every point you remove is one less hit you can take.</div>
      <h3>Engine</h3>
      ${(() => {
        const [wMin, wMax] = engineRange(m.chassis), W = A.walk;
        const tag = W === M.walk ? 'stock' : W > M.walk ? `+${W - M.walk} faster` : `${W - M.walk} slower`;
        return stepper(`Walk ${W} / run ${Math.ceil(W * 1.5)}`, `${A.rating}`, 'eng', `${tag} · rating ${A.rating} · core ${t(A.parts.engine)} + gyro ${t(A.parts.gyro)} · ${cr(enginePrice(A.rating))}`, !blocked && W > wMin, !blocked && W < wMax)
          + `<div class="hint">A bigger engine is faster but much heavier; a smaller one frees weight for weapons and armor. Next step: ${W < wMax ? `walk ${W + 1} weighs ${t(engineTons((W + 1) * M.tons) + Math.ceil(((W + 1) * M.tons) / 100) - A.parts.engine - A.parts.gyro)} more` : 'this is the biggest engine the frame takes'}.</div>`;
      })()}
      <h3>Heat sinks, jump jets, ammo</h3>
      ${stepper('Heat sinks', D.sinks, 'sinks', `${Math.min(10, D.sinks)} of 10 built into the engine (stripping one saves ${t(CORE_SINK_TONS)}) · extras ${t(1)} each, ${cr(SINK_PRICE)}${D.upgrades.includes('cryo') ? ' · cryo: 2 heat, 3 slots' : ''}`, !blocked && D.sinks > 0, !blocked)}
      ${stepper('Jump jets', D.jump, 'jets', `${t(MECHS[m.chassis].tons <= 55 ? 0.5 : MECHS[m.chassis].tons <= 85 ? 1 : 2)} each, up to walk speed (${A.walk}) · ${cr(JET_PRICE)}`, !blocked && D.jump > 0, !blocked && D.jump < A.walk)}
      ${ammoIds.map((id) => stepper(`${esc(WEAPONS[id].short)} ammo`, t(D.ammo[id] || 0), 'ammo|' + id, `${WEAPONS[id].ammo} shots per ton · ${ST.a[id] ? `<span class="st">${ST.a[id]} t in Armoury</span>` : `${cr(ammoPrice(id))}/t`}`, !blocked && (D.ammo[id] || 0) > 0, !blocked)).join('')}
      <h3>Upgrades</h3>
      <div class="lups">${Object.entries(UPGRADES).map(([k, U]) => {
        const on = D.upgrades.includes(k);
        const price = Math.round((K.price(m.chassis) * U.cost) / 1000) * 1000;
        const tt = upgradeTons({ ...D, upgrades: [...D.upgrades, k] }, k), ss = upgradeSlots({ ...D, upgrades: [...D.upgrades, k] }, k);
        return `<div class="lup ${on ? 'on' : ''}"><div class="row between"><b>${icon(U.icon, 'wic')}${esc(U.name)}</b><button class="btn small ${on ? '' : 'primary'}" data-go="up" data-arg="${k}" ${blocked ? 'disabled' : ''}>${on ? 'Remove' : cr(price)}</button></div><div class="k">${esc(U.desc)}</div><div class="k">${tt ? t(tt) : 'no weight'} · ${ss ? ss + ' slot' + (ss > 1 ? 's' : '') : k === 'cryo' ? 'extra slots per sink' : 'no slots'}</div></div>`;
      }).join('')}</div>
      <div class="actions lfoot">
        ${q.changed ? `<div class="lquote">Parts ${cr(q.buy)} − refunds ${cr(q.refund)} + labour ${cr(q.labour)} = <b>${q.total >= 0 ? cr(q.total) : '+' + cr(-q.total) + ' back'}</b></div>` : ''}
        ${why ? `<span class="why">${esc(why)}</span>` : ''}
        <button class="btn" data-go="reset" ${q.changed ? '' : 'disabled'}>Reset</button><button class="btn" data-go="stock">Stock</button><button class="btn primary" data-go="apply" ${why ? 'disabled' : ''}>Apply refit ▸</button>
      </div>
    </div></div>`, {
      back: () => this.back(),
      rename: () => this.renameDialog(m),
      sim: () => {
        if (A.errors[0]) { play('error'); this.app.hud.banner(`FIX THE BUILD FIRST: ${A.errors[0]}`.toUpperCase().slice(0, 60), 'en', 2400); return; }
        const p = this.c.pilots[0];
        openSimulator(this.app, {
          chassis: m.chassis, design: JSON.parse(JSON.stringify(D)), name: m.name ? K.variantName(m) : undefined,
          pilot: p && { name: p.name, gunnery: p.gunnery, piloting: p.piloting, skills: [...(p.skills || [])] },
          back: () => { this.app.showBackdrop(true); this.render(false); },
        });
      },
      selw: (i) => { i = +i; this.sel = this.sel === i ? null : i; this.picker = null; play('ui'); this.render(); },
      loc: (l) => { if (this.loc !== l) { this.loc = l; this.sel = null; this.picker = null; } play('ui'); this.render(); },
      add: (l) => { this.picker = this.picker === l ? null : l; this.sel = null; play('ui'); this.render(); },
      pick: (id) => { D.weapons.push([id, this.picker, false]); this.autoAmmo(id); this.picker = null; play('select'); this.render(); },
      pickst: (id) => { if (!(ST.w[id] > 0)) return; ST.w[id]--; D.weapons.push([id, this.picker, false]); this.autoAmmo(id); this.picker = null; play('select'); this.render(); },
      ptab: (k) => { this.pickTab = k; play('ui'); this.render(); },
      move: (arg) => { const [i, l] = arg.split('|'); D.weapons[+i][1] = l; this.loc = l; play('select'); this.render(); },
      mod: (arg) => { const [i, k] = arg.split('|'); const w = D.weapons[+i]; w[0] = k ? `${baseId(w[0])}~${k}` : baseId(w[0]); play('select'); this.render(); },
      sellw: (i) => { this.removeWeapon(+i, false); play('uiBack'); this.render(); },
      stow: (i) => { this.removeWeapon(+i, true); play('select'); this.render(); },
      winfo: (id) => this.s.weaponInfo(id, {}),
      armfit: () => { const fit = +this.s.el.querySelector('[data-armor]').dataset.fit; D.armor = fit; play('select'); this.render(); },
      sinks: (d) => { D.sinks = Math.max(0, D.sinks + +d); play('ui'); this.render(); },
      jets: (d) => { D.jump = Math.max(0, Math.min(D.walk ?? M.walk, D.jump + +d)); play('ui'); this.render(); },
      eng: (d) => { const [lo, hi] = engineRange(m.chassis); D.walk = Math.max(lo, Math.min(hi, (D.walk ?? M.walk) + +d)); play('ui'); this.render(); },
      up: (k) => { D.upgrades = D.upgrades.includes(k) ? D.upgrades.filter((x) => x !== k) : [...D.upgrades, k]; play('select'); this.render(); },
      reset: () => { this.draft = JSON.parse(JSON.stringify(designOf(m))); this.store = JSON.parse(JSON.stringify(K.storageOf(this.c))); this.sel = null; play('uiBack'); this.render(); },
      stock: () => { this.draft = defaultDesign(m.chassis); this.sel = null; play('ui'); this.render(); },
      apply: () => {
        const err = K.refit(this.c, m.uid, D, ST);
        if (err) { play('error'); this.app.hud.banner(err.toUpperCase().slice(0, 60), 'en', 2200); return; }
        play('confirm'); this.app.hud.banner('REFIT COMPLETE', 'pl', 1400);
        this.open(m.uid, this.back);
      },
    });
    // steppers whose action carries an id after a '|'
    for (const b of this.s.el.querySelectorAll('[data-go^="ammo|"]')) {
      b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.go.split('|')[1], d = +b.dataset.arg;
        // adding ammo uses Armoury tons first; removing it puts it in the Armoury
        if (d > 0 && ST.a[id] > 0) ST.a[id]--;
        else if (d < 0 && (D.ammo[id] || 0) > 0) ST.a[id] = (ST.a[id] || 0) + 1;
        D.ammo[id] = Math.max(0, (D.ammo[id] || 0) + d);
        if (!D.ammo[id]) delete D.ammo[id];
        play('ui'); this.render();
      };
    }
    const rng = this.s.el.querySelector('[data-armor]');
    if (rng) {
      const live = (v) => {
        const p = Math.min(A.maxArmor, Math.round(v * A.ppt));
        const used = A.used - D.armor + v, over = used - A.max;
        const q = (sel) => this.s.el.querySelector(sel);
        q('[data-av]').textContent = t(v);
        q('[data-ap]').textContent = `= ${p} of ${A.maxArmor} points · ${cr(ARMOR_PRICE)}/t`;
        const w = q('[data-aw]');
        w.className = 'armlive ' + (over > 1e-6 ? 'bad' : 'good');
        w.textContent = over > 1e-6 ? `✖ Weight ${t(used)} / ${A.max} t: ${t(over)} overweight` : `✓ Weight ${t(used)} / ${A.max} t${over < -1e-6 ? ` · ${t(-over)} spare` : ' · exactly full'}`;
      };
      live(D.armor);
      rng.oninput = () => live(+rng.value);
      rng.onchange = () => { D.armor = +rng.value; this.render(); };
    }
    const sc2 = this.s.el.querySelector('.screen.scroll');
    if (sc2 && keep) sc2.scrollTop = keep;
  }
  // The mech as a diagram: body sections coloured by armor, with callout boxes
  // listing each section's weapons. Everything is tappable to pick a section.
  dollMap(M, D, A, u, locs) {
    const sel = locs.includes(this.loc) ? this.loc : locs[0];
    const ox = 106, oy = 92, k = 2; // the in-game paper doll (this mech's own shape), doubled
    const DL = dollOf(u.chassis);
    // where labels and leader lines attach: the main (first) part of each section
    const rect = (l) => { const b = primBox(DL.shapes[l].slice(0, 1)); return { x: ox + b.x * k, y: oy + b.y * k, w: b.w * k, h: b.h * k }; };
    const maxA = (l) => (l === 'HD' ? 9 : u.structStart[l] * 2);
    const armFrac = (l) => ((u.armor[l] || 0) + (u.armor[l + 'R'] || 0)) / Math.max(1, maxA(l));
    const colour = (f) => (f >= 0.75 ? '#39ff8f' : f >= 0.5 ? '#b8f04a' : f >= 0.3 ? '#ffb42e' : f > 0 ? '#ff6b4a' : '#5a2030');
    // callout boxes: [x, y] of the box, side it hangs from
    const BOX = { HD: [129, 2, 'top'], LA: [2, 40, 'l'], LT: [2, 134, 'l'], LL: [2, 236, 'l'], RA: [256, 40, 'r'], RT: [256, 134, 'r'], RL: [256, 236, 'r'], CT: [129, 290, 'bot'] };
    const BW = 102, LH = 14;
    let boxes = '', lines = '', parts = '';
    for (const l of DL.order) {
      const live = locs.includes(l);
      const r = rect(l);
      const on = l === sel;
      parts += `<g ${live ? `data-go="loc" data-arg="${l}"` : ''} class="dz"><g transform="translate(${ox} ${oy}) scale(${k})" fill="${live ? colour(armFrac(l)) : 'rgba(255,255,255,0.05)'}" fill-opacity="${on ? 0.95 : 0.55}" stroke="${on ? '#fff' : 'rgba(5,6,13,0.9)'}" stroke-width="${on ? 2.5 : 1.5}" vector-effect="non-scaling-stroke">${primsSVG(DL.shapes[l]).replace(/\/>/g, ' vector-effect="non-scaling-stroke"/>')}</g>
        ${live && !DL.bare.includes(l) && r.w >= 16 && r.h >= 12 ? `<text x="${DL.at[l] ? ox + DL.at[l][0] * k : r.x + r.w / 2}" y="${DL.at[l] ? oy + DL.at[l][1] * k + 4 : r.y + r.h / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#05060d" pointer-events="none">${l}</text>` : ''}</g>`;
      if (!live) continue;
      const ws = D.weapons.filter((w) => w[1] === l);
      const shown = ws.slice(0, 4);
      const h = 20 + Math.max(1, shown.length + (ws.length > 4 ? 1 : 0)) * LH + 4;
      const [bx, by, side] = BOX[l];
      const stroke = on ? '#f2b33d' : 'rgba(196,206,216,0.45)';
      boxes += `<g data-go="loc" data-arg="${l}" class="dz"><rect x="${bx}" y="${by}" width="${BW}" height="${h}" rx="6" fill="${on ? 'rgba(242,179,61,0.16)' : 'rgba(5,10,20,0.85)'}" stroke="${stroke}" stroke-width="${on ? 2 : 1}"/>
        <text x="${bx + 6}" y="${by + 14}" font-size="10" font-weight="700" fill="#fff" letter-spacing="0.5">${esc(locName(u.chassis, l).toUpperCase())}</text>
        <text x="${bx + BW - 6}" y="${by + 14}" font-size="9.5" text-anchor="end" fill="${A.wslots[l] > A.free[l] ? '#ff3b5c' : '#8a93a8'}">${A.wslots[l]}/${A.free[l]}</text>
        ${shown.map((w, j) => { const d = WEAPONS[w[0]]; const y = by + 19 + j * LH; return `${iconSVG(w[0], bx + 5, y, 11, CLASS_COLOR[d.cls])}<text x="${bx + 19}" y="${y + 9.5}" font-size="10" fill="#dfe8f5">${esc(WEAPONS[baseId(w[0])].short)}${d.wmod ? ' ' + esc(WEAPON_MODS[d.wmod].short) : ''}${w[2] ? ' (R)' : ''}</text>`; }).join('')}
        ${ws.length > 4 ? `<text x="${bx + 19}" y="${by + 19 + 4 * LH + 9.5}" font-size="9" fill="#8a93a8">+${ws.length - 4} more</text>` : ''}
        ${!ws.length ? `<text x="${bx + 6}" y="${by + 29}" font-size="9.5" fill="#5f6a80">${A.free[l] ? 'empty' : 'no weapon slots'}</text>` : ''}</g>`;
      // leader line from the box to the body section
      const bxC = side === 'l' ? bx + BW : side === 'r' ? bx : bx + BW / 2;
      const byC = side === 'top' ? by + h : side === 'bot' ? by : by + Math.min(h, 30) / 2;
      const tx = side === 'l' ? r.x : side === 'r' ? r.x + r.w : r.x + r.w / 2;
      const ty = side === 'top' ? r.y : side === 'bot' ? r.y + r.h : r.y + r.h / 2;
      lines += `<path d="M${bxC} ${byC} L${tx} ${ty}" stroke="${stroke}" stroke-width="${on ? 1.6 : 1}" fill="none"/><circle cx="${tx}" cy="${ty}" r="2.4" fill="${stroke}"/>`;
    }
    const ctH = 20 + Math.max(1, Math.min(5, D.weapons.filter((w) => w[1] === 'CT').length)) * LH + 4;
    const legH = 20 + Math.max(1, Math.min(5, Math.max(...['LL', 'RL'].map((l) => D.weapons.filter((w) => w[1] === l).length)))) * LH + 4;
    return `<svg class="ldoll" viewBox="0 0 360 ${Math.max(294 + ctH, 240 + legH)}" xmlns="http://www.w3.org/2000/svg" font-family="Rajdhani, sans-serif">${lines}${parts}${boxes}</svg>
      <div class="llegend"><span><i style="background:#39ff8f"></i>full armor</span><span><i style="background:#ffb42e"></i>thin</span><span><i style="background:#ff6b4a"></i>very thin</span></div>`;
  }
  weaponPanel(m, w, i, A, locs) {
    const id = w[0], b = baseId(id), d = WEAPONS[id];
    const M = MECHS[m.chassis];
    const moves = locs.filter((l) => l !== w[1] && A.free[l] - A.wslots[l] >= d.slots && (M.arms || (l !== 'LA' && l !== 'RA')));
    const mods = Object.entries(WEAPON_MODS).filter(([k]) => modAllowed(b, k));
    return `<div class="lwp">
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" data-go="winfo" data-arg="${id}">ⓘ Info</button><button class="btn small stbtn" data-go="stow" data-arg="${i}">⬇ To Armoury</button><button class="btn small danger" data-go="sellw" data-arg="${i}">Sell +${cr(weaponPrice(id) / 2)}</button></div>
      <div class="label" style="margin-top:6px">Mod (one per weapon)</div>
      <div class="seg grid2"><button class="btn small ${!d.wmod ? 'on' : ''}" data-go="mod" data-arg="${i}|">None</button>${mods.map(([k, Mo]) => `<button class="btn small ${d.wmod === k ? 'on' : ''}" data-go="mod" data-arg="${i}|${k}">${esc(d.cls === 'energy' && Mo.energyLabel ? Mo.energyLabel : Mo.label)}<span class="k"> ${esc(Mo.desc)} · +${t(Mo.tons)} · ${cr(weaponPrice(b + '~' + k) - weaponPrice(b))}</span></button>`).join('')}</div>
      <div class="label" style="margin-top:6px">Move to</div>
      <div class="seg">${moves.map((l) => `<button class="btn small" data-go="move" data-arg="${i}|${l}">${esc(locName(m.chassis, l))}</button>`).join('') || `<span class="k">No other section has ${d.slots} free slot${d.slots > 1 ? 's' : ''}.</span>`}</div></div>`;
  }
  // a newly fitted weapon gets a ton of ammo: from the Armoury if there is some
  autoAmmo(id) {
    const D = this.draft, ST = this.store, b = baseId(id);
    if (!WEAPONS[b].ammo || D.ammo[b]) return;
    if (ST.a[b] > 0) ST.a[b]--;
    D.ammo[b] = 1;
  }
  // take a weapon off; its ammo goes to the Armoury once nothing else uses it
  removeWeapon(i, toStore) {
    const D = this.draft, ST = this.store;
    const id = D.weapons[i][0], b = baseId(id);
    D.weapons.splice(i, 1);
    if (toStore) ST.w[id] = (ST.w[id] || 0) + 1;
    if (!D.weapons.some(([x]) => baseId(x) === b) && D.ammo[b]) { ST.a[b] = (ST.a[b] || 0) + D.ammo[b]; delete D.ammo[b]; }
    this.sel = null;
  }
  pickerHTML(l, freeL, A, c) {
    const won = c.won || 0, ST = this.store;
    const m = c.mechs.find((x) => x.uid === this.uid);
    const status = (id, owned = false) => {
      const d = WEAPONS[id];
      const lock = !owned && !d.base && unlockAt(id) > won ? `Unlocks at ${RANK_AT[unlockAt(id)]} rank (${unlockAt(id)} wins)` : null;
      const noRoom = d.slots > freeL ? `Needs ${d.slots} slots; ${locName(m.chassis, l)} has ${freeL} free` : null;
      const over = A.used + d.tons > A.max + 1e-6 ? `+${t(A.used + d.tons - A.max)} over: shed armor to fit` : null;
      return { why: lock || noRoom, over };
    };
    const row = (id, go, price, extra = '') => {
      const d = WEAPONS[id], { why, over } = status(id, go === 'pickst');
      return `<div class="lpick ${why ? 'off' : ''} ${go === 'pickst' ? 'stored' : ''}" ${why ? '' : `data-go="${go}" data-arg="${id}"`}>${weaponIcon(id, 'wic c-' + d.cls)}<div style="flex:1"><b>${esc(d.name)}</b>${extra}<div class="k">${d.count ? `${d.dmg}×${d.count}` : d.dmg} dmg · +${d.heat}H · ${d.l} hex · ${t(d.tons)} · ${d.slots} sl</div>${why ? `<div class="k" style="color:var(--amber)">${esc(why)}</div>` : over ? `<div class="k" style="color:var(--amber)">${esc(over)}</div>` : ''}</div><b class="pay">${price}</b></div>`;
    };
    // tabs: Armoury (if it holds any weapons) and only the weapon families with something you can fit
    const stored = Object.keys(ST.w).filter((id) => ST.w[id] > 0);
    const groups = WEAPON_GROUPS.filter((g) => g.ids.some((id) => !status(id).why));
    const tabs = [...(stored.length ? [{ id: 'store', name: `Armoury (${stored.reduce((n, id) => n + ST.w[id], 0)})` }] : []), ...groups];
    if (!tabs.length) return `<div class="lpicker"><div class="k" style="color:var(--amber)">Nothing fits: ${locName(m.chassis, l)} has ${freeL} free slot${freeL === 1 ? '' : 's'} and no unlocked weapon is that small.</div></div>`;
    const tab = tabs.some((x) => x.id === this.pickTab) ? this.pickTab : (stored.some((id) => !status(id, true).why) ? 'store' : tabs.find((x) => x.id !== 'store')?.id || tabs[0].id);
    const list = tab === 'store'
      ? stored.map((id) => row(id, 'pickst', 'free', ` <span class="tag sttag">×${ST.w[id]} in Armoury</span>`)).join('')
      : WEAPON_GROUPS.find((g) => g.id === tab).ids.slice().sort((a, b) => (status(a).why ? 1 : 0) - (status(b).why ? 1 : 0)).map((id) => row(id, 'pick', cr(weaponPrice(id)))).join('');
    return `<div class="lpicker"><div class="label">Add to ${esc(locName(m.chassis, l))} · ${freeL} free slot${freeL === 1 ? '' : 's'}</div>
      <div class="ptabs">${tabs.map((x) => `<button class="ochip ${x.id === 'store' ? 'stchip' : ''} ${x.id === tab ? 'on' : ''}" data-go="ptab" data-arg="${x.id}">${esc(x.name)}</button>`).join('')}</div>
      <div class="plist2 ${tab === 'store' ? 'stlist' : ''}">${list}</div></div>`;
  }
  renameDialog(m, done = () => this.render(false)) {
    play('ui');
    this.s.set(`<div class="modal"><div class="panel"><h2 class="neon">Variant name</h2>
      <p class="brief">Name this variant so you can tell your mechs apart. A ${esc(MECHS[m.chassis].name)} named "Spider" shows as <b>${esc(MECHS[m.chassis].name)} (Spider)</b>. Leave it empty for a plain ${esc(MECHS[m.chassis].name)}.</p>
      <input class="namein tinput" maxlength="18" value="${esc(m.name || '')}" placeholder="e.g. Spider" autocomplete="off">
      <div class="actions"><button class="btn" data-go="cancel">Cancel</button><button class="btn primary" data-go="ok">Save</button></div></div></div>`, {
      cancel: () => done(),
      ok: () => { const v = this.s.el.querySelector('.tinput').value; K.rename(this.c, m.uid, v); play('confirm'); done(); },
    });
    setTimeout(() => this.s.el.querySelector('.tinput')?.focus(), 50);
  }
}
