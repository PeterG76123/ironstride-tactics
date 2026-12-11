// Renders each mech's turntable sheet (see SPIN in src/ui/mechinfo.js) and writes it into
// the page as a WebP data URL, one <pre data-id> per mech, for render.sh to save.
//   index.html?only=halberd,needle   (default: every mech)
import { loadAssets } from '../../src/render/assets.js';
import { MANIFEST } from '../../src/manifest.js';
import { MECH_ORDER } from '../../src/data/mechs.js';
import { renderSpinSheet } from '../../src/ui/mechinfo.js';

const q = new URLSearchParams(location.search);
const ids = q.get('only') ? q.get('only').split(',') : MECH_ORDER;
await loadAssets(MANIFEST);
for (const id of ids) {
  const sheet = renderSpinSheet(id);
  const pre = document.createElement('pre');
  pre.dataset.id = id;
  pre.textContent = sheet ? sheet.toDataURL('image/webp', 0.85) : 'none';
  document.body.appendChild(pre);
  await new Promise((r) => setTimeout(r, 0));
}
document.getElementById('status').textContent = 'done';
