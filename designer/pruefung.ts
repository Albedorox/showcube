// Selbstkontrolle für „Vorlage aus Bild“: Passt das Ergebnis zum Original? Läuft im Browser und kostet nichts.
//
// Dafür wird die Erkennung in den Maßen des Originals nachgebaut und mit ihm verglichen. Andere Schriften verschieben
// Buchstaben immer ein wenig. Verglichen werden darum nicht Bildpunkte, sondern kleine Felder: mittlere Farbe und wie viel
// darin los ist. Fehlt ein Element, sitzt es falsch oder hat es die falsche Farbe, fallen mehrere Felder nebeneinander auf.
import { fleckenVon, kiNachbessern, vorlageAusErkennung, STANDARD, type Erkennung, type KiAntwort, type Quelle } from './aus-bild';
import { bilderLaden, drawDesign } from '../shared/design';
import type { Marke } from '../shared/marke';
import type { Kasten } from './bild-ebenen';

/** Ab dieser Note (0 bis 100) ist es gut genug, und die KI wird nicht noch einmal gefragt. Festgelegt an sieben Bildern (Kreidetafel,
 *  Maklerplakat, Exposé, Friseur, Pizza-Plakat, Speisetafel, Aktionsplakat): gute Erkennungen liegen bei 90 bis 100. Fehlt die Überschrift, sitzt sie
 *  falsch oder stimmt eine Farbe nicht, sind es meist unter 89. */
export const GUT = 89;
export const RUNDEN = 2;   // höchstens so oft nachbessern, die Edge Function begrenzt zusätzlich (MAX_RUNDEN und Kosten)
export interface Befund extends Kasten { anteil: number }
export interface Pruefung { note: number; befunde: Befund[]; nachbau: HTMLCanvasElement; flecken: number }

const LANG = 480, FELD = 12;   // verglichen wird mit 480 Punkten an der langen Seite, in Feldern von 12 × 12
function felder(bild: CanvasImageSource, w: number, h: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.imageSmoothingQuality = 'high'; c.drawImage(bild, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h).data, n = Math.ceil(w / FELD), m = Math.ceil(h / FELD), f = new Float32Array(n * m * 4);
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    let r = 0, g = 0, b = 0, l = 0, q = 0, z = 0;
    for (let y = j * FELD; y < Math.min(h, (j + 1) * FELD); y++) for (let x = i * FELD; x < Math.min(w, (i + 1) * FELD); x++) {
      const k = (y * w + x) * 4, hell = d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11; r += d[k]; g += d[k + 1]; b += d[k + 2]; l += hell; q += hell * hell; z++;
    }
    f.set([r / z, g / z, b / z, Math.sqrt(Math.max(0, q / z - (l / z) ** 2))], (j * n + i) * 4);
  }
  return { f, n, m };
}
/** Mittelt die Felder in der Umgebung. Bei großer Schrift ist ein Buchstabe größer als ein Feld, da zählt nur der Eindruck der Zeile. */
function mitteln({ f, n, m }: { f: Float32Array; n: number; m: number }, k: number, r: number) {
  const i = k % n, j = (k / n) | 0, s = [0, 0, 0, 0]; let z = 0;
  for (let y = Math.max(0, j - r); y <= Math.min(m - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(n - 1, i + r); x++) { for (let c = 0; c < 4; c++) s[c] += f[(y * n + x) * 4 + c]; z++; }
  return s.map(v => v / z);
}

export function vergleichen(original: CanvasImageSource, nachbau: CanvasImageSource, breite: number, hoehe: number, ohne: Kasten[] = [], texte: (Kasten & { zeile: number })[] = []): { note: number; befunde: Befund[] } {
  const s = LANG / Math.max(breite, hoehe), w = Math.round(breite * s), h = Math.round(hoehe * s), A = felder(original, w, h), B = felder(nachbau, w, h), { n, m } = A;
  const unterschied = (p: ArrayLike<number>, q: ArrayLike<number>) => Math.max(0, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - 16) + Math.max(0, Math.abs(p[3] - q[3]) - 24);
  const abstand = (a: number, b: number) => unterschied(A.f.subarray(a * 4, a * 4 + 4), B.f.subarray(b * 4, b * 4 + 4));
  const auf = new Float32Array(n * m); let inhalt = 0, fehler = 0;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = (i + .5) * FELD / w * 100, y = (j + .5) * FELD / h * 100;
    const liegtIn = (o: Kasten) => x > o.x - 1 && x < o.x + o.w + 1 && y > o.y - 1 && y < o.y + o.h + 1;
    if (ohne.some(liegtIn)) continue;
    const gross = Math.round(Math.max(0, ...texte.filter(liegtIn).map(t => t.zeile / 100 * h / FELD)) / 2);
    // Ein Feld Versatz ist erlaubt: das Beste aus der Nachbarschaft zählt, in beide Richtungen.
    let hin = Infinity, her = Infinity;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && i + a < n && j + b >= 0 && j + b < m) { const l = (j + b) * n + i + a; hin = Math.min(hin, abstand(k, l)); her = Math.min(her, abstand(l, k)); }
    let ab = Math.max(hin, her); if (gross > 1 && ab > 0) ab = Math.min(ab, unterschied(mitteln(A, k, gross), mitteln(B, k, gross)) * 1.5);
    auf[k] = Math.min(1, ab / 50); fehler += auf[k];
    // Wo etwas los ist, zählt es: Auf einem fast leeren Plakat soll eine fehlende Überschrift nicht untergehen.
    if (A.f[k * 4 + 3] > 10 || B.f[k * 4 + 3] > 10 || auf[k] > .3) inhalt++;
  }
  // Auffällige Felder nebeneinander sind ein Befund.
  const befunde: Befund[] = [], da = new Uint8Array(n * m);
  for (let k0 = 0; k0 < n * m; k0++) {
    if (da[k0] || auf[k0] < .35) continue;
    const stapel = [k0]; da[k0] = 1; let x0 = n, y0 = m, x1 = 0, y1 = 0, summe = 0, z = 0;
    while (stapel.length) {
      const k = stapel.pop(), i = k % n, j = (k / n) | 0; x0 = Math.min(x0, i); x1 = Math.max(x1, i + 1); y0 = Math.min(y0, j); y1 = Math.max(y1, j + 1); summe += auf[k]; z++;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = i + a, q = j + b, l = q * n + p; if (p >= 0 && p < n && q >= 0 && q < m && !da[l] && auf[l] >= .35) { da[l] = 1; stapel.push(l); } }
    }
    if (z > 2) befunde.push({ x: x0 * FELD / w * 100, y: y0 * FELD / h * 100, w: Math.min(100, (x1 - x0) * FELD / w * 100), h: Math.min(100, (y1 - y0) * FELD / h * 100), anteil: summe });
  }
  befunde.sort((a, b) => b.anteil - a.anteil);
  // Der größte Fehler an einem Stück zählt extra: Eine fehlende Überschrift wiegt mehr als viele kleine Abweichungen der Schrift.
  return { note: Math.round(Math.max(0, 100 - fehler / Math.max(20, inhalt) * 100 - (befunde[0]?.anteil || 0) / 3) * 10) / 10, befunde: befunde.slice(0, 8) };
}

/** Baut die Erkennung in den Maßen des Originals nach und vergleicht beides. */
export async function pruefen(erk: Erkennung, q: Quelle, m: Marke, daten: (m: Marke) => any): Promise<Pruefung> {
  const ohneLogo = { ...m, logo: undefined } as Marke;   // sonst stünde das Logo der Marke statt des erkannten da
  const { vorlage } = vorlageAusErkennung(erk, q, ohneLogo, { ...STANDARD, animieren: false }, true);
  await bilderLaden(vorlage.quer);
  const s = 1280 / Math.max(q.breite, q.hoehe), nachbau = document.createElement('canvas'); nachbau.width = Math.round(q.breite * s); nachbau.height = Math.round(q.hoehe * s);
  drawDesign(nachbau.getContext('2d'), nachbau.width, nachbau.height, daten(ohneLogo), 99, { ...vorlage, hoch: null });
  return { ...vergleichen(q.cv, nachbau, q.breite, q.hoehe, erk.elemente.filter(e => e.art === 'entfernen'),
    erk.elemente.filter(e => e.art === 'text').map(e => ({ x: e.x, y: e.y, w: e.w, h: e.h, zeile: e.zeilenhoehe || e.h }))), nachbau, flecken: fleckenVon(erk).length };
}

/** flecken = schlecht aufgefüllte Stellen im Foto. Sie drücken die Note, lösen aber keine Runde aus: Daran kann die KI nichts ändern, sie schickt nur Elemente. */
export interface Kontrolle { antwort: KiAntwort; note: number; flecken: number; runden: number; grund?: string }
/** Prüfen, bei Auffälligkeiten nachbessern lassen, wieder prüfen. Die beste Fassung gewinnt, ob die KI ihr Ergebnis gut findet, zählt nicht. */
export async function selbstkontrolle(start: KiAntwort, m: Marke, daten: (m: Marke) => any, melde: (runde: number) => void): Promise<Kontrolle> {
  const q = start.quelle; let beste = start, p = await pruefen(start.erkennung, q, m, daten), runden = 0, grund: string;
  while (start.analyse && p.note < GUT && runden < RUNDEN) {
    melde(runden + 1);
    let a: KiAntwort;
    try { a = await kiNachbessern(beste, p.nachbau, p.befunde); } catch (e) { grund = (e as Error).message; break; }   // das bisherige Ergebnis bleibt
    beste = { ...beste, kosten: a.kosten };
    if (!a.geaendert) break;
    const neu = await pruefen(a.erkennung, q, m, daten), plus = neu.note - p.note;
    if (plus <= 0) break;
    beste = a; p = neu; runden++;
    if (plus < 2) break;   // kaum besser: noch eine Runde lohnt nicht
  }
  return { antwort: beste, note: Math.max(0, p.note - Math.min(15, p.flecken * 5)), flecken: p.flecken, runden, grund };
}
