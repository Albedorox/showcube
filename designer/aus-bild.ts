// „Vorlage aus Bild“: aus einem fertigen Plakat, Flyer oder einer alten Folie eine bearbeitbare Vorlage machen.
//
// Zwei Wege, beide enden in derselben Zwischenform (Erkennung: Liste von Elementen mit Lage in Prozent):
// - SVG ohne KI: Die Datei hat schon Ebenen. Texte, Rechtecke, Kreise und eingebettete Bilder werden direkt gelesen
//   (im Browser gemessen, auch mit Verschiebungen und Skalierung). Was sich nicht abbilden lässt (Pfade, Verläufe),
//   kommt als ein freigestelltes Bild „Grafik aus der Datei“ ganz nach hinten.
// - Bild mit KI (Pro): PNG, JPEG oder WebP geht an die Edge Function `vorlage-aus-bild` (supabase/functions/),
//   die Claude fragt. Der Schlüssel dafür liegt nur auf dem Server. Angemeldet wird mit dem Konto aus dem Panel
//   (gleiche Sitzung im selben Browser).
//
// vorlageAusErkennung() macht daraus eine DesignVorlage. Die KI liefert Bedeutung und ungefähre Lage, die Feinarbeit
// misst der Browser (bild-ebenen.ts): echte Kanten der Texte, Motive freistellen, leerer Hintergrund mit Struktur.
// Schriftgrößen werden so gewählt, dass der Text in der neuen Schrift genauso breit läuft wie im Original. Farben werden
// zu Rollen der Marke, wenn sie nah dran sind, Preise und Überschriften auf Wunsch zu Feldern für den Kunden, und
// die Elemente fliegen ruhig nacheinander ein.
import { neueId, punktZeilen, EINZUG, type DesignVorlage, type El, type Farbe } from '../shared/design';
import { hatTransparenz } from '../shared/bild';
import { SCHRIFTEN, type Marke } from '../shared/marke';
import { BildAnalyse, type Ausschnitt, type Kasten } from './bild-ebenen';
import { angleichen, drinAnteil, lesbar, verrutscht } from './aufteilung';
import { DISP, BODY } from '../shared/templates';
import { hatServer, verbinden, type SupabaseClient } from '../shared/cloud';

// ---------- Zwischenform (so liefert sie auch die KI, siehe SCHEMA in der Edge Function) ----------
export type Art = 'text' | 'liste' | 'flaeche' | 'kreis' | 'bild' | 'linien' | 'logo' | 'qr'   // linien = Rahmen, Trennlinien, Zierstriche
  | 'entfernen';   // gehört nicht zur Gestaltung (Klemme, Klebeband, Nagel): wird keine Ebene und verschwindet aus dem Foto
export interface RohEl {
  art: Art; x: number; y: number; w: number; h: number;
  text?: string | null; zeilenhoehe?: number | null; gewicht?: number | null; schrift?: 'titel' | 'text' | null;
  ausrichtung?: 'left' | 'center' | 'right' | null; vertikal?: 'oben' | 'mitte' | 'unten' | null; grossbuchstaben?: boolean;
  farbe?: string | null; fuellung?: string | null; hinterlegt?: string | null; ecken?: number | null; deckkraft?: number | null;
  feld?: string | null; beschreibung?: string | null;
  schriftart?: string | null; preisschrift?: string | null;      // ähnlichste Schrift aus SCHRIFTEN (shared/marke.ts)
  drehung?: number | null;                                       // schräger Text in Grad, der Kasten umschließt ihn so, wie er im Bild steht
  zeilen?: { name: string; preis?: string; info?: string; beispiel?: string }[];   // Liste: Gerichte, Leistungen, Objekte mit Preis
  punkte?: boolean; freistellen?: boolean;
  beispiel?: string | null;                                      // Vorschlag, wenn im Bild nur ein Platzhalter steht („Dish Name“)
  bild?: string;   // nur SVG-Weg: schon fertig gerendertes Bild (data:-URL), sonst wird aus dem Original ausgeschnitten
}
export interface Erkennung { name: string; hintergrund: string; verlauf?: string | null; farben?: Record<string, string>; elemente: RohEl[];
  kontext?: { branche: string; art: string; stil: string };      // worum es geht: „Gastronomie“, „Speisekarte“, „Kreidetafel, Vintage“
  hintergrund_art?: 'farbe' | 'verlauf' | 'struktur' | 'foto';
  ausschnitt?: Kasten | null;                                    // nur dieser Teil des Bildes wird zur Vorlage (Prozent), null = alles
  hinweis?: string | null; }                                     // z. B. Wasserzeichen einer Bildagentur

/** Ein geladenes Bild: Original als Leinwand (für Ausschnitte) und Maße. */
export interface Quelle { name: string; art: 'svg' | 'bild'; cv: HTMLCanvasElement; breite: number; hoehe: number; svg?: string; }

export interface Optionen {
  farben: 'bild' | 'marke';   // bild = Farben wie im Bild (nahe Markenfarben werden Rollen), marke = alles in Markenfarben
  felder: boolean;            // Preise, Überschriften, Fotos als Felder für den Kunden freigeben
  animieren: boolean;         // Einflug-Animationen nacheinander
  textWeg: boolean;           // Text und Formen, die als eigene Ebene wiederkommen, aus ausgeschnittenen Bildern entfernen
  schriften: 'bild' | 'marke';   // bild = die ähnlichste mitgelieferte Schrift, marke = Titel- und Textschrift der Marke
  freistellen: boolean;       // Motive ohne ihren Hintergrund ausschneiden
  beispiele: boolean;         // Platzhalter („Dish Name“) durch passende Beispieltexte ersetzen
}
export const STANDARD: Optionen = { farben: 'bild', felder: true, animieren: true, textWeg: true, schriften: 'bild', freistellen: true, beispiele: false };

// ---------- Farben ----------
const hexRgb = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec((h || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgbHex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function abstand(a: number[], b: number[]) {   // grob wahrnehmungsgerecht ("redmean")
  const r = (a[0] + b[0]) / 2, d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt((2 + r / 256) * d[0] ** 2 + 4 * d[1] ** 2 + (2 + (255 - r) / 256) * d[2] ** 2);
}
const ROLLEN = ['primaer', 'zweit', 'dunkel', 'hell'] as const;
/** Farbe aus dem Bild → Rolle der Marke (wenn nah dran oder immer) oder eigene Farbe. */
export function farbeFuer(hex: string | null | undefined, m: Marke, immerRolle: boolean): Farbe | undefined {
  const c = hexRgb(hex || ''); if (!c) return undefined;
  let best: string = 'hell', d = Infinity;
  for (const r of ROLLEN) { const z = hexRgb(m.farben[r]); if (!z) continue; const x = abstand(c, z); if (x < d) { d = x; best = r; } }
  return immerRolle || d < 12 ? best : rgbHex(c[0], c[1], c[2]);
}

// ---------- Bilder laden und ausschneiden ----------
const MAX_KANTE = 2400;
function leinwandVon(img: CanvasImageSource, w: number, h: number, max = MAX_KANTE) {
  const s = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); return cv;
}
function ladeBild(src: string) { return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Das Bild konnte nicht gelesen werden.')); i.src = src; }); }
export const istSvg = (f: File) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);

export async function quelleLaden(f: File): Promise<Quelle> {
  const roh = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim(), name = roh ? roh[0].toUpperCase() + roh.slice(1) : 'Vorlage aus Bild';
  if (istSvg(f)) {
    const svg = svgSaeubern(await f.text());
    const { w, h } = svgMasse(svg), img = await ladeBild(svgUrl(svg, w, h));
    return { name, art: 'svg', cv: leinwandVon(img, w, h, 1600), breite: w, hoehe: h, svg };
  }
  const url = URL.createObjectURL(f);
  try { const img = await ladeBild(url); return { name, art: 'bild', cv: leinwandVon(img, img.naturalWidth, img.naturalHeight), breite: img.naturalWidth, hoehe: img.naturalHeight }; }
  finally { URL.revokeObjectURL(url); }
}

const alsDataUrl = (cv: HTMLCanvasElement) => hatTransparenz(cv) ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', .86);

// Größe, in der Claude das Bild unverändert ansieht: höchstens 2576 px lange Kante und 4784 Bildfelder zu 28 × 28 px.
// Größer würde der Dienst selbst verkleinern, dann passen seine Pixelangaben nicht mehr zu unserem Bild.
// Kleine Bilder werden bis aufs Doppelte vergrößert: dünne Schrift liest das Modell dann sicherer.
export function kiMasse(w: number, h: number) {
  const passt = (a: number, b: number) => Math.max(a, b) <= 2576 && Math.ceil(a / 28) * Math.ceil(b / 28) <= 4784;
  let s = Math.min(2, 2576 / Math.max(w, h)); while (!passt(Math.round(w * s), Math.round(h * s))) s *= .995;
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}
/** Für die KI: passend verkleinert oder vergrößert, als JPEG, mit Transparenz als PNG. */
export function fuerKi(q: Quelle) {
  const m = kiMasse(q.cv.width, q.cv.height), cv = document.createElement('canvas'); cv.width = m.w; cv.height = m.h;
  const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(q.cv, 0, 0, m.w, m.h);
  const png = hatTransparenz(cv), url = png ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', .9);
  return { bild: url.slice(url.indexOf(',') + 1), medientyp: png ? 'image/png' : 'image/jpeg', breite: cv.width, hoehe: cv.height };
}

// ---------- Erkennung → Vorlage ----------
const z = (n: any, d = 0) => (typeof n === 'number' && isFinite(n) ? n : d);
const r1 = (n: number) => Math.round(n * 10) / 10;
const ueberlappt = (a: Kasten, b: Kasten) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Messen dauert bei großen Bildern eine Sekunde, die Optionen im Fenster sollen aber sofort wirken: Ergebnisse merken.
const gemerkt = new WeakMap<Erkennung, { a: BildAnalyse; teile: Map<string, Ausschnitt | string | null> }>();
function analyse(q: Quelle, erk: Erkennung) {
  let g = gemerkt.get(erk); if (!g) gemerkt.set(erk, g = { a: new BildAnalyse(q, erk), teile: new Map() });
  const einmal = <T extends Ausschnitt | string | null>(k: string, f: () => T): T => { if (!g.teile.has(k)) g.teile.set(k, f()); return g.teile.get(k) as T; };
  return { a: g.a, einmal };
}
/** Stellen, an denen das Foto hinter Text oder QR-Code nur ungefähr ergänzt ist. Bekannt, sobald die Vorlage einmal gebaut wurde. */
export const fleckenVon = (erk: Erkennung): Kasten[] => gemerkt.get(erk)?.a.flecken || [];

let messCtx: CanvasRenderingContext2D = null;
/** Breite der längsten Zeile und Höhe über/unter der Grundlinie bei 100 px Schriftgröße. */
function messen(zeilen: string[], familie: string, gewicht: number) {
  messCtx ||= document.createElement('canvas').getContext('2d'); messCtx.font = `${gewicht} 100px ${familie}`;
  const pz = punktZeilen(zeilen.join('\n')), m = pz.map(t => messCtx.measureText(t.text || ' '));
  return { vor: Math.min(...m.map((x, i) => pz[i].ein ? EINZUG * 100 : -x.actualBoundingBoxLeft)), breite: Math.max(1, ...m.map((x, i) => x.width + (pz[i].ein ? EINZUG * 100 : 0))), auf: Math.max(1, ...m.map(x => x.actualBoundingBoxAscent)), ab: Math.max(0, ...m.map(x => x.actualBoundingBoxDescent)),
    oben: m[0].actualBoundingBoxAscent, unten: m[m.length - 1].actualBoundingBoxDescent };
}
/** Schriften für „Schriften wie im Bild“ vor dem ersten Messen laden, sonst misst der Browser eine Ersatzschrift. */
export const schriftenLaden = () => document.fonts ? Promise.allSettled(SCHRIFTEN.flatMap(f => [400, 700].map(g => document.fonts.load(`${g} 20px "${f.name}"`)))) : Promise.resolve();

/** Ob ein Element in einer Richtung gestreckt werden darf: randlose und große Fotos (werden beschnitten) und große Flächen. */
function dehnt(e: RohEl, a: 'x' | 'y') {
  const l = a === 'x' ? e.w : e.h, v = a === 'x' ? e.x : e.y;
  if (e.art === 'linien') return l > 15;
  if (e.art === 'flaeche') return l > 15 || (l > 5 && (a === 'x' ? e.h : e.w) > 55);
  return e.art === 'bild' && !e.freistellen && !e.bild && (l > 45 || (l > 20 && (v < 1 || v + l > 99)));
}
/** Verteilt den übrigen Platz in einer Richtung: Wo Texte, Logos oder Motive stehen, bleibt der Maßstab f, die Lücken wachsen. */
function verteilung(els: RohEl[], a: 'x' | 'y', f: number): (v: number) => number {
  if (f >= 1) return v => v;
  const fest: [number, number][] = [];
  for (const [v, b] of els.filter(e => !dehnt(e, a)).map(e => a === 'x' ? [e.x, e.x + e.w] : [e.y, e.y + e.h]).sort((p, q) => p[0] - q[0])) {
    const l = fest[fest.length - 1], von = Math.max(0, v), bis = Math.min(100, b); if (l && von < l[1] + 1.2) l[1] = Math.max(l[1], bis); else fest.push([von, bis]);
  }
  const R = fest.reduce((s, [p, q]) => s + q - p, 0), G = 100 - R; if (R <= 0 || G <= 0) return v => v;
  // Lücken wachsen höchstens auf das Zweieinhalbfache. Reicht das nicht (volle Speisekarte), wird gleichmäßig verteilt.
  const sr = Math.max(f, (100 - 2.5 * f * G) / R), sg = (100 - sr * R) / G;
  if (sr > f + (1 - f) * .25) return v => v;
  return v => { let s = v * sg; for (const [p, q] of fest) s += Math.max(0, Math.min(v, q) - p) * (sr - sg); return s; };
}
/** Winzige Schrift lässt sich im Bild kaum bestimmen. Kommt ihre Schriftart sonst nicht vor, gilt die Hauptschrift des Bildes. */
function hauptschrift(els: RohEl[]) {
  const n = new Map<string, number>(), winzig = (e: RohEl) => z(e.zeilenhoehe) > 0 && z(e.zeilenhoehe) < 1.6;
  for (const e of els) if (e.schriftart && !winzig(e)) n.set(e.schriftart, (n.get(e.schriftart) || 0) + (e.text || (e.zeilen || []).map(l => l.name).join(' ')).length);
  const haupt = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  return (e: RohEl) => winzig(e) && haupt && !n.has(e.schriftart) ? haupt : e.schriftart;
}

/** Baut aus der Erkennung die Vorlage. Mit genau = true entsteht stattdessen ein Nachbau in den Maßen des Originals (für die Selbstkontrolle). */
export function vorlageAusErkennung(erk: Erkennung, q: Quelle, m: Marke, opt: Optionen = STANDARD, genau = false): { vorlage: DesignVorlage; hoch: boolean } {
  const immer = opt.farben === 'marke', hochkant = q.breite < q.hoehe, art = erk.hintergrund_art;
  const roh = (erk.elemente || []).filter(e => e && z(e.w) > .2 && (z(e.h) > .2 || e.art === 'linien'));
  const mess = q.art === 'bild' ? analyse(q, erk) : null;   // SVG: Lage und Größe stimmen schon genau
  const zeigbar = roh.filter(e => e.art !== 'entfernen'), ids = zeigbar.map(() => neueId()), idGrund = neueId();
  const kleineSchrift = hauptschrift(roh);

  const schriftVon = (e: RohEl) => { const s = kleineSchrift(e); return opt.schriften === 'bild' && s && SCHRIFTEN.some(f => f.name === s) ? s : undefined; };
  const textMessen = (e: RohEl) => {
    const roher: Kasten = { x: z(e.x), y: z(e.y), w: z(e.w), h: z(e.h) };
    const gross = !!e.grossbuchstaben, orig = (e.text || e.beispiel || '').trim().split('\n').map(t => gross ? t.toUpperCase() : t), n = orig.length;
    const zhP = z(e.zeilenhoehe) > 0 ? z(e.zeilenhoehe) : roher.h / n;
    const titel = e.schrift ? e.schrift === 'titel' : zhP > 7 || z(e.gewicht, 400) >= 700, gewicht = e.gewicht ? Math.round(Math.max(300, Math.min(900, e.gewicht)) / 100) * 100 : undefined;
    const schriftart = schriftVon(e), familie = `${schriftart ? `"${schriftart}", ` : ''}${titel ? DISP : BODY}`, M = messen(orig, familie, gewicht || (titel ? 800 : 500));
    const genau = mess ? mess.a.tinte(e) : null, t = genau || roher, grad = Math.abs(z(e.drehung)) >= 1 && Math.abs(z(e.drehung)) <= 90 ? r1(z(e.drehung)) : 0;
    // Alles in Pixeln des Originals rechnen, damit Breite und Höhe vergleichbar sind.
    const B = q.breite / 100, Hp = q.hoehe / 100, my = (t.y + t.h / 2) * Hp; let bw = t.w * B, bh = t.h * Hp, mx = (t.x + t.w / 2) * B;
    if (grad) {   // aus dem umschließenden Kasten zurück auf Länge und Höhe der Zeile
      const c = Math.abs(Math.cos(grad * Math.PI / 180)), s = Math.abs(Math.sin(grad * Math.PI / 180)), nenner = c * c - s * s, hoehe = Math.min(bh, n * zhP * Hp);
      if (Math.abs(nenner) > .3) { const a = (bw * c - bh * s) / nenner, b = (bh * c - bw * s) / nenner; if (a > hoehe * .5 && b > 0) { bw = a; bh = Math.min(b, hoehe * 1.3); } else { bw = Math.max(bw, bh); bh = hoehe; } }
      else { bw = Math.hypot(bw, bh) - hoehe; bh = hoehe; }
    }
    // Größe so wählen, dass die Zeile so breit läuft wie im Original, aber kaum höher wird als dort.
    const ausBreite = bw / M.breite * 100, ausHoehe = n === 1 && genau ? bh / (M.auf + M.ab) * 100 : Math.min(zhP * Hp, bh / n * 1.15) / ((M.auf + M.ab) || 100) * 100;
    const gr = Math.max(1, Math.min(ausBreite, ausHoehe * 1.15));
    // Gemessen ist die Kante der Tinte, gesetzt wird ab dem Buchstaben mit seinem kleinen Vorraum.
    if (genau && !grad && (e.ausrichtung || 'left') === 'left') mx -= Math.min(M.vor * gr / 100, gr * .15);
    return { e, gross, n, zh: zhP * Hp, titel, gewicht, schriftart, M, t, grad, B, Hp, bw, bh, mx, my, gr, genau: !!genau };
  };
  // Größe jedes Textes im Original messen, dann gleichartige Texte angleichen: Sechs Überschriften, die im Bild gleich groß sind, bleiben es.
  const masse = new Map<RohEl, ReturnType<typeof textMessen>>(); for (const e of zeigbar) if (e.art === 'text' && (e.text || e.beispiel || '').trim()) masse.set(e, textMessen(e));
  angleichen([...masse.values()]);

  // Ein Layout für eine Folie im Seitenverhältnis az bauen. starr = Original im Ganzen verkleinert in die Mitte stellen.
  const bauen = (az: number, starr = false): El[] => {
  // Die Folie ist 16:9 (oder 9:16), das Original oft nicht. Den übrigen Platz bekommen Lücken und randlose Fotos, Texte, Logos
  // und Motive behalten Form und Abstand zueinander. fx, fy = wie viel schmaler oder flacher etwas in Prozent der Folie wird.
  const aq = q.breite / q.hoehe, fx = aq < az * .98 ? aq / az : 1, fy = aq > az * 1.02 ? az / aq : 1;
  const dehnbar = (e: RohEl) => !starr && ((fx < 1 && dehnt(e, 'x')) || (fy < 1 && dehnt(e, 'y')));
  const gx = starr ? (v: number) => 50 + (v - 50) * fx : verteilung(zeigbar, 'x', fx), gy = starr ? (v: number) => 50 + (v - 50) * fy : verteilung(zeigbar, 'y', fy);
  const zelle = (k: Kasten): Kasten => ({ x: gx(k.x), y: gy(k.y), w: gx(k.x + k.w) - gx(k.x), h: gy(k.y + k.h) - gy(k.y) });
  // Was im Original am Rand klebt (Kopfbalken, angeschnittenes Motiv), klebt auch auf der Folie am Rand. Sonst bliebe dort ein Streifen Hintergrund.
  const anlegen = (v: number, l: number, lage: number, zl: number, f: number) => starr || l >= 99 ? lage + (zl - l * f) / 2 : v < .8 ? 0 : v + l > 99.2 ? 100 - l * f : lage + (zl - l * f) / 2;
  const proportional = (k: Kasten): Kasten => { const c = zelle(k); return { x: anlegen(k.x, k.w, c.x, c.w, fx), y: anlegen(k.y, k.h, c.y, c.h, fy), w: k.w * fx, h: k.h * fy }; };
  // Ein Balken von Rand zu Rand (auch schräg oder mit Muster) geht auf der breiteren Folie wieder von Rand zu Rand.
  const band = (k: Kasten) => !starr && fx < 1 && k.x < .8 && k.x + k.w > 99.2 && k.h < 35;
  // Text auf einem Banner oder Kreis wandert mit, sonst säße er nach dem Strecken daneben. Auf einer Fläche oder einem
  // gestreckten Foto (neu = null) gilt die normale Verteilung.
  const traeger: { alt: Kasten; neu: Kasten | null; nr: number }[] = [];
  const traegerVon = (k: Kasten, nr = Infinity) => { const t = traeger.filter(t => t.nr < nr && drinAnteil(k, t.alt) > .8 && (nr === Infinity || k.w * k.h < t.alt.w * t.alt.h * .8)).sort((a, b) => a.alt.w * a.alt.h - b.alt.w * b.alt.h)[0]; return t && t.neu ? t : null; };
  const aufTraeger = (t: { alt: Kasten; neu: Kasten | null }, k: Kasten): Kasten => ({ x: t.neu.x + (k.x - t.alt.x) * fx, y: t.neu.y + (k.y - t.alt.y) * fy, w: k.w * fx, h: k.h * fy });
  const mitTraeger = (k: Kasten): Kasten => { const t = traegerVon(k); return t ? aufTraeger(t, k) : zelle(k); };
  // Dasselbe für Bilder und Formen: nur was weiter hinten liegt, trägt.
  const platz = (k: Kasten, e: RohEl, sonst = proportional): Kasten => { const t = traegerVon(k, roh.indexOf(e)); return t ? aufTraeger(t, k) : sonst(k); };
  const grSkala = (az < 1 ? 1 / az : 1) * fy;   // gr = Prozent der kürzeren Folienseite: quer die Höhe, hochkant die Breite
  // Ein randloses Foto wird beschnitten. Der Ausschnitt rückt so, dass QR-Code und Störer wieder über ihrer alten Stelle liegen.
  // Was über ruhigem Himmel lag, zählt dabei kaum: Dort fällt die aufgefüllte Stelle nicht auf.
  const fokusFuer = (nr: number, k: Kasten) => {
    let s = 0, g = 0;
    for (const t of zeigbar.slice(nr + 1)) {
      if (t.art === 'text' || t.art === 'liste' || t.art === 'linien' || t.w > 90 || t.h > 90 || drinAnteil(t, k) < .7) continue;
      const u = mess.a.unruheUm(t) ** 2, p = fy < 1 ? (t.x + t.w / 2 - k.x) / k.w : (t.y + t.h / 2 - k.y) / k.h; s += p * u; g += u;
    }
    return g ? Math.round(Math.max(0, Math.min(1, s / g)) * 100) : undefined;
  };
  const els: El[] = [], anzahl = zeigbar.length, schritt = Math.min(.15, 2.4 / Math.max(1, anzahl)); let k = 0;
  const start = () => r1(.1 + (k++) * schritt);
  const lage = (b: Kasten) => { const x = r1(Math.max(0, Math.min(99, b.x))), y = r1(Math.max(0, Math.min(99, b.y))); return { x, y, w: r1(Math.max(.5, Math.min(100 - x, b.w))), h: r1(Math.max(.5, Math.min(100 - y, b.h))) }; };

  // Leerer Hintergrund mit seiner Struktur. In Markenfarben zählt nur die Farbe, ein Foto bleibt ein Foto.
  const grundBild = mess && (art === 'foto' || (art === 'struktur' && !immer)) ? mess.einmal('hintergrund', () => mess.a.hintergrund()) : null;
  if (grundBild) els.push({ id: idGrund, typ: 'bild', name: 'Hintergrund', ...(starr && art === 'foto' ? lage(zelle({ x: 0, y: 0, w: 100, h: 100 })) : { x: 0, y: 0, w: 100, h: 100 }), bild: grundBild, passt: 'cover', anim: art === 'foto' && opt.animieren ? 'kenburns' : 'keine', start: 0, dauer: .8 });

  // Erst die Träger (Bilder, Kreise) ausschneiden, damit Texte davon wissen.
  const teile = new Map<RohEl, Ausschnitt>();
  if (mess) for (const [i, e] of roh.entries()) {
    if (e.art === 'flaeche') traeger.push({ alt: e, neu: null, nr: i });
    if (e.art === 'kreis') traeger.push({ alt: e, neu: platz(e, e), nr: i });
    if (e.bild || !(e.art === 'bild' || e.art === 'linien' || (e.art === 'logo' && !m.logo))) continue;
    const ganz = e.w >= 95 && e.h >= 95, frei = e.art === 'linien' || (opt.freistellen && !!e.freistellen && !ganz);
    // Was als eigene Ebene wiederkommt, aus dem Ausschnitt nehmen: Texte immer, Formen nur, wenn sie davor liegen.
    const deckend = roh.filter((t, j) => j > i && (t.art === 'kreis' || t.art === 'flaeche') && (t.deckkraft == null || t.deckkraft >= .98));
    const weg = opt.textWeg ? roh.filter((t, j) => t !== e && ueberlappt(t, e) && ((t.art === 'text' || t.art === 'liste') ? !deckend.some(f => drinAnteil(t, f) > .99) : t.art === 'entfernen' || (j > i && (t.art === 'kreis' || t.art === 'flaeche' || (!frei && (t.art === 'qr' || ((t.art === 'bild' || t.art === 'logo') && drinAnteil(t, e) > .7 && t.w * t.h < e.w * e.h * .4))))))) : [];
    const a = mess.einmal(`${i}|${frei}|${opt.textWeg}`, () => mess.a.ausschneiden(e, frei, weg)); teile.set(e, a);
    if (e.art !== 'linien' && !ganz) traeger.push({ alt: a, neu: dehnbar(e) || band(a) ? null : platz(a, e), nr: i });
  }

  for (const [nr, e] of zeigbar.entries()) {
    const roher: Kasten = { x: z(e.x), y: z(e.y), w: z(e.w), h: z(e.h) };
    const deck = e.deckkraft != null && e.deckkraft < .98 ? Math.max(.05, r1(e.deckkraft * 100) / 100) : undefined;
    const grund: El = { id: ids[nr], typ: 'text', ...lage(zelle(roher)), deck, name: e.beschreibung || undefined, anim: 'keine', start: 0, dauer: .8 };
    const ganz = roher.w >= 95 && roher.h >= 95, frei = opt.felder && e.feld ? e.feld : undefined;
    const anim = (a: El['anim'], dauer = .8): Partial<El> => opt.animieren ? { anim: a, start: a === 'kenburns' ? 0 : start(), dauer } : {};
    if (e.art === 'text') {
      const txt = ((opt.beispiele && e.beispiel) || e.text || '').trim(); if (!txt) continue;
      const { gross, n, titel, gewicht, schriftart, M, t, grad, B, Hp, bw, bh, mx, my, gr, genau } = masse.get(e), breite = Math.max(bw, M.breite * gr / 100) * 1.06 + gr * .1;
      // Zeilenabstand wie im Original: von der ersten bis zur letzten Zeile gemessen. Ob die letzte Zeile ein g oder p hat, macht dabei einen Unterschied.
      const randZeilen = genau ? M.oben + M.unten : M.auf + M.ab;
      const zeilenabstand = n > 1 && !e.hinterlegt ? Math.round(Math.max(.95, Math.min(1.9, (bh - randZeilen * gr / 100) / (n - 1) / gr)) * 100) / 100 : undefined, hoehe = Math.max(n * gr * Math.max(1.14, (zeilenabstand || 0) * 1.01), n > 1 ? bh : 0);
      const ausr = grad && n === 1 ? 'center' : e.ausrichtung || 'left', mitte = e.vertikal === 'mitte' || n > 1 || !!grad;
      const y = mitte ? my - hoehe / 2 : e.vertikal === 'unten' ? my + bh / 2 - hoehe : my - bh / 2 + M.auf * gr / 100 - .9 * gr;
      const tr = traegerVon({ x: mx / B - t.w / 2, y: my / Hp - t.h / 2, w: t.w, h: t.h }), nx = (v: number) => tr ? tr.neu.x + (v - tr.alt.x) * fx : gx(v), ny = tr ? tr.neu.y + (my / Hp - tr.alt.y) * fy : gy(my / Hp);
      // Neben dem Träger darf die Breite wachsen (die Folie ist meist breiter als das Original), darauf schrumpft sie mit.
      const wP = breite / B * (fx < 1 && (starr || tr || ausr !== 'left' || grad) ? fx : 1);
      const xP = ausr === 'center' || grad ? nx(mx / B) - wP / 2 : ausr === 'right' ? nx((mx + bw / 2) / B) - wP : nx((mx - bw / 2) / B);
      els.push({ ...grund, typ: 'text', text: gross ? txt.toUpperCase() : txt, ...lage({ x: xP, y: ny + (y - my) / Hp * fy, w: wP, h: hoehe / Hp * fy }), rolle: titel ? 'titel' : 'text', schriftart,
        gr: r1(gr / Hp * grSkala), zeilenabstand, gewicht, ausr, vert: mitte ? 'mitte' : e.vertikal && e.vertikal !== 'oben' ? e.vertikal : undefined, gross: gross || undefined, drehung: grad || undefined,
        farbe: farbeFuer(e.farbe, m, immer) || 'hell', hinterlegt: e.hinterlegt ? farbeFuer(e.hinterlegt, m, true) : undefined, name: undefined, frei, ...anim(titel ? 'hoch' : 'blende') });
    } else if (e.art === 'liste') {
      const zeilen = (e.zeilen || []).filter(l => l && (l.name || l.preis)); if (!zeilen.length) continue;
      const sauber = (t: string | undefined) => (t || '').replace(/\s*\|\s*/g, ' / ').replace(/\s*\n\s*/g, ' ').trim();
      const text = zeilen.map(l => opt.beispiele && l.beispiel ? l.beispiel.replace(/\s*\n\s*/g, ' ').trim() : [sauber(l.name), sauber(l.preis), sauber(l.info)].join(' | ').replace(/( \| )+$/, '')).join('\n');
      const n = zeilen.length, t = (mess && mess.a.tinte(e)) || roher, zh = Math.min(z(e.zeilenhoehe) > 0 ? z(e.zeilenhoehe) : t.h / n * .7, t.h / n * 1.2);
      // Die Zeilen verteilen sich gleichmäßig: Abstand aus erster und letzter Zeile, halber Abstand Luft oben und unten.
      const abst = n > 1 ? Math.max(zh, (t.h - zh) / (n - 1)) : zh * 1.35, schriftart = schriftVon(e), M = messen(['Hg'], `${schriftart ? `"${schriftart}", ` : ''}${BODY}`, 500);
      const preisschrift = opt.schriften === 'bild' && e.preisschrift && e.preisschrift !== schriftart && SCHRIFTEN.some(f => f.name === e.preisschrift) ? e.preisschrift : undefined;
      els.push({ ...grund, typ: 'liste', text, ...lage(mitTraeger({ x: t.x, y: t.y + zh / 2 - abst / 2, w: t.w * 1.01, h: abst * n })), rolle: 'text', schriftart, preisschrift, punkte: e.punkte || undefined,
        gr: r1(Math.min(zh / (M.auf + M.ab) * 100, abst / 1.1) * grSkala), gewicht: e.gewicht ? Math.round(Math.max(300, Math.min(900, e.gewicht)) / 100) * 100 : undefined, gross: e.grossbuchstaben || undefined,
        farbe: farbeFuer(e.farbe, m, immer) || 'hell', frei: opt.felder ? (e.feld || 'Preisliste') : undefined, ...anim('blende') });
    } else if (e.art === 'flaeche' || e.art === 'kreis') {
      els.push({ ...grund, ...(e.art === 'kreis' ? lage(platz(roher, e)) : {}), typ: 'form', form: e.art === 'kreis' ? 'kreis' : undefined, fuell: farbeFuer(e.fuellung || e.farbe, m, immer) || 'primaer',
        ecken: e.art === 'flaeche' && z(e.ecken) > 0 ? r1(Math.min(50, z(e.ecken))) : undefined, ...anim(e.art === 'kreis' ? 'pop' : 'blende', e.art === 'kreis' ? .7 : .6) });
    } else if (e.art === 'logo' && m.logo) {
      els.push({ ...grund, ...lage(platz(roher, e)), typ: 'logo', ausr: roher.x + roher.w / 2 < 40 ? 'left' : roher.x + roher.w / 2 > 60 ? 'right' : 'center', ...anim('blende') });
    } else if (e.art === 'linien') {
      const a = teile.get(e); if (!a || !a.frei) continue;   // nicht sauber zu trennen: lieber weglassen als ein Kasten mit Hintergrund
      els.push({ ...grund, ...lage(platz(a, e, zelle)), typ: 'bild', bild: a.bild, passt: 'fill', name: e.beschreibung || 'Linien', ...(opt.animieren ? { anim: 'blende', start: 0, dauer: .6 } : {}) });
    } else if (e.art === 'bild' || e.art === 'logo') {
      const a = teile.get(e), bild = e.bild || a?.bild, quer = band(a || roher); if (!bild) continue;
      els.push({ ...grund, ...(ganz ? {} : lage(dehnbar(e) || quer ? zelle(a || roher) : platz(a || roher, e))), typ: 'bild', bild, passt: ganz || dehnbar(e) ? 'cover' : quer ? 'fill' : 'contain', fokus: a && dehnbar(e) ? fokusFuer(nr, a) : undefined, ecken: !a?.frei && z(e.ecken) > 0 ? r1(Math.min(50, z(e.ecken))) : undefined,
        frei, ...anim(ganz ? 'kenburns' : 'zoom') });
    } else if (e.art === 'qr') {
      const b = mess ? platz(roher, e) : zelle(roher), s = Math.max(b.w, b.h);
      els.push({ ...grund, typ: 'qr', text: /^https?:\/\//.test(e.text || '') ? e.text : 'https://showcube.de', ...lage(mess ? b : { ...b, w: s, h: s }), farbe: farbeFuer(e.farbe, m, immer) || 'dunkel', fuell: farbeFuer(e.fuellung, m, immer) || 'hell',
        frei: opt.felder ? (e.feld || 'Link') : undefined, ...anim('zoom') });
    }
  }
  return els;
  };
  // Ein Hochformat bekommt beide Fassungen: hochkant formatfüllend, quer als ganzes Plakat in der Mitte.
  // Passt es dabei irgendwo nicht mehr zusammen, kommt das Original im Ganzen verkleinert in die Mitte: weniger Fläche, aber nichts verrutscht.
  const original = bauen(q.breite / q.hoehe), sicher = (az: number) => { const els = bauen(az); return verrutscht(els, original) ? bauen(az, true) : els; };
  const hoch = genau || !hochkant ? null : sicher(9 / 16), quer = genau ? original : hochkant ? bauen(16 / 9, true) : sicher(16 / 9);
  // Auf dem Bildschirm soll man es aus ein paar Metern lesen können. Der Nachbau für die Selbstkontrolle bleibt beim Original.
  const klar = (els: El[]) => genau ? els : lesbar(els, e => { const r = zeigbar[ids.indexOf(e.id)]; return mess && r ? mess.a.hinterText(r) : null; });
  // Der gemessene Grund ist genauer als die geschätzte Farbe der KI (außer bei Verläufen, da zählen beide Enden).
  const gemessen = !erk.verlauf && mess ? mess.a.grundfarbe() : null;
  const vorlage: DesignVorlage = {
    id: neueId(), name: (erk.name || q.name || 'Vorlage aus Bild').slice(0, 60),
    hinter: farbeFuer(gemessen || erk.hintergrund, m, immer) || 'dunkel', hinter2: erk.verlauf ? farbeFuer(erk.verlauf, m, immer) : undefined,
    quer: klar(quer), hoch: hoch && klar(hoch),
  };
  return { vorlage, hoch: hochkant };
}

/** Kurze Zusammenfassung für die Anzeige: „7 Ebenen: 3 Texte, 2 Flächen, 1 Bild, 1 Logo“. */
export function zusammenfassung(v: DesignVorlage) {
  const n: Record<string, number> = {};
  for (const e of v.quer) { const k = e.typ === 'form' ? (e.form === 'kreis' ? 'kreis' : 'flaeche') : e.typ; n[k] = (n[k] || 0) + 1; }
  const W: Record<string, [string, string]> = { text: ['Text', 'Texte'], liste: ['Liste', 'Listen'], flaeche: ['Fläche', 'Flächen'], kreis: ['Kreis', 'Kreise'], bild: ['Bild', 'Bilder'], logo: ['Logo', 'Logos'], qr: ['QR-Code', 'QR-Codes'], video: ['Video', 'Videos'] };
  const teile = Object.entries(n).map(([k, c]) => c + ' ' + W[k][c === 1 ? 0 : 1]);
  return `${v.quer.length} ${v.quer.length === 1 ? 'Ebene' : 'Ebenen'}: ${teile.join(', ')}`;
}

// ---------- SVG ohne KI ----------
// Unbekannte Dateien sicher machen: kein Skript, keine Ereignisse, keine fremden Inhalte.
export function svgSaeubern(text: string): string {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('Die SVG-Datei ist nicht lesbar.');
  doc.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video').forEach(n => n.remove());
  for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) for (const a of Array.from(el.attributes)) {
    const n = a.name.toLowerCase(), v = a.value.trim().toLowerCase();
    if (n.startsWith('on')) el.removeAttribute(a.name);
    else if ((n === 'href' || n === 'xlink:href') && !(v.startsWith('#') || v.startsWith('data:image/'))) el.removeAttribute(a.name);
  }
  return new XMLSerializer().serializeToString(svg);
}
export function svgMasse(svg: string) {
  const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  let w = parseFloat(el.getAttribute('width') || ''), h = parseFloat(el.getAttribute('height') || '');
  if (!(w > 0 && h > 0) && vb.length === 4 && vb[2] > 0 && vb[3] > 0) { w = vb[2]; h = vb[3]; }
  if (!(w > 0 && h > 0)) { w = 1920; h = 1080; }
  const s = 1600 / Math.max(w, h); return { w: Math.round(w * s), h: Math.round(h * s) };
}
function svgUrl(svg: string, w: number, h: number) {
  const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (!el.getAttribute('viewBox')) { const ow = parseFloat(el.getAttribute('width') || '') || w, oh = parseFloat(el.getAttribute('height') || '') || h; el.setAttribute('viewBox', `0 0 ${ow} ${oh}`); }
  el.setAttribute('width', String(w)); el.setAttribute('height', String(h));
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el));
}
const farbeAus = (css: string): { hex: string; a: number } | null => {
  const m = /rgba?\(([^)]+)\)/.exec(css || ''); if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); const a = p.length > 3 ? p[3] : 1;
  return a <= 0 ? null : { hex: rgbHex(p[0], p[1], p[2]), a };
};
const LEER = 'defs, clipPath, mask, pattern, symbol, marker, linearGradient, radialGradient, filter, title, desc, metadata, style';

/** Liest die Ebenen einer SVG-Datei. Gemessen wird in einem unsichtbaren Rahmen ohne Skripte. */
export async function erkennungAusSvg(q: Quelle): Promise<Erkennung> {
  const W = q.cv.width, H = q.cv.height;
  const fr = document.createElement('iframe');
  fr.setAttribute('sandbox', 'allow-same-origin'); fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = `position:fixed;left:-${W + 100}px;top:0;width:${W}px;height:${H}px;border:0;visibility:hidden;pointer-events:none`;
  document.body.append(fr);
  try {
    const doc = fr.contentDocument; doc.open(); doc.write('<!doctype html><html><body style="margin:0"></body></html>'); doc.close();
    const svgDoc = new DOMParser().parseFromString(q.svg, 'image/svg+xml');
    const svg = doc.importNode(svgDoc.documentElement, true) as unknown as SVGSVGElement;
    if (!svg.getAttribute('viewBox')) { const ow = parseFloat(svg.getAttribute('width') || '') || W, oh = parseFloat(svg.getAttribute('height') || '') || H; svg.setAttribute('viewBox', `0 0 ${ow} ${oh}`); }
    svg.setAttribute('width', String(W)); svg.setAttribute('height', String(H)); svg.style.display = 'block';
    doc.body.append(svg);
    const win = fr.contentWindow, wurzel = svg.getBoundingClientRect();
    const lage = (el: Element) => { const r = el.getBoundingClientRect(); return { x: (r.left - wurzel.left) / W * 100, y: (r.top - wurzel.top) / H * 100, w: r.width / W * 100, h: r.height / H * 100 }; };
    const sichtbar = (el: Element) => { const s = win.getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0 && !el.closest(LEER); };
    const deck = (el: Element, fill: number) => { let o = fill; for (let n: Element | null = el; n && n !== svg.parentElement; n = n.parentElement) o *= parseFloat(win.getComputedStyle(n).opacity || '1'); return o < .98 ? o : null; };
    const gedreht = (el: SVGGraphicsElement) => { const m = el.getCTM?.(); return m && (Math.abs(m.b) > 1e-3 || Math.abs(m.c) > 1e-3); };

    let hintergrund = '#ffffff', verlauf: string | null = null; const elemente: RohEl[] = [], uebernommen = new Set<Element>();
    const blaetter = Array.from(svg.querySelectorAll('rect, circle, ellipse, text, image, path, polygon, polyline, line, use')).filter(sichtbar);
    for (const el of blaetter) {
      const tag = el.tagName.toLowerCase(), s = win.getComputedStyle(el), L = lage(el);
      if (L.w <= 0 || L.h <= 0) continue;
      // Beschnitten, maskiert oder gefiltert: sieht anders aus als das nackte Element, also als Bild übernehmen.
      if (el.closest('[clip-path], [mask], [filter]') || /url\(/.test(s.clipPath + s.mask + s.filter)) continue;
      if (tag === 'text') {
        const t = Array.from(el.querySelectorAll('tspan')).filter(sp => sp.getAttribute('y') || sp.getAttribute('dy')).map(sp => sp.textContent.trim());
        const text = (t.length > 1 ? t.join('\n') : el.textContent.replace(/\s+/g, ' ')).trim(); if (!text) continue;
        // Zeilenhöhe aus dem gemessenen Kasten: das hält auch bei skalierten Gruppen und viewBox.
        const f = farbeAus(s.fill), zh = L.h / Math.max(1, text.split('\n').length);
        const anker = s.textAnchor === 'middle' ? 'center' : s.textAnchor === 'end' ? 'right' : 'left', gw = parseInt(s.fontWeight) || (s.fontWeight === 'bold' ? 700 : 400);
        elemente.push({ art: 'text', ...L, text, zeilenhoehe: zh, gewicht: gw, schrift: gw >= 700 || zh > 7 ? 'titel' : 'text', ausrichtung: anker,
          grossbuchstaben: s.textTransform === 'uppercase', farbe: f?.hex || '#000000', deckkraft: deck(el, f ? f.a * parseFloat(s.fillOpacity || '1') : 1) });
        uebernommen.add(el); continue;
      }
      const flaeche = farbeAus(s.fill), einfach = flaeche && !/url\(/.test(s.fill) && (!s.stroke || s.stroke === 'none') && !gedreht(el as SVGGraphicsElement);
      if ((tag === 'rect' || tag === 'circle' || tag === 'ellipse') && einfach) {
        const o = deck(el, flaeche.a * parseFloat(s.fillOpacity || '1'));
        if (tag === 'rect' && L.x <= 1 && L.y <= 1 && L.w >= 98 && L.h >= 98 && !elemente.length && o == null) { hintergrund = flaeche.hex; uebernommen.add(el); continue; }
        const rx = tag === 'rect' ? parseFloat(el.getAttribute('rx') || el.getAttribute('ry') || '0') : 0;
        const kurz = Math.min(parseFloat(el.getAttribute('width') || '0'), parseFloat(el.getAttribute('height') || '0'));
        elemente.push({ art: tag === 'rect' ? 'flaeche' : 'kreis', ...L, fuellung: flaeche.hex, ecken: rx > 0 && kurz > 0 ? Math.min(50, rx / kurz * 100) : null, deckkraft: o });
        uebernommen.add(el); continue;
      }
      if (tag === 'image') { elemente.push({ art: 'bild', ...L, feld: 'Foto' }); uebernommen.add(el); continue; }
    }
    // Hintergrund als Verlauf? Erste Farbe eines Verlaufs auf einer Fläche über alles.
    const g = svg.querySelector('linearGradient'); if (g && hintergrund === '#ffffff') {
      const stops = Array.from(g.querySelectorAll('stop')).map(st => farbeAus(win.getComputedStyle(st).stopColor)).filter(Boolean);
      const voll = blaetter.find(el => el.tagName.toLowerCase() === 'rect' && /url\(/.test(win.getComputedStyle(el).fill) && lage(el).w >= 98 && lage(el).h >= 98);
      if (voll && stops.length >= 2) { hintergrund = stops[0].hex; verlauf = stops[stops.length - 1].hex; uebernommen.add(voll); }
    }

    // Bilder (<image>) und den Rest (Pfade, Verläufe, Gedrehtes) als Bild rendern.
    const rendern = async (nur: Element | null) => {
      const kopie = svg.cloneNode(true) as SVGSVGElement, alle = Array.from(svg.querySelectorAll('*')), k = Array.from(kopie.querySelectorAll('*'));
      if (nur) { kopie.setAttribute('visibility', 'hidden'); const i = alle.indexOf(nur); if (i >= 0) k[i].setAttribute('visibility', 'visible'); }
      else alle.forEach((el, i) => { if (uebernommen.has(el)) k[i].setAttribute('visibility', 'hidden'); });
      const img = await ladeBild('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(kopie)));
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').drawImage(img, 0, 0, W, H); return cv;
    };
    const ausCv = (cv: HTMLCanvasElement, e: RohEl) => {
      const x = Math.round(e.x / 100 * W), y = Math.round(e.y / 100 * H), w = Math.max(1, Math.round(e.w / 100 * W)), h = Math.max(1, Math.round(e.h / 100 * H));
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, x, y, w, h, 0, 0, w, h); return alsDataUrl(c);
    };
    const bilder = blaetter.filter(el => el.tagName.toLowerCase() === 'image' && uebernommen.has(el));
    let bi = 0;
    for (const e of elemente) if (e.art === 'bild') { const cv = await rendern(bilder[bi++]); e.bild = ausCv(cv, e); }
    const rest = blaetter.filter(el => !uebernommen.has(el));
    if (rest.length) {
      const cv = await rendern(null), d = cv.getContext('2d').getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= 0) {
        const e: RohEl = { art: 'bild', x: x0 / W * 100, y: y0 / H * 100, w: (x1 - x0 + 2) / W * 100, h: (y1 - y0 + 2) / H * 100, beschreibung: 'Grafik aus der Datei' };
        e.bild = ausCv(cv, e); elemente.unshift(e);
      }
    }
    // Felder vorschlagen wie die KI: Preise, die größte Überschrift und Fotos darf der Kunde später ändern.
    const texte = elemente.filter(e => e.art === 'text');
    texte.filter(e => /\d\s*[,.]\s*\d{2}\s*€|€\s*\d|\d\s*(€|EUR)\b/.test(e.text || '')).forEach(e => e.feld = 'Preis');
    const groesste = texte.filter(e => !e.feld).sort((a, b) => z(b.zeilenhoehe) - z(a.zeilenhoehe))[0];
    if (groesste) groesste.feld = 'Überschrift';
    return { name: q.name, hintergrund, verlauf, elemente };
  } finally { fr.remove(); }
}

// ---------- KI (Pro) ----------
let sb: SupabaseClient | null = null;
const client = () => (sb ||= verbinden('showcube-panel'));   // gleiche Sitzung wie das Panel im selben Browser
export const kiMoeglich = hatServer;

export interface KiStand { angemeldet: boolean; email?: string; pro?: boolean; admin?: boolean; grenze?: number | null; genutzt?: number; fehler?: string; }
export async function kiStand(): Promise<KiStand> {
  if (!hatServer) return { angemeldet: false, fehler: 'Kein Server eingerichtet.' };
  const { data } = await client().auth.getSession();
  const s = data?.session; if (!s || s.user?.is_anonymous) return { angemeldet: false };
  const r = await client().rpc('ki_kontingent');
  if (r.error) return { angemeldet: true, email: s.user?.email, fehler: r.error.message };
  return { angemeldet: true, email: s.user?.email, ...(r.data as any) };
}

const MELDUNGEN: Record<string, string> = {
  KI_NICHT_ANGEMELDET: 'Bitte melde dich zuerst im Panel mit deinem ShowCube-Konto an.',
  KI_KEIN_BETRIEB: 'Zu deinem Konto gehört noch kein Betrieb.',
  KI_NUR_PRO: '„Vorlage aus Bild“ mit KI gehört zum Pro-Plan. SVG-Dateien gehen auch ohne Pro.',
  KI_KONTINGENT: 'Das Kontingent für diesen Monat ist aufgebraucht. Am 1. geht es weiter.',
  KI_NICHT_EINGERICHTET: 'Die KI ist auf dem Server noch nicht eingerichtet.',
  KI_ZU_GROSS: 'Das Bild ist zu groß.',
  KI_ZU_LANGE: 'Die KI hat für dieses Bild zu lange gebraucht. Bitte noch einmal versuchen.',
  KI_ABGELEHNT: 'Die KI hat dieses Bild nicht bearbeitet. Probier ein anderes.',
  KI_ZU_VIEL: 'Das Bild hat zu viele Elemente. Schneide es zu oder nimm einen Ausschnitt.',
};
export class KiFehler extends Error { constructor(public code: string, text: string) { super(text); } }

/** quelle = das Bild, auf das sich erkennung und roh beziehen: das Original oder der Ausschnitt, um den es geht. roh = Antwort der KI in Pixeln, analyse = Nummer der Buchung: beides geht beim Nachbessern an die Edge Function zurück. */
export interface KiAntwort { quelle: Quelle; wunsch?: string; erkennung: Erkennung; rest: number | null; roh?: unknown; analyse?: string; kosten?: number; geaendert?: boolean; }
const anfrage = async (body: object): Promise<any> => {
  if (!hatServer) throw new KiFehler('KI_NICHT_EINGERICHTET', MELDUNGEN.KI_NICHT_EINGERICHTET);
  const { data, error } = await client().functions.invoke('vorlage-aus-bild', { body });
  if (error) {
    let code = 'KI_FEHLER', text = 'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.';
    try { const j = await (error as any).context?.json?.(); if (j?.fehler) { code = j.fehler; text = MELDUNGEN[code] || j.text || text; } } catch (e) { /* keine Antwort */ }
    throw new KiFehler(code, text);
  }
  if (!data?.erkennung?.elemente) throw new KiFehler('KI_FEHLER', 'Die Antwort der KI war unvollständig.');
  return data;
};
export const MAX_WUNSCH = 300;   // wie in der Edge Function (anleitung.ts)
/** wunsch = was der Nutzer dazu geschrieben hat, zum Beispiel „Nur die Karte Health Kurse“. */
export async function kiErkennen(q: Quelle, wunsch = ''): Promise<KiAntwort> {
  const b = fuerKi(q), w = wunsch.trim().slice(0, MAX_WUNSCH), d = await anfrage(w ? { ...b, wunsch: w } : b);
  return zuschneiden({ ...d, quelle: q, wunsch: w || undefined, rest: d.rest ?? null }, b);
}
/** Soll nur ein Teil des Bildes zur Vorlage werden, das Bild auf diesen Teil zuschneiden und alle Kästen darauf umrechnen. Danach ist der Ausschnitt für alle
 *  weiteren Schritte (Messen, Vergleichen, Nachbessern) das Original. bild = Maße, in denen die KI das ganze Bild gesehen hat. */
export function zuschneiden(a: KiAntwort, bild: { breite: number; hoehe: number }): KiAntwort {
  const s = a.erkennung.ausschnitt, q = a.quelle; if (!s) return a;
  const x = Math.round(s.x / 100 * q.cv.width), y = Math.round(s.y / 100 * q.cv.height), w = Math.round(s.w / 100 * q.cv.width), h = Math.round(s.h / 100 * q.cv.height); if (w < 40 || h < 40) return a;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(q.cv, -x, -y);
  const quelle: Quelle = { ...q, cv, breite: q.breite * w / q.cv.width, hoehe: q.hoehe * h / q.cv.height };
  // Was mit seiner Mitte außerhalb liegt, gehört zum Nachbarn. Was übersteht, wird am Rand des Ausschnitts abgeschnitten.
  const teil = (v: number, l: number, von: number, g: number) => { const a = Math.max(0, (v - von) / g * 100), b = Math.min(100, (v + l - von) / g * 100); return [a, Math.max(0, b - a)]; };
  const drin = (v: number, l: number, von: number, g: number) => v + l / 2 > von && v + l / 2 < von + g, bleibt = a.erkennung.elemente.map(e => drin(e.x, e.w, s.x, s.w) && drin(e.y, e.h, s.y, s.h));
  const elemente = a.erkennung.elemente.filter((_, i) => bleibt[i]).map(e => {
    const [ex, ew] = teil(e.x, e.w, s.x, s.w), [ey, eh] = teil(e.y, e.h, s.y, s.h);
    return { ...e, x: ex, y: ey, w: ew, h: eh, ...(e.zeilenhoehe ? { zeilenhoehe: e.zeilenhoehe / s.h * 100 } : {}) };
  });
  // Die Rohantwort in Pixeln geht beim Nachbessern zurück. Sie muss zum zugeschnittenen Bild in seiner neuen Größe passen.
  const r = a.roh as any, k = kiMasse(w, h), fx = k.w / (s.w / 100 * bild.breite), fy = k.h / (s.h / 100 * bild.hoehe), ax = s.x / 100 * bild.breite, ay = s.y / 100 * bild.hoehe;
  const px = (v: number, von: number, f: number, max: number) => Math.round(Math.max(0, Math.min(max, (v - von) * f)));
  const roh = r?.elemente?.length === bleibt.length ? { ...r, ausschnitt: { links: 0, oben: 0, rechts: k.w, unten: k.h }, elemente: r.elemente.filter((_: any, i: number) => bleibt[i]).map((e: any) => ({
    ...e, links: px(e.links, ax, fx, k.w), rechts: px(e.rechts, ax, fx, k.w), oben: px(e.oben, ay, fy, k.h), unten: px(e.unten, ay, fy, k.h), ...(e.zeilenhoehe ? { zeilenhoehe: Math.round(e.zeilenhoehe * fy) } : {}) })) } : a.roh;
  return { ...a, quelle, roh, erkennung: { ...a.erkennung, ausschnitt: null, elemente } };
}
/** Original und Nachbau noch einmal zeigen und gezielt ändern lassen. stellen = auffällige Kästen in Prozent. */
export async function kiNachbessern(a: KiAntwort, nachbau: HTMLCanvasElement, stellen: Kasten[]): Promise<KiAntwort> {
  const b = fuerKi(a.quelle), url = nachbau.toDataURL('image/jpeg', .85), X = (v: number) => Math.round(v / 100 * b.breite), Y = (v: number) => Math.round(v / 100 * b.hoehe);
  const d = await anfrage({ ...b, ...(a.wunsch ? { wunsch: a.wunsch } : {}), korrektur: { analyse: a.analyse, roh: a.roh, nachbau: url.slice(url.indexOf(',') + 1), stellen: stellen.map(s => [X(s.x), Y(s.y), X(s.x + s.w), Y(s.y + s.h)]) } });
  return { ...a, erkennung: d.erkennung, roh: d.roh, kosten: d.kosten, geaendert: d.geaendert };
}
