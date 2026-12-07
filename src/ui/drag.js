// Drag-to-peek: any container with a `.grip` bar can be dragged (or tapped)
// almost off-screen so the battlefield is visible, then dragged/tapped back.
// Container needs data-drag="down" (slides down) or data-drag="up" (slides up).
const GRIP = 30; // px of grip left visible when tucked away

// How far to slide so only the grip bar stays on screen (measured from the grip itself)
function maxOffset(el) {
  const grip = el.querySelector(':scope > .grip') || el;
  const g = grip.getBoundingClientRect();
  const cur = +(el.style.getPropertyValue('--drag').replace('px', '') || 0);
  const top = g.top - cur;
  const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b')) || 0;
  if (el.dataset.drag === 'up') {
    // park the grip just below the HUD top bar (if there is one)
    const bar = document.querySelector('#hud:not(.hidden) .topbar');
    const stop = bar ? bar.getBoundingClientRect().bottom + 4 : 8;
    return Math.min(0, stop - top);
  }
  // keep the tab well clear of the bottom edge (phones use it for the home / app-switch gesture)
  return Math.max(0, window.innerHeight - safeB - g.height - 22 - top);
}
function setOffset(el, px, animate) {
  el.style.transition = animate ? 'transform 0.28s ease' : 'none';
  el.style.setProperty('--drag', px + 'px');
  el.style.transform = `translateY(${px}px)`;
}
export function setPeek(el, on, animate = true) {
  el.classList.toggle('peeking', on);
  el.closest('.olayer, .modal')?.classList.toggle('peek', on);
  setOffset(el, on ? maxOffset(el) : 0, animate);
  const lbl = el.querySelector(':scope > .grip em');
  if (lbl) lbl.textContent = on ? (el.dataset.drag === 'up' ? '▼ Show' : '▲ Show') : 'Drag or tap to hide';
}
// Re-apply after a container's content changes height
export function refreshPeek(el) {
  if (el?.classList.contains('peeking')) setOffset(el, maxOffset(el), false);
}
export function gripHTML() { return '<div class="grip" data-grip><span></span><em>Drag or tap to hide</em></div>'; }

export function installDrag() {
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.grip[data-grip]');
    if (!grip) return;
    const el = grip.parentElement;
    if (!el?.dataset.drag) return;
    e.preventDefault();
    try { grip.setPointerCapture?.(e.pointerId); } catch { /* synthetic or already released pointer */ }
    const start = +(el.style.getPropertyValue('--drag').replace('px', '') || 0);
    drag = { el, grip, y0: e.clientY, start, max: maxOffset(el), moved: false, id: e.pointerId };
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (Math.abs(dy) > 6) drag.moved = true;
    const lo = Math.min(0, drag.max), hi = Math.max(0, drag.max);
    setOffset(drag.el, Math.max(lo, Math.min(hi, drag.start + dy)), false);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el, moved, max } = drag;
    drag = null;
    const cur = +(el.style.getPropertyValue('--drag').replace('px', '') || 0);
    if (!moved) setPeek(el, !el.classList.contains('peeking'));
    else setPeek(el, Math.abs(cur) > Math.abs(max) / 2);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => document.querySelectorAll('.peeking').forEach((el) => refreshPeek(el)));
}
