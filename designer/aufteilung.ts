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
