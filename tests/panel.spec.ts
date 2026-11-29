// Cloud-Panel (release/panel.html): Demo ohne Konto. Das echte Backend wird in Tests nie angesprochen.
import { test, expect, slideshowOeffnen, nurLinux, bereich, erwarteAufLeinwand, leinwandTexte, uhrAnhalten, uhrVor, nachgestellt, zugang, SUPA } from './hilfen';
import type { Page } from '@playwright/test';

const demo = async (page: Page) => {
  await page.goto('release/panel.html?demo');
  await expect(page.getByRole('heading', { name: 'Bildschirme', level: 1 })).toBeVisible();
};

test.describe('Panel: Start und Demo', () => {
  test('ohne Konto erscheint die Anmeldung mit „Demo ansehen“', async ({ page }) => {
    await page.goto('release/panel.html');
    await expect(page.locator('#start')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anmelden' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Demo ansehen' }).click();
    await expect(page.locator('#demoBar')).toContainText('Nichts wird gespeichert');
    await expect(page.getByRole('heading', { name: 'Bildschirme', level: 1 })).toBeVisible();
  });

  test('Demo zeigt Beispiel-Betriebe und meldet den Ausfall', async ({ page }) => {
    await demo(page);
    await expect(page.getByText('3 von 4 Bildschirmen laufen, 1 ist offline.')).toBeVisible();
    await expect(page.getByText('„Fenster links“ bei Hausmann Immobilien ist offline')).toBeVisible();
    for (const n of ['Theke', 'Schaufenster', 'Fenster links', 'Eingang']) await expect(page.getByRole('heading', { name: n, level: 2 })).toBeVisible();
    await page.getByRole('button', { name: 'Hausmann Immobilien' }).click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
  });

  test('alle Bereiche lassen sich öffnen', async ({ page }) => {
    await demo(page);
    for (const [link, titel] of [['Inhalte', 'Inhalte'], ['Medien', 'Medien'], ['Vorlagen', 'Vorlagen'], ['Bildschirme', 'Bildschirme']]) {
      await bereich(page, link).click();
      await expect(page.getByRole('heading', { name: titel, level: 1 })).toBeVisible();
    }
  });

  test('Befehlsleiste mit Strg + K', async ({ page }) => {
    await demo(page);
    await page.keyboard.press('Control+k');
    const suche = page.locator('#cmdIn');
    await expect(suche).toBeVisible();
    await suche.fill('Inhalte');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Inhalte', level: 1 })).toBeVisible();
  });
});

test.describe('Panel: Inhalte', () => {
  test('Preis ändern, Entwurf sehen, veröffentlichen, im Verlauf zurückholen', async ({ page }) => {
    await demo(page);
    await slideshowOeffnen(page, 'Mittags- und Abendkarte');
    const preis = page.getByLabel('Preis, Zeile 2');
    await expect(preis).toHaveValue('8,90 €');
    await preis.fill('9,40 €');
    await expect(page.getByText('Entwurf', { exact: true })).toBeVisible();
    await expect(page.locator('.changes')).toContainText('1 Gericht geändert');
    await erwarteAufLeinwand(page, '9,40 €');
    await page.locator('.pub').getByRole('button', { name: /veröffentlichen/i }).click();
    await expect(page.locator('#toast')).toContainText('Veröffentlicht');
    await expect(page.locator('.pub').getByText('Veröffentlicht', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: /Verlauf/ }).click();
    await expect(page.locator('.hist li')).not.toHaveCount(0);
  });

  test('Gericht ausblenden und Zeile hinzufügen', async ({ page }) => {
    await demo(page);
    await slideshowOeffnen(page, 'Mittags- und Abendkarte');
    await page.getByRole('button', { name: 'Ausblenden: Salame' }).click();
    await expect(page.getByRole('button', { name: 'Wieder zeigen: Salame' })).toBeVisible();
    await expect(page.locator('.changes')).toContainText('ein- oder ausgeblendet');
    const zeilen = await page.locator('.rows .rw').count();
    await page.getByRole('button', { name: /hinzufügen/ }).first().click();
    await expect(page.locator('.rows .rw')).toHaveCount(zeilen + 1);
  });

  test('Zeitplan: Ruhetag setzen zeigt sich in der Zeitleiste', async ({ page }) => {
    await demo(page);
    await slideshowOeffnen(page, 'Mittags- und Abendkarte');
    await page.getByRole('tab', { name: 'Zeitplan' }).click();
    await expect(page.locator('.tl-bar')).toBeVisible();
    await page.getByLabel('Abend-Folien ab').fill('18:30');
    await page.getByLabel('Abend-Folien ab').blur();
    await expect(page.locator('.changes')).toContainText('Zeitplan');
    const mi = page.getByRole('button', { name: 'Mi ist Ruhetag' });
    await mi.click();
    await expect(page.getByRole('button', { name: 'Mi ist Ruhetag' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('An Ruhetagen bleibt der Bildschirm den ganzen Tag schwarz.')).toBeVisible();
  });
});

test.describe('Panel: Bildschirme', () => {
  test('Sofort-Hinweis auf alle Bildschirme und wieder beenden', async ({ page }) => {
    await demo(page);
    await page.getByRole('button', { name: 'Sofort-Hinweis' }).click();
    const dlg = page.locator('#dlgNotice');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Gleich zurück' }).click();
    await dlg.getByRole('button', { name: 'Jetzt zeigen' }).click();
    await expect(page.locator('#toast')).toContainText('Hinweis läuft auf 4 Bildschirmen bis heute Nacht.');
    await erwarteAufLeinwand(page, 'Gleich zurück');
    await page.locator('#noticeStop').click();
    await expect(page.locator('#toast')).toContainText('beendet');
  });

  test('Live öffnen: Player im zweiten Tab bekommt veröffentlichte Preise sofort', async ({ page, context }) => {
    await demo(page);
    const [player] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: /Live öffnen/ }).first().click()]);
    await player.waitForLoadState();
    await expect(player).toHaveURL(/player\.html\?live=/);
    await erwarteAufLeinwand(player, 'Mittagstisch');
    await expect(page.locator('.card.scr').first()).not.toContainText('Live öffnen', { timeout: 10_000 });

    await slideshowOeffnen(page, 'Mittags- und Abendkarte');
    // Meldet sich der Player gerade, zeichnet das Panel neu. Darum Eingabe prüfen und notfalls wiederholen.
    await expect(async () => {
      await page.getByLabel('Preis, Zeile 1').fill('5,55 €');
      await expect(page.getByText('Entwurf', { exact: true })).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    await page.locator('.pub').getByRole('button', { name: /veröffentlichen/i }).click();
    await expect(page.locator('#toast')).toContainText('Veröffentlicht');
    // Der Player speichert das Paket (läuft danach auch offline) und zeigt den neuen Preis.
    await expect.poll(() => player.evaluate(() => Object.keys(localStorage).filter(k => k.includes('-live-')).map(k => localStorage.getItem(k)).join())).toContain('5,55 €');
    await expect.poll(async () => { if ((await leinwandTexte(player)).includes('5,55 €')) return true; await player.keyboard.press('ArrowRight'); return false; },
      { message: 'neuer Preis auf dem Player', timeout: 10_000, intervals: [300] }).toBe(true);
  });

  test('Fernwartung öffnet sich', async ({ page }) => {
    await demo(page);
    await page.getByRole('button', { name: 'Fernwartung' }).first().click();
    await expect(page.locator('#dlgScreen')).toBeVisible();
    await expect(page.locator('#dlgScreen')).toContainText('Theke');
  });

  test('Bildvergleich Bildschirme', async ({ page }) => {
    nurLinux();
    await uhrAnhalten(page);
    await page.goto('release/panel.html?demo');
    await uhrVor(page, 2_000);
    await expect(page).toHaveScreenshot('panel-bildschirme.png');
  });
});

test.describe('Panel als App: Icon und Startbild', () => {
  // Android zeigt beim Start der App das maskable Icon auf background_color. Bis 24.11.2026 war das ein grünes Quadrat
  // mit kleinem weißem Kästchen statt des ShowCube-Logos. Jetzt: Logo mittig auf derselben Farbe wie background_color.
  test('Manifest bringt Logo und maskable Icon mit passender Startfarbe', async ({ page }) => {
    await page.goto('release/panel.html?demo');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    const m = await (await page.request.get('release/' + href)).json();
    expect(m.background_color).toBe('#f6f5f1');
    const maskable = m.icons.find((i: any) => i.purpose === 'maskable');
    const logo = m.icons.find((i: any) => i.purpose === 'any' && i.sizes === '512x512');
    expect(maskable?.src).toBeTruthy();
    expect(logo?.src).toBeTruthy();
    const pixel = (src: string, punkte: [number, number][]) => page.evaluate(async ({ src, punkte }) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
      return punkte.map(([x, y]) => Array.from(g.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data));
    }, { src, punkte }); // relativ zu release/panel.html, wie im Manifest
    const nah = (ist: number[], soll: number[]) => soll.every((v, i) => Math.abs(ist[i] - v) <= 3);

    // maskable: Rand in background_color (#f6f5f1), Würfel grün, Fenster weiß, Würfel bleibt in der sicheren Zone (80 %).
    const [ecke, rand, wuerfel, fenster] = await pixel(maskable.src, [[0.02, 0.02], [0.5, 0.15], [0.5, 0.25], [0.5, 0.5]]);
    expect(nah(ecke, [246, 245, 241, 255]), 'Ecke ' + ecke).toBe(true);
    expect(nah(rand, [246, 245, 241, 255]), 'Rand ' + rand).toBe(true);
    expect(wuerfel[1] > wuerfel[0] + 60 && wuerfel[3] === 255, 'Würfel grün ' + wuerfel).toBe(true);
    expect(nah(fenster, [255, 255, 255, 255]), 'Fenster ' + fenster).toBe(true);

    // Logo allein: runde Ecken (transparent), sonst derselbe Würfel.
    const [logoEcke, logoWuerfel, logoFenster] = await pixel(logo.src, [[0.01, 0.01], [0.5, 0.1], [0.5, 0.5]]);
    expect(logoEcke[3], 'Ecke durchsichtig').toBe(0);
    expect(logoWuerfel[1] > logoWuerfel[0] + 60, 'Würfel grün ' + logoWuerfel).toBe(true);
    expect(nah(logoFenster, [255, 255, 255, 255]), 'Fenster ' + logoFenster).toBe(true);
  });
});

test.describe('Panel auf dem Handy', () => {
  test('Demo und Inhalte bedienbar @handy', async ({ page }) => {
    await demo(page);
    const breite = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breite[0], 'keine waagerechte Scrollleiste').toBeLessThanOrEqual(breite[1]);
    await page.goto('release/panel.html#shows');
    await expect(page.getByLabel('Preis, Zeile 2')).toBeVisible();
  });
});

// ---------- Konto: Bestätigungsmail und Zwei-Faktor ----------
// Supabase wird hier nachgestellt (tests/hilfen.ts, nachgestellt), das echte Backend bleibt aus dem Spiel.
// Was der Server dabei wirklich prüft (aal2, Sperren), testet scripts/backend-test.mjs gegen einen lokalen Supabase.

test.describe('Panel: Konto und Zwei-Faktor', () => {
  test('neues Konto: Hinweis auf die Bestätigungsmail statt sofort angemeldet', async ({ page }) => {
    await nachgestellt(page);
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Konto anlegen' }).first().click();
    await page.getByLabel('Name des Betriebs').fill('Café Pia');
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await expect(page.getByText('Mindestens 8 Zeichen, mit Buchstaben und Ziffern.')).toBeVisible();
    await page.locator('#loginForm').getByRole('button', { name: 'Konto anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Fast geschafft' })).toBeVisible();
    await expect(page.locator('#loginForm')).toContainText('Wir haben dir eine E-Mail an pia@example.com geschickt.');
    await page.getByRole('button', { name: 'Zur Anmeldung' }).click();
    await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  });

  test('zurück aus der Bestätigungsmail: Hinweis, und die Schlüssel verschwinden aus der Adresse', async ({ page }) => {
    await nachgestellt(page);
    await page.goto('release/panel.html?bestaetigt#access_token=abc&refresh_token=def&type=signup');
    await expect(page.getByRole('status').filter({ hasText: 'Deine E-Mail ist bestätigt.' })).toBeVisible();
    await expect(page).not.toHaveURL(/access_token|bestaetigt/);
    await page.goto('release/panel.html?bestaetigt#error=access_denied&error_description=Email+link+is+invalid+or+has+expired');
    await expect(page.getByText('Der Bestätigungslink ist abgelaufen oder wurde schon benutzt.')).toBeVisible();
  });

  test('Anmelden mit Zwei-Faktor fragt nach dem Code aus der App', async ({ page }) => {
    const log = await nachgestellt(page, { mfa: true });
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByRole('heading', { name: 'Code aus der App' })).toBeVisible();
    expect(log.some(l => l.includes('/rest/v1/')), 'ohne Code keine Daten abgefragt').toBe(false);
    await page.getByRole('textbox', { name: 'Code' }).fill('111 111');
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(page.getByText('Der Code stimmt nicht.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Code' }).fill('246 810');
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(page.locator('#toast')).toContainText('Angemeldet.');
    // Im Konto steht, dass der Schutz an ist.
    await page.locator('#konto').click();
    await expect(page.getByRole('heading', { name: 'Konto' })).toBeVisible();
    await expect(page.getByText('Ist an. Beim Anmelden fragt ShowCube nach dem Code')).toBeVisible();
    await expect(page.locator('#loginForm').getByRole('button', { name: 'Abmelden' })).toBeVisible();
  });

  test('Konto ohne Zwei-Faktor: Einrichten zeigt QR-Code und Schlüssel', async ({ page }) => {
    await nachgestellt(page);
    await page.route(SUPA + '/auth/v1/factors', r => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: 'f-1', type: 'totp', friendly_name: 'ShowCube', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/ShowCube' } }) }));
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.locator('#toast')).toContainText('Angemeldet.');
    await page.locator('#konto').click();
    await page.getByRole('button', { name: 'Einrichten' }).click();
    await expect(page.getByRole('img', { name: 'QR-Code für die Authenticator-App' })).toBeVisible();
    await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
    await page.getByLabel('2. Code aus der App').fill('246810');
    await page.getByRole('button', { name: 'Einschalten' }).click();
    await expect(page.locator('#toast')).toContainText('Zwei-Faktor-Schutz ist an.');
  });

  // ---------- Passwort vergessen ----------
  const rueckLink = () => 'release/panel.html?passwort#' + new URLSearchParams({ access_token: zugang('aal1', 'recovery'), expires_in: '3600', refresh_token: 'r-neu', token_type: 'bearer', type: 'recovery' });

  test('Passwort vergessen: Link anfordern, die Antwort verrät nicht, ob es das Konto gibt', async ({ page }) => {
    await nachgestellt(page);
    let anfrage: { email?: string; adresse: string } | null = null;
    await page.route(SUPA + '/auth/v1/recover**', r => { anfrage = { ...r.request().postDataJSON(), adresse: r.request().url() }; return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
    await expect(page.getByRole('heading', { name: 'Passwort vergessen' })).toBeVisible();
    await expect(page.getByLabel('E-Mail'), 'die E-Mail wird übernommen').toHaveValue('pia@example.com');
    await page.getByRole('button', { name: 'Link schicken' }).click();
    await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();
    await expect(page.locator('#loginForm')).toContainText('Wenn es zu pia@example.com ein Konto gibt, ist jetzt eine Mail mit dem Link unterwegs.');
    expect(anfrage!.email).toBe('pia@example.com');
    // Der Link in der Mail führt zurück genau auf dieses Panel.
    expect(new URL(anfrage!.adresse).searchParams.get('redirect_to')).toBe('http://127.0.0.1:4173/release/panel.html?passwort');
    await page.getByRole('button', { name: 'Zur Anmeldung' }).click();
    await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  });

  test('Passwort vergessen: zu oft angefordert gibt einen verständlichen Hinweis', async ({ page }) => {
    await nachgestellt(page);
    await page.route(SUPA + '/auth/v1/recover**', r => r.fulfill({ status: 429, contentType: 'application/json',
      body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'For security purposes, you can only request this after 52 seconds.' }) }));
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByRole('button', { name: 'Link schicken' }).click();
    await expect(page.locator('#loginForm').getByRole('alert')).toHaveText('Bitte warte eine Minute, dann kannst du einen neuen Link anfordern.');
  });

  test('Link aus der Mail: neues Passwort festlegen, danach angemeldet', async ({ page }) => {
    await nachgestellt(page);
    let neu = '';
    await page.route(SUPA + '/auth/v1/user', r => { if (r.request().method() === 'PUT') neu = r.request().postDataJSON().password; return r.fallback(); });
    await page.goto(rueckLink());
    await expect(page.getByRole('heading', { name: 'Neues Passwort' })).toBeVisible();
    await expect(page.locator('#loginForm')).toContainText('Für pia@example.com.');
    // Die Anmeldung aus dem Link verschwindet sofort aus der Adresse.
    await expect(page).not.toHaveURL(/access_token|passwort/);
    await page.getByRole('textbox', { name: 'Neues Passwort' }).fill('espresso-2027');
    await page.getByRole('button', { name: 'Passwort speichern' }).click();
    await expect(page.locator('#toast')).toContainText('Neues Passwort gespeichert. Du bist angemeldet.');
    expect(neu).toBe('espresso-2027');
    await expect(page.getByRole('heading', { name: 'Bildschirme', level: 1 })).toBeVisible();
  });

  test('Link aus der Mail bei Zwei-Faktor: erst der Code aus der App, dann das neue Passwort', async ({ page }) => {
    const log = await nachgestellt(page, { mfa: true });
    await page.goto(rueckLink());
    await expect(page.getByRole('heading', { name: 'Code aus der App' })).toBeVisible();
    expect(log.some(l => l.startsWith('PUT /auth/v1/user')), 'ohne Code kein neues Passwort').toBe(false);
    await page.getByRole('textbox', { name: 'Code' }).fill('246 810');
    await page.getByRole('button', { name: 'Bestätigen' }).click();
    await expect(page.getByRole('heading', { name: 'Neues Passwort' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Neues Passwort' }).fill('espresso-2027');
    await page.getByRole('button', { name: 'Passwort speichern' }).click();
    await expect(page.locator('#toast')).toContainText('Neues Passwort gespeichert.');
  });

  test('abgelaufener Link aus der Mail: Hinweis und gleich einen neuen anfordern', async ({ page }) => {
    await nachgestellt(page);
    await page.goto('release/panel.html?passwort#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await expect(page.getByRole('heading', { name: 'Passwort vergessen' })).toBeVisible();
    await expect(page.getByText('Der Link ist abgelaufen oder wurde schon benutzt. Fordere hier einen neuen an.')).toBeVisible();
    await expect(page).not.toHaveURL(/error|passwort/);
    await expect(page.getByText('Deine E-Mail ist bestätigt'), 'kein falscher Hinweis auf die Bestätigungsmail').toHaveCount(0);
  });
});

test.describe('Panel: Anmeldung sieht ordentlich aus', () => {
  test('E-Mail- und Passwortfeld sind so breit wie der Knopf', async ({ page }) => {
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    // Das Fenster blendet sich animiert ein, darum Lage und Breite immer im selben Moment vergleichen.
    const abweichung = () => page.evaluate(() => {
      const k = document.querySelector('#loginForm button[value=ok]')!.getBoundingClientRect();
      return ['#lMail', '#lPass'].map(id => { const r = document.querySelector(id)!.getBoundingClientRect(); return Math.round(Math.max(Math.abs(r.left - k.left), Math.abs(r.width - k.width))); });
    });
    await expect.poll(abweichung, { message: 'Felder links bündig und so breit wie der Knopf' }).toEqual([0, 0]);
  });

  for (const vorlage of ['bestaetigen', 'passwort']) {
    test(`Mail „${vorlage}“ bleibt im Dunkelmodus des Mailprogramms lesbar`, async ({ page }) => {
      // Mailprogramme im Dunkelmodus färben oft nur die Seite dunkel. Darum muss jeder Text auf einer eigenen hellen Fläche stehen.
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.goto(`supabase/templates/${vorlage}.html`);
      await page.evaluate(() => { document.body.style.background = '#111'; });
      const schlecht = await page.evaluate(() => {
        const lum = (c: string) => { const [r, g, b] = (c.match(/\d+(\.\d+)?/g) || []).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
        const flaeche = (el: Element | null): string => { for (; el; el = el.parentElement) { const bg = getComputedStyle(el).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(bg) && el !== document.body) return bg; } return 'rgb(17, 17, 17)'; };
        return Array.from(document.querySelectorAll('p, a')).filter(el => el.textContent!.trim())
          .map(el => ({ text: el.textContent!.trim().slice(0, 30), farbe: lum(getComputedStyle(el).color), grund: lum(flaeche(el)) }))
          .filter(x => Math.abs(x.farbe - x.grund) < 0.4);
      });
      expect(schlecht, 'Text mit zu wenig Kontrast').toEqual([]);
      await expect(page.getByRole('link', { name: /bestätigen|festlegen/ })).toHaveAttribute('href', '{{ .ConfirmationURL }}');
    });
  }
});

// ---------- Admin: Benutzerverwaltung ----------
// Supabase nachgestellt wie oben. Dass nur Admins die Funktionen aufrufen dürfen, prüft scripts/backend-test.mjs am echten Server.
const KONTEN = [
  { id: 'u-1', email: 'pia@example.com', erstellt: '2026-11-01T09:00:00Z', zuletzt: '2026-11-18T10:30:00Z', bestaetigt: true, gesperrt: false, zwei_faktor: false, admin: true,
    betrieb_id: 'b-1', betrieb: 'Café Pia', rolle: 'inhaber', stufe: 'cloud', bis: null, ki_grenze: 50, ki_genutzt: 0, bildschirme: 0, online: 0 },
  { id: 'u-2', email: 'drohnenpilot@example.com', erstellt: '2026-11-10T09:00:00Z', zuletzt: '2026-11-17T08:00:00Z', bestaetigt: true, gesperrt: false, zwei_faktor: true, admin: false,
    betrieb_id: 'b-2', betrieb: 'Drohnen-Shop', rolle: 'inhaber', stufe: 'cloud', bis: null, ki_grenze: 50, ki_genutzt: 3, bildschirme: 2, online: 1 },
  { id: 'u-3', email: 'marco@example.com', erstellt: '2026-11-12T09:00:00Z', zuletzt: null, bestaetigt: false, gesperrt: false, zwei_faktor: false, admin: false,
    betrieb_id: 'b-3', betrieb: 'Pizzeria Da Marco', rolle: 'inhaber', stufe: 'pro', bis: '2026-12-31T22:59:59Z', ki_grenze: 50, ki_genutzt: 0, bildschirme: 0, online: 0 },
];
async function alsAdmin(page: Page) {
  const log = await nachgestellt(page);
  const konten = structuredClone(KONTEN), aufrufe: { fn: string; args: any }[] = [], prot: any[] = [];
  const json = (route: any, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(SUPA + '/rest/v1/**', route => {
    const u = new URL(route.request().url()), fn = u.pathname.replace('/rest/v1/rpc/', ''), args = JSON.parse(route.request().postData() || '{}');
    const k = konten.find(x => x.id === args.p_user);
    if (fn === 'ist_admin') return json(route, true);
    if (fn === 'admin_benutzer') return json(route, konten);
    if (fn === 'admin_protokoll_lesen') return json(route, prot.filter(p => p.ziel === args.p_user));
    if (u.pathname === '/rest/v1/bildschirme_panel' && u.searchParams.get('betrieb_id') === 'eq.b-2')
      return json(route, [{ id: 's-1', name: 'Schaufenster', standort: 'Laden', zuletzt: '2026-11-18T10:59:58Z', her: 2, version: '1.4' }, { id: 's-2', name: 'Theke', standort: 'Laden', zuletzt: '2026-11-17T08:00:00Z', her: 97200, version: '1.4' }]);
    if (fn.startsWith('admin_')) {
      aufrufe.push({ fn, args });
      if (fn === 'admin_abo_setzen') { const x = konten.find(y => y.betrieb_id === args.p_betrieb)!; Object.assign(x, { stufe: args.p_stufe, bis: args.p_bis, ki_grenze: args.p_ki_grenze ?? x.ki_grenze }); prot.push({ ziel: x.id, zeit: '2026-11-18T11:00:00Z', admin_email: 'pia@example.com', aktion: 'abo', details: { vorher: { stufe: 'cloud' }, nachher: { stufe: args.p_stufe, bis: args.p_bis } } }); return json(route, {}); }
      if (fn === 'admin_sperren') { k!.gesperrt = args.p_sperren; return json(route, null); }
      if (fn === 'admin_bestaetigen') { k!.bestaetigt = true; return json(route, null); }
      if (fn === 'admin_loeschen') { konten.splice(konten.indexOf(k!), 1); return json(route, [k!.betrieb_id]); }
    }
    return route.fallback();
  });
  await page.route(SUPA + '/storage/v1/**', route => { aufrufe.push({ fn: 'speicher ' + route.request().method() + ' ' + new URL(route.request().url()).pathname, args: route.request().postDataJSON() });
    return json(route, route.request().url().includes('/list/') ? [{ name: 'm1' }, { name: 'm2' }] : []); });
  await page.goto('release/panel.html');
  await page.getByRole('button', { name: 'Anmelden' }).first().click();
  await page.getByLabel('E-Mail').fill('pia@example.com');
  await page.getByLabel('Passwort').fill('kaffee-2026');
  await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.locator('#toast')).toContainText('Angemeldet.');
  return { log, aufrufe };
}

test.describe('Panel: Benutzerverwaltung für Admins', () => {
  test('Liste, Suche und Filter zeigen alle Konten mit Abo und Boxen', async ({ page }) => {
    await alsAdmin(page);
    await page.locator('#nav').getByRole('button', { name: 'Benutzer' }).click();
    await expect(page.getByRole('heading', { name: 'Benutzer', level: 1 })).toBeVisible();
    const liste = page.getByRole('list', { name: 'Konten' });
    await expect(liste.getByRole('listitem')).toHaveCount(3);
    const drohne = liste.getByRole('listitem').filter({ hasText: 'drohnenpilot@example.com' });
    await expect(drohne).toContainText('Drohnen-Shop');
    await expect(drohne).toContainText('1 / 2 Boxen online');
    await expect(drohne).toContainText('Zwei-Faktor');
    await expect(liste.getByRole('listitem').filter({ hasText: 'marco@example.com' })).toContainText('Pro bis 31.12.2026');
    await expect(liste.getByRole('listitem').filter({ hasText: 'marco@example.com' })).toContainText('noch nie angemeldet');
    await page.getByRole('searchbox', { name: 'Konten suchen' }).fill('pizzeria');
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('searchbox', { name: 'Konten suchen' }).fill('');
    await page.getByRole('group', { name: 'Filter' }).getByRole('button', { name: 'Unbestätigt 1' }).click();
    await expect(liste.getByRole('listitem')).toHaveCount(1);
    await expect(liste).toContainText('marco@example.com');
    // Auch über die Befehlsleiste erreichbar.
    await page.locator('#nav').getByRole('button', { name: 'Bildschirme' }).click();
    await page.keyboard.press('Control+k');
    await page.locator('#cmdIn').fill('benutzer');
    await page.getByRole('option', { name: /Benutzer verwalten/ }).click();
    await expect(page.getByRole('heading', { name: 'Benutzer', level: 1 })).toBeVisible();
  });

  test('Filter wechseln tauscht nur die Liste, Kopf und Suche bleiben stehen', async ({ page }) => {
    await alsAdmin(page);
    let abrufe = 0; page.on('request', r => { if (r.url().includes('/rpc/admin_benutzer')) abrufe++; });
    await page.locator('#nav').getByRole('button', { name: 'Benutzer' }).click();
    const liste = page.getByRole('list', { name: 'Konten' }), filter = page.getByRole('group', { name: 'Filter' });
    await expect(liste.getByRole('listitem')).toHaveCount(3);
    // Kopf, Zahlen, Suche und Filterleiste markieren: Wird die Ansicht neu aufgebaut, sind die Marken weg.
    await page.evaluate(() => { for (const s of ['#view h1', '#view .wstats', '#uSuche', '#view .seg']) (document.querySelector(s) as any).__bleibt = true; });
    const vorher = abrufe;
    const suche = page.getByRole('searchbox', { name: 'Konten suchen' });
    await suche.fill('example');
    for (const [name, n] of [['Pro 1', 1], ['Cloud 2', 2], ['Gesperrt 0', 0], ['Unbestätigt 1', 1], ['Alle 3', 3]] as const) {
      await filter.getByRole('button', { name }).click();
      await expect(filter.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await expect(filter.getByRole('button', { pressed: true })).toHaveCount(1);
      await expect(liste.getByRole('listitem')).toHaveCount(n);
    }
    await expect(liste).toContainText('marco@example.com');
    expect(await page.evaluate(() => ['#view h1', '#view .wstats', '#uSuche', '#view .seg'].map(s => !!(document.querySelector(s) as any)?.__bleibt)), 'nichts außer der Liste neu gebaut').toEqual([true, true, true, true]);
    await expect(suche).toHaveValue('example');
    expect(abrufe, 'Filter lädt nichts vom Server nach').toBe(vorher);
  });

  test('Konto auf Pro stellen, sperren, freigeben und löschen', async ({ page }) => {
    const { aufrufe } = await alsAdmin(page);
    await page.goto('release/panel.html#benutzer');
    await page.getByRole('listitem').filter({ hasText: 'drohnenpilot@example.com' }).click();
    const dlg = page.locator('#dlgUser');
    await expect(dlg.getByRole('heading', { name: 'drohnenpilot@example.com' })).toBeVisible();
    await expect(dlg).toContainText('Schaufenster');
    await expect(dlg).toContainText('Theke');
    await expect(dlg).toContainText('Diesen Monat genutzt: 3 von 50.');
    // Pro bis Jahresende mit 100 KI-Analysen.
    await dlg.getByRole('group', { name: 'Abo-Stufe' }).getByRole('button', { name: 'Pro' }).click();
    await dlg.getByLabel('Pro bis').fill('2026-12-31');
    await dlg.getByLabel('KI-Analysen pro Monat').fill('100');
    await dlg.getByRole('button', { name: 'Abo speichern' }).click();
    await expect(page.locator('#toast')).toContainText('drohnenpilot@example.com ist jetzt auf Pro.');
    const abo = aufrufe.find(a => a.fn === 'admin_abo_setzen')!;
    expect(abo.args).toEqual({ p_betrieb: 'b-2', p_stufe: 'pro', p_bis: '2026-12-31T22:59:59.000Z', p_ki_grenze: 100 });
    await expect(dlg.locator('.row .badge').first()).toHaveText('Pro bis 31.12.2026');
    await expect(dlg).toContainText('Abo: Cloud → Pro bis 31.12.2026 · pia@example.com');
    // Sperren fragt nach, freigeben geht direkt.
    page.once('dialog', d => d.accept());
    await dlg.getByRole('button', { name: 'Sperren' }).click();
    await expect(page.locator('#toast')).toContainText('ist gesperrt.');
    expect(aufrufe.find(a => a.fn === 'admin_sperren')!.args).toEqual({ p_user: 'u-2', p_sperren: true });
    await dlg.getByRole('button', { name: 'Freigeben' }).click();
    await expect(page.locator('#toast')).toContainText('ist wieder freigegeben.');
    // Löschen erst, wenn die E-Mail eingetippt ist. Danach räumt das Panel die Dateien des Betriebs weg.
    await dlg.getByRole('button', { name: 'Konto löschen …' }).click();
    const endgueltig = dlg.getByRole('button', { name: 'Endgültig löschen' });
    await expect(endgueltig).toBeDisabled();
    await dlg.getByLabel('E-Mail zur Bestätigung').fill('drohnenpilot@example');
    await expect(endgueltig).toBeDisabled();
    await dlg.getByLabel('E-Mail zur Bestätigung').fill('drohnenpilot@example.com');
    await endgueltig.click();
    await expect(page.locator('#toast')).toContainText('drohnenpilot@example.com ist gelöscht.');
    await expect(dlg).not.toBeVisible();
    expect(aufrufe.find(a => a.fn === 'admin_loeschen')!.args).toEqual({ p_user: 'u-2' });
    expect(aufrufe.find(a => a.fn.startsWith('speicher DELETE'))!.args).toEqual({ prefixes: ['b-2/m1', 'b-2/m2'] });
    await expect(page.getByRole('list', { name: 'Konten' }).getByRole('listitem')).toHaveCount(2);
  });

  test('Admin-Konten lassen sich nicht sperren oder löschen, unbestätigte E-Mail von Hand bestätigen', async ({ page }) => {
    const { aufrufe } = await alsAdmin(page);
    await page.goto('release/panel.html#benutzer');
    await page.getByRole('listitem').filter({ hasText: 'pia@example.com' }).click();
    const dlg = page.locator('#dlgUser');
    await expect(dlg).toContainText('Admin-Konto: lässt sich hier nicht sperren oder löschen.');
    await expect(dlg.getByRole('button', { name: 'Sperren' })).toHaveCount(0);
    await expect(dlg.getByRole('button', { name: 'Konto löschen …' })).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('listitem').filter({ hasText: 'marco@example.com' }).click();
    await dlg.getByRole('button', { name: 'E-Mail bestätigen' }).click();
    await expect(page.locator('#toast')).toContainText('E-Mail von marco@example.com ist bestätigt.');
    expect(aufrufe.find(a => a.fn === 'admin_bestaetigen')!.args).toEqual({ p_user: 'u-3' });
    await expect(dlg.getByRole('button', { name: 'E-Mail bestätigen' })).toHaveCount(0);
  });

  test('normale Konten sehen keinen Bereich „Benutzer“', async ({ page }) => {
    const log = await nachgestellt(page);
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.locator('#toast')).toContainText('Angemeldet.');
    await expect(page.locator('#nav').getByRole('button', { name: 'Benutzer' })).toHaveCount(0);
    await page.goto('release/panel.html#benutzer');
    await expect(page.getByRole('heading', { name: 'Bildschirme', level: 1 })).toBeVisible();
    expect(log.some(l => l.includes('admin_benutzer')), 'Liste wird gar nicht erst abgefragt').toBe(false);
  });

  test('gesperrtes Konto: verständliche Meldung beim Anmelden', async ({ page }) => {
    await nachgestellt(page);
    await page.route(SUPA + '/auth/v1/token**', r => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 400, error_code: 'user_banned', msg: 'User is banned' }) }));
    await page.goto('release/panel.html');
    await page.getByRole('button', { name: 'Anmelden' }).first().click();
    await page.getByLabel('E-Mail').fill('pia@example.com');
    await page.getByLabel('Passwort').fill('kaffee-2026');
    await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByText('Dieses Konto ist gesperrt.')).toBeVisible();
  });

  test('Benutzer-Liste passt aufs Handy @handy', async ({ page }) => {
    await alsAdmin(page);
    await page.goto('release/panel.html#benutzer');
    await expect(page.getByRole('list', { name: 'Konten' }).getByRole('listitem')).toHaveCount(3);
    const breite = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breite[0], 'keine waagerechte Scrollleiste').toBeLessThanOrEqual(breite[1]);
    await page.getByRole('listitem').filter({ hasText: 'drohnenpilot@example.com' }).click();
    await expect(page.locator('#dlgUser').getByRole('button', { name: 'Abo speichern' })).toBeVisible();
    const dlg = await page.locator('#dlgUser').evaluate(d => [d.scrollWidth, d.clientWidth]);
    expect(dlg[0], 'Fenster ohne waagerechte Scrollleiste').toBeLessThanOrEqual(dlg[1]);
  });
});
