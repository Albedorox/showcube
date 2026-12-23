// Startseite (index.html): Verkaufsseite für Interessenten.
import { test, expect, nurLinux, erwarteAufLeinwand, leinwandLeeren, uhrAnhalten, uhrVor } from './hilfen';
import { konstruktion } from './gehaeuse-hilfe.mjs';
import { MASSE } from '../startseite/cube-masse';

// Bildvergleiche zeigen das Standbild der Hero-Szene: Das Video läuft unabhängig von der angehaltenen Uhr,
// sein Bild wäre bei jedem Lauf ein anderes. Ob das Video selbst läuft und ruhig steht, prüft ein eigener Test.
const ohneVideo = (page: import('@playwright/test').Page) => page.route(/\.(mp4|webm)$/, r => r.abort());
/** Scrollt im 3D-Abschnitt an eine Stelle: 0 bis 4, jedem Schritt gehört eine Einheit. */
const cubeStelle = (page: import('@playwright/test').Page, u: number) => page.evaluate(u => {
  const b = document.getElementById('box').getBoundingClientRect();
  scrollTo({ top: b.top + scrollY + u / 4 * (b.height - innerHeight), behavior: 'instant' });
}, u);
/** Geht durch alle vier Schritte und prüft, dass genau der passende Text zu sehen ist. */
async function pruefeCubeSchritte(page: import('@playwright/test').Page) {
  await page.goto('./');
  const box = page.locator('#box'), texte = box.locator('.schritte > li');
  await expect(box).toHaveClass(/\ban\b/);
  for (const [i, u] of [.4, 1.5, 2.8, 3.9].entries()) {
    await cubeStelle(page, u);
    await expect(box).toHaveAttribute('data-bereit', '3d', { timeout: 15_000 });
    await expect(box).toHaveAttribute('data-schritt', String(i + 1), { timeout: 15_000 });
    for (let k = 0; k < 4; k++) await expect(texte.nth(k)).toHaveCSS('opacity', k === i ? '1' : '0');
    await expect(texte.nth(i).locator('h3')).toBeInViewport({ ratio: 1 });
    await expect(box.locator('canvas.raum')).toBeInViewport({ ratio: .99 });
  }
}

// Vor dem Bildvergleich: Foto der Hero-Szene geladen und entschlüsselt, sonst fehlt es je nach Rechner noch.
const fotoBereit = (page: import('@playwright/test').Page) => page.locator('.stage img.foto').evaluate((e: HTMLImageElement) => e.decode());

// Handy-Screenshot bei „Steuerung per Handy“: nur ein dünner Rahmen, Bild unverzerrt.
// Früher griff die Hero-Regel für das animierte Handy auch hier (Polster, schwarzer Hintergrund, falsches Seitenverhältnis).
async function pruefeHandyRahmen(page: import('@playwright/test').Page) {
  await page.goto('./');
  const handy = page.locator('.shots .phone');
  await handy.scrollIntoViewIfNeeded();
  await expect.poll(() => handy.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
  const m = await handy.evaluate((e: HTMLImageElement) => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    const rand = parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
    return { rand, breite: r.width, innen: (r.height - 2 * rand) / (r.width - 2 * rand), bild: e.naturalHeight / e.naturalWidth, hintergrund: s.backgroundColor };
  });
  expect(m.rand, 'Rahmen höchstens 5 px').toBeLessThanOrEqual(5);
  expect(m.rand / m.breite, 'Rahmen dünn im Verhältnis zum Handy').toBeLessThan(0.05);
  expect(m.hintergrund, 'kein schwarzer Hintergrund hinter dem Bild').toBe('rgba(0, 0, 0, 0)');
  expect(Math.abs(m.innen - m.bild), 'Bild nicht gestaucht').toBeLessThan(0.02);
  return handy;
}

test.describe('Startseite', () => {
  test('zeigt die Texte, die bleiben sollen (siehe CLAUDE.md)', async ({ page }) => {
    await page.goto('./');
    await expect(page).toHaveTitle(/ShowCube/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Dein Fernseher wird zum');
    await expect(page.getByRole('heading', { name: 'Ein Bildschirm verkauft nur, wenn er aktuell ist' })).toBeVisible();
    // Vergleichskarten: oben „Bisher“, darunter „Mit ShowCube“, beides sichtbar.
    const karten = page.locator('#warum p.old');
    await expect(karten).toHaveCount(3);
    for (const k of await karten.all()) await expect(k.locator('b')).toHaveText('Bisher');
    await expect(page.locator('#warum .new')).toHaveText(['Mit ShowCube', 'Mit ShowCube', 'Mit ShowCube']);
  });

  test('alle Bereiche und Links im Menü sind da', async ({ page }) => {
    await page.goto('./');
    for (const id of ['warum', 'so-gehts', 'branchen', 'funktionen', 'preise', 'fragen', 'kontakt']) await expect(page.locator('#' + id)).toBeAttached();
    expect(await page.locator('#funktionen h3').count()).toBeGreaterThanOrEqual(10);
  });

  test('häufige Fragen: sichtbare Fragen und Google-Daten (JSON-LD) stimmen überein', async ({ page }) => {
    await page.goto('./');
    const sichtbar = (await page.locator('#fragen summary').allInnerTexts()).map(s => s.trim());
    const json = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent());
    const faq = (Array.isArray(json) ? json : json['@graph'] || [json]).find((x: any) => x['@type'] === 'FAQPage');
    expect(faq, 'FAQPage im JSON-LD').toBeTruthy();
    expect(faq.mainEntity.map((q: any) => q.name)).toEqual(sichtbar);
  });

  test('jeder Link auf eine Datei im Repo führt zu einer Seite, die es gibt', async ({ page, request }) => {
    await page.goto('./');
    const ziele = await page.locator('a[href], link[href], img[src], script[src]').evaluateAll(els =>
      els.map(e => e.getAttribute('href') || e.getAttribute('src')).filter(u => u && !/^(#|mailto:|https?:)/.test(u)));
    expect(ziele.length).toBeGreaterThan(5);
    for (const ziel of [...new Set(ziele)]) {
      const antwort = await request.get(ziel.split('#')[0]);
      expect(antwort.status(), ziel).toBe(200);
    }
  });

  test('der Fernseher zeigt echte Folien, das Handy ändert den Preis', async ({ page }) => {
    await page.goto('./');
    const tv = page.locator('.stage canvas.live');
    await expect(tv).toBeVisible();
    await erwarteAufLeinwand(page, 'Mittagstisch');
    await erwarteAufLeinwand(page, '8,90 €');
    const handy = page.locator('.stage .phone');
    await expect(handy).toHaveAttribute('data-st', /idle|tap|type/, { timeout: 10_000 });
    await expect(handy).toHaveAttribute('data-st', 'live', { timeout: 10_000 });
    await expect(handy.locator('li.hit b')).toHaveText('7,90 €');
    await leinwandLeeren(page);
    await erwarteAufLeinwand(page, '7,90 €');
    await expect(handy).toHaveAttribute('data-st', 'off', { timeout: 10_000 });
  });

  test('mit „Bewegung reduzieren“ wechseln die Folien trotzdem', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await erwarteAufLeinwand(page, 'Mittagstisch');
    await erwarteAufLeinwand(page, 'MITTAGSDEAL', 20_000);
  });

  test('Handy bei „Steuerung per Handy“ hat einen dünnen Rahmen', async ({ page }) => {
    await pruefeHandyRahmen(page);
  });

  test('der Bildschirm liegt genau auf dem Fernseher im Foto, im Video bewegt sich nur der Dampf', async ({ page }) => {
    await page.goto('./');
    const szene = page.locator('.stage .szene'), scr = page.locator('.stage .scr');
    await expect.poll(() => page.locator('.stage img.foto').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    const [s, b] = [await szene.boundingBox(), await scr.boundingBox()];
    // Lage aus dem Foto (scripts/szenen-bilder.py): links 11,9 %, oben 6 %, 77 % breit, 57 % hoch.
    expect(Math.abs((b.x - s.x) / s.width - .119)).toBeLessThan(.01);
    expect(Math.abs((b.y - s.y) / s.height - .06)).toBeLessThan(.01);
    expect(Math.abs(b.width / s.width - .7745)).toBeLessThan(.01);
    expect(Math.abs(b.height / s.height - .5702)).toBeLessThan(.01);
    // Nichts zoomt oder verschiebt sich: Foto, Video und Bildschirm liegen fest übereinander.
    expect(await page.locator('.stage .zoom').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
    const film = page.locator('.stage video.film');
    expect(await film.evaluate((v: HTMLVideoElement) => v.muted && v.loop && v.playsInline)).toBe(true);
    await expect(film).toHaveClass(/laeuft/, { timeout: 15_000 });
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(4);
    // Mitten im Dampf: Wand, Fernseher und Regal im Video sind Bild für Bild das Foto (scripts/szenen-video.py).
    // Wackelt das Video, weicht der obere Teil vom Foto ab und der aufgelegte Bildschirm fiele auf.
    const abweichung = await page.evaluate(() => {
      const v = document.querySelector('.stage video.film') as HTMLVideoElement, f = document.querySelector('.stage img.foto') as HTMLImageElement;
      const w = 320, h = 240, lies = (q: CanvasImageSource) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(q, 0, 0, w, h); return x.getImageData(0, 0, w, Math.round(h * .75)).data;
      };
      const a = lies(v), o = lies(f);
      let summe = 0; for (let i = 0; i < a.length; i += 4) summe += Math.abs(a[i] - o[i]) + Math.abs(a[i + 1] - o[i + 1]) + Math.abs(a[i + 2] - o[i + 2]);
      return summe / (a.length / 4 * 3);
    });
    expect(abweichung).toBeLessThan(4);
  });

  test('mit „Bewegung reduzieren“ steht die Szene still, Inhalte sind sofort sichtbar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await page.waitForTimeout(1500);
    expect(await page.locator('.stage video.film').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await expect(page.locator('.stage video.film')).not.toHaveClass(/laeuft/);
    expect(await page.locator('.stage .licht').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
    // Weiter unten, ohne zu scrollen: nichts ist durchsichtig, nur weil es noch nicht ins Bild gescrollt wurde.
    const deckkraft = await page.locator('.feats .feat').last().evaluate(e => getComputedStyle(e).opacity);
    expect(deckkraft).toBe('1');
  });

  test('Abschnitte blenden beim Scrollen ein', async ({ page }) => {
    await page.goto('./');
    const feat = page.locator('.feats .feat').first();
    await expect(feat).toHaveClass(/zeig/);
    await expect(feat).not.toHaveClass(/\bda\b/);
    await feat.scrollIntoViewIfNeeded();
    await expect(feat).toHaveClass(/\bda\b/);
    await expect.poll(() => feat.evaluate(e => getComputedStyle(e).opacity)).toBe('1');
  });

  test('Branchen zeigen Fotos mit echten Folien auf dem Bildschirm', async ({ page }) => {
    await page.goto('./');
    const szenen = page.locator('#branchen .szene[data-szene]');
    await expect(szenen).toHaveCount(4);
    const texte: Record<string, string> = { imbiss: 'ANATOLIA GRILL', laden: 'Winter-Sale', makler: 'NEU IM ANGEBOT', praxis: 'WILLKOMMEN' };
    for (const sz of await szenen.all()) {
      await sz.scrollIntoViewIfNeeded();
      await expect.poll(() => sz.locator('img.foto').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
      await expect(sz.locator('.scr canvas.live')).toBeVisible();
      await expect(sz).toHaveClass(/\ban\b/);
      await erwarteAufLeinwand(page, texte[await sz.getAttribute('data-szene')]);
      // Der Bildschirm liegt innerhalb des Fotos.
      const [a, b] = [await sz.boundingBox(), await sz.locator('.scr').boundingBox()];
      expect(b.x).toBeGreaterThan(a.x); expect(b.x + b.width).toBeLessThan(a.x + a.width);
      expect(b.y).toBeGreaterThan(a.y); expect(b.y + b.height).toBeLessThan(a.y + a.height);
    }
  });

  test('Panel-Screenshot steckt in einem Laptop-Rahmen', async ({ page }) => {
    await page.goto('./');
    const laptop = page.locator('.shots .laptop');
    await expect(laptop.locator('.deckel img.wide')).toBeAttached();
    await expect(laptop.locator('.fuss')).toBeAttached();
  });

  test('3D-Würfel: Drehbuch läuft beim Scrollen mit, auf dem Fernseher läuft eine echte Folie', async ({ page }) => {
    test.slow();
    await pruefeCubeSchritte(page);
    await leinwandLeeren(page);
    await erwarteAufLeinwand(page, /Mittagstisch|MITTAGSDEAL/, 15_000);
  });

  test('3D-Würfel: das große Skript lädt erst beim Scrollen', async ({ page }) => {
    const geladen: string[] = [];
    page.on('request', r => { if (r.url().includes('startseite-cube.js')) geladen.push(r.url()); });
    await page.goto('./');
    await page.waitForTimeout(500);
    expect(geladen).toEqual([]);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => geladen.length).toBe(1);
  });

  test('3D-Würfel lässt sich mit der Maus drehen', async ({ page }) => {
    test.slow();
    await page.goto('./');
    await cubeStelle(page, .4);
    const box = page.locator('#box');
    await expect(box).toHaveAttribute('data-schritt', '1', { timeout: 15_000 });
    await page.waitForTimeout(1500);
    const vorher = await page.screenshot();
    await page.mouse.move(850, 420); await page.mouse.down(); await page.mouse.move(1050, 420, { steps: 4 });
    await expect(box).toHaveClass(/zieht/);
    await page.waitForTimeout(500);
    expect(vorher.equals(await page.screenshot()), 'der Würfel steht anders').toBe(false);
    await page.mouse.up();
    await expect(box).not.toHaveClass(/zieht/);
  });

  // Einfache Fassung: vier Bilder mit Text untereinander, alles sofort lesbar.
  async function pruefeCubeBilder(page: import('@playwright/test').Page) {
    const box = page.locator('#box');
    await expect(box).not.toHaveClass(/\ban\b/);
    await expect(box.locator('canvas.raum')).toBeHidden();
    const bilder = box.locator('.schritte img');
    await expect(bilder).toHaveCount(4);
    for (const b of await bilder.all()) {
      await b.scrollIntoViewIfNeeded();
      await expect.poll(() => b.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    }
    for (const t of await box.locator('.schritte > li').all()) await expect(t).toHaveCSS('opacity', '1');
  }
  test('3D-Würfel: mit „Bewegung reduzieren“ stehen dort vier Bilder, kein 3D', async ({ page }) => {
    const geladen: string[] = [];
    page.on('request', r => { if (r.url().includes('startseite-cube.js')) geladen.push(r.url()); });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await pruefeCubeBilder(page);
    expect(geladen).toEqual([]);
  });
  test('3D-Würfel: wenn der Browser kein WebGL startet, kommen die vier Bilder', async ({ page }) => {
    await page.addInitScript(() => {
      const alt = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (art: string, ...rest: any[]) { return /webgl/.test(art) ? null : (alt as any).call(this, art, ...rest); } as any;
    });
    await page.goto('./');
    await cubeStelle(page, .2);
    await expect(page.locator('#box')).toHaveAttribute('data-bereit', 'bilder');
    await pruefeCubeBilder(page);
  });

  test('3D-Würfel hat die Maße der Gehäuse-Konstruktion', () => {
    const commands = konstruktion();
    const wert = (n: string) => parseFloat(commands.find((c: any) => c.params.name === n).params.expression);
    const teil = (n: string) => commands.map((c: any) => c.params.feature).find((f: any) => f?.name === n);
    const quader = (n: string) => { const f = teil(n); return { mitte: f.corner.map(Number), b: +f.length, t: +f.width, h: +f.height }; };
    expect([MASSE.S, MASSE.D, MASSE.wand]).toEqual([wert('S'), wert('D'), wert('wall')]);
    expect(MASSE.kante).toBe(+teil('Kante Front').radius);
    const usb = quader('Ausschnitt USB+LAN'), sd = quader('Ausschnitt SD'), oben = quader('Luefter oben'), hinten = quader('Luefter hinten');
    expect(MASSE.usbLan).toEqual({ y: usb.mitte[1], z: usb.mitte[2], t: usb.t, h: usb.h });
    expect(MASSE.sd).toEqual({ y: sd.mitte[1], z: sd.mitte[2], t: sd.t, h: sd.h });
    const muster = (n: string) => { const p = teil(n).pattern; return { anzahl: +p.count1, abstand: +p.spacing1 }; };
    expect(MASSE.luefterOben).toEqual({ x: oben.mitte[0], y: oben.mitte[1], b: oben.b, t: oben.t, ...muster('Luefter oben Muster') });
    expect(MASSE.luefterHinten).toEqual({ x: hinten.mitte[0], z: hinten.mitte[2], b: hinten.b, h: hinten.h, ...muster('Luefter hinten Muster') });
    const wand = quader('Rueckwand Platte'), pi = quader('Pi5 Platine');
    expect(MASSE.rueckwand).toEqual({ b: wand.b, h: wand.h, unten: wand.mitte[2] - wand.h / 2, dicke: wand.t });
    expect(MASSE.platine).toEqual({ b: pi.b, h: pi.h, dicke: pi.t, y: pi.mitte[1], z: pi.mitte[2] });
  });

  test('Bildvergleich Box ohne 3D (Desktop)', async ({ page }) => {
    nurLinux();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await pruefeCubeBilder(page);
    await page.addStyleTag({ content: '.top { position: static; }' }); // sonst liegt die mitlaufende Kopfzeile im Bild
    await expect(page.locator('#box')).toHaveScreenshot('box-ohne-3d.png');
  });

  test('Bildvergleich Steuerung per Handy (Desktop)', async ({ page }) => {
    nurLinux();
    await pruefeHandyRahmen(page);
    await expect(page.locator('#h-panel').locator('xpath=ancestor::section[1]')).toHaveScreenshot('steuerung-per-handy.png');
  });

  test('Bildvergleich oben (Desktop)', async ({ page }) => {
    nurLinux();
    await uhrAnhalten(page);
    await ohneVideo(page);
    await page.goto('./');
    await fotoBereit(page);
    await uhrVor(page, 3000);
    await expect(page).toHaveScreenshot('startseite-oben.png');
  });
});

test.describe('Startseite auf dem Handy', () => {
  test('passt in die Breite und zeigt den Fernseher @handy', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const breite = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breite[0], 'keine waagerechte Scrollleiste').toBeLessThanOrEqual(breite[1]);
    await erwarteAufLeinwand(page, 'Mittagstisch');
  });

  test('3D-Würfel: Drehbuch läuft beim Scrollen mit @handy', async ({ page }) => {
    test.slow();
    await pruefeCubeSchritte(page);
  });

  test('Handy bei „Steuerung per Handy“ hat einen dünnen Rahmen @handy', async ({ page }) => {
    await pruefeHandyRahmen(page);
  });

  test('Bildvergleich Steuerung per Handy @handy', async ({ page }) => {
    nurLinux();
    await pruefeHandyRahmen(page);
    await expect(page.locator('.shots')).toHaveScreenshot('steuerung-per-handy-handy.png');
  });

  test('Bildvergleich oben @handy', async ({ page }) => {
    nurLinux();
    await uhrAnhalten(page);
    await ohneVideo(page);
    await page.goto('./');
    await fotoBereit(page);
    await uhrVor(page, 3000);
    await expect(page).toHaveScreenshot('startseite-oben-handy.png');
  });
});
