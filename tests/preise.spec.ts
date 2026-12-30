// Preisseite (preise.html): Kostenrechner, Kostenblöcke und Anbietervergleich.
import { test, expect } from './hilfen';
import type { Page } from '@playwright/test';

const summe = (page: Page) => page.locator('#e-summe');
const waehle = (page: Page, text: string) => page.locator('.wahl label', { hasText: text }).click();
/** Zeilen des Vergleichs von oben nach unten: [Kürzel, Summe]. */
const vergleich = (page: Page) => page.locator('.vergleich tbody tr').evaluateAll(z =>
  z.filter(tr => !(tr as HTMLElement).hidden).map(tr => [(tr as HTMLElement).dataset.a, tr.querySelector('.geld b')!.textContent!.replace(/\s/g, ' ')]));

test.describe('Preisseite', () => {
  test('von der Startseite kommt man zum Rechner', async ({ page }) => {
    await page.goto('./');
    await page.locator('#preise').getByRole('link', { name: 'Kosten selbst ausrechnen und Anbieter vergleichen' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Was kostet ein Bildschirm im Laden wirklich?');
    await expect(page.getByRole('form', { name: 'Kostenrechner' })).toBeVisible();
  });

  test('ShowCube-Preise stimmen mit der Startseite überein', async ({ page }) => {
    await page.goto('./');
    const preise = (await page.locator('#preise').innerText()).replace(/\s+/g, ' ');
    for (const p of ['ab 199 €', '12 € pro Bildschirm und Monat', '120 € im Jahr', 'Box einmalig 99 €', 'bei 24 Monaten Laufzeit kostenlos']) expect(preise).toContain(p);
    await page.goto('preise.html');
    expect(await page.locator('script:not([src]):not([type])').textContent()).toContain('{ light: 199, monat: 12, jahr: 120, box: 99 }');
  });

  test('Rechner: Anzahl, Zahlweise, Light, Fernseher, Strom und Zeitraum', async ({ page }) => {
    await page.goto('preise.html');
    await expect(summe(page)).toHaveText('1.296 €');
    await expect(page.locator('#e-brutto')).toContainText('1.542,24 €');

    // Jährlich: Box 99 €, 120 € im Jahr. 3 × 99 + 3 × 120 × 3 = 1.377.
    await waehle(page, 'Jährlich');
    await expect(summe(page)).toHaveText('1.377 €');
    await expect(page.locator('#e-einmalig')).toHaveText('297 €');
    await expect(page.locator('#e-monat')).toHaveText('30 €');
    // Monatlich: 297 + 3 × 12 × 36 = 1.593.
    await waehle(page, 'Monatlich');
    await expect(summe(page)).toHaveText('1.593 €');

    await page.getByRole('button', { name: 'Ein Bildschirm weniger', exact: true }).click();
    await expect(page.getByLabel('Wie viele Bildschirme?')).toHaveValue('2');
    await expect(summe(page)).toHaveText('1.062 €');
    await waehle(page, '5 Jahre');
    await expect(summe(page)).toHaveText('1.638 €');

    // Light: einmalig, ohne Zahlweise und ohne Monatskosten.
    await waehle(page, 'Per USB-Stick');
    await expect(page.getByText('Wie willst du zahlen?')).toBeHidden();
    await expect(summe(page)).toHaveText('ab 398 €');
    await expect(page.locator('#e-monat')).toHaveText('0 €');

    // Fernseher dazu: Preisfeld erscheint und zählt mit.
    await waehle(page, 'Nein, noch nicht');
    await page.getByLabel('Preis pro Fernseher').fill('500');
    await expect(summe(page)).toHaveText('ab 1.398 €');

    // Strom: 2 × 0,1 kW × 10 h × 26 Tage × 0,30 € = 15,60 € im Monat, in 60 Monaten 936 €.
    await page.getByLabel('Strom mitrechnen').check();
    await expect(page.locator('#e-monat')).toHaveText('15,60 €');
    await expect(summe(page)).toHaveText('ab 2.334 €');
  });

  test('Gemischt: ein Teil Cloud, der Rest Light, im Rechner und im Vergleich', async ({ page }) => {
    await page.goto('preise.html');
    await expect(page.getByLabel('Davon per Handy')).toBeHidden();
    await waehle(page, 'Gemischt');
    // 1 × Cloud 432 € + 2 × Light 398 €.
    await expect(summe(page)).toHaveText('ab 830 €');
    await expect(page.locator('#e-posten li')).toHaveCount(3);
    await page.getByLabel('Davon per Handy').fill('2');
    await expect(summe(page)).toHaveText('ab 1.063 €');
    await expect(page.locator('#v-mix')).toHaveText('2 × Cloud, 1 × Light');
    expect(await vergleich(page)).toContainEqual(['mix', '1.063 €']);
    // Mehr Cloud als Bildschirme geht nicht: mindestens einer bleibt Light.
    await page.getByLabel('Davon per Handy').fill('9');
    await expect(page.locator('#v-mix')).toHaveText('2 × Cloud, 1 × Light');
    // Bei einem Bildschirm gibt es nichts zu mischen.
    await page.getByLabel('Wie viele Bildschirme?').fill('1');
    await expect(page.getByLabel('Davon per Handy')).toBeHidden();
    await expect(page.locator('.vergleich [data-a="mix"]')).toBeHidden();
    await expect(summe(page)).toHaveText('432 €');
  });

  test('„Wann ShowCube günstiger ist“ nennt dieselben Summen wie der Vergleich', async ({ page }) => {
    await page.goto('preise.html');
    const text = (await page.locator('#vergleich .pruef').innerText()).replace(/\s+/g, ' ');
    const pruefe = async (n: number, jahre: string, werte: Record<string, string>) => {
      await waehle(page, jahre);
      await page.getByLabel('Bildschirme', { exact: true }).fill(String(n));
      const liste = Object.fromEntries(await vergleich(page));
      for (const [a, w] of Object.entries(werte)) { expect(liste[a], a).toBe(w); expect(text).toContain(w); }
    };
    await pruefe(3, '5 Jahre', { light: '597 €', oohlemon: '735 €' });
    expect((await vergleich(page))[0][0], 'Light ist nach fünf Jahren am günstigsten').toBe('light');
    await pruefe(5, '3 Jahre', { mix: '1.228 €', yodeck: '1.440 €', optisigns: '1.350 €', oohlemon: '1.006,60 €' });
    await pruefe(3, '3 Jahre', { cloud: '1.296 €', signaz: '1.797 €', viewneo: '2.370 €' });
    // Wo andere günstiger sind, steht es dabei: Im dritten Fall liegen genau diese drei vor ShowCube Cloud.
    const reihe = (await vergleich(page)).map(z => z[0]);
    expect(reihe.slice(0, reihe.indexOf('cloud')).filter(a => !['light', 'mix'].includes(a!))).toEqual(['oohlemon', 'optisigns', 'yodeck']);
  });

  test('Rechner bleibt bei unsinnigen Eingaben heil', async ({ page }) => {
    await page.goto('preise.html');
    const feld = page.getByLabel('Wie viele Bildschirme?');
    await feld.fill('');
    await expect(summe(page)).toHaveText('1.296 €');
    await feld.fill('999');
    await expect(summe(page)).toHaveText('21.600 €'); // höchstens 50
    await feld.blur();
    await expect(feld).toHaveValue('50');
    await feld.fill('-4');
    await feld.blur();
    await expect(feld).toHaveValue('1');
    await expect(page.locator('#e-titel')).toHaveText('1 Bildschirm, 3 Jahre, insgesamt');
  });

  test('Vergleich rechnet mit derselben Anzahl und sortiert nach Summe', async ({ page }) => {
    await page.goto('preise.html');
    expect(await vergleich(page)).toEqual([['oohlemon', '547,80 €'], ['light', '597 €'], ['optisigns', '810 €'], ['mix', '830 €'], ['yodeck', '864 €'],
      ['cloud', '1.296 €'], ['signaz', '1.797 €'], ['viewneo', '2.370 €']]);
    // Zehn Bildschirme: Mengenpreis bei Signaz (9 €), Rechner oben zieht mit.
    await page.getByLabel('Bildschirme', { exact: true }).fill('10');
    await expect(page.locator('#v-anzahl')).toHaveText('10 Bildschirme');
    await expect(summe(page)).toHaveText('4.320 €');
    expect(await vergleich(page)).toEqual([['light', '1.990 €'], ['oohlemon', '2.153,60 €'], ['mix', '2.223 €'], ['optisigns', '2.700 €'], ['yodeck', '2.880 €'],
      ['cloud', '4.320 €'], ['signaz', '5.630 €'], ['viewneo', '7.900 €']]);
    // Ein Bildschirm: kostenlose Tarife zählen, wenn es sie ohne Anbieter-Logo gibt.
    await page.getByLabel('Bildschirme', { exact: true }).fill('1');
    expect(await vergleich(page)).toEqual([['yodeck', '85 €'], ['oohlemon', '89 €'], ['light', '199 €'], ['viewneo', '250 €'], ['optisigns', '270 €'],
      ['cloud', '432 €'], ['signaz', '599 €']]);
  });

  test('Vergleich nennt Stand und verlinkt die Preisseite jedes Anbieters', async ({ page }) => {
    await page.goto('preise.html');
    await expect(page.locator('#vergleich')).toContainText('Stand: 30. Dezember 2026');
    for (const zeile of await page.locator('.vergleich tbody tr:not(.wir)').all()) {
      await expect(zeile.locator('th a')).toHaveAttribute('href', /^https:\/\//);
    }
  });

  test('ohne JavaScript stehen dieselben Zahlen da', async ({ browser, baseURL, page }) => {
    await page.goto('preise.html');
    const lies = async (p: Page) => (await p.locator('.ergebnis').innerText() + await p.locator('.vergleich').innerText()).replace(/\s+/g, ' ');
    const mit = await lies(page);
    const ohne = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: 1280, height: 800 } });
    const p = await ohne.newPage();
    await p.goto('preise.html');
    expect(await lies(p)).toBe(mit);
    await ohne.close();
  });

  test('häufige Fragen: sichtbarer Text und Google-Daten (JSON-LD) stimmen überein', async ({ page }) => {
    await page.goto('preise.html');
    const sichtbar = await page.locator('#fragen details').evaluateAll(ds => ds.map(d => [d.querySelector('summary')!.textContent, d.querySelector('p')!.textContent]));
    const json = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(json.mainEntity.map((q: any) => [q.name, q.acceptedAnswer.text])).toEqual(sichtbar);
  });

  test('jeder Link auf eine eigene Seite und jeder Sprung führt zum Ziel', async ({ page, request }) => {
    await page.goto('preise.html');
    const ziele = [...new Set(await page.locator('a[href]').evaluateAll(els => els.map(e => e.getAttribute('href')!).filter(u => !/^(mailto:|https?:)/.test(u))))];
    for (const ziel of ziele) {
      if (ziel.startsWith('#')) await expect(page.locator(ziel), ziel).toBeAttached();
      else expect((await request.get(ziel)).status(), ziel).toBe(200);
    }
  });

  test('passt aufs Handy, Rechner lässt sich bedienen @handy', async ({ page }) => {
    await page.goto('preise.html');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.getByRole('button', { name: 'Ein Bildschirm mehr', exact: true }).tap();
    await expect(summe(page)).toHaveText('1.728 €');
    // Die Tabelle steht als Karten untereinander, die Summe ist ohne Wischen zu sehen.
    const geld = await page.locator('.vergleich .wir .geld').first().boundingBox();
    expect(geld!.x + geld!.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  });
});
