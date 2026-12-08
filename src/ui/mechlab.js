// Mech Lab: refit an owned mech. Weapons per body section (with one mod each),
// armor, heat sinks, jump jets, ammo and mech-wide upgrades, all limited by
// tonnage and critical slots. Changes are drafted, priced, then applied.
import { MECHS, weightClass } from '../data/mechs.js';
import { WEAPONS, WEAPON_MODS, BASE_WEAPONS, modAllowed, weaponPrice, ammoPrice, baseId } from '../data/weapons.js';
import { LOCS, LOC_NAMES, buildUnit, walkMP, runMP } from '../engine/unit.js';
import { UPGRADES, analyze, refitQuote, designOf, defaultDesign, upgradeTons, upgradeSlots, ARMOR_PRICE, SINK_PRICE, JET_PRICE } from '../engine/design.js';
import { mechPower } from '../engine/power.js';
import { weaponInfoHTML } from './weaponinfo.js';
import { weaponIcon, icon } from './icons.js';
import { play } from '../audio.js';
import { esc } from './hud.js';
import * as K from '../career.js';

const cr = (n) => `${Math.round(n).toLocaleString()} cr`;
const t = (n) => `${Math.round(n * 2) / 2} t`;
// better hardware reaches the market as your reputation grows
const UNLOCK = [[0, ['SLAS', 'MLAS', 'SPL', 'FLAM', 'MG', 'RKT4', 'HRKT', 'AC2', 'PD']], [3, ['LLAS', 'MPL', 'RKT6', 'SK10', 'AC5']], [8, ['LPL', 'ION', 'SK15', 'AC10']], [15, ['HION', 'SK20', 'AC20']], [25, ['RAIL']]];
const RANK_AT = { 0: 'Recruit', 3: 'Mercenary', 8: 'Veteran', 15: 'Ace', 25: 'Legend' };
const unlockAt = (id) => UNLOCK.find(([, l]) => l.includes(id))?.[0] ?? 0;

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
    this.sel = null; this.picker = null;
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
    const q = refitQuote(m.chassis, cur, D, K.price(m.chassis));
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
      <div class="row between"><div><div class="label">MECH LAB · ${esc(M.code)} · ${weightClass(M.tons)} ${M.tons}t</div><h2 class="neon">${esc(K.mechName(m).toUpperCase())}</h2>${m.name ? `<div class="k">${esc(M.name)}</div>` : ''}</div><div class="row" style="gap:6px"><button class="btn small" data-go="rename">✎ Name</button><button class="btn small" data-go="back">Back</button></div></div>
      ${blocked ? `<div class="climit big" style="color:var(--red);border-color:rgba(255,59,92,.5)">${esc(blocked)}</div>` : ''}
      <div class="lbar"><div class="row between"><span class="label">Weight</span><b class="${A.used > A.max ? 'bad' : ''}">${t(A.used)} / ${A.max} t${A.spare > 0.01 ? ` <span class="k">(${t(A.spare)} free)</span>` : ''}</b></div><div class="mini big"><i style="width:${pct}%;background:${A.used > A.max ? 'var(--red)' : 'var(--cyan)'}"></i></div>
        <div class="row between" style="margin-top:4px"><span class="label">Free slots</span><b class="${A.flexNeed > A.flexFree ? 'bad' : ''}">${A.flexNeed} / ${A.flexFree}</b></div></div>
      <div class="dgrid lstats"><div><span class="k">Move</span><b>${walkMP(u)}/${runMP(u)}${u.jump ? '/' + u.jump : ''}</b></div><div><span class="k">Armor</span><b>${A.armorPts}</b>/${A.maxArmor}</div><div><span class="k">Heat</span><b class="${A.heat - A.diss > 6 ? 'bad' : A.heat - A.diss > 2 ? 'warn' : 'good'}">${A.heat}</b> vs <b>${A.diss}</b> sinks</div><div><span class="k">Strength</span><b>${powNew.toLocaleString()}</b>${powNew !== powNow ? ` <span class="${powNew > powNow ? 'good' : 'bad'}">${powNew > powNow ? '+' : ''}${(powNew - powNow).toLocaleString()}</span>` : ''}</div></div>
      ${A.errors.map((e) => `<div class="lerr">✖ ${esc(e)}</div>`).join('')}${A.warns.map((e) => `<div class="lwarn">⚠ ${esc(e)}</div>`).join('')}
      <h3>Weapons</h3>
      <div class="hint">Tap a weapon to move it, mod it or sell it. Sections have limited slots; ammo, sinks, jets and upgrades share whatever space is left.</div>
      ${locs.map((l) => {
        const list = D.weapons.map((w, i) => [w, i]).filter(([w]) => w[1] === l);
        const freeL = A.free[l] - A.wslots[l];
        return `<div class="lloc"><div class="row between"><span><b>${LOC_NAMES[l]}</b> <span class="k">${A.wslots[l]}/${A.free[l]} weapon slots</span></span><button class="btn small" data-go="add" data-arg="${l}" ${blocked || freeL <= 0 ? 'disabled' : ''}>+ Add</button></div>
          ${list.map(([w, i]) => wrow(w, i)).join('') || '<div class="k" style="padding:2px 0 4px">empty</div>'}
          ${this.picker === l ? this.pickerHTML(l, freeL, A, c) : ''}</div>`;
      }).join('')}
      <h3>Armor</h3>
      <div class="lstep"><div><b>${t(D.armor)}</b> <span class="k">= ${A.armorPts} of ${A.maxArmor} points · ${cr(ARMOR_PRICE)}/t</span></div></div>
      <input class="lrange" type="range" min="0" max="${A.maxArmorTons}" step="0.5" value="${D.armor}" data-armor ${blocked ? 'disabled' : ''}>
      <div class="hint">Lighter armor frees weight for bigger guns, but every point you remove is one less hit you can take.</div>
      <h3>Heat sinks, jump jets, ammo</h3>
      ${stepper('Heat sinks', D.sinks, 'sinks', `10 in the engine, extras ${t(1)} each · ${cr(SINK_PRICE)}${D.upgrades.includes('cryo') ? ' · cryo: 2 heat, 3 slots' : ''}`, !blocked && D.sinks > 10, !blocked)}
      ${stepper('Jump jets', D.jump, 'jets', `${t(MECHS[m.chassis].tons <= 55 ? 0.5 : MECHS[m.chassis].tons <= 85 ? 1 : 2)} each, up to ${M.walk} · ${cr(JET_PRICE)}`, !blocked && D.jump > 0, !blocked && D.jump < M.walk)}
      ${ammoIds.map((id) => stepper(`${esc(WEAPONS[id].short)} ammo`, t(D.ammo[id] || 0), 'ammo|' + id, `${WEAPONS[id].ammo} shots per ton · ${cr(ammoPrice(id))}/t`, !blocked && (D.ammo[id] || 0) > 0, !blocked)).join('')}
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
      selw: (i) => { i = +i; this.sel = this.sel === i ? null : i; this.picker = null; play('ui'); this.render(); },
      add: (l) => { this.picker = this.picker === l ? null : l; this.sel = null; play('ui'); this.render(); },
      pick: (id) => { D.weapons.push([id, this.picker, false]); const d = WEAPONS[id]; if (d.ammo && !D.ammo[id]) D.ammo[id] = 1; this.picker = null; play('select'); this.render(); },
      move: (arg) => { const [i, l] = arg.split('|'); D.weapons[+i][1] = l; play('select'); this.render(); },
      mod: (arg) => { const [i, k] = arg.split('|'); const w = D.weapons[+i]; w[0] = k ? `${baseId(w[0])}~${k}` : baseId(w[0]); play('select'); this.render(); },
      sellw: (i) => { const id = baseId(D.weapons[+i][0]); D.weapons.splice(+i, 1); if (!D.weapons.some(([x]) => baseId(x) === id)) delete D.ammo[id]; this.sel = null; play('uiBack'); this.render(); },
      winfo: (id) => this.s.weaponInfo(id, {}),
      sinks: (d) => { D.sinks = Math.max(10, D.sinks + +d); play('ui'); this.render(); },
      jets: (d) => { D.jump = Math.max(0, Math.min(M.walk, D.jump + +d)); play('ui'); this.render(); },
      up: (k) => { D.upgrades = D.upgrades.includes(k) ? D.upgrades.filter((x) => x !== k) : [...D.upgrades, k]; play('select'); this.render(); },
      reset: () => { this.draft = JSON.parse(JSON.stringify(designOf(m))); this.sel = null; play('uiBack'); this.render(); },
      stock: () => { this.draft = defaultDesign(m.chassis); this.sel = null; play('ui'); this.render(); },
      apply: () => {
        const err = K.refit(this.c, m.uid, D);
        if (err) { play('error'); this.app.hud.banner(err.toUpperCase().slice(0, 60), 'en', 2200); return; }
        play('confirm'); this.app.hud.banner('REFIT COMPLETE', 'pl', 1400);
        this.open(m.uid, this.back);
      },
    });
    // steppers whose action carries an id after a '|'
    for (const b of this.s.el.querySelectorAll('[data-go^="ammo|"]')) {
      b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.go.split('|')[1]; D.ammo[id] = Math.max(0, (D.ammo[id] || 0) + +b.dataset.arg); if (!D.ammo[id]) delete D.ammo[id]; play('ui'); this.render(); };
    }
    const rng = this.s.el.querySelector('[data-armor]');
    if (rng) {
      rng.oninput = () => { const v = +rng.value; const p = Math.min(A.maxArmor, Math.round(v * A.ppt)); rng.previousElementSibling.querySelector('b').textContent = t(v); rng.previousElementSibling.querySelector('.k').textContent = `= ${p} of ${A.maxArmor} points · ${cr(ARMOR_PRICE)}/t`; };
      rng.onchange = () => { D.armor = +rng.value; this.render(); };
    }
    const sc2 = this.s.el.querySelector('.screen.scroll');
    if (sc2 && keep) sc2.scrollTop = keep;
  }
  weaponPanel(m, w, i, A, locs) {
    const id = w[0], b = baseId(id), d = WEAPONS[id];
    const M = MECHS[m.chassis];
    const moves = locs.filter((l) => l !== w[1] && A.free[l] - A.wslots[l] >= d.slots && (M.arms || (l !== 'LA' && l !== 'RA')));
    const mods = Object.entries(WEAPON_MODS).filter(([k]) => modAllowed(b, k));
    return `<div class="lwp">
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" data-go="winfo" data-arg="${id}">ⓘ Info</button><button class="btn small danger" data-go="sellw" data-arg="${i}">Sell +${cr(weaponPrice(id) / 2)}</button></div>
      <div class="label" style="margin-top:6px">Mod (one per weapon)</div>
      <div class="seg grid2"><button class="btn small ${!d.wmod ? 'on' : ''}" data-go="mod" data-arg="${i}|">None</button>${mods.map(([k, Mo]) => `<button class="btn small ${d.wmod === k ? 'on' : ''}" data-go="mod" data-arg="${i}|${k}">${esc(d.cls === 'energy' && Mo.energyLabel ? Mo.energyLabel : Mo.label)}<span class="k"> ${esc(Mo.desc)} · +${t(Mo.tons)} · ${cr(weaponPrice(b + '~' + k) - weaponPrice(b))}</span></button>`).join('')}</div>
      <div class="label" style="margin-top:6px">Move to</div>
      <div class="seg">${moves.map((l) => `<button class="btn small" data-go="move" data-arg="${i}|${l}">${LOC_NAMES[l]}</button>`).join('') || `<span class="k">No other section has ${d.slots} free slot${d.slots > 1 ? 's' : ''}.</span>`}</div></div>`;
  }
  pickerHTML(l, freeL, A, c) {
    const won = c.won || 0;
    const rows = BASE_WEAPONS.slice().sort((a, b) => WEAPONS[a].cls.localeCompare(WEAPONS[b].cls) || WEAPONS[a].tons - WEAPONS[b].tons).map((id) => {
      const d = WEAPONS[id];
      const lock = unlockAt(id) > won ? `Unlocks at ${RANK_AT[unlockAt(id)]} rank (${unlockAt(id)} wins)` : null;
      const noRoom = d.slots > freeL ? `Needs ${d.slots} slots; ${LOC_NAMES[l]} has ${freeL} free` : null;
      const over = A.used + d.tons > A.max + 1e-6 ? `+${t(A.used + d.tons - A.max)} over: shed armor to fit` : null;
      const why = lock || noRoom;
      return `<div class="lpick ${why ? 'off' : ''}" ${why ? '' : `data-go="pick" data-arg="${id}"`}>${weaponIcon(id, 'wic c-' + d.cls)}<div style="flex:1"><b>${esc(d.name)}</b><div class="k">${d.count ? `${d.dmg}×${d.count}` : d.dmg} dmg · +${d.heat}H · ${d.l} hex · ${t(d.tons)} · ${d.slots} sl</div>${why ? `<div class="k" style="color:var(--amber)">${esc(why)}</div>` : over ? `<div class="k" style="color:var(--amber)">${esc(over)}</div>` : ''}</div><b class="pay">${cr(weaponPrice(id))}</b></div>`;
    }).join('');
    return `<div class="lpicker"><div class="label">Add to ${LOC_NAMES[l]} · ${freeL} free slot${freeL === 1 ? '' : 's'}</div>${rows}</div>`;
  }
  renameDialog(m, done = () => this.render(false)) {
    play('ui');
    this.s.set(`<div class="modal"><div class="panel"><h2 class="neon">Name this mech</h2>
      <p class="brief">Give your ${esc(MECHS[m.chassis].name)} a name so you can tell your mechs apart. Leave it empty to use the model name.</p>
      <input class="namein tinput" maxlength="18" value="${esc(m.name || '')}" placeholder="${esc(MECHS[m.chassis].name)}" autocomplete="off">
      <div class="actions"><button class="btn" data-go="cancel">Cancel</button><button class="btn primary" data-go="ok">Save</button></div></div></div>`, {
      cancel: () => done(),
      ok: () => { const v = this.s.el.querySelector('.tinput').value; K.rename(this.c, m.uid, v); play('confirm'); done(); },
    });
    setTimeout(() => this.s.el.querySelector('.tinput')?.focus(), 50);
  }
}
