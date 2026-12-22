// Nimmt die vier Bilder für die einfache Fassung des 3D-Abschnitts der Startseite auf (assets/cube/cube-1.webp bis -4).
// Sie erscheinen ohne WebGL, ohne JavaScript und bei „Bewegung reduzieren“, Bild 1 auch kurz, bis das 3D-Skript geladen ist.
// Nach jeder Änderung am Modell neu aufnehmen: npm run build && node scripts/cube-bilder.mjs
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), port = 4179;
const server = spawn('node', [resolve(root, 'scripts/test-server.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => server.stdout.once('data', r));
const browser = await chromium.launch();
try {
  const seite = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await seite.goto(`http://127.0.0.1:${port}/`);
  await seite.addStyleTag({ content: 'html{scroll-behavior:auto!important} body,.cube3d{background:transparent!important} .top,.cube3d .wrap,.cube3d .start{visibility:hidden!important}' });
  await mkdir(resolve(root, 'assets/cube'), { recursive: true });
  // Stelle im Drehbuch (startseite/cube.ts): Maße, offen, Kabel stecken, Fernseher läuft.
  for (const [i, u] of [.4, 1.5, 2.85, 3.95].entries()) {
    await seite.evaluate(u => { const e = document.getElementById('box'), b = e.getBoundingClientRect(); scrollTo(0, b.top + scrollY + u / 4 * (b.height - innerHeight)); }, u);
    await seite.waitForFunction(() => document.getElementById('box').dataset.bereit === '3d');
    await seite.waitForTimeout(3000);
    if (i === 3) await seite.waitForFunction(() => { const t = performance.now() / 1000 % 16; return t > 3 && t < 6; }); // Mittagskarte, nicht der Deal
    const png = await seite.screenshot({ omitBackground: true, clip: { x: 654, y: 170, width: 900, height: 720 } });
    const webp = await seite.evaluate(async b64 => {
      const bild = new Image(); bild.src = 'data:image/png;base64,' + b64; await bild.decode();
      const c = document.createElement('canvas'); c.width = bild.width; c.height = bild.height; c.getContext('2d').drawImage(bild, 0, 0);
      return c.toDataURL('image/webp', .86).split(',')[1];
    }, png.toString('base64'));
    await writeFile(resolve(root, `assets/cube/cube-${i + 1}.webp`), Buffer.from(webp, 'base64'));
  }
  console.log('Fertig: assets/cube/cube-1.webp bis cube-4.webp');
} finally { await browser.close(); server.kill(); }
