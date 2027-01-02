// Prüft ohne KI, ob die Aufteilung einer Vorlage nach dem Anpassen an den Bildschirm noch stimmt (siehe docs/vorlage-aus-bild.md, Selbstkontrolle).
// Eigene Datei ohne Browser-Aufrufe, damit die Tests sie direkt prüfen können.
import type { El } from '../shared/design';
import type { Kasten } from './bild-ebenen';

export const drinAnteil = (a: Kasten, b: Kasten) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / (a.w * a.h);

/** Ist beim Anpassen an den Bildschirm etwas verrutscht? Ein Text steht nicht mehr auf seiner Fläche, oder zwei Ebenen überdecken sich neu. */
export function verrutscht(els: El[], original: El[]): boolean {
  const o = new Map(original.map(e => [e.id, e])), traegt = (e: El) => e.typ === 'form' || (e.typ === 'bild' && e.w * e.h < 2500), inhalt = (e: El) => e.typ === 'text' || e.typ === 'liste' || e.typ === 'qr' || e.typ === 'logo';
  const decken = (a: El, b: El) => Math.max(drinAnteil(a, b), drinAnteil(b, a));
  return els.some((t, i) => inhalt(t) && o.has(t.id) && els.some((f, j) => {
    const t0 = o.get(t.id), f0 = o.get(f.id); if (f === t || !f0) return false;
    if (traegt(f) && drinAnteil(t0, f0) > .95 && drinAnteil(t, f) < .85) return true;
    return j < i && inhalt(f) && decken(t, f) > decken(t0, f0) + .2;
  }));
}

/** Gleichartige Texte angleichen. Jeder Text wird einzeln gemessen, und weil die Ersatzschrift andere Buchstabenbreiten hat, kämen gleich große
 *  Überschriften sonst verschieden groß heraus. Gleichartig heißt: gleiche Schrift, Rolle und Stärke und im Original fast dieselbe Zeilenhöhe.
 *  Linke Kanten, die fast übereinander liegen, kommen auf eine Linie. Ändert gr und mx. */
export interface Mass { e: { ausrichtung?: string | null; hinterlegt?: string | null }; titel: boolean; gross: boolean; schriftart?: string; gewicht?: number; zh: number; grad: number; gr: number; mx: number; bw: number; B: number }
export function angleichen(alle: Mass[]) {
  const mitte = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const frei = new Set(alle);
  for (const a of alle.slice().sort((x, y) => x.gr - y.gr)) {
    if (!frei.has(a)) continue;
    const g = [...frei].filter(b => b.titel === a.titel && b.gross === a.gross && b.schriftart === a.schriftart && Math.abs((b.gewicht || 400) - (a.gewicht || 400)) <= 100 && Math.abs(b.grad - a.grad) < 3
      && Math.max(a.zh, b.zh) / Math.min(a.zh, b.zh) < 1.16 && b.gr / a.gr < 1.25);
    g.forEach(b => frei.delete(b)); const gr = Math.min(mitte(g.map(b => b.gr)), a.gr * 1.15); g.forEach(b => b.gr = gr);
  }
  const links = alle.filter(a => !a.grad && (a.e.ausrichtung || 'left') === 'left').map(a => ({ a, x: a.mx - a.bw / 2 })).sort((p, q) => p.x - q.x);
  for (let i = 0; i < links.length;) {
    let j = i; while (j < links.length && links[j].x - links[i].x < links[i].a.B * .9) j++;
    const x = mitte(links.slice(i, j).map(l => l.x)); for (const l of links.slice(i, j)) l.a.mx += x - l.x;
    i = j;
  }
}

const ZIEL = 3.2;   // kleine Schrift darf bis hierher wachsen (Prozent der kürzeren Seite, 35 Punkte auf Full HD)
/** Plakate liest man aus der Nähe, einen Bildschirm aus ein paar Metern. Darum macht dieser Schritt kleine und dünne Schrift lesbarer, ohne dass etwas
 *  verrutscht: kräftiger, dunkler oder heller als der Grund und so groß, wie daneben Platz ist. Blöcke bleiben gleich hoch, die Zeilen rücken
 *  dafür zusammen. Spalten mit fast gleicher Schrift werden gleich groß. Nachbar, der den Text trägt (Balken, Foto), begrenzt ihn. */
export function lesbar(els: El[], grund: (e: El) => number[] | null = () => null): El[] {
  const klein = (e: El) => e.typ === 'text' && !e.drehung && !e.hinterlegt && e.gr >= 1.2 && e.gr < ZIEL;
  const fett = new Map(els.filter(e => e.typ === 'text' && !e.drehung && e.gewicht && e.gr >= 1.2 && e.gr < 8 && e.gewicht < (e.gr < ZIEL ? 500 : 400)).map(e => [e.id, e.gr < ZIEL ? 500 : 400]));
  const max = new Map(els.filter(klein).map(e => {
    let l = 3, r = 97, o = 0, u = 100; const mx = e.x + e.w / 2, my = e.y + e.h / 2;
    for (const n of els) {
      if (n === e) continue;
      if (drinAnteil(e, n) > .8) { l = Math.max(l, n.x + 1); r = Math.min(r, n.x + n.w - 1); o = Math.max(o, n.y); u = Math.min(u, n.y + n.h); continue; }
      if (n.y < e.y + e.h && e.y < n.y + n.h) { if (n.x > mx) r = Math.min(r, n.x - 1.5); else if (n.x + n.w < mx) l = Math.max(l, n.x + n.w + 1.5); }
      if (n.x < r && e.x < n.x + n.w) { if (n.y > my) u = Math.min(u, n.y); else if (n.y + n.h < my) o = Math.max(o, n.y + n.h); }
    }
    const breit = (e.ausr === 'right' ? e.x + e.w - l : e.ausr === 'center' ? 2 * Math.min(mx - l, r - mx) : r - e.x) / e.w / (fett.has(e.id) ? 1.04 : 1);
    const hoch = e.zeilenabstand ? e.zeilenabstand / 1.18 : 2 * Math.min(my - o, u - my) / e.h;
    return [e.id, e.gr * Math.max(1, Math.min(1.4, breit, hoch))] as [string, number];
  }));
  return els.map(e => {
    if (e.typ !== 'text') return e;
    const n = { ...e }; if (fett.has(e.id)) n.gewicht = fett.get(e.id);
    if (!klein(e)) return n;
    const gruppe = els.filter(g => klein(g) && g.schriftart === e.schriftart && g.rolle === e.rolle && !!g.zeilenabstand === !!e.zeilenabstand && Math.max(g.gr, e.gr) / Math.min(g.gr, e.gr) < 1.2);
    const gr = Math.max(e.gr, Math.min(ZIEL, ...gruppe.map(g => max.get(g.id)))), k = gr / e.gr, w = Math.max(e.w, e.w * k * (fett.has(e.id) && max.get(e.id) > e.gr ? 1.04 : 1)), rund = (v: number) => Math.round(v * 10) / 10;
    n.gr = Math.floor(gr * 10 + .01) / 10; n.w = rund(w); n.x = rund(e.ausr === 'right' ? e.x + e.w - w : e.ausr === 'center' ? e.x - (w - e.w) / 2 : e.x);
    if (e.zeilenabstand) n.zeilenabstand = Math.round(e.zeilenabstand / k * 100) / 100; else { n.h = rund(e.h * k); n.y = rund(e.y - (n.h - e.h) / 2); }
    const b = grund(e); if (b) n.farbe = kraeftiger(e.farbe, b);
    return n;
  });
}
/** Aus wie vielen Metern man den kleinsten längeren Text auf einem 43-Zoll-Bildschirm noch gut lesen kann, oder null, wenn alles groß genug ist. Faustregel:
 *  Große Buchstaben von 2,5 cm Höhe reichen bis 7,6 m. */
export function lesbarBis(els: El[]): number | null {
  const gr = Math.min(...els.filter(e => e.typ === 'text' && !e.drehung && (e.text || '').length > 40).map(e => e.gr || 99));
  return gr < 2.8 ? Math.max(1, Math.round(gr / 100 * 53.5 * .7 / 2.54 * 7.6 * 2) / 2) : null;
}
const licht = (c: number[]) => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const kontrast = (a: number[], b: number[]) => { const [x, y] = [licht(a), licht(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
/** Zieht eine feste Farbe (#rrggbb) zu Schwarz oder Weiß, bis sie sich mit 7:1 vom Grund abhebt (oder es nicht weiter geht). Markenfarben bleiben. */
export function kraeftiger(farbe: string, grund: number[]): string {
  const m = /^#([0-9a-f]{6})$/i.exec(farbe || ''); if (!m) return farbe;
  const f = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)), ziel = licht(f) < licht(grund) ? 0 : 255; let c = f;
  for (let t = 0; t <= 1 && kontrast(c, grund) < 7; t += .1) c = f.map(v => Math.round(v + (ziel - v) * t));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
