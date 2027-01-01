// Texte der Ausfall-Meldung: aus einer Meldung der Datenbank werden E-Mail und Push-Nachricht.
// Ohne Zugriff auf Deno oder Server, damit tests/ausfall.spec.ts die Texte direkt prüfen kann.
export type Schirm = { name: string; standort: string; seit: string; zurueck: string | null };
export type Meldung = { art: 'ausfall' | 'wieder_da' | 'test'; betrieb: string; schirme: Schirm[] };
export type Nachricht = { betreff: string; text: string; html: string; push: { titel: string; text: string; url: string; tag: string } };

export const PANEL = 'https://showcube.de/release/panel.html#screens';

const html = (w: string) => w.replace(/[&<>"']/g, z => '&#' + z.charCodeAt(0) + ';');
// Namen vergibt der Kunde frei. In Betreff und Push gehören keine Zeilenumbrüche und keine Romane.
const kurz = (w: string, n = 60) => { const t = (w || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const tagVon = (d: Date) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' });
const heute = (iso: string, jetzt: Date) => tagVon(new Date(iso)) === tagVon(jetzt);
/** „14:32 Uhr“, an einem anderen Tag „30. Dezember, 14:32 Uhr“. */
export function zeit(iso: string, jetzt = new Date()) {
  const d = new Date(iso), uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) + ' Uhr';
  return heute(iso, jetzt) ? uhr : tagVon(d) + ', ' + uhr;
}
export function dauer(von: string, bis: string) {
  const min = Math.max(1, Math.round((Date.parse(bis) - Date.parse(von)) / 60000)), h = Math.floor(min / 60), t = Math.floor(h / 24);
  const w = (n: number, eins: string, viele: string) => n + ' ' + (n === 1 ? eins : viele);
  return t ? w(t, 'Tag', 'Tage') + (h % 24 ? ' und ' + w(h % 24, 'Stunde', 'Stunden') : '') : h ? w(h, 'Stunde', 'Stunden') + (min % 60 ? ' und ' + w(min % 60, 'Minute', 'Minuten') : '') : w(min, 'Minute', 'Minuten');
}
const wo = (s: Schirm) => '„' + kurz(s.name) + '“' + (s.standort ? ' (' + kurz(s.standort) + ')' : '');

export function nachricht(m: Meldung, jetzt = new Date()): Nachricht {
  const n = m.schirme.length, erster = m.schirme[0], betrieb = kurz(m.betrieb);
  let betreff: string, einleitung: string, zeilen: string[] = [], tipps: string[] = [], schluss: string, pushText: string;
  if (m.art === 'test') {
    betreff = 'Test: So meldet sich ShowCube bei einem Ausfall';
    einleitung = 'Das ist eine Test-Meldung. Alles ist richtig eingestellt: Fällt ein Bildschirm aus, erfährst du es genau hier.';
    schluss = 'Du bekommst diese Nachricht, weil du im Panel auf „Test schicken“ geklickt hast.';
    pushText = 'Alles richtig eingestellt. Fällt ein Bildschirm aus, erfährst du es hier.';
  } else if (m.art === 'ausfall') {
    betreff = n === 1 ? 'Bildschirm „' + kurz(erster.name) + '“ ist offline' : n + ' Bildschirme sind offline';
    einleitung = n === 1 ? 'Dein Bildschirm ' + wo(erster) + ' meldet sich nicht mehr. Zuletzt war er ' + (heute(erster.seit, jetzt) ? 'um ' : 'am ') + zeit(erster.seit, jetzt).replace(', ', ' um ') + ' online.' : 'Diese Bildschirme melden sich nicht mehr:';
    if (n > 1) zeilen = m.schirme.map(s => wo(s) + ', zuletzt ' + zeit(s.seit, jetzt));
    tipps = ['Hat die Box Strom? Steckt das Netzteil, ist die Steckdosenleiste an?', 'Geht das Internet im Laden? Falls nicht, den Router kurz neu starten.', 'Hilft beides nicht: Box vom Strom trennen, 10 Sekunden warten, wieder einstecken.'];
    schluss = 'Fehlt nur das Internet, läuft auf dem Bildschirm weiter der letzte Stand. Sobald ' + (n === 1 ? 'er wieder da ist' : 'ein Bildschirm wieder da ist') + ', sagen wir dir Bescheid. Einstellen oder abschalten kannst du die Meldung im Panel unter „Bildschirme“.';
    pushText = n === 1 ? (erster.standort ? kurz(erster.standort) + ': ' : '') + 'Zuletzt gemeldet: ' + zeit(erster.seit, jetzt) + '. Bitte Strom und Internet prüfen.' : m.schirme.slice(0, 4).map(s => kurz(s.name, 30)).join(', ') + (n > 4 ? ' und ' + (n - 4) + ' weitere' : '') + '. Bitte Strom und Internet prüfen.';
  } else {
    betreff = n === 1 ? 'Bildschirm „' + kurz(erster.name) + '“ ist wieder da' : n + ' Bildschirme sind wieder da';
    einleitung = n === 1 ? 'Dein Bildschirm ' + wo(erster) + ' ist wieder online. Er war ' + dauer(erster.seit, erster.zurueck || jetzt.toISOString()) + ' weg.' : 'Diese Bildschirme sind wieder online:';
    if (n > 1) zeilen = m.schirme.map(s => wo(s) + ', war ' + dauer(s.seit, s.zurueck || jetzt.toISOString()) + ' weg');
    schluss = 'Du musst nichts weiter tun.';
    pushText = n === 1 ? 'War ' + dauer(erster.seit, erster.zurueck || jetzt.toISOString()) + ' weg. Du musst nichts tun.' : m.schirme.slice(0, 4).map(s => kurz(s.name, 30)).join(', ') + (n > 4 ? ' und ' + (n - 4) + ' weitere' : '') + '. Du musst nichts tun.';
  }
  const titel = betreff + (betrieb && m.art !== 'test' ? ' – ' + betrieb : '');
  const text = [einleitung, zeilen.map(z => '- ' + z).join('\n'), tipps.length ? 'Das hilft meistens:\n' + tipps.map((t, i) => (i + 1) + '. ' + t).join('\n') : '', 'Zum Panel: ' + PANEL, schluss].filter(Boolean).join('\n\n') + '\n';
  // Aussehen wie supabase/templates/bestaetigen.html: helle Karte mit festen Farben, damit der Dunkelmodus der Mailprogramme sie nicht unlesbar macht.
  const p = (t: string) => `<p style="margin:0 0 16px;color:#1d2b28;background-color:#ffffff">${html(t)}</p>`;
  const liste = (art: 'ul' | 'ol', l: string[]) => l.length ? `<${art} style="margin:0 0 16px;padding-left:22px;color:#1d2b28">${l.map(z => `<li style="margin:0 0 6px">${html(z)}</li>`).join('')}</${art}>` : '';
  const seite = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root { color-scheme: light only; }</style></head>
<body style="margin:0;padding:0;background-color:#f6f5f1"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f5f1" style="background-color:#f6f5f1"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;background-color:#ffffff;border-radius:14px"><tr><td style="padding:28px 28px 20px;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d2b28;background-color:#ffffff">
<p style="margin:0 0 14px;font-size:21px;font-weight:700;color:${m.art === 'ausfall' ? '#b3261e' : '#1d2b28'};background-color:#ffffff">${html(betreff)}</p>
${p(einleitung)}${liste('ul', zeilen)}${tipps.length ? p('Das hilft meistens:') + liste('ol', tipps) : ''}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px"><tr><td bgcolor="#0b7a67" style="border-radius:10px;background-color:#0b7a67"><a href="${PANEL}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-weight:600;text-decoration:none">Panel öffnen</a></td></tr></table>
<p style="margin:0;font-size:14px;color:#4f5f5b;background-color:#ffffff">${html(schluss)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { betreff: titel, text, html: seite, push: { titel: betreff, text: pushText, url: 'panel.html#screens', tag: m.art === 'test' ? 'showcube-test' : 'showcube-ausfall' } };
}
