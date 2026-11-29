// Prüft nach dem Hochladen, dass die Seiten online so ankommen, wie sie gebaut wurden:
// Jedes eingebettete Skript muss mit seiner Prüfsumme in der Sicherheitsregel (Content-Security-Policy) der Seite stehen.
// Ändert etwas unterwegs die Seiten (zum Beispiel ein CDN, das Skripte verkleinert), passen die Prüfsummen nicht mehr,
// und die Apps würden nicht starten. Dann schlägt dieser Schritt fehl, bevor jemand „Live schalten“ drückt.
// Aufruf: node scripts/csp-pruefen.mjs https://stage.showcube.de/   (läuft in stage.yml und live.yml)
import { cspAusSeite, skriptPruefsummen } from './csp.mjs';

const adresse = process.argv[2];
if (!adresse) { console.error('Aufruf: node scripts/csp-pruefen.mjs <adresse mit / am Ende>'); process.exit(2); }
const SEITEN = ['', 'kontakt.html', 'impressum.html', 'release/panel.html', 'release/player.html', 'release/designer.html',
  'release/bericht.html', 'release/konfigurator.html'];

let fehler = 0;
for (const seite of SEITEN) {
  const url = new URL(seite, adresse).href;
  let html = '';
  try {
    const r = await fetch(url + '?t=' + Date.now(), { headers: { 'cache-control': 'no-cache' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    html = await r.text();
  } catch (e) { console.log(`::error::${url}: nicht erreichbar (${e.message})`); fehler++; continue; }
  const regel = cspAusSeite(html);
  if (!regel) { console.log(`::error::${url}: Die Seite hat keine Sicherheitsregel (Content-Security-Policy).`); fehler++; continue; }
  const skripte = regel.split(';').map(t => t.trim()).find(t => t.startsWith('script-src ')) || '';
  const fehlt = skriptPruefsummen(html).filter(p => !skripte.includes(p));
  if (fehlt.length) {
    console.log(`::error::${url}: ${fehlt.length} eingebettete(s) Skript(e) passen nicht zur Sicherheitsregel. Ändert das Hostinger-CDN die Seite unterwegs (HTML oder JavaScript verkleinern)? Siehe docs/sicherheit.md.`);
    fehler++;
  } else console.log(`${url}: Sicherheitsregel passt`);
}
process.exit(fehler ? 1 : 0);
