// Performance overlay (Options → Graphics): frame rate, slowest frame, how much of each frame
// the game spends on its own work, what's being drawn, and battery use where the device tells
// us (Android; iPhones don't). It can be dragged anywhere; tapping it asks whether to switch it off.
import { settings, saveSettings } from '../settings.js';
import { play } from '../audio.js';

export class PerfHud {
  constructor(app) {
    this.app = app;
    this.el = null;
    this.timer = null;
    this.battery = null;
    this.drain = null; // { level, t } where a stretch off the charger began
  }
  setEnabled(on) {
    if (on && !this.el) this.start();
    else if (!on && this.el) this.stop();
  }
  start() {
    const el = document.createElement('div');
    el.className = 'perfhud';
    el.innerHTML = '<div class="pf1">— fps</div><div class="pf2"></div><div class="pf3"></div>';
    // drag it anywhere (remembered); a plain tap asks whether to turn it off
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const r = el.getBoundingClientRect();
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      this.place(drag.ox + dx, drag.oy + dy);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved; drag = null;
      if (moved) {
        const r = el.getBoundingClientRect();
        settings.perfPos = { x: r.left / innerWidth, y: r.top / innerHeight }; saveSettings();
      } else if (e.type === 'pointerup') this.askOff();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => e.stopPropagation());
    // inside the game's own layers, above the HUD (z 10) and menus (z 20)
    (document.getElementById('app') || document.body).appendChild(el);
    this.el = el;
    if (settings.perfPos) requestAnimationFrame(() => this.place(settings.perfPos.x * innerWidth, settings.perfPos.y * innerHeight));
    this.onResize = () => { if (settings.perfPos) this.place(settings.perfPos.x * innerWidth, settings.perfPos.y * innerHeight); };
    window.addEventListener('resize', this.onResize);
    const S = this.app.view.stats;
    S.frames = 0; S.work = 0; S.worst = 0;
    this.t0 = performance.now();
    this.timer = setInterval(() => this.tick(), 1000);
    if (!this.battery && navigator.getBattery) {
      navigator.getBattery().then((b) => {
        this.battery = b;
        const reset = () => { this.drain = b.charging ? null : { level: b.level, t: performance.now() }; };
        reset();
        b.addEventListener('chargingchange', reset);
      }).catch(() => {});
    }
  }
  // top-left corner at (x, y) in pixels, kept fully on screen
  place(x, y) {
    const el = this.el;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.transform = 'none';
    el.style.left = Math.max(2, Math.min(innerWidth - w - 2, x)) + 'px';
    el.style.top = Math.max(2, Math.min(innerHeight - h - 2, y)) + 'px';
  }
  stop() {
    window.removeEventListener('resize', this.onResize);
    clearInterval(this.timer); this.timer = null;
    this.el.remove(); this.el = null;
  }
  tick() {
    const S = this.app.view.stats, now = performance.now(), span = now - this.t0;
    const fps = (S.frames * 1000) / span, busy = (S.work / span) * 100, worst = S.worst;
    S.frames = 0; S.work = 0; S.worst = 0; this.t0 = now;
    const info = this.app.view.renderer.info.render;
    const lvl = fps >= 50 ? 'good' : fps >= 30 ? 'ok' : 'bad';
    this.el.querySelector('.pf1').innerHTML = `<b class="${lvl}">${Math.round(fps)} fps</b> <span>· worst ${Math.round(worst)}ms</span>`;
    this.el.querySelector('.pf2').textContent = `busy ${Math.round(busy)}% · ${info.calls}dc · ${Math.round(info.triangles / 1000)}k△`;
    this.el.querySelector('.pf3').textContent = this.batteryText();
  }
  batteryText() {
    const b = this.battery;
    if (!b) return 'battery: n/a here';
    const pct = Math.round(b.level * 100);
    if (b.charging) return `bat ${pct}% · charging`;
    const d = this.drain;
    if (!d) return `bat ${pct}%`;
    const used = (d.level - b.level) * 100, hrs = (performance.now() - d.t) / 3.6e6;
    // the level moves in whole percents: wait for a real drop before giving a rate
    if (used < 1 || hrs < 1 / 60) return `bat ${pct}% · measuring…`;
    return `bat ${pct}% · −${(used / hrs).toFixed(0)}%/hr`;
  }
  askOff() {
    play('ui');
    const layer = this.app.screens.overlay('Performance overlay', `
      <div class="hint">Turn off the performance overlay? You can turn it back on any time in Options → Graphics.</div>
      <div class="xbtns"><button class="btn" data-p="keep">Keep it</button><button class="btn primary" data-p="off">Turn it off</button></div>`);
    this.el.style.visibility = 'hidden';
    // closed any way (its buttons, Close, or dragged away): show the overlay again if still on
    const watch = new MutationObserver(() => { if (!layer.isConnected) { watch.disconnect(); if (this.el) this.el.style.visibility = ''; } });
    watch.observe(layer.parentNode, { childList: true });
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      if (b.dataset.p === 'off') { settings.perfHud = false; saveSettings(); this.setEnabled(false); play('confirm'); } else play('uiBack');
      layer.remove();
    });
  }
}
