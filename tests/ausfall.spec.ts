// Ausfall-Meldung aus Sicht des Kunden: Texte von E-Mail und Push, Einstellen im Panel, Push am Gerät, Test-Meldung.
// Dass Datenbank, Edge Function, E-Mail und Push wirklich zusammenspielen, prüft scripts/ausfall-test.mjs gegen einen lokalen Supabase.
import { test, expect, nachgestellt, alsJson, SUPA } from './hilfen';
import { chromium, type Page } from '@playwright/test';
import { nachricht, dauer, type Schirm } from '../supabase/functions/ausfall-meldung/nachricht';

const JETZT = new Date('2026-11-18T14:45:00+01:00');
const schirm = (name: string, seit: string, zurueck: string | null = null, standort = 'Laden'): Schirm => ({ name, standort, seit, zurueck });

test.describe('Ausfall-Meldung: Texte', () => {
  test('ein Bildschirm, mehrere Bildschirme, wieder da und Test', () => {
    const eins = nachricht({ art: 'ausfall', betrieb: 'Café Pia', schirme: [schirm('Theke', '2026-11-18T13:32:00Z')] }, JETZT);
    expect(eins.betreff).toBe('Bildschirm „Theke“ ist offline – Café Pia');
    expect(eins.text).toContain('Dein Bildschirm „Theke“ (Laden) meldet sich nicht mehr. Zuletzt war er um 14:32 Uhr online.');
    expect(eins.text).toContain('1. Hat die Box Strom?');
    expect(eins.text).toContain('https://showcube.de/release/panel.html#screens');
    expect(eins.push).toMatchObject({ titel: 'Bildschirm „Theke“ ist offline', text: 'Laden: Zuletzt gemeldet: 14:32 Uhr. Bitte Strom und Internet prüfen.' });
    const gestern = nachricht({ art: 'ausfall', betrieb: '', schirme: [schirm('Theke', '2026-11-17T20:05:00Z')] }, JETZT);
    expect(gestern.betreff).toBe('Bildschirm „Theke“ ist offline');
    expect(gestern.text).toContain('Zuletzt war er am 17. November um 21:05 Uhr online.');
    const viele = nachricht({ art: 'ausfall', betrieb: 'Café Pia', schirme: ['A', 'B', 'C', 'D', 'E'].map(x => schirm(x, '2026-11-18T13:32:00Z')) }, JETZT);
    expect(viele.betreff).toBe('5 Bildschirme sind offline – Café Pia');
    expect(viele.text).toContain('- „E“ (Laden), zuletzt 14:32 Uhr');
    expect(viele.push.text).toBe('A, B, C, D und 1 weitere. Bitte Strom und Internet prüfen.');
    const da = nachricht({ art: 'wieder_da', betrieb: 'Café Pia', schirme: [schirm('Theke', '2026-11-18T12:00:00Z', '2026-11-18T13:01:00Z')] }, JETZT);
    expect(da.betreff).toBe('Bildschirm „Theke“ ist wieder da – Café Pia');
    expect(da.text).toContain('Er war 1 Stunde und 1 Minute weg.');
    expect(nachricht({ art: 'test', betrieb: 'Café Pia', schirme: [] }, JETZT).betreff).toBe('Test: So meldet sich ShowCube bei einem Ausfall');
    expect(dauer('2026-11-16T10:00:00Z', '2026-11-18T13:00:00Z')).toBe('2 Tage und 3 Stunden');
  });

  test('Namen aus dem Panel bleiben Text: kein HTML in der Mail, kein Zeilenumbruch im Betreff', () => {
    const n = nachricht({ art: 'ausfall', betrieb: '<img src=x onerror=alert(1)>', schirme: [schirm('Theke\r\nBcc: alle@example.com', '2026-11-18T13:32:00Z', null, '<b>Laden</b>')] }, JETZT);
    expect(n.html).not.toMatch(/<img|<b>Laden/);
    expect(n.betreff).not.toMatch(/[\r\n]/);
  });
});

const box = (id: string, name: string, her: number) => ({ id, name, standort: 'Laden', ausrichtung: 'land', show_id: null, strom: true, zuletzt: new Date(Date.parse('2026-11-18T11:00:00Z') - her * 1000).toISOString(), her,
  zustand: {}, stand: 1, version: '1.4', kennung: '', protokoll: [], gekoppelt: '2026-11-01T09:00:00Z', erstellt: '2026-11-01T09:00:00Z' });
type Rpc = { name: string; daten: any };
/** Konto mit einer laufenden Box und einer, die seit 40 Minuten weg ist. */
async function mitKonto(page: Page, ausfaelle: object[] = []) {
  await nachgestellt(page);
  const rpc: Rpc[] = [], einstellungen: any[] = [];
  await page.route(SUPA + '/rest/v1/bildschirme_panel**', r => alsJson(r, [box('s-1', 'Theke', 2), box('s-2', 'Fenster', 2400)]));
  await page.route(SUPA + '/rest/v1/ausfaelle**', r => alsJson(r, ausfaelle));
  await page.route(SUPA + '/rest/v1/betriebe**', r => { if (r.request().method() !== 'PATCH') return r.fallback(); einstellungen.push(JSON.parse(r.request().postData()!).einstellungen.alert); return r.fulfill({ status: 204 }); });
  for (const [name, antwort] of [['push_schluessel', 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'], ['push_anmelden', null], ['push_abmelden', null], ['meldung_testen', 7], ['meldung_stand', { fertig: true, mail: true, push: true, fehler: false }]] as const)
    await page.route(SUPA + '/rest/v1/rpc/' + name, r => { rpc.push({ name, daten: JSON.parse(r.request().postData() || '{}') }); return alsJson(r, antwort); });
  return { rpc, einstellungen };
}
async function anmelden(page: Page) {
  await page.goto('release/panel.html');
  await page.getByRole('button', { name: 'Anmelden' }).first().click();
  await page.getByLabel('E-Mail').fill('pia@example.com');
  await page.getByLabel('Passwort').fill('kaffee-2026');
  await page.locator('#loginForm').getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Bildschirme', level: 1 })).toBeVisible();
}
/** Push-Dienst und Erlaubnis des Browsers nachstellen: Der echte Dienst bräuchte Internet, und die Testversion von Chromium lehnt Mitteilungen immer ab. */
const pushNachstellen = (page: Page) => page.addInitScript(() => {
  let abo: any = null, erlaubt = 'default';
  Object.defineProperty(Notification, 'permission', { get: () => erlaubt });
  Notification.requestPermission = async () => erlaubt = 'granted' as any;
  const neu = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', toJSON: () => ({ keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe: async () => { abo = null; return true; } });
  const P = PushManager.prototype as any;
  P.getSubscription = async () => abo;
  P.subscribe = async (o: any) => { if (!o.userVisibleOnly || o.applicationServerKey.length !== 65) throw new Error('falscher Schlüssel'); return abo = neu(); };
});

test.describe('Ausfall-Meldung: Panel mit Konto', () => {
  test('zeigt, was wirklich verschickt wurde, und speichert die Einstellung', async ({ page }) => {
    const { einstellungen } = await mitKonto(page, [{ bildschirm_id: 's-2', gemeldet: '2026-11-18T10:31:00Z', weg: 'E-Mail und Push' }]);
    await anmelden(page);
    const meldung = page.locator('.attn-item', { hasText: '„Fenster“ bei Laden ist offline' });
    await expect(meldung).toContainText('E-Mail und Push gingen um 11:31 Uhr raus.');
    await expect(page.locator('.alertset')).toContainText('E-Mail geht an pia@example.com');
    await expect(page.locator('.alertset')).not.toContainText(/Prototyp|Demo/);
    await page.getByLabel('Nach wie vielen Minuten').selectOption('30');
    await expect.poll(() => einstellungen.at(-1)).toMatchObject({ on: true, after: 30 });
    await page.getByLabel('Melde dich, wenn ein Bildschirm ausfällt').uncheck();
    await expect.poll(() => einstellungen.at(-1)).toMatchObject({ on: false });
    await expect(page.getByRole('button', { name: 'Test schicken' })).toBeHidden();
  });

  test('ist noch nichts verschickt, behauptet das Panel es auch nicht', async ({ page }) => {
    await mitKonto(page);
    await anmelden(page);
    const meldung = page.locator('.attn-item', { hasText: '„Fenster“ bei Laden ist offline' });
    await expect(meldung).toBeVisible();
    await expect(meldung).not.toContainText('raus.');
  });

  test('Push einschalten, Test schicken, wieder ausschalten', async ({ page }) => {
    await pushNachstellen(page);
    const { rpc } = await mitKonto(page);
    await anmelden(page);
    await page.getByRole('button', { name: 'Push auf diesem Gerät einschalten' }).click();
    await expect(page.locator('.alertset')).toContainText('Push ist auf diesem Gerät an');
    expect(rpc.find(r => r.name === 'push_anmelden')!.daten).toEqual({ p_endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p_p256dh: 'p'.repeat(87), p_auth: 'a'.repeat(22) });
    await page.getByRole('button', { name: 'Test schicken' }).click();
    await expect(page.locator('#toast')).toContainText('Test ist raus: E-Mail an pia@example.com und Push.');
    await page.locator('.alertset').getByRole('button', { name: 'Ausschalten' }).click();
    await expect(page.getByRole('button', { name: 'Push auf diesem Gerät einschalten' })).toBeVisible();
    expect(rpc.at(-1)).toEqual({ name: 'push_abmelden', daten: { p_endpoint: 'https://fcm.googleapis.com/fcm/send/abc' } });
    await page.getByLabel('Wie benachrichtigen').selectOption('nur E-Mail');
    await expect(page.getByRole('button', { name: /Push auf diesem Gerät/ })).toBeHidden();
  });

  test('Admin im Betrieb eines Kunden: Push und Test sind da, und es steht dabei, wohin die Meldung geht', async ({ page }) => {
    await pushNachstellen(page);
    const { rpc } = await mitKonto(page);
    await page.route(SUPA + '/rest/v1/rpc/ist_admin', r => alsJson(r, true));
    await page.addInitScript(() => localStorage.setItem('showcube-admin-betrieb', 'b-kunde'));
    await page.setViewportSize({ width: 360, height: 780 });
    await anmelden(page);
    await expect(page.locator('.alertset')).toContainText('geht die Meldung an die Konten dieses Betriebs, nicht an dich. Push und Test gelten für dein eigenes Konto (pia@example.com).');
    await page.getByRole('button', { name: 'Push auf diesem Gerät einschalten' }).click();
    await expect(page.locator('.alertset')).toContainText('Push ist auf diesem Gerät an');
    await page.getByRole('button', { name: 'Test schicken' }).click();
    await expect(page.locator('#toast')).toContainText('Test ist raus: E-Mail an pia@example.com und Push.');
    expect(rpc.some(r => r.name === 'push_anmelden')).toBe(true);
    const [breit, platz] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breit).toBeLessThanOrEqual(platz);
  });

  test('Abmelden trennt auch Push auf diesem Gerät', async ({ page }) => {
    await pushNachstellen(page);
    const { rpc } = await mitKonto(page);
    await anmelden(page);
    await page.getByRole('button', { name: 'Push auf diesem Gerät einschalten' }).click();
    await expect(page.locator('.alertset')).toContainText('Push ist auf diesem Gerät an');
    await page.locator('#konto').click();
    await page.locator('#loginForm').getByRole('button', { name: 'Abmelden' }).click();
    await expect.poll(() => rpc.some(r => r.name === 'push_abmelden')).toBe(true);
  });

  test('Handy: Einstellungen passen ohne waagerechtes Scrollen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await pushNachstellen(page);
    await mitKonto(page);
    await anmelden(page);
    await expect(page.getByRole('button', { name: 'Test schicken' })).toBeVisible();
    const [breit, platz] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(breit).toBeLessThanOrEqual(platz);
  });
});

test('Push-Nachricht erscheint auf dem Gerät und ersetzt die vorige', async ({ baseURL }) => {
  // Mitteilungen zeigt nur das vollständige Chromium, nicht die kleine Testversion ohne Fenster.
  const browser = await chromium.launch({ channel: 'chromium' });
  const context = await browser.newContext({ baseURL, permissions: ['notifications'] }), page = await context.newPage();
  await page.goto('release/panel.html');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  const cdp = await context.newCDPSession(page);
  const id = new Promise<string>(r => cdp.on('ServiceWorker.workerRegistrationUpdated', (e: any) => { if (e.registrations[0]) r(e.registrations[0].registrationId); }));
  await cdp.send('ServiceWorker.enable');
  const senden = async (titel: string) => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(baseURL!).origin, registrationId: await id,
    data: JSON.stringify(nachricht({ art: titel as any, betrieb: 'Café Pia', schirme: [schirm('Theke', '2026-11-18T13:32:00Z', '2026-11-18T13:50:00Z')] }, JETZT).push) });
  const zeigt = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body, n.data.url]));
  await senden('ausfall');
  await expect.poll(zeigt).toEqual([['Bildschirm „Theke“ ist offline', 'Laden: Zuletzt gemeldet: 14:32 Uhr. Bitte Strom und Internet prüfen.', 'panel.html#screens']]);
  await senden('wieder_da');
  await expect.poll(zeigt).toEqual([['Bildschirm „Theke“ ist wieder da', 'War 18 Minuten weg. Du musst nichts tun.', 'panel.html#screens']]);
  await browser.close();
});
