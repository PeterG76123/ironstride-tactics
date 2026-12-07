import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Writes dist/sw.js with a precache list of every built file, so the game works offline.
function offlineCache() {
  return {
    name: 'offline-cache',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve('dist');
      const files = [];
      const walk = (d) => {
        for (const f of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, f.name);
          if (f.isDirectory()) walk(p);
          else if (f.name !== 'sw.js') files.push(path.relative(dist, p).split(path.sep).join('/'));
        }
      };
      walk(dist);
      const list = ['./', ...files.map((f) => './' + f)];
      const tpl = fs.readFileSync(path.resolve('tools/sw-template.js'), 'utf8');
      fs.writeFileSync(path.join(dist, 'sw.js'), tpl.replace('__VERSION__', Date.now().toString(36)).replace('__FILES__', JSON.stringify(list)));
      console.log(`offline cache: ${list.length} files`);
    },
  };
}

// Build stamp shown in the game (GitHub Actions run number on deploys, "dev" locally)
const BUILD = {
  n: process.env.GITHUB_RUN_NUMBER || 'dev',
  sha: (process.env.GITHUB_SHA || '').slice(0, 7),
  time: new Date().toISOString(),
};

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  server: { port: 5174, host: true },
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
  plugins: [offlineCache()],
});
