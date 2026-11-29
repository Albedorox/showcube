// Content-Security-Policy (CSP): Welche Skripte, Bilder und Verbindungen eine Seite benutzen darf.
//
// Die Apps (release/*.html) sind Einzeldateien mit eingebettetem Skript. Statt alle eingebetteten Skripte zu erlauben
// ('unsafe-inline'), steht von jedem Skript der Seite die Prüfsumme (SHA-256) in der Regel. Ein Skript, das jemand
// über eine Lücke einschleust, hat eine andere Prüfsumme und läuft nicht.
//
// Die Regel kommt als <meta http-equiv="Content-Security-Policy"> in jede Seite, direkt hinter <meta charset>:
// - scripts/build.mjs: in die Apps unter release/ (so gilt sie auch auf der Box und unter GitHub Pages),
// - scripts/website.mjs: in Startseite, Kontakt, Impressum, Datenschutz und „Bald da“ beim Zusammenstellen für Hostinger,
// - scripts/test-server.mjs: in dieselben Seiten während der Tests, damit die Tests genau mit dieser Regel laufen.
// Was die Regel nicht kann (Einbetten in fremde Seiten verbieten), steht als Header in der .htaccess (scripts/website.mjs).
// Nach jeder Änderung an einem eingebetteten Skript stimmt die Prüfsumme nicht mehr: `npm run build` rechnet sie neu.
// Anleitung: docs/sicherheit.md
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

/** Adressen des ShowCube-Servers (Supabase): http für Daten und Dateien, ws für die Live-Verbindung. */
function server() {
  const http = new Set(), ws = new Set();
  const dazu = (u) => {
    if (!u) return;
    const url = new URL(u);
    http.add(url.origin);
    ws.add((url.protocol === 'http:' ? 'ws://' : 'wss://') + url.host);
  };
  try { dazu(JSON.parse(readFileSync(resolve(root, 'shared/backend.json'), 'utf8')).url); } catch { /* ohne Server: nur Demo */ }
  // Beim Entwickeln gegen einen lokalen Supabase (VITE_SUPABASE_URL, siehe shared/cloud.ts).
  dazu(process.env.VITE_SUPABASE_URL);
  return { http: [...http].join(' '), ws: [...ws].join(' ') };
}

// Wetter und Ortssuche für die Infoleiste (shared/bausteine.ts).
const WETTER = ['https://api.open-meteo.com', 'https://geocoding-api.open-meteo.com'];
// Typen, die der Browser als Skript ausführt. Alles andere (z. B. application/ld+json) sind Daten.
const AUSFUEHRBAR = ['', 'module', 'text/javascript', 'application/javascript'];

/** Prüfsummen aller eingebetteten Skripte einer Seite, wie der Browser sie rechnet. */
export function skriptPruefsummen(html) {
  const summen = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attr = m[1];
    if (/\ssrc\s*=/i.test(' ' + attr)) continue;
    const typ = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attr)?.[1] || '').toLowerCase();
    if (!AUSFUEHRBAR.includes(typ)) continue;
    // Der Browser macht aus \r\n und \r ein \n, bevor er die Prüfsumme rechnet.
    const text = m[2].replace(/\r\n?/g, '\n');
    summen.push(`'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`);
  }
  return [...new Set(summen)];
}

/** Die Regel für eine Seite. */
export function cspRegel(html) {
  const s = server();
  return [
    "default-src 'self'",
    ["script-src 'self'", ...skriptPruefsummen(html)].join(' '),
    // Farben und Lagen setzen die Apps über style-Attribute. Eingeschleustes CSS kann keine Skripte starten.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${s.http}`,
    `media-src 'self' data: blob: ${s.http}`,
    "font-src 'self' data:",
    `connect-src 'self' data: blob: ${s.http} ${s.ws} ${WETTER.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ').replace(/ +/g, ' ');
}

const META = /<meta\s+http-equiv=["']?Content-Security-Policy["']?[^>]*>\s*/i;

/** Setzt die Regel als <meta> direkt hinter <meta charset> (vor jedem Skript). Eine alte Regel wird ersetzt. */
export function cspEinsetzen(html) {
  const ohne = html.replace(META, '');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${cspRegel(ohne)}">`;
  if (/<meta\s+charset=[^>]*>/i.test(ohne)) return ohne.replace(/<meta\s+charset=[^>]*>/i, m => m + '\n' + meta);
  if (/<head[^>]*>/i.test(ohne)) return ohne.replace(/<head[^>]*>/i, m => m + '\n' + meta);
  throw new Error('Seite ohne <head>: keine Content-Security-Policy möglich');
}

/** Liest die Regel einer Seite wieder aus (für Tests und die Prüfung nach dem Hochladen). */
export function cspAusSeite(html) {
  const m = /<meta\s+http-equiv=["']?Content-Security-Policy["']?\s+content="([^"]*)"/i.exec(html);
  return m ? m[1] : null;
}
