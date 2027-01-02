// Bildanalyse für „Vorlage aus Bild“: alles, was sich messen lässt, misst der Browser selbst.
//
// Die KI sagt, WAS im Bild ist und ungefähr WO (Kästen auf wenige Prozent genau). Für saubere Ebenen reicht das nicht:
// Ein zu knapper Kasten schneidet den Teller an, ein zu großer nimmt das Nachbarbild mit. Darum hier der zweite Schritt,
// ohne KI und ohne Server:
// 1. Grund schätzen: Welche Farbe hat der Hintergrund an jeder Stelle (auch mit Verlauf und Vignette)?
// 2. Inseln finden: zusammenhängende Pixel, die sich vom Grund abheben (Buchstaben, Teller, Rahmen), und jede Insel
//    dem Element zuordnen, in dessen Kasten sie liegt. Daraus kommen die echten Kanten.
// 3. Freistellen: Was außen um ein Motiv herum Grund ist, wird durchsichtig. Was es einschließt, bleibt deckend.
// 4. Leerer Hintergrund: derselbe Grund mit seiner Struktur (Tafel, Papier, Holz), aber ohne Inhalt.
// Auf einem Foto als Hintergrund gibt es keinen gleichmäßigen Grund. Dann werden Texte an ihrer Farbe erkannt und
// aus der Umgebung aufgefüllt, Bilder bleiben rechteckig.
import type { Erkennung, Quelle, RohEl } from './aus-bild';

export interface Kasten { x: number; y: number; w: number; h: number; }   // Prozent des Originals
export interface Ausschnitt extends Kasten { bild: string; frei: boolean; }

const KANTE = 1600;
const hexRgb = (h: string | null | undefined) => { const m = /^#?([0-9a-f]{6})$/i.exec((h || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const neueLeinwand = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const klemme = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const median = (a: number[]) => { if (!a.length) return 0; a.sort((x, y) => x - y); return a[a.length >> 1]; };

// Löcher aus der Umgebung auffüllen („push-pull“): erst immer gröber mitteln, dann von grob nach fein zurück in die Lücken.
// farbe = RGB pro Pixel, gew = 1 (bekannt) oder 0 (Loch). Ändert farbe an den Löchern.
function auffuellen(farbe: Float32Array, gew: Float32Array, w: number, h: number) {
  if (w < 2 && h < 2) return;
  const w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, f2 = new Float32Array(w2 * h2 * 3), g2 = new Float32Array(w2 * h2); let loch = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, g = gew[i]; if (!g) { loch = true; continue; }
    const j = (y >> 1) * w2 + (x >> 1); g2[j] += g; f2[j * 3] += farbe[i * 3] * g; f2[j * 3 + 1] += farbe[i * 3 + 1] * g; f2[j * 3 + 2] += farbe[i * 3 + 2] * g;
  }
  if (!loch) return;
  for (let j = 0; j < g2.length; j++) if (g2[j]) { f2[j * 3] /= g2[j]; f2[j * 3 + 1] /= g2[j]; f2[j * 3 + 2] /= g2[j]; g2[j] = Math.min(1, g2[j]); }
  auffuellen(f2, g2.map(g => g > 0 ? 1 : 0), w2, h2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (gew[i]) continue;
    const fx = klemme((x - .5) / 2, 0, w2 - 1), fy = klemme((y - .5) / 2, 0, h2 - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w2 - 1, x0 + 1), y1 = Math.min(h2 - 1, y0 + 1), a = fx - x0, b = fy - y0;
    for (let c = 0; c < 3; c++) farbe[i * 3 + c] = (f2[(y0 * w2 + x0) * 3 + c] * (1 - a) + f2[(y0 * w2 + x1) * 3 + c] * a) * (1 - b) + (f2[(y1 * w2 + x0) * 3 + c] * (1 - a) + f2[(y1 * w2 + x1) * 3 + c] * a) * b;
  }
}
// Große Lücken mit dem Muster der Umgebung füllen: Für jede Stelle im Loch wird ein ähnlicher Ausschnitt außerhalb gesucht
// („PatchMatch“), erst sehr klein, dann feiner. Zum Schluss kommen die Bildpunkte aus dem Original in voller Auflösung.
function musterFuellen(d: Uint8ClampedArray, loch: Uint8Array, W: number, H: number, fein = 300) {
  const P = 3; let zz = 11; const zufall = () => (zz = (zz * 16807) % 2147483647) / 2147483647;
  let qx: Int16Array = null, qy: Int16Array = null, vw = 0, vh = 0;
  const stufen: number[] = []; for (let k = Math.min(fein, Math.max(W, H)); k >= 36; k /= 2) stufen.unshift(k);
  for (const kante of stufen) {
    const s = kante / Math.max(W, H), w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s)), f = new Float32Array(w * h * 3), m = new Uint8Array(w * h), n = new Uint32Array(w * h);
    for (let y = 0; y < H; y++) { const b = Math.min(h - 1, (y * h / H) | 0); for (let x = 0; x < W; x++) { const j = b * w + Math.min(w - 1, (x * w / W) | 0), i = y * W + x; if (loch[i]) m[j] = 1; n[j]++; for (let c = 0; c < 3; c++) f[j * 3 + c] += d[i * 4 + c]; } }
    for (let j = 0; j < n.length; j++) if (n[j]) for (let c = 0; c < 3; c++) f[j * 3 + c] /= n[j];
    // Quelle darf nur sein, was mit dem ganzen Ausschnitt außerhalb des Lochs liegt.
    const sperre = weiten(m, w, h, P), quellen: number[] = [], ziele: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (sperre[j]) ziele.push(j); else if (x >= P && y >= P && x < w - P && y < h - P) quellen.push(j); }
    if (quellen.length < 30 || !ziele.length) { if (!qx) continue; return; }
    const nx = new Int16Array(w * h), ny = new Int16Array(w * h), gut = (x: number, y: number) => x >= P && y >= P && x < w - P && y < h - P && !sperre[y * w + x];
    for (const j of ziele) {
      const x = j % w, y = (j / w) | 0; let a = -1, b = -1;
      if (qx) { const vj = Math.min(vh - 1, (y * vh / h) | 0) * vw + Math.min(vw - 1, (x * vw / w) | 0); a = Math.round(qx[vj] * w / vw) + (x & 1); b = Math.round(qy[vj] * h / vh) + (y & 1); }
      if (!gut(a, b)) { const q = quellen[(zufall() * quellen.length) | 0]; a = q % w; b = (q / w) | 0; } nx[j] = a; ny[j] = b;
    }
    // Startbild der feineren Stufe aus den Fundstellen der gröberen, sonst das weich gefüllte Bild.
    if (qx) for (const j of ziele) if (m[j]) { const q = ny[j] * w + nx[j]; for (let c = 0; c < 3; c++) f[j * 3 + c] = f[q * 3 + c]; }
    const kosten = (x: number, y: number, a: number, b: number, max: number) => {
      let s = (Math.abs(a - x) + Math.abs(b - y)) / (w + h) * 90000;   // im Zweifel aus der Nähe: Himmel zu Himmel, Wiese zu Wiese
      for (let v = -P; v <= P; v++) for (let u = -P; u <= P; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const i = (Y * w + X) * 3, q = ((b + v) * w + a + u) * 3, g = m[Y * w + X] ? 1 : 3; s += g * ((f[i] - f[q]) ** 2 + (f[i + 1] - f[q + 1]) ** 2 + (f[i + 2] - f[q + 2]) ** 2); if (s > max) return s; }
      return s;
    };
    const K = new Float32Array(w * h);
    for (let runde = 0; runde < 6; runde++) {
      const vor = runde % 2 === 0, dr = vor ? -1 : 1;
      for (const j of ziele) K[j] = kosten(j % w, (j / w) | 0, nx[j], ny[j], Infinity);
      for (let z = 0; z < ziele.length; z++) {
        const j = ziele[vor ? z : ziele.length - 1 - z], x = j % w, y = (j / w) | 0;
        const probe = (a: number, b: number) => { if (!gut(a, b)) return; const k = kosten(x, y, a, b, K[j]); if (k < K[j]) { K[j] = k; nx[j] = a; ny[j] = b; } };
        if (x + dr >= 0 && x + dr < w && sperre[j + dr]) probe(nx[j + dr] - dr, ny[j + dr]);
        if (y + dr >= 0 && y + dr < h && sperre[j + dr * w]) probe(nx[j + dr * w], ny[j + dr * w] - dr);
        for (let r = Math.max(w, h); r >= 1; r /= 2) probe(Math.round(nx[j] + (zufall() * 2 - 1) * r), Math.round(ny[j] + (zufall() * 2 - 1) * r));
      }
      // Jeder Lochpunkt wird zum Mittel dessen, was die Ausschnitte um ihn herum vorschlagen.
      const g = new Float32Array(w * h), neu = new Float32Array(w * h * 3);
      for (const j of ziele) { const x = j % w, y = (j / w) | 0, wt = 1 / (1 + K[j] / 4000); for (let v = -P; v <= P; v++) for (let u = -P; u <= P; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const i = Y * w + X; if (!m[i]) continue; const q = ((ny[j] + v) * w + nx[j] + u) * 3; g[i] += wt; for (let c = 0; c < 3; c++) neu[i * 3 + c] += f[q + c] * wt; } }
      for (const j of ziele) if (m[j] && g[j]) for (let c = 0; c < 3; c++) f[j * 3 + c] = neu[j * 3 + c] / g[j];
    }
    qx = nx; qy = ny; vw = w; vh = h;
  }
  if (!qx) return;
  // Volle Auflösung: vier benachbarte Fundstellen weich gemischt, damit keine Kacheln zu sehen sind.
  const out = d.slice(), sx = vw / W, sy = vh / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!loch[i]) continue;
    const gx = (x + .5) * sx - .5, gy = (y + .5) * sy - .5, x0 = Math.floor(gx), y0 = Math.floor(gy); let R = 0, G = 0, B = 0, S = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
      const X = klemme(x0 + a, 0, vw - 1), Y = klemme(y0 + b, 0, vh - 1), j = Y * vw + X; if (!qx[j] && !qy[j]) continue;
      const u = klemme(Math.round(x + (qx[j] - X) / sx), 0, W - 1), v = klemme(Math.round(y + (qy[j] - Y) / sy), 0, H - 1), q = v * W + u; if (loch[q]) continue;
      const g = (1 - Math.abs(gx - x0 - a)) * (1 - Math.abs(gy - y0 - b)) + .001; R += d[q * 4] * g; G += d[q * 4 + 1] * g; B += d[q * 4 + 2] * g; S += g;
    }
    if (S) { out[i * 4] = R / S; out[i * 4 + 1] = G / S; out[i * 4 + 2] = B / S; }
  }
  d.set(out);
}
/** Füllt die Stellen in ziel mit Muster, jede für sich und nur aus ihrer Nähe: Hinter einem QR-Code an der Hauswand sollen keine Dachziegel stehen. */
export function flicken(d: Uint8ClampedArray, loch: Uint8Array, ziel: Uint8Array, w: number, h: number) {
  const I = inseln(weiten(ziel, w, h, 6), w, h);
  for (let k = 1; k < I.liste.length; k++) {
    const s = I.liste[k], bw = s.x1 - s.x0, bh = s.y1 - s.y0, r = Math.round(klemme(Math.max(Math.min(bw, bh) * 1.1, 40), 40, Math.max(w, h) / 3));
    const x0 = Math.max(0, s.x0 - r), y0 = Math.max(0, s.y0 - r), W = Math.min(w, s.x1 + r + 1) - x0, H = Math.min(h, s.y1 + r + 1) - y0, a = new Uint8ClampedArray(W * H * 4), l = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) { const i = (y + y0) * w + x0; a.set(d.subarray(i * 4, (i + W) * 4), y * W * 4); l.set(loch.subarray(i, i + W), y * W); }
    musterFuellen(a, l, W, H, 220);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + y0) * w + x + x0, j = (y * W + x) * 4; if (ziel[i] && I.nr[i] === k) for (let c = 0; c < 3; c++) d[i * 4 + c] = a[j + c]; }
  }
}
/** Wie gut passt eine aufgefüllte Stelle in ihre Umgebung? Jedes kleine Feld sucht ringsum das ähnlichste (Farbe und Unruhe). Findet es keins, ist es
 *  ein Fleck oder ein fremdes Muster. Ergebnis: die Stellen, an denen mehr als 8 % der Felder nirgends hingehören. */
export function flecken(d: Uint8ClampedArray, loch: Uint8Array, ziel: Uint8Array, w: number, h: number) {
  const F = 8, n = Math.floor(w / F), m = Math.floor(h / F), f = new Float32Array(n * m * 4), voll = new Float32Array(n * m), I = inseln(weiten(ziel, w, h, 6), w, h);
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    let r = 0, g = 0, b = 0, l = 0, q = 0, z = 0; const k = j * n + i;
    for (let y = j * F; y < (j + 1) * F; y++) for (let x = i * F; x < (i + 1) * F; x++) { const o = y * w + x, p = o * 4, hell = d[p] * .3 + d[p + 1] * .59 + d[p + 2] * .11; r += d[p]; g += d[p + 1]; b += d[p + 2]; l += hell; q += hell * hell; z += loch[o]; }
    const a = F * F; f.set([r / a, g / a, b / a, Math.sqrt(Math.max(0, q / a - (l / a) ** 2))], k * 4); voll[k] = z / a;
  }
  return I.liste.slice(1).filter((s, nr) => {
    const r = Math.max(48, Math.min(s.x1 - s.x0, s.y1 - s.y0) * .6), i0 = Math.max(0, Math.floor((s.x0 - r) / F)), i1 = Math.min(n - 1, Math.ceil((s.x1 + r) / F)), j0 = Math.max(0, Math.floor((s.y0 - r) / F)), j1 = Math.min(m - 1, Math.ceil((s.y1 + r) / F));
    const rand: number[] = [], drin: number[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * n + i; if (voll[k] === 0) rand.push(k); else if (voll[k] > .6 && I.nr[(j * F + 4) * w + i * F + 4] === nr + 1) drin.push(k); }
    let fremd = 0;
    for (const k of drin) { const p = k * 4; let best = Infinity; for (const o of rand) { const q = o * 4, ab = Math.hypot(f[p] - f[q], f[p + 1] - f[q + 1], f[p + 2] - f[q + 2]) + 1.5 * Math.abs(f[p + 3] - f[q + 3]); if (ab < best) best = ab; } if (best > 22) fremd++; }
    return fremd > 3 && fremd > drin.length * .08;
  });
}
let messCtx: CanvasRenderingContext2D = null;
/** Von wo bis wo jede Zeile eines geraden Textes in seinem Kasten (Breite bw) etwa reicht, oder null, wenn das nicht abzuschätzen ist. */
function zeilenBereiche(t: RohEl, bw: number, dicke: number): [number, number][] | null {
  if (t.art !== 'text' || Math.abs(t.drehung || 0) >= 1 || !t.text) return null;
  const zeilen = t.text.split('\n'); if (zeilen.length < 2) return null;
  messCtx ||= document.createElement('canvas').getContext('2d'); messCtx.font = '400 100px sans-serif';
  const b = zeilen.map(z => messCtx.measureText(t.grossbuchstaben ? z.toUpperCase() : z).width), max = Math.max(...b, 1), luft = bw * .04 + dicke * .4;
  return b.map(x => { const w = x / max * bw; return t.ausrichtung === 'center' ? [(bw - w) / 2 - luft, (bw + w) / 2 + luft] : t.ausrichtung === 'right' ? [bw - w - luft, bw] : [0, w + luft]; });
}
/** Hinter dem erwarteten Zeilenende zählt nur noch, was dicht am letzten Buchstaben sitzt. Steht dort mit Abstand etwas Dunkles, ist es das Foto (ein
 *  Dachfirst neben der kurzen letzten Zeile) und bleibt stehen. Nimmt es aus der Maske und sagt, wie viele Punkte das waren. */
export function ausreisser(nur: Uint8Array, bw: number, bh: number, bereich: [number, number][], dicke: number): number {
  const luft = bw * .04 + dicke * .4, I = inseln(nur, bw, bh), raus = new Uint8Array(I.liste.length), zeilen = bereich.map(() => [] as number[]); let n = 0;
  I.liste.forEach((s, j) => { if (j) zeilen[klemme(Math.floor((s.y0 + s.y1) / 2 / bh * bereich.length), 0, bereich.length - 1)].push(j); });
  zeilen.forEach((z, i) => {
    const a = bereich[i][0] <= 0 ? 0 : bereich[i][0] + luft, e = bereich[i][1] >= bw ? bw : bereich[i][1] - luft; let links = a, rechts = a;
    for (const j of z) { const s = I.liste[j]; if (s.x0 < e && s.x1 > a) { rechts = Math.max(rechts, s.x1); links = Math.min(links, s.x0); } }
    for (const j of z.slice().sort((x, y) => I.liste[x].x0 - I.liste[y].x0)) { const s = I.liste[j]; if (s.x0 < e) continue; if (s.x0 - rechts > dicke * .5) raus[j] = 1; else rechts = Math.max(rechts, s.x1); }
    for (const j of z.slice().sort((x, y) => I.liste[y].x1 - I.liste[x].x1)) { const s = I.liste[j]; if (s.x1 > a) continue; if (links - s.x1 > dicke * .5) raus[j] = 1; else links = Math.min(links, s.x0); }
  });
  for (let k = 0; k < nur.length; k++) if (nur[k] && raus[I.nr[k]]) { nur[k] = 0; n++; }
  return n;
}
// Maske um r Pixel weiten (Quadrat, zweimal eindimensional).
function weiten(m: Uint8Array, w: number, h: number, r: number) {
  if (r < 1) return m;
  const a = new Uint8Array(m.length), b = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0, bis = -1; x < w + r; x++) { if (x < w && m[y * w + x]) bis = x + r; const z = x - r; if (z >= 0 && bis >= z) a[y * w + z] = 1; }
  for (let x = 0; x < w; x++) for (let y = 0, bis = -1; y < h + r; y++) { if (y < h && a[y * w + x]) bis = y + r; const z = y - r; if (z >= 0 && bis >= z) b[z * w + x] = 1; }
  return b;
}
/** Anteil der gesetzten Punkte im Quadrat um jeden Punkt. */
function weichzeichnen(m: Uint8Array, w: number, h: number, r: number) {
  const a = new Float32Array(m.length), b = new Float32Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let u = -r; u <= r; u++) s += m[y * w + klemme(x + u, 0, w - 1)]; a[y * w + x] = s / (2 * r + 1); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let u = -r; u <= r; u++) s += a[klemme(y + u, 0, h - 1) * w + x]; b[y * w + x] = s / (2 * r + 1); }
  return b;
}
const schrumpfen = (m: Uint8Array, w: number, h: number, r: number) => weiten(m.map(v => v ? 0 : 1), w, h, r).map(v => v ? 0 : 1);
/** Wo das Bild eine Oberfläche hat (Tuch, Stein, Brett), auch wenn sie im Mittel so dunkel oder hell ist wie der Grund: Die Helligkeit schwankt dort
 *  auf engem Raum deutlich stärker als auf dem leeren Grund. Schmale Streifen (Kratzer, der Rand neben einer harten Kante) zählen nicht. */
export function oberflaeche(d: Uint8ClampedArray, w: number, h: number, leer: (i: number) => boolean): Uint8Array {
  const r = Math.max(3, Math.round(Math.max(w, h) / 300)), B = w + 1, s1 = new Float64Array(B * (h + 1)), s2 = new Float64Array(B * (h + 1)), st = new Float32Array(w * h), probe: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0, a = 0, b = 0; x < w; x++) { const i = (y * w + x) * 4, l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; a += l; b += l * l; const k = (y + 1) * B + x + 1; s1[k] = s1[k - B] + a; s2[k] = s2[k - B] + b; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r) * B, y1 = Math.min(h, y + r + 1) * B, n = (x1 - x0) * (y1 - y0) / B, i = y * w + x;
    const m = (s1[y1 + x1] - s1[y0 + x1] - s1[y1 + x0] + s1[y0 + x0]) / n; st[i] = Math.sqrt(Math.max(0, (s2[y1 + x1] - s2[y0 + x1] - s2[y1 + x0] + s2[y0 + x0]) / n - m * m));
    if (!(i % 37) && leer(i)) probe.push(st[i]);
  }
  const ab = Math.max(7, median(probe) * 3), m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) if (st[i] > ab) m[i] = 1;
  return weiten(schrumpfen(m, w, h, r * 2), w, h, r);   // das Fenster macht jede Kante um r breiter, das geht hier wieder ab
}
// Zusammenhängende Inseln (8 Nachbarn). Gibt Nummern pro Pixel (0 = keine) und Kasten und Fläche je Insel.
interface Insel { x0: number; y0: number; x1: number; y1: number; n: number; }
function inseln(m: Uint8Array, w: number, h: number): { nr: Int32Array; liste: Insel[] } {
  const nr = new Int32Array(w * h), liste: Insel[] = [null], stapel = new Int32Array(w * h);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || nr[s]) continue;
    const k = liste.length, I = { x0: w, y0: h, x1: 0, y1: 0, n: 0 }; let p = 0; stapel[p++] = s; nr[s] = k;
    while (p) {
      const i = stapel[--p], x = i % w, y = (i / w) | 0; I.n++;
      if (x < I.x0) I.x0 = x; if (x > I.x1) I.x1 = x; if (y < I.y0) I.y0 = y; if (y > I.y1) I.y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const j = yy * w + xx; if (m[j] && !nr[j]) { nr[j] = k; stapel[p++] = j; } }
    }
    liste.push(I);
  }
  return { nr, liste };
}

export class BildAnalyse {
  readonly W: number; readonly H: number; readonly d: Uint8ClampedArray; private cv: HTMLCanvasElement;
  readonly gleichmaessig: boolean;            // gibt es einen Grund, von dem sich Inhalte abheben?
  private grund: Float32Array = null;         // geschätzte Grundfarbe pro Pixel (RGB)
  private papier: Float32Array = null;        // derselbe Grund ohne die Flächen, die darauf liegen: der leere Hintergrund
  private schwelle = 40;                      // ab diesem Farbabstand ist ein Pixel sicher Inhalt
  private unruhe = 40;                        // ab diesem Farbabstand ist es nicht mehr glatter Grund (Kratzer, Maserung, Inhalt)
  private nr: Int32Array = null; private liste: Insel[] = [];
  private rau: Uint8Array = null;             // 1 = Oberfläche mit Struktur (siehe oberflaeche)
  private flach: Uint8Array = null;           // 1 = hier liegt etwas auf einer einfarbigen Fläche: eigener, glatter Grund
  private besitzer: Int32Array = null;        // Insel → Index des Elements, -1 = gehört zu keinem
  private els: RohEl[];
  readonly flecken: Kasten[] = [];            // Stellen, an denen sich das Foto nicht sauber auffüllen ließ (Prozent)

  constructor(q: Quelle, private erk: Erkennung) {
    const s = Math.min(1, KANTE / Math.max(q.cv.width, q.cv.height));
    this.cv = neueLeinwand(Math.round(q.cv.width * s), Math.round(q.cv.height * s)); this.W = this.cv.width; this.H = this.cv.height;
    const c = this.cv.getContext('2d', { willReadFrequently: true }); c.drawImage(q.cv, 0, 0, this.W, this.H);
    this.d = c.getImageData(0, 0, this.W, this.H).data; this.els = erk.elemente;
    // Fotos und Farbflächen: Kasten der KI einmal genau auf die Kanten im Bild setzen, damit kein Spalt und kein Rest bleibt.
    for (const e of this.els) if (e.art === 'flaeche' || e.art === 'kreis' || (e.art === 'bild' && !e.freistellen)) Object.assign(e, this.einrasten(e));
    // Endet ein Motiv laut KI einen Hauch vor dem Bildrand, meint sie den Rand.
    for (const e of this.els) if (e.art === 'bild' && e.freistellen) { const x0 = e.x < 1.2 ? 0 : e.x, y0 = e.y < 1.2 ? 0 : e.y, x1 = e.x + e.w > 98.8 ? 100 : e.x + e.w, y1 = e.y + e.h > 98.8 ? 100 : e.y + e.h; Object.assign(e, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); }
    this.gleichmaessig = erk.hintergrund_art !== 'foto' && this.grundSchaetzen();
    this.papier = this.grund; const lokal = this.gruendeVorOrt();
    if (this.gleichmaessig || lokal) this.zuordnen();
  }
  private px(e: Kasten, rand = 0) {
    const x0 = klemme(Math.floor(e.x / 100 * this.W - rand), 0, this.W - 1), y0 = klemme(Math.floor(e.y / 100 * this.H - rand), 0, this.H - 1);
    return { x0, y0, x1: klemme(Math.ceil((e.x + e.w) / 100 * this.W + rand), x0 + 1, this.W), y1: klemme(Math.ceil((e.y + e.h) / 100 * this.H + rand), y0 + 1, this.H) };
  }
  private prozent(x0: number, y0: number, x1: number, y1: number): Kasten { return { x: x0 / this.W * 100, y: y0 / this.H * 100, w: (x1 - x0) / this.W * 100, h: (y1 - y0) / this.H * 100 }; }

  // Schritt 1: grobes Raster, in jedem Feld der Median der Pixel außerhalb von Bildern und Flächen, dann geglättet hochgerechnet.
  private grundSchaetzen(): boolean {
    const { W, H, d } = this, belegt = new Uint8Array(W * H), hex = hexRgb(this.erk.hintergrund);
    for (const e of this.els) if (!['text', 'liste', 'linien'].includes(e.art) && !(e.w > 90 && e.h > 90)) { const k = this.px(e); for (let y = k.y0; y < k.y1; y++) belegt.fill(1, y * W + k.x0, y * W + k.x1); }
    const gx = 16, gy = Math.max(4, Math.round(16 * H / W)), f = new Float32Array(gx * gy * 3), g = new Float32Array(gx * gy), streuung: number[] = []; let bekannt = 0;
    for (let b = 0; b < gy; b++) for (let a = 0; a < gx; a++) {
      const r: number[] = [], gr: number[] = [], bl: number[] = []; let alle = 0;
      for (let y = (b * H / gy) | 0; y < ((b + 1) * H / gy | 0); y += 2) for (let x = (a * W / gx) | 0; x < ((a + 1) * W / gx | 0); x += 2) {
        alle++; const i = y * W + x; if (belegt[i] || d[i * 4 + 3] < 128) continue;
        if (hex && !this.erk.verlauf && Math.hypot(d[i * 4] - hex[0], d[i * 4 + 1] - hex[1], d[i * 4 + 2] - hex[2]) > 110) continue;
        r.push(d[i * 4]); gr.push(d[i * 4 + 1]); bl.push(d[i * 4 + 2]);
      }
      if (r.length < alle * .12) continue;
      const j = b * gx + a, roh = r.slice(); f[j * 3] = median(r); f[j * 3 + 1] = median(gr); f[j * 3 + 2] = median(bl); g[j] = 1; bekannt++;
      streuung.push(median(roh.map(v => Math.abs(v - f[j * 3]))));
    }
    if (bekannt < gx * gy * .12) return false;
    auffuellen(f, g, gx, gy);
    const glatt = new Float32Array(f.length);
    for (let b = 0; b < gy; b++) for (let a = 0; a < gx; a++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let y = Math.max(0, b - 1); y <= Math.min(gy - 1, b + 1); y++) for (let x = Math.max(0, a - 1); x <= Math.min(gx - 1, a + 1); x++) { s += f[(y * gx + x) * 3 + c]; n++; } glatt[(b * gx + a) * 3 + c] = s / n; }
    this.schwelle = this.unruhe = klemme(22 + median(streuung) * 6, 28, 62);
    // Auf Tafel, Holz oder Papier verbinden Kratzer sonst Buchstaben mit dem Banner daneben. Dort gilt als Inhalt erst,
    // was ein Drittel so stark absticht wie die Schrift, die direkt auf dem Grund steht.
    if (this.erk.hintergrund_art === 'struktur' && hex) {
      const k = this.els.filter(e => e.art === 'text' || e.art === 'liste').map(e => hexRgb(e.farbe)).filter(Boolean).map(f => Math.hypot(f[0] - hex[0], f[1] - hex[1], f[2] - hex[2])).filter(a => a > 90);
      if (k.length) this.schwelle = klemme(median(k) * .33, this.unruhe, 110);
    }
    const G = this.grund = new Float32Array(W * H * 3);
    for (let y = 0; y < H; y++) { const fy = klemme((y + .5) / H * gy - .5, 0, gy - 1), y0 = fy | 0, y1 = Math.min(gy - 1, y0 + 1), v = fy - y0;
      for (let x = 0; x < W; x++) { const fx = klemme((x + .5) / W * gx - .5, 0, gx - 1), x0 = fx | 0, x1 = Math.min(gx - 1, x0 + 1), u = fx - x0, i = (y * W + x) * 3;
        for (let c = 0; c < 3; c++) G[i + c] = (glatt[(y0 * gx + x0) * 3 + c] * (1 - u) + glatt[(y0 * gx + x1) * 3 + c] * u) * (1 - v) + (glatt[(y1 * gx + x0) * 3 + c] * (1 - u) + glatt[(y1 * gx + x1) * 3 + c] * u) * v; } }
    return true;
  }
  /** Ein weißer Haken auf einem roten Feld hebt sich vom Feld ab, nicht vom weißen Papier daneben. Wo Flächen liegen oder ein Element ringsum von einer
   *  einzigen anderen Farbe umgeben ist, gilt darum diese Farbe als Grund. Gibt zurück, ob es solche Stellen gibt. */
  private gruendeVorOrt(): boolean {
    const { W, H, d } = this, nah = (a: number[], i: number) => Math.hypot(d[i * 4] - a[0], d[i * 4 + 1] - a[1], d[i * 4 + 2] - a[2]);
    const mitte = (p: number[]) => [0, 1, 2].map(c => median(p.map(i => d[i * 4 + c]))); let n = 0;
    const setzen = (k: { x0: number; y0: number; x1: number; y1: number }, f: number[], rund = false) => {
      if (!n) this.grund = this.papier ? this.papier.slice() : new Float32Array(W * H * 3); this.flach ||= new Uint8Array(W * H); n++;
      const rx = (k.x1 - k.x0) / 2, ry = (k.y1 - k.y0) / 2;
      for (let y = k.y0; y < k.y1; y++) for (let x = k.x0; x < k.x1; x++) {
        const i = y * W + x, aussen = rund ? (1 - Math.hypot((x + .5 - k.x0 - rx) / rx, (y + .5 - k.y0 - ry) / ry)) * Math.min(rx, ry) : 9; if (aussen < 0) continue;
        // Der Rand der Fläche ist vom JPEG verwischt. Er ist kein Inhalt.
        const rand = rund ? aussen < 3 : (x < k.x0 + 2 && x > 1) || (y < k.y0 + 2 && y > 1) || (x >= k.x1 - 2 && x < W - 2) || (y >= k.y1 - 2 && y < H - 2);
        this.flach[i] = 1; for (let c = 0; c < 3; c++) this.grund[i * 3 + c] = rand ? d[i * 4 + c] : f[c];
      }
    };
    for (const e of this.els) {
      const k = this.px(e), p: number[] = [], schritt = Math.max(1, Math.round(Math.sqrt((k.x1 - k.x0) * (k.y1 - k.y0) / 4000)));
      if (e.art === 'flaeche' || e.art === 'kreis') {
        if (e.w > 95 && e.h > 95) continue;
        const u = e.art === 'kreis' ? .15 : 0, ux = (k.x1 - k.x0) * u, uy = (k.y1 - k.y0) * u;
        for (let y = Math.round(k.y0 + uy); y < k.y1 - uy; y += schritt) for (let x = Math.round(k.x0 + ux); x < k.x1 - ux; x += schritt) p.push(y * W + x);
        const f = hexRgb(e.fuellung), eigen = f ? p.filter(i => nah(f, i) < 70) : p; if (eigen.length < p.length * .35) continue;
        const m = mitte(eigen); if (eigen.filter(i => nah(m, i) < 24).length > eigen.length * .85) setzen(k, m, e.art === 'kreis');
      } else if (!(e.art === 'bild' && !e.freistellen) && e.art !== 'qr' && e.art !== 'entfernen' && e.w * e.h < 2500) {
        const a = this.px(e, Math.max(3, Math.min(W, H) * .004)), b = this.px(e, Math.max(6, Math.min(W, H) * .01));
        for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (x < a.x0 || x >= a.x1 || y < a.y0 || y >= a.y1) p.push(y * W + x);
        if (p.length < 40 || p.some(i => d[i * 4 + 3] < 128)) continue;
        const m = mitte(p); if (p.filter(i => nah(m, i) < 24).length < p.length * .85) continue;
        const bisher = this.grund && (this.gleichmaessig || this.flach?.[p[0]]) ? median(p.map(i => Math.hypot(...[0, 1, 2].map(c => this.grund[i * 3 + c] - m[c])))) : 999;
        if (bisher > 30) setzen(a, m);
      }
    }
    return n > 0;
  }
  /** Hat das Element einen bekannten Grund, von dem es sich abhebt? Auf einem Foto nur dort, wo es auf einer Fläche liegt. */
  private hatGrund(e: Kasten) { const k = this.px(e); return this.gleichmaessig || (!!this.flach && [[k.x0, k.y0], [k.x1 - 1, k.y0], [k.x0, k.y1 - 1], [k.x1 - 1, k.y1 - 1]].every(([x, y]) => this.flach[y * this.W + x])); }
  private schwelleBei(i: number) { return this.flach?.[i] ? 40 : this.schwelle; }
  private abstand(i: number) { const { d, grund: G } = this; return d[i * 4 + 3] < 128 || (!this.gleichmaessig && !this.flach[i]) ? 0 : Math.hypot(d[i * 4] - G[i * 3], d[i * 4 + 1] - G[i * 3 + 1], d[i * 4 + 2] - G[i * 3 + 2]); }

  // Schritt 2: jede Insel gehört dem kleinsten Kasten, in dem sie zu mindestens 60 % liegt. Schmale Trennlinien kommen zuerst
  // (ihre Punkte lägen sonst auch im Nachbarbild), ein Rahmen um alles nimmt sich die Punkte am Rand und am Ende den Rest.
  private zuordnen() {
    const { W, H } = this, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) if (this.abstand(i) > this.schwelleBei(i)) m[i] = 1;
    const { nr, liste } = inseln(m, W, H); this.nr = nr; this.liste = liste;
    const besitzer = this.besitzer = new Int32Array(liste.length).fill(-1), alle = this.els.map((e, i) => ({ e, i }));
    const rand = (I: Insel) => Math.min(I.x0 / W, I.y0 / H, 1 - I.x1 / W, 1 - I.y1 / H), rahmen = alle.filter(({ e }) => e.art === 'linien' && e.w > 80 && e.h > 80);
    const texte = this.els.filter(e => e.art === 'text' || e.art === 'liste').map(e => this.px(e, Math.min(W, H) * .005)), imText = (I: Insel) => { const x = (I.x0 + I.x1) / 2, y = (I.y0 + I.y1) / 2; return texte.some(t => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1); };
    for (const { i } of rahmen) liste.forEach((I, k) => { if (k && rand(I) < .06 && Math.max(I.x1 - I.x0, I.y1 - I.y0) < Math.min(W, H) * .02 && !imText(I)) besitzer[k] = i; });
    const schmal = (e: RohEl) => e.art === 'linien' && Math.min(e.w / 100 * W, e.h / 100 * H) < Math.min(W, H) * .05, rang = (e: RohEl) => schmal(e) ? 0 : e.art === 'linien' && e.w * e.h > 1200 ? 2 : 1;
    // Zierstriche neben einem Motiv gehören ihnen selbst, der letzte Buchstabe einer Zeile, die in ihren Kasten ragt, aber der Schrift.
    const schrift = this.els.filter(e => e.art === 'text' || e.art === 'liste'), trifft = (a: Kasten, b: Kasten) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const gewicht = new Map(this.els.map(e => [e, Math.max(e.w * e.h, ...(e.art === 'linien' ? schrift.filter(t => trifft(t, e)).map(t => t.w * t.h * 1.001) : []))]));
    // Ein Salzkorn auf der Brezel ist kein Zierstrich, auch wenn es in dessen Kasten liegt: Ringsum ist Motiv, nicht Grund.
    const eingebettet = (I: Insel) => Math.max(I.x1 - I.x0, I.y1 - I.y0) < Math.min(W, H) * .03 && [[0, 0], [.5, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]].filter(([u, v]) => {
      const x = klemme(Math.round(I.x0 - 4 + u * (I.x1 - I.x0 + 8)), 0, W - 1), y = klemme(Math.round(I.y0 - 4 + v * (I.y1 - I.y0 + 8)), 0, H - 1); return this.abstand(y * W + x) > this.unruhe; }).length > 5;
    for (const { e, i } of alle.sort((a, b) => rang(a.e) - rang(b.e) || gewicht.get(a.e) - gewicht.get(b.e))) {
      const text = e.art === 'text' || e.art === 'liste', K = this.px(e), k = this.px(e, schmal(e) ? 3 : text ? Math.min(e.h / 100 * H * .25, H * .012) : Math.min(W, H) * .012);
      // Mitte des Kastens: Ein Umriss um den Text (Schild, Banner) lässt sie frei, Schrift nicht.
      const mx = (K.x1 - K.x0) * .2, my = (K.y1 - K.y0) * .25, zahl = new Map<number, [number, number]>();
      for (let y = k.y0; y < k.y1; y++) for (let x = k.x0; x < k.x1; x++) {
        const n = nr[y * W + x]; if (!n || besitzer[n] >= 0) continue; const z = zahl.get(n) || [0, 0]; z[0]++;
        if (x > K.x0 + mx && x < K.x1 - mx && y > K.y0 + my && y < K.y1 - my) z[1]++; zahl.set(n, z);
      }
      for (const [n, [c, innen]] of zahl) {
        const I = liste[n]; if (c < I.n * .6 || (e.art === 'linien' && this.schwelle > this.unruhe && eingebettet(I))) continue;
        if (text && I.x1 - I.x0 > (K.x1 - K.x0) * .85 && I.y1 - I.y0 > (K.y1 - K.y0) * .85 && innen < I.n * .05) continue;
        if (e.w > 80 && e.h > 80 && e.art === 'linien' && rand(I) > .07) continue;
        besitzer[n] = i;
      }
    }
  }
  /** Die echten Kanten eines Textes (Kasten um die Buchstaben), oder null, wenn sie sich nicht sicher messen lassen. */
  tinte(e: RohEl): Kasten | null {
    if (!this.hatGrund(e)) return null;
    const ich = this.els.indexOf(e), zh = (e.zeilenhoehe || e.h) / 100 * this.H; let x0 = this.W, y0 = this.H, x1 = 0, y1 = 0, n = 0;
    this.liste.forEach((I, k) => {
      if (!k || this.besitzer[k] !== ich || Math.max(I.y1 - I.y0, I.x1 - I.x0) < zh * .22) return;   // Staub und Kratzer zählen nicht
      x0 = Math.min(x0, I.x0); y0 = Math.min(y0, I.y0); x1 = Math.max(x1, I.x1 + 1); y1 = Math.max(y1, I.y1 + 1); n++;
    });
    if (!n) return null;
    // Die Punkte auf Ä, Ö und Ü sind klein, zählen aber zur Höhe der Zeile. Sonst gerät „Überall“ kleiner als „Faire Preise“.
    if (/[ÄÖÜ]/.test((e.grossbuchstaben ? (e.text || '').toUpperCase() : e.text || '').split('\n')[0])) { const oben = y0 - zh * .4; this.liste.forEach((I, k) => { if (k && this.besitzer[k] === ich && I.y0 >= oben && I.y0 < y0 && I.x0 >= x0 && I.x1 < x1 && Math.min(I.y1 - I.y0, I.x1 - I.x0) >= zh * .05) y0 = I.y0; }); }
    const k = this.prozent(x0, y0, x1, y1);
    return k.w > e.w * .6 && k.w < e.w * 1.35 && k.h > e.h * .5 && k.h < e.h * 1.6 ? k : null;
  }
  /** Kanten von Fotos und Farbflächen auf die Stelle schieben, an der die Farbe im Bild wirklich springt (höchstens 1,5 % daneben). */
  private einrasten(e: RohEl): Kasten {
    const { W, H, d } = this, k = this.px(e), r = Math.round(Math.max(W, H) * .012), rund = e.art === 'kreis' ? .44 : .25;
    const fuell = hexRgb(e.fuellung);
    const sprung = (fest: number, von: number, bis: number, quer: boolean) => {   // mittlerer Farbsprung zwischen zwei Nachbarlinien
      let s = 0, n = 0; for (let t = von; t < bis; t += 2) { const i = (quer ? fest * W + t : t * W + fest) * 4, j = i - (quer ? W : 1) * 4; s += Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]); n++; }
      return n ? s / n : 0;
    };
    // Bei Farbflächen muss innen die Füllfarbe stehen. Sonst rastet der Rahmen um einen QR-Code an dessen weißem Feld ein.
    const innenPasst = (linie: number, von: number, bis: number, quer: boolean) => {
      let gut = 0, n = 0; for (let t = von; t < bis; t += 2) { const i = (quer ? linie * W + t : t * W + linie) * 4; if (Math.hypot(d[i] - fuell[0], d[i + 1] - fuell[1], d[i + 2] - fuell[2]) < 70) gut++; n++; }
      return n > 0 && gut > n * .6;
    };
    const kante = (wo: number, max: number, von: number, bis: number, quer: boolean, ende: boolean) => {
      if (wo <= max * .008) return 0; if (wo >= max * .992) return max;
      const a = von + Math.round((bis - von) * rund), b = bis - Math.round((bis - von) * rund), werte: [number, number][] = [];
      for (let p = Math.max(1, wo - r); p <= Math.min(max - 1, wo + r); p++) werte.push([sprung(p, a, b, quer), p]);
      const mitte = median(werte.map(w => w[0])), wahl = fuell && e.art === 'flaeche' ? werte.filter(w => innenPasst(w[1] + (ende ? -2 : 1), a, b, quer)) : werte, best = wahl.reduce((x, y) => y[0] > x[0] ? y : x, [0, wo]);
      return best[0] > 24 && best[0] > mitte * 3 ? best[1] : wo;   // nur ein klarer Sprung zählt
    };
    const x0 = kante(k.x0, W, k.y0, k.y1, false, false), x1 = kante(k.x1, W, k.y0, k.y1, false, true), y0 = kante(k.y0, H, k.x0, k.x1, true, false), y1 = kante(k.y1, H, k.x0, k.x1, true, true);
    return x1 - x0 > 4 && y1 - y0 > 4 ? this.prozent(x0, y0, x1, y1) : { x: e.x, y: e.y, w: e.w, h: e.h };
  }
  /** Wie viel los ist rund um einen Kasten: mittlerer Farbsprung zwischen Nachbarpunkten in einem schmalen Streifen außen herum. */
  unruheUm(e: Kasten): number {
    const { W, d } = this, a = this.px(e, 4), b = this.px(e, 4 + Math.min(this.W, this.H) * .03); let s = 0, n = 0;
    for (let y = b.y0; y < b.y1 - 1; y += 2) for (let x = b.x0; x < b.x1 - 1; x += 2) { if (x >= a.x0 && x < a.x1 && y >= a.y0 && y < a.y1) continue; const i = (y * W + x) * 4; s += Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + W * 4 + 1]); n++; }
    return n ? s / n : 0;
  }
  /** Farbe hinter einer Schrift (Median der Pixel, die nicht nach Schrift aussehen). */
  hinterText(e: RohEl): number[] | null {
    const { W, d } = this, f = hexRgb(e.farbe), k = this.px(e), u: number[][] = [[], [], []]; if (!f) return null;
    for (let y = k.y0; y < k.y1; y += 3) for (let x = k.x0; x < k.x1; x += 3) { const i = (y * W + x) * 4; if (Math.hypot(d[i] - f[0], d[i + 1] - f[1], d[i + 2] - f[2]) > 90) for (let c = 0; c < 3; c++) u[c].push(d[i + c]); }
    return u[0].length > 20 ? u.map(median) : null;
  }
  /** Gemessene Grundfarbe (Median), falls es einen gleichmäßigen Grund gibt. */
  grundfarbe(): string | null {
    if (!this.gleichmaessig) return null;
    const k: number[][] = [[], [], []]; for (let i = 0; i < this.W * this.H; i += 997) for (let c = 0; c < 3; c++) k[c].push(this.papier[i * 3 + c]);
    return '#' + k.map(a => Math.round(median(a)).toString(16).padStart(2, '0')).join('');
  }

  /** Motiv ausschneiden. frei = Grund drumherum durchsichtig. weg = Texte und Formen, die als eigene Ebene wiederkommen. */
  ausschneiden(e: RohEl, frei: boolean, weg: RohEl[]): Ausschnitt {
    return (frei && this.hatGrund(e) && this.freigestellt(e, weg)) || this.rechteckig(e, weg);
  }
  private freigestellt(e: RohEl, weg: RohEl[]): Ausschnitt | null {
    const { W, H, nr, besitzer, liste } = this, ich = this.els.indexOf(e), linien = e.art === 'linien';
    // Inseln des Motivs. Der Kasten der KI darf um ein Achtel wachsen, damit nichts angeschnitten wird.
    const mass = Math.min(e.w / 100 * W, e.h / 100 * H), G = this.px(e, Math.max(Math.min(W, H) * .02, mass * .12));
    let x0 = W, y0 = H, x1 = 0, y1 = 0, flaeche = 0;
    const klein = linien ? 4 : Math.max(4, e.w * e.h / 1e4 * W * H * .00015);
    const meine = new Uint8Array(liste.length);
    for (let k = 1; k < liste.length; k++) {
      const I = liste[k]; if (besitzer[k] !== ich || I.n < klein) continue;
      meine[k] = 1; flaeche += I.n; x0 = Math.min(x0, I.x0); y0 = Math.min(y0, I.y0); x1 = Math.max(x1, I.x1 + 1); y1 = Math.max(y1, I.y1 + 1);
    }
    // Die größte Insel ist das Motiv selbst (der Teller): Sie darf weiter über den Kasten hinausragen als Beiwerk.
    let k0 = 0; for (let k = 1; k < liste.length; k++) if (meine[k] && liste[k].n > (k0 ? liste[k0].n : 0)) k0 = k;
    if (k0 && liste[k0].n > flaeche * .5) { const g = this.px(e, mass * .3), I = liste[k0]; G.x0 = Math.min(G.x0, Math.max(g.x0, I.x0)); G.y0 = Math.min(G.y0, Math.max(g.y0, I.y0)); G.x1 = Math.max(G.x1, Math.min(g.x1, I.x1 + 1)); G.y1 = Math.max(G.y1, Math.min(g.y1, I.y1 + 1)); }
    const stoff = e.art === 'bild' ? this.unterlage(ich, G, meine, flaeche) : null;
    if (stoff) { x0 = Math.min(x0, stoff.x0); y0 = Math.min(y0, stoff.y0); x1 = Math.max(x1, stoff.x1); y1 = Math.max(y1, stoff.y1); }
    if (flaeche < (linien ? 8 : e.w * e.h / 1e4 * W * H * .015)) return null;
    x0 = Math.max(0, Math.max(x0, G.x0) - 3); y0 = Math.max(0, Math.max(y0, G.y0) - 3); x1 = Math.min(W, Math.min(x1, G.x1) + 3); y1 = Math.min(H, Math.min(y1, G.y1) + 3);
    const w = x1 - x0, h = y1 - y0; if (w < 8 || h < 8) return null;
    const drin = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1;
    const S = new Uint8Array(w * h), fremd = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = drin(x + x0, y + y0); if (i < 0 || !nr[i]) continue;
      if (meine[nr[i]]) S[y * w + x] = 1; else if (besitzer[nr[i]] >= 0 && besitzer[nr[i]] !== ich) fremd[y * w + x] = 1;
    }
    const fest = stoff ? weiten(schrumpfen(S, w, h, 2), w, h, 4) : null;   // das Motiv selbst (ohne einzelne helle Fäden im Tuch), daneben beginnt die Unterlage
    if (stoff) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = drin(x + x0, y + y0); if (i >= 0 && stoff.m[i]) S[y * w + x] = 1; }
    let voll: Uint8Array;   // 1 = gehört zum Motiv (deckend)
    if (linien) voll = weiten(S, w, h, 1);
    else {
      // Von außen fluten. Kleine Lücken im Umriss vorher schließen, sonst läuft der Teller aus.
      const r = Math.max(2, Math.round(Math.max(W, H) / 320)), R = r + 1, bw = w + 2 * R, bh = h + 2 * R, zu = new Uint8Array(bw * bh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (S[y * w + x]) zu[(y + R) * bw + x + R] = 1;
      if (stoff) this.randZu(S, zu, x0, y0, w, h, R, bw);
      const dicht = weiten(zu, bw, bh, r), aussen = new Uint8Array(bw * bh), stapel = [0]; aussen[0] = 1;
      while (stapel.length) { const i = stapel.pop(), x = i % bw, y = (i / bw) | 0; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (a < 0 || b < 0 || a >= bw || b >= bh) continue; const j = b * bw + a; if (!aussen[j] && !dicht[j]) { aussen[j] = 1; stapel.push(j); } } }
      const zurueck = weiten(aussen, bw, bh, r); voll = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y + R) * bw + x + R; voll[y * w + x] = S[y * w + x] || !zurueck[j] ? 1 : 0; }
    }
    const rand = linien ? voll : weiten(voll, w, h, 1), innen = new Uint8Array(w * h), leer = new Uint8Array(w * h);
    if (!linien) { for (let i = 0; i < leer.length; i++) leer[i] = voll[i] ? 0 : 1; const l = weiten(leer, w, h, 2); for (let i = 0; i < l.length; i++) innen[i] = l[i] ? 0 : 1; }
    const fremdWeit = weiten(fremd, w, h, 3), cv = neueLeinwand(w, h), c = cv.getContext('2d', { willReadFrequently: true }), out = c.createImageData(w, h), o = out.data;
    const mitte = drin(x0 + (w >> 1), y0 + (h >> 1)), sch = this.schwelleBei(mitte), t0 = sch * .4, t1 = sch * 1.7, weich = stoff ? weichzeichnen(voll, w, h, 4) : null;
    // Auf einer bunten Fläche ist auch das Innere eines Rings die Fläche. Weißes im Inneren bleibt dagegen deckend: Das kann der Teller sein.
    const gm = [0, 1, 2].map(c => this.grund[mitte * 3 + c]), durch = !!this.flach?.[mitte] && Math.max(...gm) - Math.min(...gm) > 40;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, i = drin(x + x0, y + y0); if (i < 0 || !rand[k]) continue;
      const q = k * 4, g = i * 3, ueberdeckt = fremdWeit[k] && !S[k];
      // Tuch und Brett haben keine scharfe Kante zum Grund: weich auslaufen lassen.
      const aus = stoff && !ueberdeckt ? klemme((weich[k] - .45) / .5, 0, 1) : 0;
      if (stoff && !ueberdeckt && (!fest[k] || (!innen[k] && aus > klemme((this.abstand(i) - t0) / (t1 - t0), 0, 1)))) { const a = aus; o[q + 3] = Math.round(a * 255); for (let z = 0; z < 3; z++) o[q + z] = this.d[i * 4 + z]; continue; }
      if (innen[k] && !(durch && this.abstand(i) < t1)) { o[q + 3] = 255; for (let z = 0; z < 3; z++) o[q + z] = ueberdeckt ? this.grund[g + z] : this.d[i * 4 + z]; continue; }
      if (ueberdeckt) continue;
      // Kante: weicher Übergang, und der Grund wird aus der Farbe herausgerechnet (sonst bleibt ein dunkler Saum).
      const a = klemme((this.abstand(i) - t0) / (t1 - t0), 0, 1); if (a < .03) continue;
      o[q + 3] = Math.round(a * 255); for (let z = 0; z < 3; z++) o[q + z] = klemme((this.d[i * 4 + z] - (1 - a) * this.grund[g + z]) / a, 0, 255);
    }
    c.putImageData(out, 0, 0);
    // Texte, die direkt auf dem Motiv liegen (weiße Schrift auf rotem Störer), sind keine eigenen Inseln: an der Farbe erkennen.
    if (!linien) this.tilgen(cv, x0, y0, weg.filter(t => !this.tinte(t) || (t.art !== 'text' && t.art !== 'liste')));
    return { ...this.prozent(x0, y0, x1, y1), bild: cv.toDataURL('image/webp', .9), frei: true };
  }
  /** Schneidet der Bildrand das Motiv ab, ist er auch dessen Grenze: Was zwischen Brezel, Tuch und Bildrand liegt, gehört dazu. */
  private randZu(S: Uint8Array, zu: Uint8Array, x0: number, y0: number, w: number, h: number, R: number, bw: number) {
    const { W, H } = this, zug = (fest: number, von: number, bis: number, quer: boolean, schritt: number) => {
      let a = -1, b = -1; for (let t = von; t < bis; t++) for (let u = 0; u < 4; u++) { const p = fest + u * schritt, i = quer ? p * w + t : t * w + p; if (S[i]) { if (a < 0) a = t; b = t; } }
      for (let t = a; a >= 0 && t <= b; t++) zu[quer ? (fest + R) * bw + t + R : (t + R) * bw + fest + R] = 1;
    };
    if (x0 <= 0) zug(-x0, 0, h, false, 1); if (x0 + w >= W) zug(W - 1 - x0, 0, h, false, -1);
    if (y0 <= 0) zug(-y0, 0, w, true, 1); if (y0 + h >= H) zug(H - 1 - y0, 0, w, true, -1);
  }
  /** Was zum Motiv gehört, sich aber kaum vom Grund abhebt: das dunkle Tuch unter der Brezel auf der schwarzen Tafel. Nur wenn es ins Gewicht fällt. */
  private unterlage(ich: number, G: { x0: number; y0: number; x1: number; y1: number }, meine: Uint8Array, flaeche: number) {
    const { W, H, nr, besitzer } = this; if (!this.gleichmaessig || !flaeche) return null;
    this.rau ||= oberflaeche(this.d, W, H, i => this.abstand(i) < this.unruhe);
    const w = G.x1 - G.x0, h = G.y1 - G.y0, c = new Uint8Array(w * h), fremd = new Uint8Array(w * h), eigen = new Uint8Array(w * h), blass = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y + G.y0) * W + x + G.x0, k = nr[i]; if (k && meine[k]) eigen[y * w + x] = 1; else if (k && besitzer[k] >= 0 && besitzer[k] !== ich) fremd[y * w + x] = 1; }
    const fw = weiten(fremd, w, h, 6), nah = weiten(eigen, w, h, 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; const i = (y + G.y0) * W + x + G.x0; if (fw[j]) continue; if (this.rau[i]) c[j] = 1; if (this.abstand(i) > this.unruhe) blass[j] = 1; }
    const offen = weiten(schrumpfen(blass, w, h, 2), w, h, 2); for (let j = 0; j < c.length; j++) if (offen[j] && blass[j]) c[j] = 1;   // dunkle Seite des Motivs, aber keine Kratzer
    const I = inseln(c, w, h), dran = new Uint8Array(I.liste.length); for (let j = 0; j < c.length; j++) if (I.nr[j] && nah[j]) dran[I.nr[j]] = 1;
    const m = new Uint8Array(W * H); let neu = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let j = 0; j < c.length; j++) { const k = I.nr[j]; if (!k || !dran[k]) continue; const x = j % w + G.x0, y = ((j / w) | 0) + G.y0; m[y * W + x] = 1; if (!nah[j]) neu++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
    return neu > flaeche * .06 ? { m, x0, y0, x1, y1 } : null;
  }
  private rechteckig(e: RohEl, weg: RohEl[]): Ausschnitt {
    const k = this.px(e);
    // JPEG verwischt die Kante um einen Punkt: Der Ausschnitt endet knapp davor, sonst bleibt ein Strich in der Farbe des Nachbarn.
    if (k.x1 - k.x0 > 50 && k.y1 - k.y0 > 50) { if (k.x0 > 0) k.x0++; if (k.y0 > 0) k.y0++; if (k.x1 < this.W) k.x1--; if (k.y1 < this.H) k.y1--; }
    const cv = neueLeinwand(k.x1 - k.x0, k.y1 - k.y0), c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(this.cv, -k.x0, -k.y0); this.tilgen(cv, k.x0, k.y0, weg);
    let klar = true; const d = c.getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { klar = false; break; }
    return { x: e.x, y: e.y, w: e.w, h: e.h, bild: klar ? cv.toDataURL('image/jpeg', .88) : cv.toDataURL('image/webp', .9), frei: false };
  }
  // Texte und Formen aus einem Ausschnitt nehmen und die Stellen aus der Umgebung auffüllen.
  // Bei Text nur die Buchstaben (an der Schriftfarbe erkannt), damit Muster und Kanten dahinter stehen bleiben.
  private tilgen(cv: HTMLCanvasElement, ox: number, oy: number, weg: RohEl[]) {
    const w = cv.width, h = cv.height, c = cv.getContext('2d', { willReadFrequently: true }); if (!weg.length) return;
    const img = c.getImageData(0, 0, w, h), d = img.data, loch = new Uint8Array(w * h), gross = new Uint8Array(w * h); let n = 0, grossN = 0;
    for (const t of weg) {
      const text = t.art === 'text' || t.art === 'liste', k = this.px(t, text ? Math.min(t.h / 100 * this.H * .15, this.H * .01) : Math.max(2, Math.min(this.W, this.H) * .004));
      const x0 = Math.max(0, k.x0 - ox), y0 = Math.max(0, k.y0 - oy), x1 = Math.min(w, k.x1 - ox), y1 = Math.min(h, k.y1 - oy), bw = x1 - x0, bh = y1 - y0;
      if (bw < 2 || bh < 2 || bw * bh > w * h * .85 && !text) continue;
      if (!text) {
        const rx = (k.x1 - k.x0) / 2, ry = (k.y1 - k.y0) / 2, mx = k.x0 - ox + rx, my = k.y0 - oy + ry;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (t.art !== 'kreis' || ((x + .5 - mx) / rx) ** 2 + ((y + .5 - my) / ry) ** 2 <= 1) { loch[y * w + x] = gross[y * w + x] = 1; n++; grossN++; }
        continue;
      }
      const f = hexRgb(t.farbe); if (!f) continue;
      const u: number[][] = [[], [], []];   // Farbe dahinter: Median der Pixel, die nicht nach Schrift aussehen
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * w + x) * 4; if (d[i + 3] > 200 && Math.hypot(d[i] - f[0], d[i + 1] - f[1], d[i + 2] - f[2]) > 90) for (let z = 0; z < 3; z++) u[z].push(d[i + z]); }
      if (!u[0].length) continue;
      const b = u.map(median), dicke = Math.min(bh, (t.zeilenhoehe || t.h) / 100 * this.H), nur = new Uint8Array(bw * bh);
      // Erst alles, was der Schriftfarbe näher ist als dem Grund. Läuft das mit einer hellen Wand zusammen, strenger hinsehen:
      // Dann trennt sich die weiße Schrift vom fast weißen Putz. Was über den Kasten hinausläuft, ist keine Schrift.
      // Wie weit eine Zeile reicht, verrät der Text selbst: Dunkle Dachziegel rechts neben einer kurzen Zeile sind keine Schrift.
      const bereich = zeilenBereiche(t, bw, dicke), imBereich = (x0: number, x1: number, y: number) => !bereich || bereich.some((b, i) => Math.abs((y / bh) * bereich.length - i - .5) < .75 && x0 >= b[0] && x1 <= b[1]);
      let treffer = 0;
      for (const grenze of [Infinity, 62, 40, 24]) {
        const m = new Uint8Array(bw * bh);
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = ((y + y0) * w + x + x0) * 4; if (d[i + 3] <= 60) continue; const a = Math.hypot(d[i] - f[0], d[i + 1] - f[1], d[i + 2] - f[2]); if (a < grenze && a < .8 * Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2])) m[y * bw + x] = 1; }
        const I = inseln(m, bw, bh), ok = I.liste.map((s, j) => j > 0 && !(s.x0 === 0 || s.y0 === 0 || s.x1 === bw - 1 || s.y1 === bh - 1) && imBereich(s.x0, s.x1, (s.y0 + s.y1) / 2) && (grenze === Infinity || Math.max(s.x1 - s.x0, s.y1 - s.y0) > dicke * .1));
        for (let j = 0; j < m.length; j++) if (ok[I.nr[j]] && !nur[j]) { nur[j] = 1; treffer++; }
      }
      if (bereich) treffer -= ausreisser(nur, bw, bh, bereich, dicke);
      // Lücken: Fehlt über mehr als eine Buchstabenbreite jede Spur, ist dort die Schrift im Grund untergegangen. Dann die Stelle ganz auffüllen.
      const zeilen = Math.max(1, Math.round(bh / dicke)), zh = bh / zeilen, rx = Math.round((k.x1 - k.x0) * .01);
      if (treffer >= bw * bh * .015 && !Math.abs(t.drehung || 0) && t.art === 'text') for (let z = 0; z < zeilen; z++) {
        const ya = Math.round(z * zh), yb = Math.round((z + 1) * zh); let leer = 0, erst = true;
        for (let x = 0; x <= bw; x++) {
          let da = x === bw; for (let y = ya; y < yb && !da; y++) if (nur[y * bw + x]) da = true;
          if (!da) { leer++; continue; }
          // Am Zeilenanfang und -ende ist Luft normal (zentrierter Text), es sei denn, der Block ist einzeilig: Dann sitzt der Kasten eng.
          if (leer > zh * .5 && leer < zh * 6 && (zeilen === 1 || (!erst && x < bw))) for (let y = ya; y < yb; y++) nur.fill(1, y * bw + Math.max(x - leer + (erst ? rx : 0), 0), y * bw + x);
          leer = 0; erst = false;
        }
      }
      if (treffer < bw * bh * .015) for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = ((y + y0) * w + x + x0) * 4; if (Math.hypot(d[i] - f[0], d[i + 1] - f[1], d[i + 2] - f[2]) < .8 * Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2])) nur[y * bw + x] = 1; }
      // Blasse Reste direkt neben der Schrift (i-Punkte, dünne Striche) gehören auch dazu.
      const nah = weiten(nur, bw, bh, Math.round(dicke * .3));
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (nah[y * bw + x] && !nur[y * bw + x]) { const i = ((y + y0) * w + x + x0) * 4, ab = Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2]), zu = Math.hypot(f[0] - b[0], f[1] - b[1], f[2] - b[2]); if (ab > zu * .3 && Math.hypot(d[i] - f[0], d[i + 1] - f[1], d[i + 2] - f[2]) < zu * .8) nur[y * bw + x] = 1; }
      const weit = weiten(nur, bw, bh, Math.max(3, Math.round(dicke * .1)));
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (weit[y * bw + x]) { loch[(y + y0) * w + x + x0] = 1; n++; }
    }
    if (!n) return;
    const farbe = new Float32Array(w * h * 3), gew = new Float32Array(w * h);
    for (let i = 0; i < loch.length; i++) { farbe[i * 3] = d[i * 4]; farbe[i * 3 + 1] = d[i * 4 + 1]; farbe[i * 3 + 2] = d[i * 4 + 2]; gew[i] = !loch[i] && d[i * 4 + 3] > 200 ? 1 : 0; }
    auffuellen(farbe, gew, w, h);
    for (let i = 0; i < loch.length; i++) if (loch[i] && d[i * 4 + 3]) for (let z = 0; z < 3; z++) d[i * 4 + z] = farbe[i * 3 + z];
    // Unter großen Formen (Balken, QR-Code) und an Kanten (Dachfirst) fiele ein weicher Fleck auf. Dort die Umgebung mit ihrem Muster fortsetzen.
    this.kantenDazu(d, loch, gross, w, h);
    flicken(d, loch, gross, w, h);
    for (const s of flecken(d, loch, gross, w, h)) {
      const f = { x: (s.x0 + ox) / this.W * 100, y: (s.y0 + oy) / this.H * 100, w: (s.x1 - s.x0 + 1) / this.W * 100, h: (s.y1 - s.y0 + 1) / this.H * 100 };
      if (!this.flecken.some(a => a.x < f.x + f.w && f.x < a.x + a.w && a.y < f.y + f.h && f.y < a.y + a.h)) this.flecken.push(f);
    }
    c.putImageData(img, 0, 0);
  }

  /** Wo weich aufgefüllte Buchstaben über einer Kante lagen (Dachfirst, Fensterrahmen), lieber mit Muster füllen. Erkennbar am großen Helligkeitssprung ringsum. */
  private kantenDazu(d: Uint8ClampedArray, loch: Uint8Array, gross: Uint8Array, w: number, h: number) {
    const F = 16, n = Math.ceil(w / F), m = Math.ceil(h / F), min = new Float32Array(n * m).fill(255), max = new Float32Array(n * m), da = new Uint8Array(n * m), hart = new Uint8Array(n * m), spanne = new Float32Array(n * m), offen: number[] = [];
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x, k = ((y / F) | 0) * n + ((x / F) | 0), l = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; if (l < min[k]) min[k] = l; if (l > max[k]) max[k] = l; if (loch[i]) da[k] = 1; }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) if (da[j * n + i]) {
      let a = 255, b = 0; for (let v = Math.max(0, j - 1); v <= Math.min(m - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(n - 1, i + 1); u++) { a = Math.min(a, min[v * n + u]); b = Math.max(b, max[v * n + u]); }
      spanne[j * n + i] = b - a; if (b - a > 70) { hart[j * n + i] = 1; offen.push(j * n + i); }
    }
    // Der weiche Verlauf reicht weiter als der harte Sprung: von dort aus mitnehmen, bis es ringsum glatt ist.
    while (offen.length) { const k = offen.pop(), i = k % n, j = (k / n) | 0; for (const [u, v] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { const q = v * n + u; if (u >= 0 && v >= 0 && u < n && v < m && da[q] && !hart[q] && spanne[q] > 24) { hart[q] = 1; offen.push(q); } } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (loch[i] && hart[((y / F) | 0) * n + ((x / F) | 0)]) gross[i] = 1; }
  }

  /** Der Hintergrund ohne Inhalt: bei Struktur (Tafel, Papier, Holz) und bei Fotos ein Bild, sonst null (Farbe genügt). */
  hintergrund(): string | null {
    const art = this.erk.hintergrund_art;
    if (art === 'foto') return this.rechteckig({ art: 'bild', x: 0, y: 0, w: 100, h: 100 }, this.els).bild;
    if (art !== 'struktur' || !this.gleichmaessig) return null;
    const { W, H, d, papier: G } = this, belegt = new Uint8Array(W * H);
    for (let i = 0; i < belegt.length; i++) if (this.rau?.[i] || (d[i * 4 + 3] >= 128 && Math.hypot(d[i * 4] - G[i * 3], d[i * 4 + 1] - G[i * 3 + 1], d[i * 4 + 2] - G[i * 3 + 2]) > this.unruhe)) belegt[i] = 1;
    const m = weiten(belegt, W, H, 3);
    for (const e of this.els) if (!['text', 'liste', 'linien'].includes(e.art) && !(e.w > 90 && e.h > 90)) { const k = this.px(e); for (let y = k.y0; y < k.y1; y++) m.fill(1, y * W + k.x0, y * W + k.x1); }
    // Struktur = Abweichung vom geglätteten Grund. In Lücken wird sie Stück für Stück von freien Stellen geholt.
    const T = Math.max(16, Math.round(Math.max(W, H) / 40)), U = T >> 1, S = T + U, summe = new Float32Array(W * H * 3), gew = new Float32Array(W * H);
    const sat = new Int32Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) for (let x = 0, z = 0; x < W; x++) { z += m[y * W + x]; sat[(y + 1) * (W + 1) + x + 1] = sat[y * (W + 1) + x + 1] + z; }
    const voll = (x: number, y: number) => sat[(y + S) * (W + 1) + x + S] - sat[y * (W + 1) + x + S] - sat[(y + S) * (W + 1) + x] + sat[y * (W + 1) + x];
    const spender: [number, number, number][] = [];
    for (let y = 0; y + S < H; y += 7) for (let x = 0; x + S < W; x += 7) spender.push([voll(x, y), x, y]);
    spender.sort((a, b) => a[0] - b[0]); const gut = spender.slice(0, klemme(spender.filter(s => s[0] <= S * S * .02).length, 12, 400));
    let z = 7; const zufall = () => (z = (z * 16807) % 2147483647) / 2147483647;
    if (gut.length) for (let y = -U; y < H; y += T) for (let x = -U; x < W; x += T) {
      const [, sx, sy] = gut[(zufall() * gut.length) | 0];
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
        const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H || !m[Y * W + X]) continue;
        const i = Y * W + X, j = (sy + b) * W + sx + a; if (m[j]) continue;
        const g = Math.min(1, (a + 1) / U, (S - a) / U) * Math.min(1, (b + 1) / U, (S - b) / U);
        gew[i] += g; for (let c = 0; c < 3; c++) summe[i * 3 + c] += (d[j * 4 + c] - G[j * 3 + c]) * g;
      }
    }
    const cv = neueLeinwand(W, H), c = cv.getContext('2d'), out = c.createImageData(W, H), o = out.data;
    for (let i = 0; i < W * H; i++) { o[i * 4 + 3] = 255; for (let k = 0; k < 3; k++) o[i * 4 + k] = m[i] ? G[i * 3 + k] + (gew[i] ? summe[i * 3 + k] / gew[i] : 0) : d[i * 4 + k]; }
    c.putImageData(out, 0, 0); return cv.toDataURL('image/jpeg', .86);
  }
}
