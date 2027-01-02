// Vorlagen-Designer (release/designer.html): Marke und eigene animierte Vorlagen.
import { test, expect, nurLinux, erwarteAufLeinwand, slideshowOeffnen, uhrAnhalten, uhrVor, JETZT } from './hilfen';
import type { Locator, Page } from '@playwright/test';
import tafelAntwort from './dateien/ki-antwort-tafel.json' with { type: 'json' };
import { SCHRIFT_HILFE, SCHEMA, auftrag, korrekturAuftrag, korrigieren, umrechnen, wunschVon } from '../supabase/functions/vorlage-aus-bild/anleitung';
import { angleichen, kontrast, kraeftiger, lesbar, lesbarBis, verrutscht } from '../designer/aufteilung';
import { flecken, flicken } from '../designer/bild-ebenen';
import { eingabe, kosten, maxAntwort } from '../supabase/functions/vorlage-aus-bild/kosten';

const vorlagen = async (page: Page) => {
  await page.goto('release/designer.html');
  await page.getByRole('tab', { name: 'Vorlagen' }).click();
  await expect(page.getByText('Zeitleiste und Ebenen')).toBeVisible();
};
const balken = (page: Page) => page.locator('.zr b[role="slider"]');
// Ein Punkt auf der Bühne, in Prozent der Folie (wie Lage und Größe im Designer).
const aufFolie = async (page: Page, x: number, y: number) => { const r = await page.locator('.rahmen').boundingBox(); return { x: r.x + r.width * x / 100, y: r.y + r.height * y / 100 }; };
const klickAufFolie = async (page: Page, x: number, y: number, taste?: 'Shift' | 'Control') => {
  const p = await aufFolie(page, x, y);
  if (taste) await page.keyboard.down(taste);
  await page.mouse.click(p.x, p.y);
  if (taste) await page.keyboard.up(taste);
};
// Farbe eines Bildpunkts der Bühne (Prozent der Folie).
const bildpunkt = (page: Page, x: number, y: number) => page.locator('.rahmen canvas').evaluate((c: HTMLCanvasElement, [x, y]) => Array.from(c.getContext('2d').getImageData(Math.round(c.width * x / 100), Math.round(c.height * y / 100), 1, 1).data.slice(0, 3)), [x, y]);
const nahAn = (rgb: number[], hex: string) => { const z = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return rgb.every((v, i) => Math.abs(v - z[i]) < 12); };
const mitteVon = async (l: Locator) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const drehGriff = (page: Page) => page.locator('.sel [data-h="dreh"]');
// Den Drehgriff ziehen, bis er von der Mitte m aus in Richtung „grad“ zeigt (0 = oben, 90 = rechts).
const drehenNach = async (page: Page, m: { x: number; y: number }, grad: number) => {
  const g = await mitteVon(drehGriff(page)), r = 150, b = grad * Math.PI / 180;
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  await page.mouse.move(m.x + r * Math.sin(b), m.y - r * Math.cos(b), { steps: 8 }); await page.mouse.up();
};
// Gespeicherter Stand der ersten Vorlage von Café Morgenrot („Angebot groß“).
const ersteVorlage = (page: Page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('showcube-designer-v1') || 'null'); return s && s.kunden[s.aktiv].vorlagen[0]; });

test.describe('Vorlagen-Designer', () => {
  test('Marke: Name und Farben wirken sofort auf alle Vorlagen', async ({ page }) => {
    await page.goto('release/designer.html');
    await erwarteAufLeinwand(page, 'CAFÉ MORGENROT');
    await page.getByLabel('Name auf den Folien').fill('Bäckerei Sonne');
    await erwarteAufLeinwand(page, 'BÄCKEREI SONNE');
    const haupt = page.getByLabel('Hauptfarbe als Hex');
    const vorher = await haupt.inputValue();
    await page.getByRole('button', { name: /^Farbset / }).nth(1).click();
    await expect(page.getByLabel('Hauptfarbe als Hex')).not.toHaveValue(vorher);
    // Eigene Farbe als Hex eintragen
    await page.getByLabel('Hauptfarbe als Hex').fill('#123456');
    await page.getByLabel('Hauptfarbe als Hex').press('Enter');
    await expect(page.getByLabel('Hauptfarbe als Hex')).toHaveValue('#123456');
  });

  test('Zeitleiste: Balken ziehen verschiebt den Start der Animation', async ({ page }) => {
    await vorlagen(page);
    const b = balken(page).first();
    const vorher = await b.getAttribute('aria-valuetext');
    const box = await b.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(balken(page).first()).not.toHaveAttribute('aria-valuetext', vorher);
    const [start] = (await balken(page).first().getAttribute('aria-valuetext')).match(/[\d,]+/);
    expect(parseFloat(start.replace(',', '.'))).toBeGreaterThan(parseFloat(vorher.match(/[\d,]+/)[0].replace(',', '.')));
  });

  test('Zeitleiste: mit der Tastatur um 0,1 s verschieben', async ({ page }) => {
    await vorlagen(page);
    await balken(page).first().focus();
    const vorher = Number(await balken(page).first().getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowRight');
    await expect(balken(page).first()).toHaveAttribute('aria-valuenow', String(Math.round((vorher + 0.1) * 10) / 10));
  });

  test('Ebenen: am Griff ziehen ändert die Reihenfolge', async ({ page }) => {
    await vorlagen(page);
    const zeilen = page.locator('.zr[data-ebene]');
    const reihenfolge = () => zeilen.evaluateAll(z => z.map(x => x.getAttribute('data-ebene')));
    const vorher = await reihenfolge();
    const griff = await zeilen.nth(0).locator('.griff').boundingBox();
    const ziel = await zeilen.nth(2).boundingBox();
    await page.mouse.move(griff.x + griff.width / 2, griff.y + griff.height / 2);
    await page.mouse.down();
    await page.mouse.move(griff.x + griff.width / 2, ziel.y + ziel.height / 2 + 4, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText('Ebene 1 liegt jetzt auf Position 3.')).toBeVisible();
    const nachher = await reihenfolge();
    expect(nachher[2]).toBe(vorher[0]);
    expect(nachher.slice().sort()).toEqual(vorher.slice().sort());
  });

  test('Text hinterlegen: Farbfläche in der Hauptfarbe hinter jeder Zeile', async ({ page }) => {
    await vorlagen(page);
    // „Hausgemachter Apfelkuchen“ liegt bei X 6 %, Y 27 %. Links oben im Feld ist vorher der dunkle Hintergrund.
    await klickAufFolie(page, 20, 40);
    await expect(page.locator('.eig h3', { hasText: 'Text' })).toBeVisible();
    await expect.poll(async () => nahAn(await bildpunkt(page, 6.4, 28), '#2a1a12'), { message: 'vorher dunkler Hintergrund' }).toBe(true);
    // Nur die Farben der Marke, keine freie Farbe.
    const hinterlegt = page.locator('.farbwahl', { hasText: 'Hinterlegt' });
    await expect(hinterlegt.getByRole('button')).toHaveCount(5);
    await expect(hinterlegt.getByText('Eigene Farbe')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hinterlegt: Hauptfarbe' }).click();
    await expect(page.getByRole('button', { name: 'Hinterlegt: Hauptfarbe' })).toHaveAttribute('aria-pressed', 'true');
    await expect(hinterlegt).toContainText('Hinterlegt: Hauptfarbe');
    await expect.poll(async () => nahAn(await bildpunkt(page, 6.4, 28), '#c2410c'), { message: 'Farbfläche in der Hauptfarbe' }).toBe(true);
    await expect.poll(async () => (await ersteVorlage(page))?.quer[2].hinterlegt).toBe('primaer');
    // Wieder ohne Farbfläche.
    await page.getByRole('button', { name: 'Hinterlegt: ohne Farbfläche' }).click();
    await expect.poll(async () => nahAn(await bildpunkt(page, 6.4, 28), '#2a1a12')).toBe(true);
  });

  test('Hinterlegt in Schriftfarbe: die Schrift wird lesbar umgestellt', async ({ page }) => {
    await vorlagen(page);
    await klickAufFolie(page, 20, 40);
    await page.getByRole('button', { name: 'Schriftfarbe: Hauptfarbe' }).click();
    await page.getByRole('button', { name: 'Hinterlegt: Hauptfarbe' }).click();
    await expect(page.locator('.farbwahl', { hasText: 'Schriftfarbe' })).toContainText('Schriftfarbe: Hell');
  });

  test('„Eigene Farbe“ ist ein beschrifteter Knopf und setzt eine freie Farbe', async ({ page }) => {
    await vorlagen(page);
    await klickAufFolie(page, 20, 40);
    const schrift = page.locator('.farbwahl', { hasText: 'Schriftfarbe' });
    await expect(schrift.locator('label.eigen')).toBeVisible();
    await expect(schrift.locator('label.eigen')).toHaveText('Eigene Farbe');
    await expect(schrift).toContainText('Schriftfarbe: Hell');
    await page.getByLabel('Schriftfarbe: eigene Farbe wählen').fill('#00aa44');
    await expect(schrift).toContainText('Schriftfarbe: Eigene Farbe #00aa44');
    await expect(schrift.locator('label.eigen')).toHaveAttribute('aria-pressed', 'true');
    // Auch bei Fläche und QR-Code steht der Knopf beschriftet da.
    await page.locator('.werkzeuge').getByRole('button', { name: 'Fläche', exact: true }).click();
    await expect(page.locator('.farbwahl', { hasText: 'Füllfarbe' }).locator('label.eigen')).toHaveText('Eigene Farbe');
    await page.locator('.werkzeuge').getByRole('button', { name: 'QR', exact: true }).click();
    await expect(page.locator('.eig label.eigen')).toHaveCount(2);
  });

  test('Lage und Größe: X, Y, Breite und Höhe sind bei jedem Element beschriftet', async ({ page }) => {
    await vorlagen(page);
    for (const art of ['Text', 'Fläche', 'Kreis', 'Bild', 'Video', 'Logo', 'QR']) {
      await page.locator('.werkzeuge').getByRole('button', { name: art, exact: true }).click();
      const lage = page.locator('.eig .lage');
      await expect(lage, art).toContainText('Position');
      await expect(lage, art).toContainText('Größe');
      for (const [kurz, lang] of [['X', 'X (Abstand von links in %)'], ['Y', 'Y (Abstand von oben in %)'], ['Breite', 'Breite in %'], ['Höhe', 'Höhe in %']]) {
        await expect(lage.locator('.pfeld b', { hasText: new RegExp('^' + kurz + '$') }), art + ': ' + kurz).toBeVisible();
        await expect(page.getByLabel(lang, { exact: true }), art + ': ' + lang).toBeVisible();
      }
    }
    // X eintragen verschiebt das Element.
    await page.getByLabel('X (Abstand von links in %)', { exact: true }).fill('12');
    await page.getByLabel('X (Abstand von links in %)', { exact: true }).press('Enter');
    await expect(page.locator('.rahmen .sel')).toHaveAttribute('style', /left: 12%/);
  });

  test('Mehrfachauswahl: Kreis und Preis mit Umschalt wählen und zusammen verschieben', async ({ page }) => {
    await vorlagen(page);
    await klickAufFolie(page, 76, 22);   // Kreis außerhalb des Preises
    await expect(page.locator('.eig h3', { hasText: 'Fläche' })).toBeVisible();
    await klickAufFolie(page, 76, 50, 'Shift');   // Preis dazu
    await expect(page.locator('.eig h3', { hasText: '2 Elemente ausgewählt' })).toBeVisible();
    await expect(page.locator('.eig .chip')).toHaveText(['Kreis', 'Text: 3,80 €']);
    await expect(page.locator('.zr[aria-current="true"]')).toHaveCount(2);
    await expect(page.locator('.rahmen .gruppe-sel')).toBeVisible();

    const finde = (v: any) => !v ? { kreis: {} as any, preis: {} as any, titel: {} as any } : ({ kreis: v.quer.find((e: any) => e.form === 'kreis'), preis: v.quer.find((e: any) => e.text === '3,80 €'), titel: v.quer[2] });
    // Lage im Startpunkt „Angebot groß“ (shared/design.ts) und in der Gruppe rechts.
    const vorher = { kreis: { x: 58, y: 18 }, preis: { x: 60, y: 35 }, titel: { x: 6 } };
    await expect(page.getByLabel('X (Abstand von links in %)', { exact: true })).toHaveValue('58');
    await expect(page.getByLabel('Y (Abstand von oben in %)', { exact: true })).toHaveValue('18');
    // Ziehen am Preis nimmt den Kreis mit.
    const a = await aufFolie(page, 76, 50), b = await aufFolie(page, 66, 54);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
    await expect.poll(async () => finde(await ersteVorlage(page)).kreis.x).toBeLessThan(58);
    const nachher = finde(await ersteVorlage(page));
    expect(nachher.preis.x - vorher.preis.x).toBeCloseTo(nachher.kreis.x - vorher.kreis.x, 5);
    expect(nachher.preis.y - vorher.preis.y).toBeCloseTo(nachher.kreis.y - vorher.kreis.y, 5);
    expect(nachher.titel.x).toBe(vorher.titel.x);
    await expect(page.locator('.eig h3', { hasText: '2 Elemente ausgewählt' })).toBeVisible();

    // Pfeiltaste schiebt beide um 0,5 %.
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => finde(await ersteVorlage(page)).kreis.x).toBe(nachher.kreis.x + 0.5);
    expect(finde(await ersteVorlage(page)).preis.x).toBe(nachher.preis.x + 0.5);

    // Strg + Klick nimmt den Preis wieder heraus.
    const preis = finde(await ersteVorlage(page)).preis;
    await klickAufFolie(page, preis.x + preis.w / 2, preis.y + preis.h / 2, 'Control');
    await expect(page.locator('.eig h3', { hasText: 'Fläche' })).toBeVisible();
    await expect(page.locator('.zr[aria-current="true"]')).toHaveCount(1);
  });

  test('Mehrfachauswahl: Rahmen aufziehen wählt, was ganz darin liegt', async ({ page }) => {
    await vorlagen(page);
    const a = await aufFolie(page, 98, 97), b = await aufFolie(page, 56, 16);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
    await expect(page.locator('.eig h3', { hasText: '2 Elemente ausgewählt' })).toBeVisible();
    await expect(page.locator('.eig .chip')).toHaveText(['Kreis', 'Text: 3,80 €']);
    // Entf löscht beide, Strg + Z holt sie zurück.
    const n = await page.locator('.zr[data-ebene]').count();
    await page.keyboard.press('Delete');
    await expect(page.locator('.zr[data-ebene]')).toHaveCount(n - 2);
    await page.keyboard.press('Control+z');
    await expect(page.locator('.zr[data-ebene]')).toHaveCount(n);
    // Strg + A wählt alles, Esc hebt die Auswahl auf.
    await page.keyboard.press('Control+a');
    await expect(page.locator('.eig h3', { hasText: n + ' Elemente ausgewählt' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.eig h3', { hasText: 'Vorlage' })).toBeVisible();
  });

  test('Bild: hochgeladenes Bild wird erst einmal ganz gezeigt, „Ganz zeigen“ bricht nicht um', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.starter button', { hasText: 'Leere Vorlage' }).click();
    await page.locator('.werkzeuge').getByRole('button', { name: 'Bild', exact: true }).click();
    const anzeige = page.getByRole('group', { name: 'Anzeige' });
    await expect(anzeige.getByRole('button', { name: 'Ganz zeigen' })).toHaveAttribute('aria-pressed', 'true');
    // Beide Knöpfe stehen auf einer Zeile (ein Umbruch machte den Knopf doppelt so hoch).
    for (const k of ['Ganz zeigen', 'Füllen']) expect((await anzeige.getByRole('button', { name: k }).boundingBox()).height, k).toBeLessThan(30);
    // Breites rotes Bild (4:1) in der Fläche bei X 30, Y 30, 40 × 22 %: ganz gezeigt bleibt oben ein Streifen frei.
    await page.getByLabel('Bild wählen').setInputFiles('tests/dateien/bild-breit-rot.png');
    await expect(page.locator('.eig').getByText('Bild ersetzen')).toBeVisible();
    await expect.poll(async () => nahAn(await bildpunkt(page, 50, 41), '#dc1e1e'), { message: 'Bild ist zu sehen' }).toBe(true);
    expect(nahAn(await bildpunkt(page, 50, 30.6), '#dc1e1e'), 'oben nicht abgeschnitten, also frei').toBe(false);
    await expect(anzeige.getByRole('button', { name: 'Ganz zeigen' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.eig')).toContainText('Das ganze Bild ist zu sehen');
    // Füllen: jetzt reicht das Bild bis an den oberen Rand der Fläche.
    await anzeige.getByRole('button', { name: 'Füllen' }).click();
    await expect.poll(async () => nahAn(await bildpunkt(page, 50, 30.6), '#dc1e1e'), { message: 'Fläche ganz gefüllt' }).toBe(true);
    await expect(page.locator('.eig')).toContainText('überstehende Ränder werden abgeschnitten');
  });

  test('Bild im Startpunkt „Foto mit Botschaft“: neues Foto wird ganz gezeigt', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.vitem', { hasText: 'Foto mit Botschaft' }).click();
    await klickAufFolie(page, 50, 20);
    await expect(page.locator('.eig h3', { hasText: 'Bild' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Anzeige' }).getByRole('button', { name: 'Füllen' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Bild wählen').setInputFiles('tests/dateien/bild-breit-rot.png');
    await expect(page.getByRole('group', { name: 'Anzeige' }).getByRole('button', { name: 'Ganz zeigen' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('Bild: freigestelltes PNG bleibt durchsichtig, Fotos werden JPEG', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.starter button', { hasText: 'Leere Vorlage' }).click();
    await page.getByRole('button', { name: 'Hintergrund: Hell' }).click();
    await page.locator('.werkzeuge').getByRole('button', { name: 'Bild', exact: true }).click();
    // Roter Kreis auf durchsichtigem Grund, 200 × 200. In der Fläche (X 30, Y 30, 40 × 22 %) liegt das Quadrat bei X 43,8 bis 56,2 %.
    await page.getByLabel('Bild wählen').setInputFiles('tests/dateien/bild-freigestellt.png');
    await expect(page.locator('.eig').getByText('Bild ersetzen')).toBeVisible();
    await expect.poll(async () => nahAn(await bildpunkt(page, 50, 41), '#dc1e1e'), { message: 'Kreis ist zu sehen' }).toBe(true);
    // In der Ecke des Bildes ist der helle Hintergrund der Folie zu sehen, kein schwarzer Kasten.
    expect(nahAn(await bildpunkt(page, 45, 31.5), '#fff7ed'), 'Ecke des Bildes zeigt den Hintergrund').toBe(true);
    const gespeichert = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('showcube-designer-v1') || 'null'); const v = s && s.kunden[s.aktiv].vorlagen.at(-1); const e = v && v.quer.find((x: any) => x.typ === 'bild'); return e && e.bild ? e.bild.slice(0, 15) : ''; });
    await expect.poll(gespeichert).toBe('data:image/png;');
    // Ein Bild ohne durchsichtige Stellen wird JPEG, das hält das Markenpaket klein.
    await page.getByLabel('Bild wählen').setInputFiles('tests/dateien/bild-breit-rot.png');
    await expect.poll(gespeichert).toBe('data:image/jpeg');
  });

  test('neue Vorlage aus einem Startpunkt anlegen', async ({ page }) => {
    await vorlagen(page);
    const liste = page.locator('.vitem');
    const n = await liste.count();
    await page.locator('.starter button', { hasText: 'Willkommen' }).click();
    await expect(liste).toHaveCount(n + 1);
    await expect(liste.last()).toHaveAttribute('aria-current', 'true');
  });

  test('Drehen am Griff: wie in PowerPoint ziehen, rastet ein, Feld und Strg + Z passen dazu', async ({ page }) => {
    await vorlagen(page);
    await expect(drehGriff(page)).toHaveCount(0);
    await klickAufFolie(page, 20, 40);   // Produktname: X 6, Y 27, Breite 48, Höhe 40, Mitte also bei 30 / 47
    const g = await mitteVon(drehGriff(page)), rahmen = await page.locator('.rahmen').boundingBox(), m = await aufFolie(page, 30, 47);
    expect(Math.abs(g.x - m.x), 'Griff sitzt mittig').toBeLessThan(1.5);
    expect(g.y, 'Griff sitzt über dem Element').toBeLessThan(rahmen.y + rahmen.height * .27 - 20);
    const grad = (soll: number) => expect.poll(async () => { const v = await ersteVorlage(page); return [v?.quer[2].drehung, v?.hoch[2].drehung]; }).toEqual([soll, soll]);
    // Zeigt der Griff nach rechts, sind es 90 Grad. Knapp daneben rastet ein.
    await drehenNach(page, m, 88);
    await grad(90);
    await expect(page.getByLabel('Drehung in Grad')).toHaveValue('90');
    await expect(page.locator('.sel')).toHaveAttribute('style', /rotate\(90deg\)/);
    // Frei auf ganze Grad, nach links ist negativ.
    await drehenNach(page, m, -20);
    await grad(-20);
    // Mit Umschalt in Schritten von 15 Grad.
    await page.keyboard.down('Shift'); await drehenNach(page, m, 34); await page.keyboard.up('Shift');
    await grad(30);
    // Ein Klick auf den Griff ohne Ziehen ändert nichts, Strg + Z nimmt die letzte Drehung zurück.
    await drehGriff(page).click();
    await page.keyboard.press('Control+z');
    await grad(-20);
    // Gerade gestellt steht wieder keine Drehung in der Vorlage.
    await klickAufFolie(page, 30, 47);
    await drehenNach(page, m, 2);
    await expect.poll(async () => 'drehung' in (await ersteVorlage(page)).quer[2]).toBe(false);
  });

  test('Gedrehtes Element: anklicken, wo man es sieht, und an der Ecke ziehen ohne Verrutschen', async ({ page }) => {
    await vorlagen(page);
    await klickAufFolie(page, 10, 87);   // {name}: X 6, Y 84, Breite 50, Höhe 7, Mitte 31 / 87,5
    await page.getByLabel('X (Abstand von links in %)').fill('25'); await page.getByLabel('X (Abstand von links in %)').press('Enter');
    await page.getByLabel('Y (Abstand von oben in %)').fill('46'); await page.getByLabel('Y (Abstand von oben in %)').press('Enter');
    await page.getByLabel('Drehung in Grad').fill('90'); await page.getByLabel('Drehung in Grad').press('Enter');
    const text = async () => (await ersteVorlage(page))?.quer[4];
    await expect.poll(async () => (await text())?.drehung).toBe(90);
    // Steht jetzt senkrecht um 50 / 49,5. Oben in der Folie ist es zu sehen, dort lag sein Feld vorher nicht.
    await page.keyboard.press('Escape'); await klickAufFolie(page, 97, 97);
    await expect(page.locator('.sel')).toHaveCount(0);
    await klickAufFolie(page, 50, 12);
    await expect(page.locator('.sel')).toHaveAttribute('style', /rotate\(90deg\)/);
    // Ecke „se“ liegt nach der Drehung unten links. Nach oben ziehen macht den Text kürzer, die Ecke oben rechts bleibt liegen.
    const fest = await mitteVon(page.locator('.sel [data-h="nw"]')), zug = await mitteVon(page.locator('.sel [data-h="se"]')), hoehe = (await page.locator('.rahmen').boundingBox()).height;
    expect(zug.y).toBeGreaterThan(fest.y);
    await page.mouse.move(zug.x, zug.y); await page.mouse.down(); await page.mouse.move(zug.x, zug.y - hoehe * .2, { steps: 6 }); await page.mouse.up();
    await expect.poll(async () => (await text()).w).toBeLessThan(40);
    expect((await text()).h).toBe(7);
    const danach = await mitteVon(page.locator('.sel [data-h="nw"]'));
    expect(Math.hypot(danach.x - fest.x, danach.y - fest.y), 'gegenüberliegende Ecke bleibt liegen').toBeLessThan(1.5);
  });

  test('Drehgriff bleibt erreichbar, auch bei Elementen am Rand und über die ganze Folie', async ({ page }) => {
    await vorlagen(page);
    await klickAufFolie(page, 85, 8);   // Logo ganz oben
    const erreichbar = async () => {
      const g = await mitteVon(drehGriff(page)), b = await page.locator('.buehne').boundingBox();
      expect(g.x > b.x && g.x < b.x + b.width && g.y > b.y && g.y < b.y + b.height).toBe(true);
      return page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-h="dreh"]'), g);
    };
    expect(await erreichbar()).toBe(true);
    await expect(page.locator('.dreh')).toHaveClass('dreh unten');
    for (const [feld, wert] of [['X (Abstand von links in %)', '0'], ['Y (Abstand von oben in %)', '0'], ['Breite in %', '100'], ['Höhe in %', '100']]) { await page.getByLabel(feld).fill(wert); await page.getByLabel(feld).press('Enter'); }
    await expect(page.locator('.dreh')).toHaveClass('dreh innen');
    expect(await erreichbar()).toBe(true);
  });

  test('„Für Agenturen“ erklärt die Arbeit mit mehreren Kunden', async ({ page }) => {
    await page.goto('release/designer.html');
    await page.getByRole('tab', { name: 'Für Agenturen' }).click();
    await expect(page.getByText('„Ins Panel übernehmen“ oder das Markenpaket als Datei schicken.', { exact: false })).toBeVisible();
  });

  test('Ins Panel übernehmen: Panel öffnet sich mit der Marke', async ({ page, context }) => {
    await page.goto('release/designer.html');
    await page.getByLabel('Name auf den Folien').fill('Bäckerei Sonne');
    const [panel] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Ins Panel übernehmen' }).click()]);
    await panel.waitForLoadState();
    await expect(panel.locator('#toast')).toContainText('Marke „Bäckerei Sonne“ aus dem Designer übernommen.');
    await expect(panel.getByRole('heading', { name: 'Vorlagen', level: 1 })).toBeVisible();
  });

  test('Video-Ebene: in der Zeitleiste, Testfilm, der Kunde wählt den Film im Panel', async ({ page, context }) => {
    await vorlagen(page);
    await page.locator('.werkzeuge').getByRole('button', { name: 'Video', exact: true }).click();
    await expect(page.locator('.eig h3', { hasText: 'Video' })).toBeVisible();
    await expect(page.locator('.zeit')).toContainText('Video');
    await expect(page.locator('.eig')).toContainText('Den fertigen Film wählt der Kunde im Panel');
    await page.getByLabel('Testfilm wählen').setInputFiles('tests/dateien/film-2s.webm');
    await expect(page.locator('.eig')).toContainText('Anderen Testfilm');
    const vorlage = await page.locator('.vitem[aria-current="true"] b').innerText();

    // Ins Panel: eigene Vorlage als Baustein einfügen und den Film dazu hochladen.
    const [panel] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Ins Panel übernehmen' }).click()]);
    await panel.waitForLoadState();
    await expect(panel.locator('#toast')).toContainText('aus dem Designer übernommen');
    await slideshowOeffnen(panel, 'Mittags- und Abendkarte');
    await panel.getByRole('tab', { name: /^Bausteine/ }).click();
    await panel.locator('button.own', { hasText: vorlage }).first().click();
    await panel.getByLabel('Video hochladen').last().setInputFiles('tests/dateien/film-2s.webm');
    await expect(panel.locator('.bst').last()).toContainText('Die Folie dauert so lange wie der Film.');
    await expect(panel.locator('.bst').last().locator('select').first()).toHaveValue(/.+/);
    // Der Film steckt im Paket für den USB-Stick, die Box spielt ihn mit der Folie ab.
    const [download] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Für USB-Stick' }).click()]);
    const player = await context.newPage();
    await player.goto('release/player.html');
    await player.keyboard.press('e');
    await player.getByLabel('ShowCube-Paket laden').setInputFiles(await download.path());
    await expect(player.locator('#paketNote')).toContainText('geladen');
    const filmId = await player.evaluate(() => { const c = JSON.parse(localStorage.getItem('svizzbox-player-v0') || '{}'); const b = c.extras.find((x: any) => x.kind === 'design'); const v = c.marke.vorlagen.find((x: any) => x.id === b.f.vorlage); const el = v.quer.find((e: any) => e.typ === 'video'); return b.f[el.id]; });
    expect(filmId).toBeTruthy();
    await expect.poll(() => player.evaluate(id => new Promise(res => { const r = indexedDB.open('svizzbox-player', 1); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').get(id); q.onsuccess = () => res(q.result && q.result.type); }; }), filmId)).toBe('video/webm');
    // Die Folie mit dem Film läuft so lange wie der Film (2 s), nicht die üblichen 8 s pro Folie.
    await player.keyboard.press('Escape');
    const zaehler = () => player.evaluate(() => JSON.parse(localStorage.getItem('svizzbox-player-v0-plays') || '{"n":{}}').n as Record<string, number>);
    const gezeigt = async () => Object.keys(await zaehler()), wechsel = async () => Object.values(await zaehler()).reduce((a, b) => a + b, 0);
    await expect.poll(async () => { if ((await gezeigt()).some(k => k.startsWith('Eigene Vorlage'))) return true; await player.keyboard.press('ArrowRight'); return false; },
      { message: 'eigene Vorlage mit Film kommt dran', timeout: 15_000, intervals: [300] }).toBe(true);
    const vorher = await wechsel();
    await expect.poll(wechsel, { message: 'nach dem Film geht es weiter', timeout: 5_000 }).toBeGreaterThan(vorher);
  });

  test('Preisliste und schräger Text: gestalten im Designer, Preis ändern im Panel', async ({ page, context }) => {
    await vorlagen(page);
    await page.locator('.werkzeuge').getByRole('button', { name: 'Preisliste', exact: true }).click();
    await expect(page.locator('.eig h3', { hasText: 'Preisliste' })).toBeVisible();
    await page.getByLabel('Einträge').fill('Rumpsteak | 24,90 € | mit Pfefferrahm\nTagessuppe 5,90 €');
    await page.getByLabel('Schrift der Preise').selectOption('Rokkitt');
    await page.getByLabel('Punkte bis zum Preis').check();
    for (const t of ['Rumpsteak', 'mit Pfefferrahm', 'Tagessuppe', '5,90 €']) await erwarteAufLeinwand(page, t);
    await page.locator('.werkzeuge').getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByLabel('Schriftart').selectOption('Lobster');
    await page.getByLabel('Drehung in Grad').fill('-12'); await page.getByLabel('Drehung in Grad').press('Enter');
    await expect.poll(async () => (await ersteVorlage(page))?.quer.slice(-2)).toMatchObject([{ typ: 'liste', frei: 'Preisliste', preisschrift: 'Rokkitt', punkte: true }, { typ: 'text', schriftart: 'Lobster', drehung: -12 }]);

    const vorlage = await page.locator('.vitem[aria-current="true"] b').innerText();
    const [panel] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Ins Panel übernehmen' }).click()]);
    await panel.waitForLoadState();
    await slideshowOeffnen(panel, 'Mittags- und Abendkarte');
    await panel.getByRole('tab', { name: /^Bausteine/ }).click();
    await panel.locator('button.own', { hasText: vorlage }).first().click();
    // Die Einträge der Vorlage stehen schon im Feld, geändert wird nur der eine Preis.
    const liste = panel.getByLabel('Preisliste').last();
    await expect(liste).toHaveValue('Rumpsteak | 24,90 € | mit Pfefferrahm\nTagessuppe 5,90 €');
    await liste.fill('Rumpsteak | 26,50 €\nTagessuppe | 5,90 €');
    await erwarteAufLeinwand(panel, '26,50 €');
  });

  test('Bildvergleich Marke', async ({ page }) => {
    nurLinux();
    await uhrAnhalten(page);
    await page.goto('release/designer.html');
    await uhrVor(page, 3_000);
    await expect(page).toHaveScreenshot('designer-marke.png');
  });
});

test.describe('Vorlagen-Designer auf dem Handy', () => {
  test('Drehen am Griff geht mit dem Finger @handy', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.rahmen').scrollIntoViewIfNeeded();
    const t = await aufFolie(page, 20, 40); await page.touchscreen.tap(t.x, t.y);
    await expect(drehGriff(page)).toBeVisible();
    const g = await mitteVon(drehGriff(page)), m = await aufFolie(page, 30, 47), oben = await page.evaluate(() => scrollY);
    // Der Finger darf das Symbol um gut 15 Pixel verfehlen.
    const start = { x: g.x + 15, y: g.y - 10 }, ziel = { x: m.x + 110, y: m.y + 10 };
    const cdp = await page.context().newCDPSession(page), finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
    await finger('touchStart', start);
    for (let i = 1; i <= 8; i++) await finger('touchMove', { x: start.x + (ziel.x - start.x) * i / 8, y: start.y + (ziel.y - start.y) * i / 8 });
    await expect(page.locator('.gradzahl')).toContainText('°');
    await finger('touchEnd');
    await expect(page.locator('.gradzahl')).toHaveCount(0);
    await expect.poll(async () => (await ersteVorlage(page))?.quer[2].drehung).toBeGreaterThan(60);
    expect(await page.evaluate(() => scrollY), 'die Seite scrollt dabei nicht').toBe(oben);
  });

  test('Vorlagen und Zeitleiste erreichbar @handy', async ({ page }) => {
    await page.goto('release/designer.html');
    await page.getByRole('tab', { name: 'Vorlagen' }).click();
    await expect(page.getByText('Zeitleiste und Ebenen')).toBeVisible();
    const breite = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breite[0], 'keine waagerechte Scrollleiste').toBeLessThanOrEqual(breite[1]);
  });
});

// ---------- Vorlage aus Bild (Pro) ----------
// Die KI läuft nie echt: Anmeldung und Antwort der Edge Function sind nachgestellt (tests/dateien/ki-antwort.json,
// passend zu tests/dateien/plakat.jpg). Geprüft wird, was der Designer schickt und was er aus der Antwort macht.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const FUNKTION = '**/functions/v1/vorlage-aus-bild';
/** Wie im Panel angemeldet (gleiche Sitzung im Browser), Abo-Stand nachgestellt. */
async function angemeldet(page: Page, stand: { pro: boolean; admin?: boolean; grenze?: number | null; genutzt?: number }) {
  const ablauf = Math.floor(JETZT.getTime() / 1000) + 36_000;
  await page.addInitScript(([exp]) => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pro@example.com', is_anonymous: false, app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' };
    const token = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: user.id, role: 'authenticated', aud: 'authenticated', email: user.email, exp }) + '.test';
    localStorage.setItem('showcube-panel', JSON.stringify({ access_token: token, token_type: 'bearer', expires_in: 36_000, expires_at: exp, refresh_token: 'test', user }));
  }, [ablauf]);
  await page.route('**/rest/v1/rpc/ki_kontingent', r => r.fulfill({ json: { admin: false, grenze: 50, genutzt: 0, ...stand }, headers: CORS }));
}
const ausBildDialog = async (page: Page) => {
  await vorlagen(page);
  await page.getByRole('button', { name: /^Aus Bild erzeugen/ }).click();
  const dlg = page.getByRole('dialog', { name: /Vorlage aus Bild/ });
  await expect(dlg).toBeVisible();
  return dlg;
};
// Zuletzt angelegte Vorlage, sobald sie gespeichert ist (der Designer speichert kurz verzögert).
async function letzteVorlage(page: Page, name: string) {
  const lesen = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('showcube-designer-v1') || 'null'); const v = s && s.kunden[s.aktiv].vorlagen; return v ? v[v.length - 1] : null; });
  await expect.poll(async () => (await lesen())?.name, { message: `Vorlage „${name}“ ist gespeichert` }).toBe(name);
  return lesen();
}

test.describe('Vorlagen-Designer: Vorlage aus Bild', () => {
  test('SVG ohne KI: Texte, Kreis und Grafik werden zu Ebenen, Preis wird Feld', async ({ page }) => {
    let kiAufrufe = 0;
    await page.route(FUNKTION, r => { kiAufrufe++; return r.abort(); });
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.svg');
    await expect(dlg.getByRole('img', { name: 'Original: Plakat' })).toBeVisible();
    await dlg.getByRole('button', { name: 'Ebenen übernehmen (ohne KI)' }).click();
    await expect(dlg.locator('.ab-ergebnis')).toContainText('5 Texte');
    await expect(dlg.locator('.ab-ergebnis')).toContainText('1 Kreis');
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    await expect(dlg).toBeHidden();
    const v = await letzteVorlage(page, 'Plakat');
    expect(v.hinter).toBe('#17342a');
    const texte = v.quer.filter((e: any) => e.typ === 'text');
    expect(texte.map((e: any) => e.text)).toEqual(['MITTAGSTISCH', 'Hausgemachte\nLasagne', 'mit Salat vom Markt', '8,90 €', 'Mo bis Fr · 11:30 bis 14:30 Uhr']);
    expect(texte.find((e: any) => e.text === '8,90 €')).toMatchObject({ frei: 'Preis', ausr: 'center' });
    expect(texte.find((e: any) => e.text.startsWith('Hausgemachte'))).toMatchObject({ frei: 'Überschrift', rolle: 'titel' });
    // Der Kreis bekommt seine Farbe, das beschnittene Foto aus Verläufen kommt als ein Bild ganz nach hinten.
    expect(v.quer.find((e: any) => e.form === 'kreis').fuell).toBe('#e4572e');
    expect(v.quer[0]).toMatchObject({ typ: 'bild' });
    expect(v.quer[0].bild).toMatch(/^data:image\/(png|jpeg)/);
    await expect(page.locator('.zr[data-ebene]')).toHaveCount(7);
    await erwarteAufLeinwand(page, '8,90 €');
    expect(kiAufrufe, 'SVG braucht keine KI').toBe(0);
  });

  test('Bild mit KI (Pro): schickt das Bild in passender Größe und baut die Vorlage aus der Antwort', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 9 });
    let anfrage: any = null, kopf = '', aufrufe = 0;
    await page.route(FUNKTION, async r => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      aufrufe++; anfrage = r.request().postDataJSON(); kopf = r.request().headers()['authorization'] || '';
      await r.fulfill({ path: 'tests/dateien/ki-antwort.json', headers: { ...CORS, 'content-type': 'application/json' } });
    });
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.jpg');
    await expect(dlg.getByText('Pro · noch 41 von 50 Analysen in diesem Monat')).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Ebenen übernehmen (ohne KI)' })).toHaveCount(0);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-ergebnis')).toContainText('Mittagstisch · 7 Ebenen: 1 Bild, 5 Texte, 1 Kreis · noch 40 Analysen diesen Monat');
    // Gesendet: angemeldet, Bild als JPEG in der größten Auflösung, die das Modell unverändert ansieht, kein Schlüssel im Browser.
    expect(kopf).toMatch(/^Bearer ey/);
    expect(anfrage).toMatchObject({ medientyp: 'image/jpeg', breite: 2576, hoehe: 1449 });
    expect(anfrage.bild.length).toBeGreaterThan(10_000);
    expect(JSON.stringify(anfrage)).not.toMatch(/sk-ant|anthropic/i);
    // Farben in die Marke übersetzen geht ohne neue Analyse.
    await dlg.getByRole('button', { name: 'In Markenfarben' }).click();
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Mittagstisch');
    expect(v.quer.map((e: any) => e.typ)).toEqual(['bild', 'text', 'text', 'text', 'form', 'text', 'text']);
    expect(v.quer.every((e: any) => !e.fuell || ['primaer', 'zweit', 'dunkel', 'hell'].includes(e.fuell))).toBe(true);
    expect(['primaer', 'zweit', 'dunkel', 'hell']).toContain(v.hinter);
    const foto = v.quer[0];
    expect(foto).toMatchObject({ frei: 'Foto', passt: 'contain', x: 54.2, w: 41.6 });   // an der echten Bildkante gemessen
    expect(foto.bild).toMatch(/^data:image\/jpeg/);
    expect(v.quer.find((e: any) => e.text === '8,90 €')).toMatchObject({ frei: 'Preis', vert: 'mitte', ausr: 'center', rolle: 'titel' });
    expect(v.quer.find((e: any) => e.text === 'MITTAGSTISCH')).toMatchObject({ gross: true, farbe: 'zweit' });
    expect(v.quer.filter((e: any) => e.anim && e.anim !== 'keine').length).toBe(7);
    await expect(page.locator('.zr[data-ebene]')).toHaveCount(7);
    await erwarteAufLeinwand(page, 'Hausgemachte');
    expect(aufrufe, 'Optionen ändern ruft die KI nicht noch einmal').toBe(1);
  });

  test('Ohne Anmeldung: Hinweis aufs Panel, KI-Knopf gesperrt', async ({ page }) => {
    const dlg = await ausBildDialog(page);
    await expect(dlg.getByText(/melde dich im Panel mit deinem ShowCube-Konto an/)).toBeVisible();
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.jpg');
    await expect(dlg.getByRole('button', { name: /^Mit KI erkennen/ })).toBeDisabled();
    await expect(dlg.getByRole('link', { name: 'Panel öffnen' })).toHaveAttribute('href', 'panel.html');
    await expect(dlg.getByRole('button', { name: 'Als Vorlage übernehmen' })).toBeDisabled();
    await dlg.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dlg).toBeHidden();
  });

  test('Ohne Pro: Hinweis auf den Pro-Plan, SVG geht trotzdem', async ({ page }) => {
    await angemeldet(page, { pro: false });
    const dlg = await ausBildDialog(page);
    await expect(dlg.getByText(/Die KI gehört zum Pro-Plan/)).toBeVisible();
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.svg');
    await expect(dlg.getByRole('button', { name: /^Mit KI erkennen/ })).toBeDisabled();
    await expect(dlg.getByRole('button', { name: 'Ebenen übernehmen (ohne KI)' })).toBeEnabled();
  });

  test('Kontingent aufgebraucht: klare Meldung statt Vorlage', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 49 });
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS })
      : r.fulfill({ status: 429, json: { fehler: 'KI_KONTINGENT', text: 'KI_KONTINGENT' }, headers: CORS }));
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.jpg');
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.getByRole('alert')).toHaveText('Das Kontingent für diesen Monat ist aufgebraucht. Am 1. geht es weiter.');
    await expect(dlg.getByRole('button', { name: 'Als Vorlage übernehmen' })).toBeDisabled();
  });

  test('Fehler der KI steht im Ergebnisfeld, Admins sehen den Grund', async ({ page }) => {
    await angemeldet(page, { pro: true, admin: true, grenze: null });
    const text = 'Das Guthaben im Anthropic-Konto ist aufgebraucht. Unter console.anthropic.com → Plans & Billing aufladen.';
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS })
      : r.fulfill({ status: 402, json: { fehler: 'KI_GUTHABEN', text }, headers: CORS }));
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.jpg');
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    const ergebnisFeld = dlg.locator('figure', { has: page.getByText('Ergebnis', { exact: true }) });
    await expect(ergebnisFeld.getByRole('alert')).toHaveText(text);
    await expect(dlg.getByRole('alert')).toHaveCount(1);
    await expect(dlg.getByText('Noch nicht erkannt.')).toHaveCount(0);
    await expect(ergebnisFeld.getByRole('button', { name: /^Mit KI erkennen/ })).toBeEnabled();
  });

  // Kreidetafel (tests/dateien/speisetafel.jpg, selbst gezeichnet) mit einer Antwort in der Form, wie die KI sie liefert:
  // Pixel im gesendeten Bild, Kästen absichtlich ein paar Pixel daneben.
  const tafelErkennen = async (page: Page) => {
    await angemeldet(page, { pro: true, admin: true, grenze: null });
    const erkennung = umrechnen(tafelAntwort, 2400, 1350);
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ json: { erkennung, rest: null }, headers: CORS }));
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/speisetafel.jpg');
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-ergebnis')).toContainText('2 Listen');
    return dlg;
  };
  // Im Test gezeichnetes Bild (Base64) als Datei wählen.
  const dateiWaehlen = (dlg: Locator, name: string, b64: string) => dlg.getByLabel('Bild oder SVG wählen').evaluate((feld: HTMLInputElement, [name, b64]) => {
    const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type: 'image/jpeg' }));
    feld.files = d.files; feld.dispatchEvent(new Event('change', { bubbles: true }));
  }, [name, b64]);
  // Hellster Wert und mittlere Deckkraft in Ausschnitten eines Bildes (Prozent: x, y, Breite, Höhe).
  const messen = (page: Page, bild: string, felder: number[][]) => page.evaluate(async ([bild, felder]) => {
    const i = new Image(); i.src = bild as string; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    return (felder as number[][]).map(([a, b, w, h]) => {
      const d = x.getImageData(Math.round(a / 100 * c.width), Math.round(b / 100 * c.height), Math.max(1, Math.round(w / 100 * c.width)), Math.max(1, Math.round(h / 100 * c.height))).data;
      let hell = 0, deck = 0; for (let k = 0; k < d.length; k += 4) { hell = Math.max(hell, (d[k] + d[k + 1] + d[k + 2]) / 3); deck += d[k + 3]; }
      return { hell: Math.round(hell), deck: Math.round(deck / (d.length / 4)) };
    });
  }, [bild, felder] as const);

  test('Speisekarte mit KI: Kontext, ähnliche Schriften, Preislisten, leerer Hintergrund, freigestellte Motive', async ({ page }) => {
    const dlg = await tafelErkennen(page);
    await expect(dlg.locator('.ab-kontext')).toHaveText('Erkannt: Gastronomie · Speisekarte · Kreidetafel, Vintage');
    await expect(dlg.locator('.ab-hinweis')).toContainText('Bitte durch deine Gerichte ersetzen');
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Kreidetafel-Speisekarte'), el = (f: (e: any) => boolean) => v.quer.find(f);

    // Schriften: die ähnlichste mitgelieferte pro Text, nicht die der Marke. Schräger Text bleibt schräg.
    expect(el(e => e.text === 'Restaurant Name').schriftart).toBe('Dancing Script');
    expect(el(e => e.text === 'MENU').schriftart).toBe('Rokkitt');
    expect(el(e => e.text === 'HAPPY')).toMatchObject({ schriftart: 'Rokkitt', drehung: -12 });
    // Gerichte sind eine Liste mit Preisen und als Feld frei.
    expect(el(e => e.typ === 'liste')).toMatchObject({ text: 'Dish Name | $10\nDish Name | $12\nDish Name | $17', frei: 'Hauptgerichte', preisschrift: 'Rokkitt' });
    // Die Lage kommt aus dem Bild, nicht aus dem ungenauen Kasten der KI: „MENU“ beginnt bei 6,9 % und ist 25,7 % breit.
    const menu = el(e => e.text === 'MENU'); expect(Math.abs(menu.x - 6.9)).toBeLessThan(1);

    // Hintergrund: eigene Ebene ganz hinten, ohne Reste von Titel, Teller, Liste, Banner und Rahmen.
    expect(v.quer[0]).toMatchObject({ typ: 'bild', name: 'Hintergrund', x: 0, y: 0, w: 100, h: 100 });
    for (const f of await messen(page, v.quer[0].bild, [[6, 8, 34, 30], [5, 43, 25, 32], [31, 46, 22, 26], [61, 9, 32, 15], [0, 0, 100, 4]])) expect(f.hell, 'Hintergrund ist leer').toBeLessThan(110);

    // Teller: ohne Tafel drumherum (Ecken durchsichtig), ganz und mit deckender Mitte, obwohl der Kasten zu knapp war.
    const teller = el(e => e.name === 'Steak auf Teller');
    expect(teller).toMatchObject({ typ: 'bild', frei: 'Foto Hauptgericht' });
    expect(Math.abs(teller.x - 6.1)).toBeLessThan(.6); expect(Math.abs(teller.w - 22.7)).toBeLessThan(1);
    const [e1, e2, mitte] = await messen(page, teller.bild, [[0, 0, 8, 8], [92, 92, 8, 8], [30, 30, 40, 40]]);
    expect(e1.deck).toBeLessThan(10); expect(e2.deck).toBeLessThan(10); expect(mitte.deck).toBe(255);
    // Banner: der Text darauf ist eine eigene Ebene und steht nicht noch einmal im Bild.
    const [imBanner] = await messen(page, el(e => e.name === 'Banner').bild, [[20, 20, 60, 60]]);
    expect(imBanner.deck === 0 || imBanner.hell < 130, 'Banner ohne alten Text').toBe(true);
  });

  test('Speisekarte mit KI: anderer Hintergrund scheint um die Motive durch, sonst bleibt alles stehen', async ({ page }) => {
    const dlg = await tafelErkennen(page);
    await dlg.getByLabel('Animationen vorschlagen').uncheck();
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    await letzteVorlage(page, 'Kreidetafel-Speisekarte');
    await page.locator('.zr', { hasText: 'Hintergrund' }).first().click();
    await expect(page.locator('.eig h3', { hasText: 'Bild' })).toBeVisible();
    await page.locator('.eig input[type="file"]').setInputFiles('tests/dateien/bild-breit-rot.png');
    const rot = async (x: number, y: number) => { const [r, g, b] = await bildpunkt(page, x, y); return r > 120 && g < 90 && b < 90; };
    await expect.poll(() => rot(50, 88), { message: 'neuer Hintergrund ist da' }).toBe(true);
    expect(await rot(6.6, 45.5), 'neben dem Teller scheint der neue Hintergrund durch').toBe(true);
    expect(await rot(28, 72), 'auch in der Ecke unten rechts').toBe(true);
    const [r, g, b] = await bildpunkt(page, 8.5, 59); expect(Math.min(r, g, b), 'der Teller selbst bleibt weiß').toBeGreaterThan(200);
  });

  test('Speisekarte mit KI: Beispieltexte, Schriften der Marke und rechteckige Bilder auf Wunsch', async ({ page }) => {
    const dlg = await tafelErkennen(page);
    await dlg.getByLabel('Platzhalter durch passende Beispiele ersetzen').check();
    await dlg.getByRole('button', { name: 'Schriften der Marke' }).click();
    await dlg.getByLabel('Motive freistellen').uncheck();
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Kreidetafel-Speisekarte');
    expect(v.quer.find((e: any) => e.typ === 'liste').text).toBe('Rumpsteak | 24,90 €\nSchnitzel | 16,90 €\nZanderfilet | 21,90 €');
    expect(v.quer.filter((e: any) => e.typ === 'text').map((e: any) => e.text)).toEqual(expect.arrayContaining(['{name}', 'SPEISEN', 'KALTGETRÄNKE', 'Täglich frisch']));
    expect(v.quer.some((e: any) => e.schriftart || e.preisschrift), 'keine festen Schriften').toBe(false);
    expect(v.quer.find((e: any) => e.name === 'Steak auf Teller').bild).toMatch(/^data:image\/jpeg/);
    await erwarteAufLeinwand(page, 'Café Morgenrot');
    await erwarteAufLeinwand(page, '24,90 €');
  });

  test('Plakat auf einem Foto: Schrift verschwindet aus dem Foto, auch auf heller Wand', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    const dlg = await ausBildDialog(page);
    // Helle Wand links, dunkler Bildschirm rechts, weiße Schrift über beides.
    const bild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const x = c.getContext('2d');
      x.fillStyle = '#c9b9a2'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#14181a'; x.fillRect(300, 0, 1300, 900);
      x.fillStyle = '#ffffff'; x.font = '700 150px sans-serif'; x.textBaseline = 'top'; x.fillText('AKTION', 100, 200); return c.toDataURL('image/jpeg', .92).split(',')[1];
    });
    const breite = 720;
    const erkennung = umrechnen({ kontext: { branche: 'Gastronomie', art: 'Plakat', stil: 'Foto', aufbau: '' }, name: 'Aktion', hinweis: '', hintergrund_art: 'foto', hintergrund: '#14181a', verlauf: '', farben: {},
      elemente: [{ art: 'text', links: 95, oben: 190, rechts: 95 + breite, unten: 360, text: 'AKTION', beispiel: '', schriftart: 'Figtree', rolle: 'titel', zeilenhoehe: 150, gewicht: 700, ausrichtung: 'left', vertikal: 'mitte', grossbuchstaben: true, drehung: 0, farbe: '#ffffff', hinterlegt: '', feld: '' }] }, 1600, 900);
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ json: { erkennung, rest: 49 }, headers: CORS }));
    await dateiWaehlen(dlg, 'aktion.jpg', bild);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-hinweis')).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Aktion');
    expect(v.quer.map((e: any) => e.name || e.text)).toEqual(['Hintergrund', 'AKTION']);
    const [wand, schirm] = await messen(page, v.quer[0].bild, [[4, 18, 14, 24], [20, 18, 50, 24]]);
    expect(wand.hell, 'kein weißer Rest auf der hellen Wand').toBeLessThan(205); expect(schirm.hell, 'kein weißer Rest auf dem Bildschirm').toBeLessThan(205);
  });

  // Maklerplakat im Hochformat (hier gezeichnet): randloses Foto, blauer Balken, Aufzählung, QR-Code mit Rahmen, Plakatklemme, weißer Fuß.
  const maklerErkennen = async (page: Page) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    const dlg = await ausBildDialog(page);
    const bild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1000; c.height = 1400; const x = c.getContext('2d');
      const r = (f: string, a: number, b: number, w: number, h: number) => { x.fillStyle = f; x.fillRect(a, b, w, h); };
      r('#ffffff', 0, 0, 1000, 1400);
      const g = x.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, '#dfe6f2'); g.addColorStop(1, '#a9c3e6'); x.fillStyle = g; x.fillRect(0, 0, 1000, 1130);
      for (let i = 0; i < 900; i++) r(['#5d7a45', '#6f8f52', '#88a066'][i % 3], (i * 137) % 1000, 800 + (i * 71) % 330, 46, 22);   // Wiese
      r('#1c1c1c', 60, 0, 60, 26);                                   // Klemme
      r('#009ee3', 0, 64, 700, 180); r('#0098ba', 0, 1130, 1000, 36);
      x.textBaseline = 'top'; x.fillStyle = '#ffffff'; x.font = '400 54px sans-serif'; x.fillText('VERKAUF OHNE', 96, 90); x.fillText('RISIKO!', 96, 160);
      x.fillStyle = '#33353a'; x.font = '400 26px sans-serif'; ['Objektaufnahme', 'Marketing im Internet auf', 'unserer Website', 'Datenrecherche'].forEach((t, i) => { if (i !== 2) x.fillText('•', 96, 330 + i * 42); x.fillText(t, 118, 330 + i * 42); });
      r('#009ee3', 760, 960, 130, 130); r('#ffffff', 774, 974, 102, 102); for (let i = 0; i < 49; i++) if (i * 5 % 3) r('#000000', 783 + (i % 7) * 12, 983 + Math.floor(i / 7) * 12, 12, 12);
      x.fillStyle = '#33353a'; x.font = '400 14px sans-serif'; x.fillText('Mitglied im Verband', 96, 1260); r('#2a2d5c', 300, 1230, 90, 90);
      return c.toDataURL('image/jpeg', .93).split(',')[1];
    });
    const T = (l: number, o: number, r: number, u: number, text: string, zeilenhoehe: number, x = {}) => ({ art: 'text', links: l, oben: o, rechts: r, unten: u, text, beispiel: '', schriftart: 'Figtree', rolle: 'text', zeilenhoehe, gewicht: 400, ausrichtung: 'left', vertikal: 'oben', grossbuchstaben: false, drehung: 0, farbe: '#33353a', hinterlegt: '', feld: '', ...x });
    const F = (l: number, o: number, r: number, u: number, fuellung: string) => ({ art: 'flaeche', links: l, oben: o, rechts: r, unten: u, fuellung, ecken: 0, deckkraft: 1 });
    const erkennung = umrechnen({ kontext: { branche: 'Immobilien', art: 'Leistungsplakat', stil: 'klar', aufbau: '' }, name: 'Makler', hinweis: '', hintergrund_art: 'farbe', hintergrund: '#ffffff', verlauf: '', farben: {}, elemente: [
      { art: 'bild', links: 0, oben: 0, rechts: 1000, unten: 1128, beschreibung: 'Haus', freistellen: false, ecken: 0, feld: 'Objektfoto' },
      { art: 'entfernen', links: 57, oben: 0, rechts: 124, unten: 30, beschreibung: 'Plakatklemme' },
      F(0, 61, 703, 247, '#009ee3'), T(93, 86, 500, 216, 'VERKAUF OHNE\nRISIKO!', 54, { rolle: 'titel', farbe: '#ffffff', grossbuchstaben: true }),
      T(92, 327, 420, 488, '• Objektaufnahme\n• Marketing im Internet auf\nunserer Website\n• Datenrecherche', 30, { feld: 'Leistungen' }),
      F(757, 958, 893, 1093, '#009ee3'), { art: 'qr', links: 776, oben: 972, rechts: 878, unten: 1078, text: '', farbe: '#000000', fuellung: '#ffffff', feld: 'QR-Link' },
      F(0, 1128, 1000, 1168, '#0098ba'), T(94, 1258, 232, 1278, 'Mitglied im Verband', 16, { schriftart: 'Lora' }),
      { art: 'bild', links: 297, oben: 1228, rechts: 393, unten: 1322, beschreibung: 'Logo Verband', freistellen: true, ecken: 0, feld: '' },
    ] }, 1000, 1400);
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ json: { erkennung, rest: 49 }, headers: CORS }));
    await dateiWaehlen(dlg, 'makler.jpg', bild);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-kontext')).toContainText('Immobilien');
    return dlg;
  };

  test('Plakat im Hochformat: Foto randlos, Überschrift im Balken, Aufzählung, QR-Code und Klemme nicht mehr im Foto', async ({ page }) => {
    const dlg = await maklerErkennen(page);
    // Die Vorschau zeigt die Folie unverzerrt in 9:16, auch im schmalen Fenster auf dem Handy.
    const gross = page.viewportSize();
    for (const g of [gross, { width: 390, height: 800 }]) {
      await page.setViewportSize(g);
      await expect.poll(() => dlg.locator('canvas.ab-bild').evaluate(c => { const r = c.getBoundingClientRect(); return Math.round(r.width / r.height * 100) / 100; })).toBeCloseTo(9 / 16, 1);
    }
    await page.setViewportSize(gross);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Makler'), el = (l: any[], f: (e: any) => boolean) => l.find(f), drin = (a: any, b: any) => a.x >= b.x - .5 && a.y >= b.y - .5 && a.x + a.w <= b.x + b.w + .5 && a.y + a.h <= b.y + b.h + .5;
    // Hochkant füllt das Foto die ganze Breite, statt als schmaler Block in der Mitte zu stehen. Es wird beschnitten, nicht verzerrt.
    const foto = el(v.hoch, e => e.name === 'Haus'), titel = el(v.hoch, e => /^VERKAUF/.test(e.text)), balken = el(v.hoch, e => e.typ === 'form' && e.y < 20);
    expect(foto).toMatchObject({ passt: 'cover', frei: 'Objektfoto', x: 0, w: 100 }); expect(foto.y).toBe(0);
    expect(drin(titel, balken), 'Überschrift steht ganz im blauen Balken').toBe(true);
    const qr = el(v.hoch, e => e.typ === 'qr'), rahmen = el(v.hoch, e => e.typ === 'form' && e.x > 50 && e.w < 30);
    expect(drin(qr, rahmen), 'QR-Code sitzt auf seinem Rahmen').toBe(true);
    expect(rahmen.w * 9 / (rahmen.h * 16), 'der Rahmen bleibt quadratisch').toBeCloseTo(1, 1);
    // Aufzählung: Zeilen so weit auseinander wie im Original, Punkte bleiben im Text. 42 px von 1400 px sind auf der 9:16-Folie, auf der das Plakat
    // 1512 px hoch steht, 45 px. Die Schriftgröße gilt in Prozent der Breite (1080 px).
    const liste = el(v.hoch, e => /Objektaufnahme/.test(e.text));
    expect(liste.text).toBe('• Objektaufnahme\n• Marketing im Internet auf\nunserer Website\n• Datenrecherche');
    expect(Math.abs(liste.zeilenabstand * liste.gr * 10.8 - 45.4)).toBeLessThan(2.5);
    // Winzige Schrift, die die KI falsch einordnet, bekommt die Hauptschrift.
    expect(el(v.hoch, e => e.text === 'Mitglied im Verband').schriftart).toBe('Figtree');
    // Die Klemme ist keine Ebene, und im Foto sind Klemme, Balken, Schrift und QR-Rahmen weg.
    expect(v.hoch.some((e: any) => /klemme/i.test(e.name || ''))).toBe(false);
    const reste = await page.evaluate(async b => {
      const i = new Image(); i.src = b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let blau = 0, dunkel = 0;
      for (let k = 0; k < d.length; k += 4) { if (d[k] < 60 && d[k + 2] > 170) blau++; if (d[k] + d[k + 1] + d[k + 2] < 180) dunkel++; }
      return { blau, dunkel };
    }, foto.bild);
    expect(reste.blau, 'kein Blau von Balken und QR-Rahmen').toBe(0); expect(reste.dunkel, 'keine Klemme, keine Schrift, kein QR-Code').toBe(0);
    // Die Quer-Fassung zeigt dasselbe Plakat im Ganzen in der Mitte, mit denselben Ebenen.
    expect(v.quer.map((e: any) => e.id)).toEqual(v.hoch.map((e: any) => e.id));
    const fq = el(v.quer, e => e.name === 'Haus'); expect(Math.abs(fq.x + fq.w / 2 - 50)).toBeLessThan(1);
    expect(fq.w * 16 / (fq.h * 9), 'Foto behält sein Seitenverhältnis').toBeCloseTo(1000 / 1130, 1);
    expect(drin(el(v.quer, e => /^VERKAUF/.test(e.text)), el(v.quer, e => e.typ === 'form' && e.y < 20))).toBe(true);
  });

  test('Zeilenabstand: im Designer einstellbar, Folgezeilen einer Aufzählung stehen eingerückt', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.werkzeuge').getByRole('button', { name: 'Text', exact: true }).click();
    await page.locator('#eText').fill('• Erster Punkt\nFolgezeile\n• Zweiter Punkt');
    await page.getByLabel('Höhe in %').fill('60'); await page.getByLabel('Höhe in %').press('Tab');   // genug Platz, sonst wird die Schrift kleiner
    const lagen = () => page.evaluate(() => {
      const P = CanvasRenderingContext2D.prototype as any, alt = P.fillText, l: any[] = [];
      return new Promise<any[]>(ok => { P.fillText = function (t: string, x: number, y: number) { if (/Punkt|Folge/.test(t) && !l.some(z => z.t === t)) l.push({ t, x, y }); return alt.apply(this, arguments); }; setTimeout(() => { P.fillText = alt; ok(l); }, 400); });
    });
    await expect(page.getByLabel('Zeilenabstand')).toHaveValue('1.12');
    await expect.poll(async () => (await lagen()).length).toBe(3);
    const a = await lagen(); expect(a[1].x, 'Folgezeile steht unter dem Text, nicht unter dem Punkt').toBeCloseTo(a[0].x, 0);
    await page.getByLabel('Zeilenabstand').fill('1.6'); await page.getByLabel('Zeilenabstand').press('Tab');
    await expect.poll(async () => { const b = await lagen(); return (b[1].y - b[0].y) / (a[1].y - a[0].y); }).toBeGreaterThan(1.2);
  });

  // Hauswand mit sanftem Schatten, darüber gemusterte Dachziegel. In der Wand fehlt ein Stück (dort lag der QR-Code).
  const wandMitLoch = () => {
    const w = 480, h = 640, d = new Uint8ClampedArray(w * h * 4), loch = new Uint8Array(w * h), ziegel = (x: number, y: number) => ((x >> 3) + (y >> 3)) % 2 ? 60 : 130;
    const drin = (x: number, y: number) => x >= 180 && x < 300 && y >= 430 && y < 550;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, dach = y < 260, g = dach ? ziegel(x, y) : 190 - x * .08; d.set(dach ? [g, g, g, 255] : [g - 20, g, g + 15, 255], i * 4); if (drin(x, y)) loch[i] = 1; }
    return { w, h, d, loch, ziegel, drin };
  };

  test('Auffüllen: Hinter dem QR-Code geht die Wand weiter, ohne Stücke vom Dach', () => {
    const { w, h, d, loch } = wandMitLoch();
    for (let i = 0; i < loch.length; i++) if (loch[i]) d.set([150, 150, 150, 255], i * 4);   // weich vorgefüllt, hier absichtlich im Ton daneben
    flicken(d, loch, loch, w, h);
    let min = 255, max = 0; for (let i = 0; i < loch.length; i++) if (loch[i]) { min = Math.min(min, d[i * 4 + 1]); max = Math.max(max, d[i * 4 + 1]); }
    expect(min, 'kein dunkler Ziegel in der Wand').toBeGreaterThan(150); expect(max).toBeLessThan(200);
    expect(flecken(d, loch, loch, w, h)).toEqual([]);
  });

  test('Auffüllen: Ein fremdes Muster und ein verwischter Fleck fallen der Selbstkontrolle auf', () => {
    const fremd = wandMitLoch(); for (let y = 0; y < fremd.h; y++) for (let x = 0; x < fremd.w; x++) if (fremd.drin(x, y)) { const g = fremd.ziegel(x, y); fremd.d.set([g, g, g, 255], (y * fremd.w + x) * 4); }
    expect(flecken(fremd.d, fremd.loch, fremd.loch, fremd.w, fremd.h)).toMatchObject([{ x0: expect.any(Number) }]);
    const fleck = wandMitLoch(); for (let i = 0; i < fleck.loch.length; i++) if (fleck.loch[i]) fleck.d.set([110, 112, 115, 255], i * 4);
    expect(flecken(fleck.d, fleck.loch, fleck.loch, fleck.w, fleck.h).length).toBe(1);
  });

  // Plakat 1000 × 1400 aus einem gezeichneten Foto mit Text darauf: erkennen, übernehmen, das gesäuberte Foto zurückgeben.
  type Plakat = { grund: string; dunkel: string; formen: number[][][]; schrift: string; zeilen: [string, number, number, number][]; gr: number };
  const gesaeubert = async (page: Page, name: string, P: Plakat, text: Record<string, any>, imFenster?: (dlg: Locator) => Promise<void>) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    const dlg = await ausBildDialog(page);
    const bild = await page.evaluate((P: Plakat) => {
      const c = document.createElement('canvas'); c.width = 1000; c.height = 1400; const x = c.getContext('2d');
      x.fillStyle = P.grund; x.fillRect(0, 0, 1000, 1400); x.fillStyle = P.dunkel; for (const f of P.formen) { x.beginPath(); f.forEach(([a, b]) => x.lineTo(a, b)); x.fill(); }
      x.textBaseline = 'top'; x.fillStyle = P.schrift; x.font = `700 ${P.gr}px sans-serif`; for (const [t, a, b, w] of P.zeilen) x.fillText(t, a, b, w);
      return c.toDataURL('image/jpeg', .93).split(',')[1];
    }, P);
    const erkennung = umrechnen({ kontext: { branche: 'Immobilien', art: 'Plakat', stil: 'klar', aufbau: '' }, name, hinweis: '', hintergrund_art: 'farbe', hintergrund: '#ffffff', verlauf: '', farben: {}, elemente: [
      { art: 'bild', links: 0, oben: 0, rechts: 1000, unten: 1400, beschreibung: 'Haus', freistellen: false, ecken: 0, feld: '' },
      { art: 'text', beispiel: '', schriftart: 'Figtree', rolle: 'titel', gewicht: 700, ausrichtung: 'left', vertikal: 'mitte', grossbuchstaben: false, drehung: 0, farbe: P.schrift, hinterlegt: '', feld: '', text: P.zeilen.map(z => z[0]).join('\n'), ...text },
    ] }, 1000, 1400);
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ json: { erkennung, rest: 49 }, headers: CORS }));
    await dateiWaehlen(dlg, 'plakat.jpg', bild);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-kontext')).toContainText('Immobilien'); await imFenster?.(dlg);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    return (await letzteVorlage(page, name)).hoch.find((e: any) => e.typ === 'bild').bild as string;
  };
  // Grünwert und Rotstich eines Ausschnitts (Maße des Plakats).
  const ausschnitt = (page: Page, foto: string, kasten: number[]) => page.evaluate(async ([b, k]: [string, number[]]) => {
    const i = new Image(); i.src = b; await i.decode(); const c = document.createElement('canvas'); c.width = 1000; c.height = 1400; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 1000, 1400);
    const d = x.getImageData(k[0], k[1], k[2], k[3]).data, hell: number[] = []; let rot = 0; for (let j = 0; j < d.length; j += 4) { hell.push(d[j + 1]); if (d[j] > d[j + 1] + 60) rot++; } return { hell, rot };
  }, [foto, kasten] as [string, number[]]);

  test('Foto: Wo Text über dem Dachfirst lag, bleibt die Kante scharf', async ({ page }) => {
    const foto = await gesaeubert(page, 'First', { grund: '#b9cfea', dunkel: '#23272e', formen: [[[0, 700], [1000, 700], [1000, 1400], [0, 1400]]], schrift: '#d0201a', gr: 90, zeilen: [['HAUSVERKAUF', 100, 655, 800]] },
      { links: 95, oben: 655, rechts: 905, unten: 735, zeilenhoehe: 80, grossbuchstaben: true });
    const m = await ausschnitt(page, foto, [90, 620, 820, 160]);
    expect(m.rot, 'kein Rest der roten Schrift').toBe(0);
    expect(m.hell.filter(v => v > 70 && v < 175).length / 820, 'höchstens ein paar Punkte Übergang je Spalte zwischen Himmel und Dach').toBeLessThan(6);
  });

  test('Foto: Ein Dach neben einer kurzen letzten Zeile bleibt stehen', async ({ page }) => {
    // Die lange Zeile macht den Kasten breit, darum ragt die Dachkante rechts unten hinein. Ihre Sparren sind so groß und so dunkel wie Buchstaben.
    const sparren = [652, 666, 680].map(y => [[374, y], [388, y], [388, y + 9], [374, y + 9]]);
    const foto = await gesaeubert(page, 'Spitze', { grund: '#a9c3e6', dunkel: '#2b3036', formen: [...sparren, [[396, 700], [1000, 700], [1000, 1400], [396, 1400]]], schrift: '#33353a', gr: 36,
      zeilen: [['Preise und Zielgruppen klären', 100, 500, 560], ['Marketing im Internet auf der', 100, 550, 560], ['Website und in Börsen', 100, 600, 560], ['für Immobilien', 100, 650, 560]] },
      { links: 95, oben: 496, rechts: 622, unten: 696, zeilenhoehe: 50, rolle: 'text' });
    for (const y of [652, 666, 680]) expect(Math.max(...(await ausschnitt(page, foto, [377, y + 3, 8, 4])).hell), 'die Dachkante ist noch da').toBeLessThan(90);
    expect((await ausschnitt(page, foto, [95, 495, 262, 200])).hell.filter(v => v < 120).length, 'die Schrift ist weg').toBe(0);
  });

  test('Lesbarkeit: kleine, dünne Schrift wird kräftiger und so groß, wie Platz ist', () => {
    const t = (id: string, x: number, w: number, gr: number, o = {}): any => ({ id, typ: 'text', text: 'Professionelle Objektaufnahme und Vermarktung', x, y: 20, w, h: 20, gr, gewicht: 300, zeilenabstand: 1.5, rolle: 'text', schriftart: 'Figtree', farbe: '#8a8a8a', anim: 'keine', start: 0, dauer: 1, ...o });
    const [links, rechts, gedreht, titel, qr] = lesbar([t('a', 5, 36, 2.1), t('b', 52, 36, 2.3), t('c', 2, 5, 1.6, { drehung: -90, y: 90, h: 2 }), t('d', 5, 60, 5, { rolle: 'titel', y: 5, h: 8 }), { ...t('e', 90, 8, 2), typ: 'qr' }], () => [255, 255, 255]);
    // Zwei Spalten werden gleich groß, bleiben gleich hoch und stoßen nirgends an.
    expect(links.gr).toBe(rechts.gr); expect(links.gr).toBeGreaterThanOrEqual(2.2); expect([links.h, rechts.h]).toEqual([20, 20]); expect(links.zeilenabstand).toBeLessThan(1.5);
    expect(links.x + links.w).toBeLessThan(52); expect(rechts.x + rechts.w).toBeLessThan(90);
    expect([links.gewicht, titel.gewicht, gedreht.gewicht]).toEqual([500, 400, 300]); expect(titel.gr).toBe(5); expect(qr.w).toBe(8);
    const rgb = [1, 3, 5].map(i => parseInt(links.farbe.slice(i, i + 2), 16)); expect(kontrast(rgb, [255, 255, 255])).toBeGreaterThanOrEqual(7);
    expect(kraeftiger('primaer', [255, 255, 255]), 'Markenfarben bleiben').toBe('primaer'); expect(kraeftiger('#ffffff', [0, 152, 186])).toBe('#ffffff');
    expect(lesbarBis([links])).toBe(2.5); expect(lesbarBis([t('a', 5, 36, 4)])).toBeNull();
  });

  test('Vorschau: Hinweis, wenn die Schrift trotzdem klein bleibt', async ({ page }) => {
    await gesaeubert(page, 'Klein', { grund: '#f4f4f4', dunkel: '#203040', formen: [[[0, 900], [1000, 900], [1000, 1400], [0, 1400]]], schrift: '#33353a', gr: 17, zeilen: [['Professionelle Objektaufnahme und Beratung', 100, 300, 400], ['in Ihrer Nähe', 100, 324, 120]] },
      { links: 98, oben: 298, rechts: 502, unten: 345, zeilenhoehe: 24, rolle: 'text' }, async dlg => { await expect(dlg.locator('.ab-klein')).toContainText(/nur bis etwa [\d,]+ Meter gut zu lesen/); });
  });

  test('Vorschau: so fein wie das Display, kein Hinweis bei lesbarer Schrift', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'devicePixelRatio', { get: () => 3 }));   // wie auf einem Handy
    const dlg = await maklerErkennen(page);
    await expect.poll(() => dlg.locator('canvas.ab-bild').evaluate((c: HTMLCanvasElement) => c.width / c.getBoundingClientRect().width)).toBeCloseTo(3, 1);
    await expect(dlg.locator('.ab-klein')).toHaveCount(0);
  });

  // Selbstkontrolle: schlichtes Plakat (hier gezeichnet). nachbessern = was der Server auf die Nachbesserung antwortet.
  const aktionErkennen = async (page: Page, erste: (roh: any) => any, nachbessern?: (roh: any) => any, zugedeckt = false) => {
    await angemeldet(page, { pro: true, admin: true, grenze: null });
    const dlg = await ausBildDialog(page);
    const bild = await page.evaluate(zugedeckt => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const x = c.getContext('2d');
      // Ein Foto, das zwei Flächen fast ganz verdecken: Links ist es dunkel, rechts hell, dazwischen kann niemand wissen, was dort war.
      if (zugedeckt) { x.fillStyle = '#101418'; x.fillRect(0, 0, 800, 900); x.fillStyle = '#f0f0f0'; x.fillRect(800, 0, 800, 900); x.fillStyle = '#c0392b'; x.fillRect(20, 20, 1560, 430); x.fillStyle = '#22303c'; x.fillRect(20, 450, 1560, 430); return c.toDataURL('image/jpeg', .93).split(',')[1]; }
      x.fillStyle = '#f4efe4'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#c0392b'; x.fillRect(0, 700, 1600, 200);
      x.textBaseline = 'top'; x.fillStyle = '#22303c'; x.font = '700 190px sans-serif'; x.fillText('SCHLUSSVERKAUF', 60, 120, 1480);
      x.fillStyle = '#ffffff'; x.font = '700 90px sans-serif'; x.fillText('Alles muss raus', 60, 755); return c.toDataURL('image/jpeg', .93).split(',')[1];
    }, zugedeckt);
    const T = (l: number, o: number, r: number, u: number, text: string, farbe: string) => ({ art: 'text', links: l, oben: o, rechts: r, unten: u, text, beispiel: '', schriftart: 'Figtree', rolle: 'titel', zeilenhoehe: u - o, gewicht: 700, ausrichtung: 'left', vertikal: 'mitte', grossbuchstaben: false, drehung: 0, farbe, hinterlegt: '', feld: '' });
    const roh = { kontext: { branche: 'Einzelhandel', art: 'Aktionsplakat', stil: 'schlicht', aufbau: '' }, name: 'Schluss', hinweis: '', hintergrund_art: 'farbe', hintergrund: '#f4efe4', verlauf: '', farben: {}, elemente: [
      { art: 'flaeche', links: 0, oben: 700, rechts: 1600, unten: 900, fuellung: '#c0392b', ecken: 0, deckkraft: 1 }, T(60, 130, 1540, 300, 'SCHLUSSVERKAUF', '#22303c'), T(60, 760, 720, 850, 'Alles muss raus', '#ffffff')] };
    const anfragen: any[] = [], zeig = (r: any) => umrechnen(structuredClone(r), 1600, 900), eins = erste(structuredClone(roh));
    await page.route(FUNKTION, async r => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      const a = r.request().postDataJSON(); anfragen.push(a);
      if (!a.korrektur) return r.fulfill({ json: { erkennung: zeig(eins), roh: eins, analyse: 'a-1', kosten: 17.4, rest: null }, headers: CORS });
      const k = nachbessern?.(structuredClone(roh)); if (!k) return r.fulfill({ status: 502, json: { fehler: 'KI_FEHLER', text: 'Nachbessern ging nicht: Test' }, headers: CORS });
      return r.fulfill({ json: { erkennung: zeig(k), roh: k, geaendert: true, kosten: 17.4 + 8 * (anfragen.length - 1) }, headers: CORS });
    });
    await dateiWaehlen(dlg, 'aktion.jpg', bild);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.locator('.ab-pruefung')).toBeVisible();
    return { dlg, anfragen };
  };
  const ohneTitel = (r: any) => ({ ...r, elemente: r.elemente.filter((e: any) => e.text !== 'SCHLUSSVERKAUF') });

  test('Selbstkontrolle: gutes Ergebnis braucht keine zweite KI-Anfrage', async ({ page }) => {
    const { dlg, anfragen } = await aktionErkennen(page, r => r);
    await expect(dlg.locator('.ab-pruefung')).toHaveText(/^Selbst geprüft: (9\d|100) % Übereinstimmung mit dem Original\. KI-Kosten etwa 17 Cent\.$/);
    expect(anfragen.length).toBe(1);
  });

  test('Selbstkontrolle: schlecht ergänztes Foto steht als Hinweis da und kostet keine Runde', async ({ page }) => {
    const F = (oben: number, unten: number, fuellung: string) => ({ art: 'flaeche', links: 20, oben, rechts: 1580, unten, fuellung, ecken: 0, deckkraft: 1 });
    const { dlg, anfragen } = await aktionErkennen(page, r => ({ ...r, elemente: [{ art: 'bild', links: 0, oben: 0, rechts: 1600, unten: 900, beschreibung: 'Foto', freistellen: false, ecken: 0, feld: '' }, F(20, 450, '#c0392b'), F(450, 880, '#22303c')] }), undefined, true);
    await expect(dlg.locator('.ab-pruefung')).toContainText('An einer Stelle ist das Foto hinter Text oder QR-Code nur ungefähr ergänzt.');
    await expect(dlg.locator('.ab-pruefung')).not.toContainText('100 %'); await expect(dlg.locator('.ab-pruefung')).not.toContainText('weichen noch ab');
    expect(anfragen.length).toBe(1);
  });

  test('Selbstkontrolle: fehlt die Überschrift, bessert die KI genau dort nach', async ({ page }) => {
    const { dlg, anfragen } = await aktionErkennen(page, ohneTitel, r => r);
    await expect(dlg.locator('.ab-pruefung')).toContainText('1-mal nachgebessert'); await expect(dlg.locator('.ab-pruefung')).toContainText('KI-Kosten etwa 25 Cent');
    expect(anfragen.length, 'nach der guten Runde ist Schluss').toBe(2);
    // Die KI bekommt das Original, den Nachbau, ihre erste Antwort und die Stelle, an der etwas fehlt (Überschrift: 60 bis 1540 von 1600, im gesendeten Bild größer).
    const { korrektur: k, bild, breite } = anfragen[1], s = breite / 1600;
    expect(bild).toBe(anfragen[0].bild); expect(k.analyse).toBe('a-1'); expect(k.roh.elemente.length).toBe(2); expect(k.nachbau.length).toBeGreaterThan(5000);
    const [l, o, r, u] = k.stellen[0]; expect(l / s).toBeLessThan(150); expect(r / s).toBeGreaterThan(1400); expect(o / s).toBeGreaterThan(60); expect(u / s).toBeLessThan(380);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    expect((await letzteVorlage(page, 'Schluss')).quer.map((e: any) => e.text || e.typ)).toEqual(['form', 'SCHLUSSVERKAUF', 'Alles muss raus']);
  });

  test('Selbstkontrolle: bringt die Runde nichts, ist Schluss und das bessere Ergebnis bleibt', async ({ page }) => {
    const { dlg, anfragen } = await aktionErkennen(page, ohneTitel, r => ({ ...r, hintergrund: '#101010', elemente: [] }));
    await expect(dlg.locator('.ab-pruefung')).toContainText('Einige Stellen weichen noch ab'); await expect(dlg.locator('.ab-pruefung')).not.toContainText('nachgebessert');
    expect(anfragen.length).toBe(2);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    expect((await letzteVorlage(page, 'Schluss')).quer.map((e: any) => e.text || e.typ)).toEqual(['form', 'Alles muss raus']);
  });

  test('Selbstkontrolle: geht das Nachbessern schief, bleibt das erste Ergebnis', async ({ page }) => {
    const { dlg, anfragen } = await aktionErkennen(page, ohneTitel);
    await expect(dlg.locator('.ab-ergebnis')).toContainText('2 Ebenen'); await expect(dlg.getByRole('alert')).toHaveCount(0);
    expect(anfragen.length).toBe(2);
  });

  test('Aufteilung: rutscht ein Text aus seiner Fläche oder auf einen anderen, fällt das auf', () => {
    const el = (id: string, typ: string, x: number, y: number, w: number, h: number) => ({ id, typ, x, y, w, h }) as any, original = [el('b', 'form', 0, 5, 70, 15), el('t', 'text', 10, 8, 40, 10), el('u', 'text', 10, 25, 40, 10)];
    const mit = (id: string, neu: object) => original.map(e => e.id === id ? { ...e, ...neu } : e);
    expect(verrutscht(original, original)).toBe(false);
    expect(verrutscht(original.map(e => ({ ...e, y: e.y * .8, h: e.h * .8 })), original), 'alles gleichmäßig gestaucht').toBe(false);
    expect(verrutscht(mit('t', { y: 14 }), original), 'Überschrift ragt unten aus dem Balken').toBe(true);
    expect(verrutscht(mit('u', { x: 12, y: 12 }), original), 'zwei Texte übereinander').toBe(true);
  });

  test('Selbstkontrolle: Nachbesserung ersetzt, löscht und ergänzt, die Kosten bleiben unter der Grenze', () => {
    const e = (text: string) => ({ art: 'text', text }), roh = { name: 'A', hintergrund_art: 'farbe', hintergrund: '#ffffff', verlauf: '', elemente: [e('1'), e('2'), e('3')] }, grund = { hintergrund_art: 'farbe', hintergrund: '#ffffff', verlauf: '' };
    const k = korrigieren(roh, { ...grund, befund: '', loeschen: [3], elemente: [{ nr: 2, ueber: 0, ...e('zwei') }, { nr: 0, ueber: 1, ...e('neu') }, { nr: 0, ueber: 0, ...e('unten') }] });
    expect(k.geaendert).toBe(true); expect(k.roh.elemente).toEqual([e('unten'), e('1'), e('neu'), e('zwei')]); expect(k.roh.name).toBe('A');
    expect(korrigieren(roh, { ...grund, befund: 'passt', loeschen: [], elemente: [] }).geaendert).toBe(false);
    // 50 Cent: Eingabe und die längste erlaubte Antwort zusammen liegen nie darüber, ist zu wenig übrig, gibt es keine Antwort mehr.
    for (const modell of ['claude-opus-5-6', 'claude-sonnet-5-6', 'unbekannt']) { const ein = eingabe([[2576, 1449]], 9000); expect(kosten(modell, ein, maxAntwort(modell, ein, 50, 99999))).toBeLessThanOrEqual(50); expect(maxAntwort(modell, ein, .5, 16000)).toBe(0); }
  });

  // Text, wie ihn die KI meldet (Pixel), mit üblichen Werten für alles, was im Test keine Rolle spielt.
  const roherText = (l: number, o: number, r: number, u: number, text: string, zeilenhoehe: number, x = {}) => ({ art: 'text', links: l, oben: o, rechts: r, unten: u, text, beispiel: '', schriftart: 'Figtree', rolle: 'text', zeilenhoehe, gewicht: 400, ausrichtung: 'left', vertikal: 'oben', grossbuchstaben: false, drehung: 0, farbe: '#000000', hinterlegt: '', feld: '', ...x });
  const rohesBild = (l: number, o: number, r: number, u: number, beschreibung: string, freistellen = true) => ({ art: 'bild', links: l, oben: o, rechts: r, unten: u, beschreibung, freistellen, ecken: 0, feld: '' });
  const roheFlaeche = (l: number, o: number, r: number, u: number, fuellung: string) => ({ art: 'flaeche', links: l, oben: o, rechts: r, unten: u, fuellung, ecken: 0, deckkraft: 1 });
  const roheAntwort = (name: string, art: string, hintergrund: string, elemente: object[], x = {}) => ({ kontext: { branche: 'Bäckerei', art: 'Plakat', stil: '', aufbau: '' }, name, hinweis: '', hintergrund_art: art, hintergrund, verlauf: '', farben: {}, elemente, ...x });

  test('Hinweis an die KI: nur eine Karte aus dem Bild wird zur Vorlage', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    const dlg = await ausBildDialog(page);
    // Bildschirmfoto einer Webseite: dunkler Grund, eine weiße Karte mit Foto und Text, daneben angeschnitten die nächste.
    const bild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 600; c.height = 1300; const x = c.getContext('2d'); x.fillStyle = '#101010'; x.fillRect(0, 0, 600, 1300);
      for (const l of [40, 540]) { x.fillStyle = '#ffffff'; x.fillRect(l, 300, 460, 640); const g = x.createLinearGradient(l, 300, l + 460, 650); g.addColorStop(0, '#2b5f9e'); g.addColorStop(1, '#e0a040'); x.fillStyle = g; x.fillRect(l, 300, 460, 340); }
      x.textBaseline = 'top'; x.fillStyle = '#ffffff'; x.font = '700 50px sans-serif'; x.fillText('UNSERE KURSE', 40, 180); x.fillStyle = '#000000'; x.font = '700 44px sans-serif'; x.fillText('HEALTH', 70, 690); x.fillText('POWER', 570, 690);
      x.font = '400 24px sans-serif'; x.fillText('Kurse für mehr Gesundheit', 70, 780); return c.toDataURL('image/jpeg', .93).split(',')[1];
    });
    // Die Überschrift sitzt absichtlich falsch, damit auch die Nachbesserung den Ausschnitt und den Hinweis bekommt.
    const anfragen: any[] = [];
    await page.route(FUNKTION, async r => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      const a = r.request().postDataJSON(), s = anfragen.length ? 0 : a.breite / 600; anfragen.push(a); if (a.korrektur) return r.fulfill({ status: 502, json: { fehler: 'KI_FEHLER', text: 'x' }, headers: CORS });
      const mal = (e: any) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, ['links', 'oben', 'rechts', 'unten', 'zeilenhoehe'].includes(k) ? Math.round(v as number * s) : v]));
      const roh = roheAntwort('Health', 'farbe', '#ffffff', [rohesBild(40, 300, 500, 640, 'Kursfoto', false), roherText(70, 850, 262, 890, 'HEALTH', 44, { rolle: 'titel', gewicht: 700 }), roherText(70, 780, 370, 808, 'Kurse für mehr Gesundheit', 26), roherText(570, 690, 600, 730, 'POWER', 44)].map(mal),
        { ausschnitt: mal({ links: 40, oben: 300, rechts: 500, unten: 940 }) });
      return r.fulfill({ json: { erkennung: umrechnen(roh, a.breite, a.hoehe), roh, analyse: 'a-1', kosten: 9, rest: 49 }, headers: CORS });
    });
    await dateiWaehlen(dlg, 'kurse.jpg', bild);
    await dlg.getByLabel('Hinweis an die KI (optional)').fill('Nur die Karte „Health“ übernehmen');
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.getByText('Original, dieser Ausschnitt')).toBeVisible();
    await expect(dlg.getByLabel('Hinweis an die KI (optional)'), 'bleibt für den nächsten Versuch stehen').toHaveValue('Nur die Karte „Health“ übernehmen');
    expect(anfragen.length).toBe(2); expect(anfragen[0].wunsch).toBe('Nur die Karte „Health“ übernehmen'); expect(anfragen[1].wunsch).toBe(anfragen[0].wunsch);
    // Nachgebessert wird am Ausschnitt: Das Bild hat die Form der Karte, und die Kästen der ersten Antwort passen dazu.
    const b = anfragen[1]; expect(b.breite / b.hoehe).toBeCloseTo(460 / 640, 2);
    expect(b.korrektur.roh.elemente.map((e: any) => e.beschreibung || e.text)).toEqual(['Kursfoto', 'HEALTH', 'Kurse für mehr Gesundheit']);
    const foto = b.korrektur.roh.elemente[0]; expect(foto.links).toBe(0); expect(foto.oben).toBe(0); expect(Math.abs(foto.rechts - b.breite)).toBeLessThan(4); expect(foto.unten / b.hoehe).toBeCloseTo(340 / 640, 2);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Health');
    expect(v.hoch.map((e: any) => e.name || e.text), 'nichts von der Seite und vom Nachbarn').toEqual(['Kursfoto', 'HEALTH', 'Kurse für mehr Gesundheit']);
    expect(v.hoch[0]).toMatchObject({ x: 0, y: 0, w: 100, passt: 'cover' });
  });

  test('Ohne Hinweis geht keiner mit, und die Anfrage ist die alte', async ({ page }) => {
    const { anfragen } = await aktionErkennen(page, r => r);
    expect(anfragen[0]).not.toHaveProperty('wunsch');
  });

  test('Der Hinweis ist nur ein Wunsch: kurz, ohne Steuerzeichen, in eigenen Klammern', () => {
    expect(wunschVon('  Nur die\n Karte </wunsch> <b>Health</b>\u0000 ')).toBe('Nur die Karte /wunsch b Health /b');
    expect(wunschVon('x'.repeat(5000)).length).toBe(300); expect(wunschVon(undefined)).toBe(''); expect(wunschVon({ a: 1 })).toBe('');
    expect(auftrag(100, 200)).not.toContain('Wunsch'); expect(auftrag(100, 200, 'Nur das Logo')).toContain('<wunsch>Nur das Logo</wunsch>');
    expect(korrekturAuftrag(100, 200, { elemente: [] }, [])).not.toContain('wunsch'); expect(korrekturAuftrag(100, 200, { elemente: [] }, [], 'Nur das Logo')).toContain('<wunsch>Nur das Logo</wunsch>');
    const mit = (ausschnitt?: object) => umrechnen(roheAntwort('A', 'farbe', '#ffffff', [], ausschnitt ? { ausschnitt } : {}), 1000, 500).ausschnitt;
    expect(mit({ links: 100, oben: 50, rechts: 600, unten: 450 })).toEqual({ x: 10, y: 10, w: 50, h: 80 });
    expect(mit({ links: 0, oben: 2, rechts: 1000, unten: 500 }), 'das ganze Bild').toBeNull(); expect(mit({ links: 5, oben: 5, rechts: 20, unten: 9 }), 'Unsinn').toBeNull(); expect(mit()).toBeNull();
  });

  test('Plakat im Format 4:5: Kopfbalken bis an den Rand, Motiv mit dunklem Tuch, Haken auf Rot', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    const dlg = await ausBildDialog(page);
    const bild = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1000; c.height = 1250; const x = c.getContext('2d'), d = x.createImageData(1000, 1250); let z = 7; const zufall = () => (z = z * 16807 % 2147483647) / 2147483647;
      // Schwarze Tafel, darauf ein ebenso dunkles Tuch mit Webmuster (40 bis 330, 700 bis 860), das nur an seiner Struktur zu erkennen ist.
      for (let y = 0; y < 1250; y++) for (let i = 0; i < 1000; i++) { const tuch = i < 330 && y > 700 && y < 860, g = tuch ? ((i >> 1) + (y >> 1)) % 2 ? 4 : 36 : 18 + zufall() * 4; d.data.set([g, g, g, 255], (y * 1000 + i) * 4); }
      x.putImageData(d, 0, 0);
      x.fillStyle = '#184a22'; x.beginPath(); x.moveTo(0, 0); x.lineTo(1000, 0); x.lineTo(1000, 140); x.lineTo(0, 175); x.fill();
      // Das Gebäck: am linken Rand angeschnitten, oben hell, unten so dunkel, dass es sich kaum abhebt, mit Salzkörnern.
      const g = x.createLinearGradient(0, 400, 0, 760); g.addColorStop(0, '#d98a3c'); g.addColorStop(.55, '#a8612a'); g.addColorStop(1, '#4a2c16'); x.fillStyle = g; x.beginPath(); x.ellipse(150, 580, 190, 180, 0, 0, 7); x.fill();
      x.fillStyle = '#fff6e0'; for (let k = 0; k < 40; k++) x.fillRect(30 + (k * 53) % 240, 620 + (k * 37) % 110, 3, 3);
      x.fillStyle = '#e10711'; x.fillRect(500, 700, 440, 400); x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.beginPath(); x.arc(580, 780, 36, 0, 7); x.stroke(); x.beginPath(); x.moveTo(564, 781); x.lineTo(576, 793); x.lineTo(598, 768); x.stroke();
      x.textBaseline = 'top'; x.fillStyle = '#ffffff'; x.font = '700 60px sans-serif'; x.fillText('FRISCH', 60, 40);
      x.font = '700 40px sans-serif'; ['Faire Preise', 'Überall', 'HYROX Partner'].forEach((t, i) => x.fillText(t, 500, 260 + i * 130)); x.font = '400 36px sans-serif'; x.fillText('Kündbar', 640, 762); x.fillStyle = '#6cb00a'; x.beginPath(); x.ellipse(250, 1060, 130, 170, 0, 0, 7); x.fill();
      return c.toDataURL('image/jpeg', .95).split(',')[1];
    });
    const weiss = { farbe: '#ffffff' }, titel = { ...weiss, rolle: 'titel', gewicht: 700 };
    const erkennung = umrechnen(roheAntwort('Tafel', 'struktur', '#141414', [rohesBild(0, 0, 1000, 176, 'Kopfbalken'), roherText(58, 42, 290, 92, 'FRISCH', 60, titel), rohesBild(0, 395, 345, 870, 'Gebäck auf Tuch'), roheFlaeche(500, 700, 940, 1100, '#e10711'), rohesBild(538, 738, 622, 822, 'Haken'),
      roherText(497, 262, 745, 300, 'Faire Preise', 40, titel), roherText(497, 386, 650, 432, 'Überall', 40, titel), roherText(497, 520, 790, 560, 'HYROX Partner', 42, titel), roherText(638, 764, 780, 800, 'Kündbar', 38, weiss), rohesBild(118, 888, 382, 1232, 'Blatt')]), 1000, 1250);
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ json: { erkennung, rest: 49 }, headers: CORS }));
    await dateiWaehlen(dlg, 'tafel.jpg', bild);
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    const v = await letzteVorlage(page, 'Tafel'), el = (n: string) => v.hoch.find((e: any) => (e.name || e.text) === n);
    expect(el('Kopfbalken'), 'auf der höheren Folie kein Streifen über dem Balken').toMatchObject({ x: 0, y: 0, w: 100 });
    const kopf = el('Kopfbalken'), frisch = el('FRISCH'); expect(frisch.y).toBeGreaterThan(kopf.y); expect(frisch.y + frisch.h).toBeLessThan(kopf.y + kopf.h);
    // Gleichartige Überschriften: eine Größe, eine linke Kante.
    const t = ['Faire Preise', 'Überall', 'HYROX Partner'].map(el); expect(new Set(t.map(e => e.gr)).size).toBe(1); expect(new Set(t.map(e => e.x)).size).toBe(1);
    // Ausgeschnittene Bilder Punkt für Punkt, an ihrer Stelle im Original (px). dpr 1: Ausschnitt und Original haben denselben Maßstab.
    const punkte = (bild: string, orte: number[][]) => page.evaluate(async ([b, orte]) => {
      const i = new Image(); i.src = b as string; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let weiss = 0, rot = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200) { if (d[k + 1] > 200) weiss++; else if (d[k] > 150 && d[k + 1] < 60) rot++; }
      return { w: i.width, h: i.height, weiss, rot, p: (orte as number[][]).map(([a, b]) => [...x.getImageData(a, b, 1, 1).data]) };
    }, [bild, orte] as const);
    const haken = await punkte(el('Haken').bild, []);
    expect(haken.rot, 'das rote Feld ist Grund, nicht Teil des Hakens (einzelne verwischte Randpunkte sind erlaubt)').toBeLessThan(30); expect(haken.weiss, 'der Ring hat seine volle Stärke (7 px)').toBeGreaterThan(1300);
    const gebaeck = el('Gebäck auf Tuch'); expect(gebaeck.x, 'links weiter angeschnitten').toBe(0);
    const o = 400 - 3, m = await punkte(gebaeck.bild, [[150, 740 - o], [60, 830 - o], [300, 820 - o], [330, 430 - o]]);
    expect(m.w).toBeGreaterThan(320); expect(m.h).toBeGreaterThan(450);
    expect(m.p[0][3], 'dunkle Unterseite').toBeGreaterThan(240); expect(m.p[1][3], 'Tuch links').toBeGreaterThan(240); expect(m.p[2][3], 'Tuch rechts').toBeGreaterThan(240); expect(m.p[3][3], 'daneben ist es frei').toBe(0);
    // Um die Salzkörner herum bleibt das Gebäck braun, ohne schwarze Kästchen.
    const schwarz = await page.evaluate(async b => { const i = new Image(); i.src = b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(40, 222, 200, 90).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 45) n++; return n; }, gebaeck.bild);
    expect(schwarz).toBe(0);
  });

  test('Angleichen: nur gleichartige Texte bekommen dieselbe Größe und Kante', () => {
    const t = (gr: number, mx: number, x = {}) => ({ e: { ausrichtung: 'left' }, titel: true, gross: false, schriftart: 'Figtree', gewicht: 700, zh: 48, grad: 0, gr, mx, bw: 200, B: 10, ...x });
    const a = t(40, 300), b = t(46, 304), c = t(45, 298), absatz = t(38, 302, { titel: false }), gross = t(50, 600, { zh: 70 }), mitte = t(44, 303, { e: { ausrichtung: 'center' } });
    angleichen([a, b, c, absatz, gross, mitte]);
    expect(a.gr).toBe(b.gr); expect(b.gr).toBe(c.gr); expect(a.gr).toBeGreaterThanOrEqual(44); expect(a.gr, 'kein Text wächst um mehr als 15 %').toBeLessThanOrEqual(46);
    expect(new Set([a, b, c, absatz].map(e => e.mx)).size, 'eine Linie').toBe(1); expect(absatz.gr).toBe(38); expect(gross).toMatchObject({ gr: 50, mx: 600 }); expect(mitte.mx).toBe(303);
  });

  test('Dauert die KI zu lange, steht das im Ergebnisfeld', async ({ page }) => {
    await angemeldet(page, { pro: true, grenze: 50, genutzt: 0 });
    await page.route(FUNKTION, r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.fulfill({ status: 504, json: { fehler: 'KI_ZU_LANGE', text: 'x' }, headers: CORS }));
    const dlg = await ausBildDialog(page);
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.jpg');
    await dlg.getByRole('button', { name: /^Mit KI erkennen/ }).click();
    await expect(dlg.getByRole('alert')).toHaveText('Die KI hat für dieses Bild zu lange gebraucht. Bitte noch einmal versuchen.');
  });

  test('Anleitung der KI passt zum Designer: gleiche Schriften, Pixel werden Prozent', async ({ page }) => {
    await vorlagen(page);
    await page.locator('.werkzeuge').getByRole('button', { name: 'Text', exact: true }).click();
    const auswahl = (await page.getByLabel('Schriftart').locator('option').evaluateAll(os => os.map(o => (o as HTMLOptionElement).value))).filter(Boolean);
    expect(Object.keys(SCHRIFT_HILFE).sort(), 'SCHRIFT_HILFE (Edge Function) = SCHRIFTEN (shared/marke.ts)').toEqual(auswahl.sort());
    // Das Schema stellt den Kontext vor die Elemente: Erst verstehen, dann zerlegen.
    expect((SCHEMA as any).required[0]).toBe('kontext');
    const a = umrechnen({ kontext: { branche: 'Immobilien', art: 'Objektangebot', stil: 'hell', aufbau: 'intern' }, name: 'A', hinweis: '', hintergrund_art: 'farbe', hintergrund: '#ffffff', verlauf: '#000000', farben: {},
      elemente: [{ art: 'text', links: 1100, oben: 50, rechts: 100, unten: 150, text: 'Zu\\nverkaufen', beispiel: '', rolle: 'titel', zeilenhoehe: 50, drehung: 0, hinterlegt: '', feld: 'Titel' }] }, 1000, 500);
    expect(a).toMatchObject({ kontext: { branche: 'Immobilien', art: 'Objektangebot', stil: 'hell' }, hinweis: null, verlauf: null });
    expect(JSON.stringify((SCHEMA as any).properties.elemente), 'Klemmen und Klebeband kann die KI als „entfernen“ melden').toContain('entfernen');
    expect(a.elemente[0]).toMatchObject({ x: 10, y: 10, w: 90, h: 20, zeilenhoehe: 10, schrift: 'titel', text: 'Zu\nverkaufen', feld: 'Titel', beispiel: null, hinterlegt: null });
  });
});

test.describe('Vorlage aus Bild auf dem Handy', () => {
  test('Fenster passt aufs Handy, SVG übernehmen geht @handy', async ({ page }) => {
    await page.goto('release/designer.html');
    await page.getByRole('tab', { name: 'Vorlagen' }).click();
    await page.getByRole('button', { name: /^Aus Bild erzeugen/ }).click();
    const dlg = page.getByRole('dialog', { name: /Vorlage aus Bild/ });
    await dlg.getByLabel('Bild oder SVG wählen').setInputFiles('tests/dateien/plakat.svg');
    await dlg.getByRole('button', { name: 'Ebenen übernehmen (ohne KI)' }).click();
    await expect(dlg.locator('.ab-ergebnis')).toContainText('Ebenen');
    const breite = await dlg.evaluate(d => [d.scrollWidth, d.clientWidth, innerWidth, d.getBoundingClientRect().width]);
    expect(breite[0], 'nichts ragt seitlich heraus').toBeLessThanOrEqual(breite[1]);
    expect(breite[3]).toBeLessThanOrEqual(breite[2]);
    await dlg.getByRole('button', { name: 'Als Vorlage übernehmen' }).click();
    await expect(page.locator('.zr[data-ebene]')).toHaveCount(7);
  });

  test('Knöpfe unten stehen sauber, nicht versetzt untereinander @handy', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto('release/designer.html');
    await page.getByRole('tab', { name: 'Vorlagen' }).click();
    await page.getByRole('button', { name: /^Aus Bild erzeugen/ }).click();
    const dlg = page.getByRole('dialog', { name: /Vorlage aus Bild/ });
    // Jede Zeile der Fußleiste füllt die ganze Breite: Hauptknopf oben, die anderen darunter nebeneinander.
    const pruefen = async () => {
      const knoepfe = await dlg.locator('.dlg-fuss > .btn').evaluateAll(bs => bs.map(b => {
        const r = b.getBoundingClientRect(); return { text: b.textContent!.trim(), l: Math.round(r.left), r: Math.round(r.right), o: Math.round(r.top) };
      }));
      const links = Math.min(...knoepfe.map(k => k.l)), rechts = Math.max(...knoepfe.map(k => k.r));
      const zeilen = [...new Set(knoepfe.map(k => k.o))].sort((a, b) => a - b).map(o => knoepfe.filter(k => k.o === o).sort((a, b) => a.l - b.l));
      for (const z of zeilen) {
        expect(z[0].l, `Zeile „${z.map(k => k.text).join(' | ')}“ beginnt links`).toBe(links);
        expect(z[z.length - 1].r, `Zeile „${z.map(k => k.text).join(' | ')}“ reicht bis rechts`).toBe(rechts);
      }
      expect(zeilen[0][0].text).toBe('Als Vorlage übernehmen');
    };
    await pruefen();
    await dlg.getByLabel('Bild oder SVG wählen').first().setInputFiles('tests/dateien/plakat.svg');
    await expect(dlg.getByRole('button', { name: 'Ebenen übernehmen (ohne KI)' })).toBeVisible();
    await pruefen();
    // Die Knöpfe im Ergebnisfeld sind gleich breit.
    const breiten = await dlg.locator('.ab-platz .btn').evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().width)));
    expect(new Set(breiten).size).toBe(1);
  });
});
