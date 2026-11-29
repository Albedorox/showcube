// Partner-Slots: Sendezeit an Werbepartner vermieten, Bericht-Link ohne Login (release/bericht.html).
import { test, expect, nurLinux, bereich, erwarteAufLeinwand, leinwandTexte, uhrAnhalten, uhrVor, nachgestellt, alsJson, SUPA } from './hilfen';
import type { Page } from '@playwright/test';

async function partnerAn(page: Page) {
  await page.goto('release/panel.html?demo');
  await expect(bereich(page, 'Partner')).toHaveCount(0);
  await page.locator('#settings').click();
  await page.getByLabel(/Partner-Slots: Dein Bildschirm verdient mit/).check();
  await expect(page.locator('#toast')).toContainText('Partner-Slots sind an.');
  await expect(page.getByRole('heading', { name: 'Werbepartner', level: 1 })).toBeVisible();
}

test.describe('Partner-Slots', () => {
  test('standardmäßig aus, in den Einstellungen einschalten zeigt „Partner“', async ({ page }) => {
    await partnerAn(page);
    await expect(bereich(page, 'Partner')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Blumen Berger', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fahrschule Ost', level: 2 })).toBeVisible();
    // Wieder ausschalten: der Bereich verschwindet.
    await page.locator('#settings').click();
    await page.getByLabel(/Partner-Slots: Dein Bildschirm verdient mit/).uncheck();
    await expect(page.locator('#toast')).toContainText('Partner-Slots sind aus.');
    await expect(bereich(page, 'Partner')).toHaveCount(0);
  });

  test('Partner pausieren und wieder einschalten', async ({ page }) => {
    await partnerAn(page);
    await page.getByRole('button', { name: 'Pausieren: Fahrschule Ost' }).click();
    await expect(page.getByRole('button', { name: 'Einschalten: Fahrschule Ost' })).toBeVisible();
    await page.getByRole('button', { name: 'Einschalten: Fahrschule Ost' }).click();
    await expect(page.getByRole('button', { name: 'Pausieren: Fahrschule Ost' })).toBeVisible();
  });

  test('neuen Partner anlegen', async ({ page }) => {
    await partnerAn(page);
    await page.getByRole('button', { name: 'Partner hinzufügen' }).click();
    const dlg = page.locator('#dlgWerbung');
    await expect(dlg).toBeVisible();
    await dlg.locator('input[type="text"]').first().fill('Eiscafé Venezia');
    await dlg.getByRole('button', { name: 'Partner anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Eiscafé Venezia', level: 2 })).toBeVisible();
  });

  test('Bericht ansehen: öffnet ohne Login mit den Zahlen des Partners', async ({ page, context }) => {
    await partnerAn(page);
    const karte = page.locator('.wcard', { has: page.getByRole('heading', { name: 'Blumen Berger' }) });
    const [bericht] = await Promise.all([context.waitForEvent('page'), karte.getByRole('link', { name: /Ansehen/ }).click()]);
    await bericht.waitForLoadState();
    await expect(bericht).toHaveURL(/bericht\.html#/);
    await expect(bericht.getByRole('heading', { name: 'Blumen Berger', level: 1 })).toBeVisible();
    await expect(bericht.getByText('Deine Anzeige auf den Bildschirmen von')).toBeVisible();
    await expect(bericht.getByText('Beispielwerte')).toBeVisible();
    // Die Demo hat kein Konto, also auch kein Siegel. Das steht deutlich da.
    await expect(bericht.getByText('Ohne ShowCube-Siegel.')).toBeVisible();
    await expect(bericht).toHaveTitle(/Werbebericht Blumen Berger/);
  });

  test('Bericht-Link kopieren liefert einen Link, der funktioniert', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await partnerAn(page);
    await page.locator('.wcard', { has: page.getByRole('heading', { name: 'Fahrschule Ost' }) }).getByRole('button', { name: 'Bericht-Link' }).click();
    await expect(page.locator('#toast')).toContainText('Bericht-Link für Fahrschule Ost kopiert.');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/bericht\.html#/);
    const neu = await context.newPage();
    await neu.goto(link);
    await expect(neu.getByRole('heading', { name: 'Fahrschule Ost', level: 1 })).toBeVisible();
  });

  test('mit Konto: Bericht-Link kommt mit Siegel vom Server, der Bericht zeigt „Von ShowCube bestätigt“', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // Den Stand der Demo nehmen und als „Server“ ausliefern: Slideshows, Bildschirme, Partner.
    await partnerAn(page);
    const S = JSON.parse((await page.evaluate(() => sessionStorage.getItem('showcube-demo'))) || 'null');
    const fahrschule = S.werbung.partner.find((p: any) => p.name === 'Fahrschule Ost');
    const siegeln: any[] = [];
    await nachgestellt(page);
    await page.route(SUPA + '/rest/v1/**', route => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === '/rest/v1/betriebe' && m === 'GET') return alsJson(route, { name: 'Pizzeria Da Marco', hinweis: null, einstellungen: { werbung: S.werbung, alert: S.alert, marke: S.marke || null, partner: S.partner || [] } });
      if (u.pathname === '/rest/v1/shows' && m === 'GET') return alsJson(route, S.shows.map((sh: any) => ({ daten: sh })));
      // Jede Box meldet ihre Zählung (zustand.werbung). Dann heißt der Bericht „gezählt“.
      if (u.pathname === '/rest/v1/bildschirme_panel') return alsJson(route, S.screens.map((sc: any) => ({ id: sc.id, name: sc.name, standort: sc.place, ausrichtung: sc.orient,
        show_id: sc.show, strom: true, zuletzt: '2026-11-18T10:59:58Z', her: 2, stand: 1, version: '1.4', kennung: '', protokoll: [], gekoppelt: '2026-11-01T09:00:00Z', erstellt: '2026-11-01T09:00:00Z',
        zustand: { werbung: { '2026-11-17': { [fahrschule.id]: 40 }, '2026-11-18': { [fahrschule.id]: 12 } } } })));
      if (u.pathname === '/rest/v1/rpc/bericht_signieren') {
        const a = route.request().postDataJSON(); siegeln.push(a);
        const daten = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ ...a.p_bericht, betrieb: 'Pizzeria Da Marco' })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        return alsJson(route, daten + '.siegel-vom-server');
      }
      return route.fallback();
    });
    await context.route(SUPA + '/rest/v1/rpc/bericht_pruefen', r => alsJson(r, r.request().postDataJSON().p_link.endsWith('.siegel-vom-server')));
    // Anmelden beendet die Demo, danach kommt alles vom „Server“.
    await page.locator('#konto').click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.locator('#toast')).toContainText('Angemeldet.');
    await bereich(page, 'Partner').click();
    await page.locator('.wcard', { has: page.getByRole('heading', { name: 'Fahrschule Ost' }) }).getByRole('button', { name: 'Bericht-Link' }).click();
    await expect(page.locator('#toast')).toContainText('Bericht-Link für Fahrschule Ost kopiert.');
    // Der Server bekommt Betrieb, Partner und die Bildschirme, deren Zählung er selbst nachrechnet.
    expect(siegeln).toHaveLength(1);
    expect(siegeln[0].p_betrieb).toBe('b-1');
    expect(siegeln[0].p_partner).toBe(fahrschule.id);
    expect(siegeln[0].p_bildschirme.length).toBeGreaterThan(0);
    expect(siegeln[0].p_bericht.echt).toBe(true);
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/bericht\.html#[\w-]+\.siegel-vom-server$/);
    const neu = await context.newPage();
    await neu.goto(link);
    await expect(neu.getByRole('heading', { name: 'Fahrschule Ost', level: 1 })).toBeVisible();
    await expect(neu.getByText('Von ShowCube bestätigt.')).toBeVisible();
    await expect(neu.getByText('Erstellt am 18.11.2026 mit dem ShowCube-Konto von Pizzeria Da Marco.')).toBeVisible();
    await expect(neu.getByText('Gezählt von den ShowCube-Boxen')).toBeVisible();
    await expect(neu.getByText('Beispielwerte')).toHaveCount(0);
  });

  test('Bericht mit verändertem Link: „Nicht bestätigt“, und er behauptet nicht, gezählt zu sein', async ({ page, context }) => {
    await context.route(SUPA + '/rest/v1/rpc/bericht_pruefen', r => alsJson(r, false));
    const roh = { v: 1, partner: 'Blumen Berger', betrieb: 'Pizzeria Da Marco', takt: 5, sek: 8, stand: '2026-11-18T11:00:00Z', echt: true, tage: [['2026-11-17', 4000]], bildschirme: [['Theke', 'Laden', 4000]] };
    const daten = btoa(JSON.stringify(roh)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await page.goto('release/bericht.html#' + daten + '.altes-siegel');
    await expect(page.getByRole('alert')).toContainText('Nicht bestätigt. Dieser Link wurde nach dem Erstellen verändert oder stammt nicht von ShowCube.');
    await expect(page.getByText('Gezählt von den ShowCube-Boxen')).toHaveCount(0);
    await expect(page.getByText('Von ShowCube bestätigt')).toHaveCount(0);
  });

  test('Bericht ohne Verbindung zum Server: „Echtheit gerade nicht prüfbar“', async ({ page }) => {
    // Das Internet ist in den Tests gesperrt (tests/hilfen.ts), der Server also nicht erreichbar.
    const roh = { v: 1, partner: 'Blumen Berger', betrieb: 'Pizzeria Da Marco', takt: 5, sek: 8, stand: '2026-11-18T11:00:00Z', echt: true, tage: [['2026-11-17', 40]], bildschirme: [['Theke', 'Laden', 40]] };
    const daten = btoa(JSON.stringify(roh)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await page.goto('release/bericht.html#' + daten + '.siegel');
    await expect(page.getByText('Echtheit gerade nicht prüfbar.')).toBeVisible();
    await expect(page.getByText('Gezählt von den ShowCube-Boxen')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Blumen Berger', level: 1 })).toBeVisible();
  });

  test('kaputter Bericht-Link zeigt einen verständlichen Hinweis', async ({ page }) => {
    await page.goto('release/bericht.html#kaputt');
    await expect(page.getByText('Dieser Bericht-Link ist unvollständig.')).toBeVisible();
  });

  test('gefälschter Bericht-Link mit Schadcode führt nichts aus', async ({ page }) => {
    // Den Link kann jeder bauen. Nichts davon darf als HTML oder Skript auf showcube.de landen.
    const boese = '<img src=x onerror="window.__xss=1">';
    const roh = {
      v: 1, partner: boese, betrieb: 'Café <b>Test</b>', von: '2026-11-01', bis: boese, takt: boese, sek: '"><svg onload="window.__xss=1">',
      stand: '2026-11-18T12:00:00Z', echt: false, tage: [['2026-11-02', 5], [boese, 1]], bildschirme: [[boese, 'Theke', 5]],
      bild: 'x" onerror="window.__xss=1',
    };
    const link = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(roh)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    page.on('dialog', d => d.dismiss());
    await page.goto('release/bericht.html#' + link);
    await expect(page.getByRole('heading', { name: boese, level: 1 })).toBeVisible();
    await expect(page.getByText('Deine Anzeige auf den Bildschirmen von Café <b>Test</b>.')).toBeVisible();
    await expect(page.locator('#app img, #app [onload], #app [onerror]')).toHaveCount(0);
    await page.getByText('Als Tabelle').click();
    await expect(page.locator('details tbody tr')).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  });

  test('Live-Player mischt die Partner-Anzeige zwischen die Folien', async ({ page, context }) => {
    await partnerAn(page);
    await bereich(page, 'Bildschirme').click();
    const [player] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: /Live öffnen/ }).first().click()]);
    await erwarteAufLeinwand(player, 'Mittagstisch');
    await expect.poll(async () => { const t = (await leinwandTexte(player)).join(' '); if (/Frische Tulpen|Führerschein|Werbeplatz/.test(t)) return true; await player.keyboard.press('ArrowRight'); return false; },
      { message: 'Partner-Folie läuft im Player', timeout: 15_000, intervals: [250] }).toBe(true);
  });

  test('Bildvergleich Partner-Bereich', async ({ page }) => {
    nurLinux();
    await uhrAnhalten(page);
    await page.goto('release/panel.html?demo');
    await uhrVor(page, 500);
    await page.locator('#settings').click();
    await page.getByLabel(/Partner-Slots: Dein Bildschirm verdient mit/).check();
    await page.locator('#toast').evaluate(e => e.remove());
    await uhrVor(page, 1_500);
    await expect(page).toHaveScreenshot('partner-uebersicht.png');
  });
});
