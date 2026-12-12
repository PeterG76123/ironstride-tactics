// Career mode screens: new career, hub (contracts / hangar / market / pilots),
// contract briefing + deployment, debrief with salvage.
import { MECHS, MECH_ORDER, weightClass } from '../data/mechs.js';
import { BIOMES } from '../data/terrain.js';
import { FACTIONS, CAMPAIGNS } from '../data/campaign.js';
import { generateMap } from '../engine/mapgen.js';
import { settings, saveSettings } from '../settings.js';
import { play, playMusic, MUSIC } from '../audio.js';
import { esc } from './hud.js';
import { mechThumb, classTabsHTML, mechsInClass, spinHTML, startSpins } from './mechinfo.js';
import * as K from '../career.js';
import { prob2d6 } from '../engine/rng.js';
import { ScreenCoach } from '../coach.js';
import { BOOT, bootById, prepSteps, BOOT_PAY, INSTRUCTOR, CAMP_NAME } from '../data/bootcamp.js';
import { OpsMap } from './opsmap.js';
import { MechLab } from './mechlab.js';
import { pilotsHTML, SkillTree, perks } from './pilots.js';
import { WEAPONS, WEAPON_GROUPS, weaponPrice, ammoPrice } from '../data/weapons.js';
import { weaponThumb } from './weaponart.js';

export const CAREER_TABS = [['contracts', 'Contracts'], ['hangar', 'Hangar'], ['market', 'Market'], ['armoury', 'Armoury'], ['pilots', 'Pilots']];
const cr = (n) => `${Math.round(n).toLocaleString()} cr`;
const TYPE_LABEL = Object.fromEntries(Object.entries(K.OBJ_TYPES).map(([k, v]) => [k, v.label]));
const typeIcon = (t) => `<span class="oicon t-${t}">${K.OBJ_TYPES[t]?.icon || '✖'}</span>`;
// your strength vs theirs, as a bar and a word
function oddsHTML(my, them) {
  if (!my || !them) return '';
  const r = my / them;
  const [word, cls] = r >= 1.4 ? ['Favourable', 'good'] : r >= 1.05 ? ['Even-ish', 'ok'] : r >= 0.8 ? ['Tough', 'warn'] : ['Brutal', 'bad'];
  return `<div class="odds ${cls}"><div class="obar"><i style="width:${Math.round((my / (my + them)) * 100)}%"></i></div><span>${word}</span><span class="k">you ${my.toLocaleString()} · them ${them.toLocaleString()}</span></div>`;
}

export class CareerUI {
  constructor(app) {
    this.app = app; this.tab = 'contracts';
    // TEST CHEAT (remove before release): tap your callsign in the career bar 5 times
    // within 3 seconds for +1,000,000 cr.
    let taps = [];
    document.addEventListener('click', (e) => {
      if (!e.target.closest?.('.cbar .cbname')) return;
      const now = Date.now();
      taps = taps.filter((t) => now - t < 3000).concat(now);
      if (taps.length < 5) return;
      taps = [];
      const c = this.c;
      if (!c) return;
      c.credits += 1000000;
      K.saveCareer(c);
      play('confirm');
      this.app.hud.banner('+1,000,000 CR (TEST)', 'pl', 1600);
      if (this.app.screens.el.querySelector('.screen.ops')) this.ops.render(); else this.hub(this.tab);
    });
  }
  get ops() { return this._ops || (this._ops = new OpsMap(this.app, this)); }
  get lab() { return this._lab || (this._lab = new MechLab(this.app, this)); }
  get tree() { return this._tree || (this._tree = new SkillTree(this.app, this)); }
  odds(a, b) { return oddsHTML(a, b); }
  get s() { return this.app.screens; }
  get c() { return K.loadCareer(); }

  open() {
    const c = this.c;
    if (!c) return this.newCareer();
    this.hub();
  }

  // ---------------------------------------------------------------- new career
  newCareer(sel = { faction: 'cinder', starter: 'skitter', boot: true }) {
    playMusic(MUSIC.menu);
    const name = settings.playerName || 'Raven';
    const keepName = () => { const el = this.s.el.querySelector('.namein'); if (el) settings.playerName = (el.value || 'Raven').trim().slice(0, 14); };
    this.s.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">New Career</h2><button class="btn small" data-go="back">Back</button></div>
      <p class="brief">You are a freelance MechWarrior on Veyra with <b>${cr(K.START_CREDITS)}</b> and a dream: build a lance of mechs, take paid contracts and win your side's war. Own <b>${K.FREE_UNLOCK_MECHS} mechs</b> to unlock Free Battle.</p>
      <div class="row"><span class="label">Callsign</span><input class="namein" maxlength="14" value="${esc(name)}"></div>
      <h3>Sign with</h3>
      <div class="cards" style="grid-template-columns:1fr 1fr">${Object.values(FACTIONS).map((f) => `<div class="card ${sel.faction === f.id ? 'sel' : ''}" data-go="fac" data-arg="${f.id}" style="border-color:${f.colors.css}"><div class="nm" style="color:${f.colors.css}">${esc(f.name.toUpperCase())}</div><div class="cl">“${esc(f.motto)}”</div><div class="cl" style="margin-top:4px;letter-spacing:.02em">Your story contracts come from them.</div></div>`).join('')}</div>
      <h3>How do you want to start?</h3>
      <div class="cards startpick" style="grid-template-columns:1fr 1fr">
        <div class="card ${sel.boot ? 'sel' : ''}" data-go="mode" data-arg="boot"><div class="nm">BOOT CAMP</div><div class="cl" style="color:var(--green)">Recommended if you're new</div><div class="cl" style="margin-top:4px;letter-spacing:.02em">Nine short guided missions: buy your first mech, move, shoot, repair, refit and lead a lance. Each one pays.</div></div>
        <div class="card ${sel.boot ? '' : 'sel'}" data-go="mode" data-arg="skip"><div class="nm">SKIP TRAINING</div><div class="cl" style="color:var(--amber)">I know these games</div><div class="cl" style="margin-top:4px;letter-spacing:.02em">Pick a starter mech now and go straight to contracts. Boot Camp's ${cr(BOOT_PAY)} is paid up front.</div></div>
      </div>
      ${sel.boot ? '<div class="hint">You buy your first mech in the first Boot Camp mission. You can replay any mission later, or skip the rest at any time.</div>' : `<h3>Buy your first mech</h3>
      <div class="cards">${K.STARTERS.map((id) => this.mechCard(id, `<div class="price">${cr(K.price(id))}</div><div class="cl">Left over: ${cr(K.START_CREDITS - K.price(id) + BOOT_PAY)}</div>`, sel.starter === id, 'starter')).join('')}</div>`}
      <div class="actions"><button class="btn primary" data-go="start">${sel.boot ? 'Start Boot Camp ▸' : 'Start career ▸'}</button></div>
    </div></div>`, {
      back: () => this.s.title(),
      fac: (f) => { keepName(); sel.faction = f; this.newCareer(sel); },
      mode: (m) => { keepName(); sel.boot = m === 'boot'; play('select'); this.newCareer(sel); },
      starter: (id) => { keepName(); sel.starter = id; this.newCareer(sel); },
      start: () => {
        const callsign = (this.s.el.querySelector('.namein').value || 'Raven').trim().slice(0, 14);
        settings.playerName = callsign; saveSettings();
        K.newCareer({ callsign, faction: sel.faction, starter: sel.starter, boot: sel.boot });
        play('confirm');
        this.s.story(CAMPAIGNS[sel.faction].prologue.replace('You are a newly bonded pilot', 'You are a mercenary'), () => this.hub('contracts'));
      },
    });
  }

  // ---------------------------------------------------------------- Boot Camp
  // Run a mission: its screen steps first (with the coach), then its battle through the normal
  // briefing and deploy screen. Missions already done go straight to the battle as practice.
  startBoot(id) {
    const c = this.c, b = bootById(id), i = BOOT.indexOf(b);
    if (!c || !b || !K.bootOpen(c, i)) return;
    play('ui');
    const done = K.bootDone(c, id);
    const base = K.startBoot(this.c, id);
    const label = `Boot Camp ${i + 1}`;
    const toBattle = () => { this.contractScreen('boot-' + id); this.coach = new ScreenCoach(this.app, { label, steps: prepSteps({ battle: b.battle }) }); };
    const finish = () => this.bootDoneCard(id);
    if (b.battle && (done || this.c.boot?.prep === id || !b.prep)) return toBattle();
    if (!b.prep) return;
    this.coach = new ScreenCoach(this.app, {
      label, steps: b.prep, base,
      onDone: () => { if (b.battle) { const cc = this.c; cc.boot.prep = id; K.saveCareer(cc); toBattle(); } else finish(); },
      // skipping the tips: a mission with nothing left to check is done anyway
      onSkip: () => {
        const cc = this.c;
        const ready = (b.prep || []).every((st) => !st.until || st.until(cc, { K, base, labHas: () => true }));
        if (b.battle && ready) { cc.boot.prep = id; K.saveCareer(cc); toBattle(); } else if (!b.battle && (ready || id === 'b9')) finish(); else this.hub(this.tab);
      },
    });
  }
  bootDoneCard(id) {
    const b = bootById(id), i = BOOT.indexOf(b);
    const pay = K.completeBoot(this.c, id);
    const grad = id === BOOT[BOOT.length - 1].id;
    play('phase');
    this.s.set(`<div class="modal"><div class="panel lcardpanel"><div class="lres good">${grad ? '★' : '✓'}</div><div class="label">Boot Camp ${i + 1} of ${BOOT.length}</div><h2 class="neon">${grad ? 'GRADUATED' : esc(b.title)}</h2>
      <p class="brief">${grad ? `${esc(INSTRUCTOR.name)}: “You'll do. Real contracts are on the map now, and your faction's story starts once you own 3 mechs.”` : 'Mission complete.'}</p>
      ${pay ? `<p class="brief"><b class="pay">+${cr(pay)}</b> paid to your account.</p>` : '<p class="hint">Practice run: no pay.</p>'}
      <div class="actions"><button class="btn primary" data-go="ok">Continue ▸</button></div></div></div>`, { ok: () => this.hub('contracts') });
  }
  skipBootDialog() {
    const c = this.c;
    const left = BOOT.filter((b) => !K.bootDone(c, b.id)).reduce((t, b) => t + b.pay, 0);
    this.s.confirm('Skip Boot Camp?', `The rest of Boot Camp pays ${cr(left)} now, and contracts and the story open up. You can still replay any Boot Camp mission later for practice.${c.mechs.some((m) => !m.loaner) ? '' : ' You have no mech yet: buy one in the Market first.'}`,
      () => { K.skipBoot(this.c); ScreenCoach.current?.stop(); play('confirm'); this.hub(this.c.mechs.some((m) => !m.loaner) ? 'contracts' : 'market'); }, () => this.hub(this.tab));
  }
  // the "next goal" bar under the career tabs
  goalHTML(c) {
    const g = K.nextGoal(c);
    return g ? `<button class="goalbar" data-go="goal"><span class="gl">NEXT</span><span class="gt">${esc(g.text)}</span><span class="ga">▸</span></button>` : '';
  }
  goGoal() {
    const c = this.c, g = K.nextGoal(c);
    if (!g) return;
    play('ui');
    if (g.go === 'boot') { this.tab = 'contracts'; if (settings.opsView === 'list') return this.startBoot(K.bootNext(c).id); this.ops.sel = { boot: c.boot.next }; return this.ops.open(); }
    if (g.go === 'story') { const st = K.storyContract(c); return st && !st.locked ? this.contractScreen(st.id) : this.hub('contracts'); }
    this.hub(g.go);
  }

  // ---------------------------------------------------------------- hub
  hub(tab = this.tab) {
    this.tab = tab;
    const c = this.c;
    if (!c) return this.newCareer();
    if (tab === 'contracts' && settings.opsView !== 'list') return this.ops.open();
    if (K.ensureLoaner(c)) this.app.hud.banner('LOANER MECH ISSUED', 'pl', 1500);
    playMusic(MUSIC.menu);
    const owned = K.ownedCount(c);
    if (!CAREER_TABS.some(([k]) => k === tab)) tab = this.tab = 'contracts';
    const body = { contracts: () => this.contractsHTML(c), hangar: () => this.hangarHTML(c), market: () => this.marketHTML(c), armoury: () => this.armouryHTML(c), pilots: () => this.pilotsHTML(c) }[tab]();
    this.s.set(`<div class="screen cscr ${this.barShown() ? 'noanim' : ''}"><div class="opstop panel cbar">${this.barHTML(c, tab)}</div><div class="cbody"><div class="sheet panel">
      ${K.freeUnlocked() ? '' : `<div class="unlockbar"><span>Free Battle unlocks at ${K.FREE_UNLOCK_MECHS} mechs</span><span class="mini"><i style="width:${Math.min(100, (owned / K.FREE_UNLOCK_MECHS) * 100)}%;background:var(--amber)"></i></span><b>${Math.min(owned, K.FREE_UNLOCK_MECHS)}/${K.FREE_UNLOCK_MECHS}</b></div>`}
      ${body}
    </div></div></div>`, {
      menu: () => this.s.title(),
      tab: (t) => this.hub(t),
      contract: (id) => this.contractScreen(id),
      mclass: (k) => { this.mktClass = k; play('ui'); this.keepScroll(() => this.hub('market')); },
      mtab: (g) => { this.mktTab = g; play('ui'); this.keepScroll(() => this.hub('armoury')); },
      buypart: (arg) => { const [kind, id] = arg.split('|'); this.keepScroll(() => this.done(K.buyPart(this.c, kind, id), kind === 'w' ? `${WEAPONS[id].short} to the Armoury` : `+1 t ${WEAPONS[id].short} ammo`)); },
      sellpart: (arg) => { const [kind, id] = arg.split('|'); this.keepScroll(() => this.done(K.sellPart(this.c, kind, id), 'Sold')); },
      buy: (id) => {
        const was = K.freeUnlocked();
        const err = K.buy(this.c, id);
        this.done(err, `${MECHS[id].name} purchased`);
        if (!err && !was && K.freeUnlocked()) setTimeout(() => { play('phase'); this.app.hud.banner('🔓 FREE BATTLE UNLOCKED', 'pl', 2600); }, 900);
      },
      repair: (uid) => this.act(() => K.repair(this.c, +uid), 'Repairs complete'),
      repairall: () => { const cc = this.c; let err = null; for (const m of cc.mechs) if (K.repairCost(m)) { err = K.repair(this.c, m.uid) || err; } this.done(err, 'All repairs complete'); },
      lab: (uid) => this.lab.open(+uid, () => this.hub('hangar')),
      rename: (uid) => this.lab.renameDialog(this.c.mechs.find((x) => x.uid === +uid), () => this.hub('hangar')),
      sell: (uid) => { const m = this.c.mechs.find((x) => x.uid === +uid); this.s.confirm(`Sell ${K.mechName(m)}?`, `You will receive ${cr(K.sellValue(m))}.`, () => this.act(() => K.sell(this.c, +uid), 'Sold'), () => this.hub()); },
      hire: (rid) => this.act(() => K.hire(this.c, rid), 'Pilot hired'),
      tree: (pid) => this.tree.open(+pid, () => this.hub('pilots')),
      rtree: (rid) => this.tree.open(null, () => this.hub('pilots'), (this.c.recruits || []).find((r) => r.id === rid)),
      rerecruit: () => { play('ui'); K.newRecruits(this.c); this.hub('pilots'); },
      dismiss: (pid) => this.act(() => K.dismiss(this.c, +pid), 'Pilot dismissed'),
      newboard: () => { play('ui'); K.newBoard(this.c); this.hub('contracts'); },
      mapview: () => { settings.opsView = 'map'; saveSettings(); play('ui'); this.hub('contracts'); },
      goal: () => this.goGoal(),
      bootgo: (id) => this.startBoot(id),
      bootskip: () => this.skipBootDialog(),
      retire: () => this.s.confirm('Retire this career?', 'Your mechs, pilots and credits will be lost. Free Battle stays unlocked if you unlocked it.', () => { K.deleteCareer(); this.s.title(); }, () => this.hub()),
    });
    if (tab === 'market') startSpins(this.app.screens.el);
  }
  act(fn, ok) { this.done(fn(), ok); }
  // re-render without jumping back to the top of a long list
  keepScroll(fn) { const q = () => this.s.el.querySelector('.cbody, .screen.scroll'); const y = q()?.scrollTop || 0; fn(); const sc = q(); if (sc) { sc.classList.add('noanim'); sc.scrollTop = y; } }
  // The career menu bar: name, credits, Main Menu and the five sections. Shared with the
  // contracts map so it stays put while you switch sections.
  barShown() { return !!this.s.el.querySelector('.cbar'); }
  barHTML(c, tab) {
    const F = FACTIONS[c.faction];
    return `<div class="row between cbtop"><b class="neon cbname">${esc(c.callsign.toUpperCase())}</b><div class="row" style="gap:8px"><b class="neon cbcr">${cr(c.credits)}</b><button class="btn small" data-go="menu">Main Menu</button></div></div>
      <div class="label cbsub"><span style="color:${F.colors.css}">${esc(F.short)} · ${esc(K.rankOf(c))}</span> · ${K.ownedCount(c)} mechs · ${c.pilots.length}/${K.MAX_PILOTS} pilots · ${c.won}W/${c.lost}L</div>
      <div class="seg tabs">${CAREER_TABS.map(([k, l]) => `<button class="btn small ${tab === k ? 'on' : ''}" data-go="tab" data-arg="${k}">${l}</button>`).join('')}</div>
      ${this.goalHTML(c)}`;
  }
  done(err, ok) {
    if (err) { play('error'); this.app.hud.banner(err.toUpperCase(), 'en', 1600); }
    else { play('confirm'); this.app.hud.banner(ok.toUpperCase(), 'pl', 1100); }
    this.hub();
  }
  mechCard(id, extra = '', sel = false, go = '', arg = id, title = null, spin = false) {
    const m = MECHS[id];
    const img = mechThumb(id);
    // spin: a turntable (market) – shown at once if its strip is built, else the still until it is
    const pic = (spin && spinHTML(id)) || (img ? `<img class="thumb" src="${img}" alt=""${spin ? ` data-spin="${id}"` : ''}>` : '');
    // cards that do nothing else when tapped (hangar, market, salvage) open the dossier; picking cards keep an info button
    const info = !go;
    return `<div class="card ${sel ? 'sel' : ''} ${info ? 'tapinfo' : ''}" data-go="${info ? 'info' : go}" data-arg="${info ? id : arg}">${info ? '' : `<button class="infob" data-go="info" data-arg="${id}">i</button>`}
      ${pic}<div class="nm">${esc(m.name.toUpperCase())}</div>${title ? `<div class="cl" style="color:var(--cyan)">Variant: ${esc(title)}</div>` : ''}<div class="cl">${weightClass(m.tons)} ${m.tons}t · ${esc(m.role)}</div>${extra}</div>`;
  }

  contractsHTML(c) {
    const st = K.storyContract(c);
    const job = (k) => `<div class="contract panel ${k.kind === 'story' ? 'story' : ''}" data-go="contract" data-arg="${k.id}">
      <div class="row between"><b class="${k.kind === 'story' ? 'neon-m' : 'neon'}">${k.kind === 'story' ? '★ ' : typeIcon(k.type)}${esc(k.title)}</b><b class="pay">${cr(k.pay)}</b></div>
      <div class="cl">${esc(k.employer)} · ${esc(BIOMES[k.biome].name)} · ${TYPE_LABEL[k.type]} · <span class="tier ${k.tier}">${k.kind === 'story' ? 'Story' : K.loadCareer() && ({ easy: 'Easy', normal: 'Standard', hard: 'Hard' })[k.tier]}</span>${k.salvage ? ' · Salvage' : ''}</div>
      ${k.limit ? `<div class="climit">⚖ ${esc(K.limitText(k.limit))}</div>` : ''}${oddsHTML(k.myPow, k.ePow)}
      <div class="lance" style="margin-top:4px">${[...k.enemies, ...(k.turrets || [])].map((id) => `<span class="chip ${MECHS[id].turret ? 'turret' : ''}"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t</span>`).join('')}</div></div>`;
    const boot = K.bootActive(c) && c.boot.next < BOOT.length - 1;
    return `<div class="clist"><button class="btn small" data-go="mapview">🗺 Operations map</button>${boot ? '' : `${st && !st.locked ? job(st) : ''}${c.contracts.map(job).join('')}`}
      ${boot ? '' : `<button class="btn small" data-go="newboard">↻ Look for other work</button>
      ${st && st.locked ? `<div class="hint">★ Next story contract (${esc(st.mission.title)}) unlocks when you own ${st.needs} mechs.</div>` : ''}`}
      ${c.story ? `<h3>Replay story missions</h3><div class="hint">Fight a finished story mission again for half the purse. No reward mech, and the story stays where it is.</div><div class="row" style="gap:6px;flex-wrap:wrap">${CAMPAIGNS[c.faction].missions.slice(0, c.story).map((m, i) => `<button class="btn small" data-go="contract" data-arg="${K.storyReplay(c, i).id}">↻ ★${i + 1} ${esc(m.title)}</button>`).join('')}</div>` : ''}
      <h3>Boot Camp</h3><div class="hint">${K.bootActive(c) ? 'Finish Boot Camp (or skip it) to open contracts and the story.' : 'Replay any training mission for practice.'}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap">${BOOT.map((b, i) => `<button class="btn small ${K.bootActive(c) && i === c.boot.next ? 'primary' : ''}" data-go="bootgo" data-arg="${b.id}" ${K.bootOpen(c, i) ? '' : 'disabled'}>${K.bootDone(c, b.id) ? '✓' : 'B'}${i + 1} ${esc(b.title)}</button>`).join('')}${K.bootActive(c) ? '<button class="btn small" data-go="bootskip">Skip Boot Camp</button>' : ''}</div>
      <div class="actions flow" style="justify-content:flex-end"><button class="btn small danger" data-go="retire">Retire career</button></div></div>`;
  }
  hangarHTML(c) {
    const total = c.mechs.reduce((s, m) => s + K.repairCost(m), 0);
    return `<div class="cards">${c.mechs.map((m) => {
      const rc = K.repairCost(m), cond = Math.round(K.conditionFrac(m) * 100);
      return this.mechCard(m.chassis, `<div class="cl" style="color:${m.wrecked ? 'var(--red)' : cond < 100 ? 'var(--amber)' : 'var(--green)'}">${m.wrecked ? 'WRECKED' : `Condition ${cond}%`}${m.loaner ? ' · LOANER' : ''}</div>
        ${m.design ? '<div class="cl" style="color:var(--amber)">🔧 Custom loadout</div>' : ''}
        <div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap">${rc ? `<button class="btn small" data-go="repair" data-arg="${m.uid}" ${c.credits >= rc ? '' : 'disabled'}>Repair ${cr(rc)}</button>` : ''}${m.loaner ? '' : `<button class="btn small" data-go="lab" data-arg="${m.uid}">🔧 Lab</button><button class="btn small" data-go="rename" data-arg="${m.uid}">✎</button><button class="btn small" data-go="sell" data-arg="${m.uid}">Sell ${cr(K.sellValue(m))}</button>`}</div>`, false, '', m.uid, m.name ? K.variantName(m) : null);
    }).join('')}</div>${total ? `<div class="actions"><button class="btn primary" data-go="repairall" ${c.credits >= total ? '' : 'disabled'}>Repair all · ${cr(total)}</button></div>` : '<div class="hint">All mechs fully repaired.</div>'}`;
  }
  // Armoury: buy weapons and ammo into it, sell what's in it
  partsHTML(c) {
    const won = c.won || 0;
    const tab = WEAPON_GROUPS.some((g) => g.id === this.mktTab) ? this.mktTab : WEAPON_GROUPS[0].id;
    const G = WEAPON_GROUPS.find((g) => g.id === tab);
    const st = K.storageOf(c);
    return `<h3 style="margin-top:14px">Buy weapons & ammo</h3>
      <div class="hint">Bought weapons and ammo go into the Armoury. Fit them to a mech in the Mech Lab (Hangar → 🔧 Lab).</div>
      <div class="ptabs">${WEAPON_GROUPS.map((g) => `<button class="ochip ${g.id === tab ? 'on' : ''}" data-go="mtab" data-arg="${g.id}">${esc(g.name)}</button>`).join('')}</div>
      <div class="panel" style="padding:4px 10px">${G.ids.map((id) => {
        const d = WEAPONS[id], lockAt = K.weaponUnlockAt(id), locked = lockAt > won, p = weaponPrice(id);
        return `<div class="srow mk tapinfo" data-go="winfo" data-arg="${id}">${weaponThumb(id)}<div style="flex:1"><b>${esc(d.name)}</b><div class="k">${d.count ? `${d.dmg}×${d.count}` : d.dmg} dmg · +${d.heat}H · ${d.l} hex · ${d.tons} t · ${d.slots} sl${st.w[id] ? ` · <span class="st">${st.w[id]} in Armoury</span>` : ''}${d.ammo && st.a[id] ? ` · <span class="st">${st.a[id]} t ammo in Armoury</span>` : ''}</div>${locked ? `<div class="k" style="color:var(--amber)">Unlocks at ${K.RANK_AT[lockAt]} rank (${lockAt} wins)</div>` : ''}</div>
          <div class="mkb"><button class="btn small" data-go="buypart" data-arg="w|${id}" ${locked || c.credits < p ? 'disabled' : ''}>Buy ${cr(p)}</button>${d.ammo ? `<button class="btn small" data-go="buypart" data-arg="a|${id}" ${c.credits < ammoPrice(id) ? 'disabled' : ''}>+1 t ammo ${cr(ammoPrice(id))}</button>` : ''}</div></div>`;
      }).join('')}</div>`;
  }
  storageHTML(c) {
    const st = K.storageOf(c);
    const ws = Object.entries(st.w).filter(([, n]) => n > 0), as = Object.entries(st.a).filter(([, n]) => n > 0);
    if (!ws.length && !as.length) return '<h3>In the Armoury</h3><div class="hint">Empty. Weapons you take off a mech in the Mech Lab, and weapons and ammo you buy below, wait here until you fit them.</div>';
    return `<h3>In the Armoury</h3><div class="hint">Weapons and ammo not fitted to a mech. Fit them in the Mech Lab (Hangar → 🔧 Lab), or sell them for half price.</div>
      <div class="panel storebox" style="padding:4px 10px">${ws.map(([id, n]) => `<div class="srow tapinfo" data-go="winfo" data-arg="${id}">${weaponThumb(id)}<div style="flex:1"><b>${esc(WEAPONS[id].name)}</b> <span class="k">×${n}</span></div><button class="btn small" data-go="sellpart" data-arg="w|${id}">Sell 1 +${cr(weaponPrice(id) / 2)}</button></div>`).join('')}
      ${as.map(([id, n]) => `<div class="srow tapinfo" data-go="winfo" data-arg="${id}">${weaponThumb(id)}<div style="flex:1"><b>${esc(WEAPONS[id].short)} ammo</b> <span class="k">${n} t · ${WEAPONS[id].ammo} shots/t</span></div><button class="btn small" data-go="sellpart" data-arg="a|${id}">Sell 1 t +${cr(ammoPrice(id) / 2)}</button></div>`).join('')}</div>`;
  }
  marketHTML(c) {
    return `<div class="row between"><span class="hint">Prices scale with tonnage. Selling pays up to 45% of value in good condition, and at least 25% even if damaged or wrecked.</span><button class="btn small" data-go="compare">Compare all</button></div>
      ${classTabsHTML(this.mktClass || 'LIGHT', 'mclass', (k) => (mechsInClass(k).every((id) => K.mechUnlockAt(id) > (c.won || 0)) ? ' 🔒' : ''))}
      <div class="cards mkt">${mechsInClass(this.mktClass || 'LIGHT').map((id) => {
        const p = K.price(id), own = c.mechs.filter((m) => m.chassis === id && !m.loaner).length, lockAt = K.mechUnlockAt(id), locked = lockAt > (c.won || 0);
        return this.mechCard(id, `<div class="price">${cr(p)}</div>${own ? `<div class="cl">Owned: ${own}</div>` : ''}${locked ? `<div class="cl" style="color:var(--amber)">🔒 ${K.RANK_AT[lockAt]} rank (${lockAt} wins)</div>` : ''}<div class="cardgap"></div><button class="btn small" style="width:100%" data-go="buy" data-arg="${id}" ${!locked && c.credits >= p ? '' : 'disabled'}>${locked ? 'Locked' : 'Buy'}</button>`, false, '', id, null, true);
      }).join('')}</div>
      <div class="hint">Heavier frames go on sale as your rank rises: Mercenary at 3 wins, Veteran at 8, Ace at 15, Legend at 25. Story rewards and salvage can get you one sooner.</div>`;
  }
  armouryHTML(c) { return `${this.storageHTML(c)}${this.partsHTML(c)}`; }
  pilotsHTML(c) { return pilotsHTML(c); }

  // ---------------------------------------------------------------- contract + deploy
  contractScreen(id, picked = null, opt = {}) {
    const c = this.c;
    const k = K.findContract(c, id);
    if (!k) return this.hub();
    const ready = c.mechs.filter((m) => !m.wrecked);
    const maxDeploy = k.type === 'duel' ? 1 : Math.min(k.lanceMax || 4, c.pilots.length);
    const cheapHire = (c.recruits || []).length ? Math.min(...c.recruits.map((r) => r.cost)) : 25000;
    const mech = (uid) => c.mechs.find((m) => m.uid === uid);
    if (!picked) picked = K.bestLance(c, k.limit, maxDeploy).map((m) => m.uid);
    if (!picked.length && ready.length) picked = [ready[0].uid];
    // rescue: which of the deployed mechs starts stranded (defaults to the lightest)
    let strand = opt.strand;
    if (k.type === 'rescue' && !picked.includes(strand)) strand = picked.slice().sort((a, b) => MECHS[mech(a).chassis].tons - MECHS[mech(b).chassis].tons)[0];
    // crew: who flies each picked mech (mech uid -> pilot id). Choices made with the pilot
    // button stick; any mech without one gets the best pilot still free.
    const ranked = c.pilots.slice().sort((a, b) => a.gunnery + a.piloting * 0.4 - (b.gunnery + b.piloting * 0.4));
    const pilot = (pid) => c.pilots.find((p) => p.id === pid);
    const assign = {}, used = new Set();
    for (const u of picked) { const pid = opt.assign?.[u]; if (pilot(pid) && !used.has(pid)) { assign[u] = pid; used.add(pid); } }
    for (const u of picked) if (!(u in assign)) { const p = ranked.find((x) => !used.has(x.id)); if (p) { assign[u] = p.id; used.add(p.id); } }
    const crew = picked.map((u) => assign[u]);
    const again = (more = {}) => this.keepScroll(() => this.contractScreen(id, picked, { strand, assign, ...more }));
    const myTons = picked.reduce((s, uid) => s + MECHS[mech(uid).chassis].tons, 0);
    const eTons = k.enemies.reduce((s, x) => s + MECHS[x].tons, 0);
    const limitErr = K.fitsLimit(k.limit, picked.map((u) => mech(u).chassis));
    const why = !picked.length ? 'Pick at least one mech.' : k.lanceMin && picked.length < k.lanceMin ? `This mission needs ${k.lanceMin} mechs, each with a pilot.` : limitErr || (k.type === 'rescue' && picked.length < 2 ? 'A rescue needs at least 2 mechs: one starts stranded, the others go and get it.' : null);
    const T = K.OBJ_TYPES[k.type] || K.OBJ_TYPES.destroy;
    const overCap = (m) => k.limit?.maxTons && MECHS[m.chassis].tons > k.limit.maxTons;
    // repairs can be done right here (e.g. before retrying a lost mission)
    const fixable = c.mechs.filter((m) => !m.loaner && K.repairCost(m) > 0);
    const fixTotal = fixable.reduce((t, m) => t + K.repairCost(m), 0), fixCount = fixable.length;
    this.s.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><div><div class="label">${esc(k.employer)} · ${k.kind === 'boot' ? `BOOT CAMP ${k.bootIndex + 1} OF ${BOOT.length}` : k.kind === 'story' ? (k.replay ? 'STORY REPLAY' : 'STORY CONTRACT') : esc(({ easy: 'Easy', normal: 'Standard', hard: 'Hard' })[k.tier])}</div><h2 class="neon">${esc(k.title)}</h2><div class="label">${esc(k.kind === 'boot' ? CAMP_NAME : BIOMES[k.biome].name)}</div></div><button class="btn small" data-go="back">Back</button></div>
      ${k.kind === 'story' ? '' : `<div class="objhead">${typeIcon(k.type)}<div><b>${esc(T.label.toUpperCase())}</b><div class="k">${esc(T.blurb)}</div></div></div>`}
      <div class="brief">${esc(K.contractBrief(k))}</div>
      <div class="panel" style="padding:10px"><div class="row between"><span class="label">Pay</span><b class="pay">${k.kind === 'boot' && !k.pay ? 'Practice: no pay' : cr(k.pay)}</b></div>
        ${k.bonusPer ? `<div class="row between"><span class="label">Per wreck claimed</span><b class="pay">+${cr(k.bonusPer)}</b></div>` : ''}
        <div class="row between"><span class="label">Salvage</span><b>${k.salvage ? 'Yes: claim one enemy mech if you win' : 'None'}</b></div>
        ${k.replay ? '<div class="hint" style="text-align:left">Replay: half the original purse, no reward mech, and your story progress stays where it is.</div>' : ''}
        ${k.reward ? `<div class="row between"><span class="label">Bonus</span><b class="neon-m">Free ${esc(MECHS[k.reward].name)} (${MECHS[k.reward].tons}t)</b></div>` : ''}
        <div class="label" style="margin-top:6px">${k.enemies.length || k.turrets?.length ? `Hostiles · ${eTons} tons` : 'Hostiles · none'}</div><div class="lance">${[...k.enemies, ...(k.turrets || [])].map((x) => `<span class="chip ${MECHS[x].turret ? 'turret' : ''}"><b>${esc(MECHS[x].name.toUpperCase())}</b> ${MECHS[x].tons}t</span>`).join('')}</div>
        ${k.ePow ? oddsHTML((K.lancePower(c, picked.map(mech)) * (k.type === 'rescue' && picked.length > 1 ? (picked.length - 1) / picked.length : 1)) | 0, k.ePow) : ''}</div>
      ${k.limit ? `<div class="climit big">⚖ ${esc(K.limitText(k.limit))}${k.limit.tons ? ` · you have ${myTons}t picked` : ''}</div>` : ''}
      <div class="row between"><h3>Deploy (${picked.length}/${maxDeploy} · ${myTons} tons)</h3></div>
      <div class="hint">${k.type === 'duel' ? 'A duel is one mech against one: pick the mech and the pilot.' : `Each mech needs a pilot. You have <b>${c.pilots.length} pilot${c.pilots.length > 1 ? 's' : ''}</b>, so you can deploy up to <b>${maxDeploy} mech${maxDeploy > 1 ? 's' : ''}</b>.${maxDeploy < 4 ? ` Hire more in the Pilots tab (from ${cr(cheapHire)}).` : ''}`}</div>
      ${fixTotal ? `<div class="fixbar panel"><div><b>${fixCount} mech${fixCount > 1 ? 's' : ''} need${fixCount > 1 ? '' : 's'} repairs</b><div class="k">You have ${cr(c.credits)}</div></div><button class="btn small primary" data-go="fixall" ${c.credits >= fixTotal ? '' : 'disabled'}>Repair all · ${cr(fixTotal)}</button></div>` : ''}
      <div class="cards">${c.mechs.map((m) => {
        const on = picked.includes(m.uid), cond = Math.round(K.conditionFrac(m) * 100), rc = K.repairCost(m);
        const note = m.wrecked ? '' : overCap(m) ? `<div class="cl" style="color:var(--red)">Too heavy for this job (${k.limit.maxTons}t max)</div>` : !on && picked.length >= maxDeploy ? '<div class="cl" style="color:var(--cyan)">Tap to swap in</div>' : '';
        return this.mechCard(m.chassis, `${on ? `<span class="badge">${k.type === 'rescue' && m.uid === strand ? 'SOS' : 'GO'}</span>` : ''}<div class="cl" style="color:${m.wrecked ? 'var(--red)' : cond < 100 ? 'var(--amber)' : 'var(--green)'}">${m.wrecked ? 'WRECKED: repair first' : `Condition ${cond}%`}</div>${note}${on && pilot(assign[m.uid]) ? (c.pilots.length > 1 ? `<button class="btn small pbtn" data-go="crew" data-arg="${m.uid}">👤 ${esc(pilot(assign[m.uid]).name)} ▾</button>` : `<div class="cl">👤 ${esc(pilot(assign[m.uid]).name)}</div>`) : ''}${rc && !m.loaner ? `<button class="btn small" style="margin-top:6px;width:100%" data-go="fix" data-arg="${m.uid}" ${c.credits >= rc ? '' : 'disabled'}>🔧 Repair ${cr(rc)}</button>` : ''}`, on, m.wrecked ? '' : 'pick', m.uid, m.name ? K.variantName(m) : null);
      }).join('')}</div>
      ${k.type === 'rescue' && picked.length >= 2 ? `<h3>Stranded mech</h3><div class="hint">This one starts powered down mid-map with a damaged leg. The rest of the lance has to reach it.</div><div class="seg">${picked.map((u) => `<button class="btn small ${u === strand ? 'on' : ''}" data-go="strand" data-arg="${u}">${esc(K.mechName(mech(u)))}</button>`).join('')}</div>` : ''}
      ${picked.length && c.pilots.length > 1 ? `<h3>Crew</h3><div class="hint">Tap a mech to choose who flies it. Picking a pilot who's already in another mech swaps the two.${c.pilots.length > picked.length ? ` Staying home: ${c.pilots.filter((p) => !crew.includes(p.id)).map((p) => esc(p.name)).join(', ')}.` : ''}</div>
        <div class="crew">${picked.map((u, i) => `<button class="crewrow" data-go="crew" data-arg="${u}"><span>${esc(K.mechName(mech(u)))}</span><b>${esc(pilot(crew[i])?.name || '—')}</b><span class="k">G${pilot(crew[i])?.gunnery}/P${pilot(crew[i])?.piloting} ▾</span></button>`).join('')}</div>` : ''}
      ${picked.some((uid) => K.conditionFrac(mech(uid)) < 1) ? '<div class="hint" style="color:var(--amber)">Some selected mechs are damaged and will start the battle that way.</div>' : ''}
      <div class="actions">${why ? `<span class="why">${esc(why)}</span>` : ''}<button class="btn primary" data-go="launch" ${why ? 'disabled' : ''}>Accept & deploy ▸</button></div>
    </div></div>`, {
      back: () => { ScreenCoach.current?.stop(); this.hub('contracts'); },
      fix: (uid) => {
        const err = K.repair(this.c, +uid);
        if (err) { play('error'); this.app.hud.banner(err.toUpperCase(), 'en', 1400); return; }
        play('confirm');
        const m = mech(+uid); // a mech that was wrecked can go now: add it if there's room
        if (!picked.includes(m.uid) && picked.length < maxDeploy && !overCap(m)) picked.push(m.uid);
        again();
      },
      fixall: () => {
        let err = null;
        for (const m of fixable) err = K.repair(this.c, m.uid) || err;
        if (err) { play('error'); this.app.hud.banner(err.toUpperCase(), 'en', 1400); } else play('confirm');
        // mechs that were wrecked can go now: fill any empty slots
        for (const m of fixable) if (!picked.includes(m.uid) && picked.length < maxDeploy && !overCap(m) && !this.c.mechs.find((x) => x.uid === m.uid)?.wrecked) picked.push(m.uid);
        again();
      },
      strand: (u) => { play('select'); again({ strand: +u }); },
      crew: (uid) => { play('ui'); this.choosePilot(+uid, assign, picked, () => again()); },
      pick: (uid) => {
        uid = +uid;
        const m = mech(uid);
        if (overCap(m) && !picked.includes(uid)) { play('error'); return; } // the card already says why
        const i = picked.indexOf(uid);
        if (i >= 0) picked.splice(i, 1);
        else if (picked.length < maxDeploy) picked.push(uid);
        else if (maxDeploy === 1) { picked = [uid]; play('select'); } // one slot: tapping another mech just switches
        else return this.noPilot(id, picked, uid, maxDeploy, cheapHire, assign);
        again();
      },
      launch: () => {
        if (why) { play('error'); return; }
        const cfg = K.contractConfig(this.c, k, picked, generateMap, { strand, pids: crew });
        this.app.startBattle(cfg, (state) => this.debrief(state));
      },
    });
  }

  // Tapped a mech when every pilot already has one: offer to swap one out (or hire)
  // Who flies this mech? Every pilot, with their perks and where they are now. Picking one
  // already in another mech swaps the two.
  choosePilot(uid, assign, picked, done) {
    const c = this.c;
    const m = c.mechs.find((x) => x.uid === uid);
    const where = (pid) => picked.find((u) => assign[u] === pid);
    const list = c.pilots.slice().sort((a, b) => a.gunnery + a.piloting * 0.4 - (b.gunnery + b.piloting * 0.4)).map((p) => {
      const at = where(p.id), mine = at === uid;
      const bond = (p.skills || []).includes('c2c') && (p.bond?.[m.chassis] || 0) >= 3;
      return `<button class="pchoice panel ${mine ? 'sel' : ''}" data-p="${p.id}">
        <div class="ph"><div><b>${esc(p.name)}</b>${p.commander ? ' <span class="tag">you</span>' : p.archetype ? ` <span class="k">${esc(p.archetype)}</span>` : ''}</div><span class="k">G${p.gunnery} / P${p.piloting}</span></div>
        ${perks(p) ? `<div class="pperks">${perks(p)}</div>` : ''}
        <div class="cl" style="color:${mine ? 'var(--green)' : at != null ? 'var(--amber)' : 'var(--cyan)'}">${mine ? '✓ Flying this mech' : at != null ? `In the ${esc(K.mechName(c.mechs.find((x) => x.uid === at)))}: picking swaps them` : 'Staying home'}${bond ? ' · ★ Bonded with this chassis' : ''}</div>
      </button>`;
    }).join('');
    const layer = this.s.overlay(`Who flies the ${K.mechName(m)}?`, `<div class="hint">Gunnery (G) aims, Piloting (P) keeps the mech upright. Lower is better.</div><div class="plist">${list}</div>`);
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      const pid = +b.dataset.p, from = where(pid), had = assign[uid];
      if (from !== uid) {
        assign[uid] = pid;
        if (from != null) { if (had != null) assign[from] = had; else delete assign[from]; }
        play('select');
      } else play('ui');
      layer.remove();
      done();
    });
  }

  noPilot(id, picked, uid, maxDeploy, cheapHire, assign = {}) {
    const c = this.c;
    play('ui');
    const name = (u) => K.mechName(c.mechs.find((m) => m.uid === u));
    const lanceFull = maxDeploy >= 4;
    const canHire = !lanceFull && c.pilots.length < K.MAX_PILOTS, afford = c.credits >= cheapHire;
    this.s.set(`<div class="modal"><div class="panel"><h2 class="neon">Swap in the ${esc(name(uid))}?</h2>
      <p class="brief">${lanceFull ? 'Your lance is full (4 mechs).' : `Each mech needs a pilot, and ${maxDeploy === 2 ? 'both' : `all ${maxDeploy}`} of yours already have one.`} Pick a mech to stand down so the ${esc(name(uid))} can go instead.</p>
      <div class="actions" style="flex-wrap:wrap">${picked.map((u) => `<button class="btn" data-go="swap" data-arg="${u}">Swap out ${esc(name(u))}</button>`).join('')}</div>
      <p class="hint">${lanceFull ? 'A lance fields at most 4 mechs.' : canHire ? (afford ? `Or hire another pilot (from ${cr(cheapHire)}) to send it as well.` : `Pilots cost from ${cr(cheapHire)}; you have ${cr(c.credits)}.`) : `Your barracks are full (${K.MAX_PILOTS} pilots).`}</p>
      <div class="actions"><button class="btn" data-go="ok">Cancel</button>${canHire && afford ? '<button class="btn primary" data-go="hire">Hire a pilot</button>' : ''}</div></div></div>`, {
      ok: () => this.contractScreen(id, picked, { assign }),
      swap: (out) => { const a = { ...assign }; delete a[+out]; this.contractScreen(id, picked.map((u) => (u === +out ? uid : u)), { assign: a }); },
      hire: () => this.hub('pilots'),
    });
  }

  // ---------------------------------------------------------------- debrief
  debrief(state) {
    const c = this.c;
    const d = c && c.pending ? K.settle(c, state) : null;
    this.app.battle.stop();
    this.app.showBackdrop(true);
    if (!d) return this.hub();
    playMusic(d.won ? MUSIC.victory : MUSIC.defeat);
    this.d = d;
    this.debriefRender();
  }
  debriefRender() {
    const d = this.d, c = this.c;
    const salv = d.salvage.length && !d.claimed;
    const noSalv = d.salvageRights && !d.salvage.length ? (d.won ? 'No enemy mechs were destroyed or knocked out, so there was nothing to salvage.' : 'Salvage rights only pay out when you win.') : '';
    this.s.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="result-title ${d.won ? 'win' : 'lose'}">${d.boot ? (d.won ? 'TRAINING COMPLETE' : 'TRAINING FAILED') : d.won ? 'CONTRACT COMPLETE' : 'CONTRACT FAILED'}</div>
      ${d.boot && !d.won ? `<div class="hint">${esc(INSTRUCTOR.name)}: “Shake it off. Repairs on the range are cheap: patch up and run it again.”</div>` : ''}
      <div class="cstats"><div><span class="k">Paid</span><b class="neon">${cr(d.pay)}</b></div><div><span class="k">Balance</span><b>${cr(c.credits)}</b></div></div>
      ${d.unlocked ? '<div class="unlockbar good" style="justify-content:center"><b>🔓 FREE BATTLE UNLOCKED!</b> Any 4 mechs, any map, from the main menu.</div>' : ''}
      ${d.lines.length ? `<div class="panel" style="padding:10px">${d.lines.map((l) => `<div class="brief" style="font-size:14px">▸ ${esc(l)}</div>`).join('')}</div>` : ''}
      ${salv ? `<h3>Salvage: claim one wreck</h3><div class="cards">${[...new Set(d.salvage)].map((ch) => this.mechCard(ch, `<div class="row" style="gap:6px;margin-top:6px"><button class="btn small primary" data-go="keep" data-arg="${ch}" ${c.credits >= K.salvageKeepCost(ch) ? '' : 'disabled'}>Rebuild ${cr(K.salvageKeepCost(ch))}</button><button class="btn small" data-go="scrap" data-arg="${ch}">Sell +${cr(K.salvageSellValue(ch))}</button></div>`, false, '', ch)).join('')}</div>` : ''}
      ${noSalv ? `<h3>Salvage</h3><div class="hint">${noSalv}</div>` : ''}
      <div class="actions">${salv ? '<button class="btn" data-go="skip">Skip salvage</button>' : ''}${d.won ? `<button class="btn" data-go="replay" ${salv ? 'disabled' : ''}>↻ Replay mission</button><button class="btn primary" data-go="next" ${salv ? 'disabled' : ''}>Continue ▸</button>` : '<button class="btn" data-go="next">Continue ▸</button><button class="btn primary" data-go="replay">↻ Retry mission</button>'}</div>
    </div></div>`, {
      keep: (ch) => { const was = K.freeUnlocked(); const e = K.claimSalvage(this.c, ch, true); if (e) { play('error'); return; } d.claimed = true; d.lines.push(`Rebuilt a ${MECHS[ch].name} for your hangar.`); d.unlocked = d.unlocked || (!was && K.freeUnlocked()); this.debriefRender(); },
      scrap: (ch) => { K.claimSalvage(this.c, ch, false); d.claimed = true; d.lines.push(`Sold the ${MECHS[ch].name} wreck for ${cr(K.salvageSellValue(ch))}.`); this.debriefRender(); },
      skip: () => { d.claimed = true; this.debriefRender(); },
      replay: () => { const id = K.replayAfter(this.c, d.contract); play('ui'); if (id) this.contractScreen(id); else this.hub('contracts'); },
      next: () => {
        if (d.storyDone) return this.s.story(CAMPAIGNS[c.faction].epilogue, () => this.hub('contracts'));
        this.hub(d.lines.some((l) => l.includes('repair')) ? 'hangar' : 'contracts');
      },
    });
  }
}
