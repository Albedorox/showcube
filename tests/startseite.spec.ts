// Startseite (index.html): Verkaufsseite für Interessenten.
import { test, expect, nurLinux, erwarteAufLeinwand, leinwandLeeren, uhrAnhalten, uhrVor } from './hilfen';

// Bildvergleiche zeigen das Standbild der Hero-Szene: Das Video läuft unabhängig von der angehaltenen Uhr,
// sein Bild wäre bei jedem Lauf ein anderes. Ob das Video selbst läuft, prüft ein eigener Test.
const ohneVideo = (page: import('@playwright/test').Page) => page.route(/\.(mp4|webm)$/, r => r.abort());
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

  test('der Bildschirm liegt genau auf dem Fernseher im Foto, das Video der Szene läuft', async ({ page }) => {
    await page.goto('./');
    const szene = page.locator('.stage .szene'), scr = page.locator('.stage .scr');
    await expect.poll(() => page.locator('.stage img.foto').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    const [s, b] = [await szene.boundingBox(), await scr.boundingBox()];
    // Lage aus dem Foto (scripts/szenen-bilder.py): links 11,9 %, oben 6 %, 77 % breit, 57 % hoch.
    expect(Math.abs((b.x - s.x) / s.width - .119)).toBeLessThan(.01);
    expect(Math.abs((b.y - s.y) / s.height - .06)).toBeLessThan(.01);
    expect(Math.abs(b.width / s.width - .7745)).toBeLessThan(.01);
    expect(Math.abs(b.height / s.height - .5702)).toBeLessThan(.01);
    const film = page.locator('.stage video.film');
    expect(await film.evaluate((v: HTMLVideoElement) => v.muted && v.loop && v.playsInline)).toBe(true);
    await expect(film).toHaveClass(/laeuft/, { timeout: 15_000 });
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(.5);
  });

  test('mit „Bewegung reduzieren“ bleibt das Foto stehen, Inhalte sind sofort sichtbar', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await page.waitForTimeout(1500);
    expect(await page.locator('.stage video.film').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await expect(page.locator('.stage video.film')).not.toHaveClass(/laeuft/);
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

  test('Bildvergleich Steuerung per Handy (Desktop)', async ({ page }) => {
    nurLinux();
    await pruefeHandyRahmen(page);
    await expect(page.locator('#h-panel').locator('xpath=ancestor::section[1]')).toHaveScreenshot('steuerung-per-handy.png');
  });

  test('Bildvergleich oben (Desktop)', async ({ page }) => {
    nurLinux();
    await ohneVideo(page);
    await uhrAnhalten(page);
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
    await ohneVideo(page);
    await uhrAnhalten(page);
    await page.goto('./');
    await fotoBereit(page);
    await uhrVor(page, 3000);
    await expect(page).toHaveScreenshot('startseite-oben-handy.png');
  });
});
