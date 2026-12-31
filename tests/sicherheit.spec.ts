// Sicherheitsregel (Content-Security-Policy, scripts/csp.mjs) in allen Apps und auf den Seiten der Website.
// Jede Seite darf nur ihre eigenen Skripte ausführen, deren Prüfsummen beim Build in die Regel kommen.
// Ein Skript, das jemand über eine Lücke einschleust, läuft nicht. Dass die Seiten mit der Regel funktionieren,
// prüfen alle anderen Tests mit: tests/hilfen.ts lässt jeden Test scheitern, wenn die Regel etwas blockiert.
import { test, expect } from './hilfen';

const SEITEN = ['release/panel.html', 'release/player.html', 'release/designer.html', 'release/bericht.html', 'release/konfigurator.html',
  'index.html', 'preise.html', 'kontakt.html', 'impressum.html'];

test.describe('Sicherheitsregel gegen eingeschleuste Skripte', () => {
  for (const pfad of SEITEN) {
    test(`${pfad}: eingeschleustes Skript und Ereignis-Attribut laufen nicht`, async ({ page, fehler }) => {
      await page.goto(pfad);
      await expect.poll(() => page.evaluate(() => document.readyState)).toBe('complete');
      // So sähe eine Lücke aus: Text landet als HTML auf der Seite.
      await page.evaluate(() => {
        const s = document.createElement('script'); s.textContent = 'window.__boese = 1'; document.body.append(s);
        const d = document.createElement('div'); d.innerHTML = '<img src="nicht-da.png" onerror="window.__boese = 2">'; document.body.append(d);
      });
      await expect.poll(() => fehler.filter(f => f.includes('Sicherheitsregel blockiert')).length, { message: 'die Regel hat beides blockiert' }).toBeGreaterThanOrEqual(2);
      expect(await page.evaluate(() => (window as any).__boese)).toBeUndefined();
      // Genau diese zwei Blockaden waren gewollt. Alles andere würde den Test über tests/hilfen.ts scheitern lassen.
      fehler.splice(0, fehler.length, ...fehler.filter(f => !f.includes('Sicherheitsregel blockiert')));
    });
  }

  test('Skripte von fremden Seiten lädt keine App', async ({ page, fehler }) => {
    await page.goto('release/panel.html?demo');
    await page.evaluate(() => { const s = document.createElement('script'); s.src = 'https://fremd.example/boese.js'; document.head.append(s); });
    await expect.poll(() => fehler.some(f => f.includes('Sicherheitsregel blockiert script-src') && f.includes('fremd.example'))).toBe(true);
    fehler.splice(0, fehler.length, ...fehler.filter(f => !f.includes('Sicherheitsregel blockiert')));
  });
});
