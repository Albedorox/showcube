// Fotos mit echten Bildschirmen auf der Startseite (index.html).
//
// Die Fotos (assets/szenen/*.webp) sind mit KI erzeugt (Higgsfield, Nano Banana 3). Der Bildschirm war darin
// grün und ist für die Website dunkel gefärbt. Darüber liegt ein <div class="scr"> genau auf der Bildfläche
// (Lage steht als Prozent im HTML, siehe .szene .scr). Dieses Skript malt dort die echten Player-Folien hinein.
//
// Bei den Branchen (Abschnitt „Für wen“) läuft je ein kleiner Player mit Folien der passenden Vorlage. Er zeichnet nur,
// solange die Karte zu sehen ist, und nur etwa 30 Bilder pro Sekunde. Bei „Bewegung reduzieren“ wechseln die Folien
// trotzdem, aber ohne Bewegung in der Folie und mit ruhiger Überblendung.
import { TEMPLATES, menuSlide, promoSlide, textSlide } from '../shared/templates';
import { bausteinSlide, type Baustein } from '../shared/bausteine';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, d: any, t: number) => void;
interface Szene { d: any; folien: Draw[]; }

const zeilen = (s: string) => s.split('\n').map(l => l.split('|').map(x => x.trim()));
const bs = (kind: Baustein['kind'], f: Record<string, string>): Draw => bausteinSlide({ id: kind, kind, on: true, when: 'always' as any, f } as Baustein) as Draw;

const SZENEN: Record<string, () => Szene> = {
  imbiss: () => {
    const d = { name: 'Anatolia Grill', accent: '#e0583a', hours: 'Täglich 10 bis 24 Uhr', logo: null, items: zeilen('Döner im Brot | 7,00 €\nDürüm | 7,50 €\nLahmacun | 5,50 €\nTeller mit Pommes | 11,50 €\nAyran | 2,00 €') };
    return { d, folien: [menuSlide('Unsere Karte', 'Alles auch zum Mitnehmen'), promoSlide('Nur heute', 'Döner und Ayran', '8,00 €')] };
  },
  laden: () => {
    const d = { ...TEMPLATES.laden, hours: 'Mo bis Sa, 10 bis 19 Uhr', logo: null, items: zeilen('Winter-Sale | bis −30 %\nNeue Kollektion | jetzt da\nGutscheine | ab 10 €') };
    return { d, folien: TEMPLATES.laden.slides(0, d) as Draw[] };
  },
  makler: () => {
    const d = { ...TEMPLATES.makler, hours: '', logo: null, items: zeilen(TEMPLATES.makler.items) };
    return { d, folien: (TEMPLATES.makler.slides(0, d) as Draw[]).slice(0, 3) };
  },
  praxis: () => {
    const d = { name: 'Praxis am Markt', accent: '#2f7d74', hours: '', logo: null, items: [] };
    return { d, folien: [
      textSlide('Willkommen', 'Schön, dass Sie da sind.', 'Bitte melden Sie sich kurz am Empfang an. Heute Sprechstunde bis 18 Uhr.', false),
      bs('qr', { title: 'Termin online buchen', text: 'Einfach mit der Kamera scannen. Rund um die Uhr.', url: 'https://showcube.de/' }),
      textSlide('Neu bei uns', 'Grippeimpfung ohne Termin', 'Jeden Dienstag und Donnerstag von 8 bis 10 Uhr.', false),
    ] };
  },
};

const DAUER = 6, BLENDE = .8;

export function branchenStarten() {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  document.querySelectorAll<HTMLElement>('.szene[data-szene]').forEach(el => {
    const bau = SZENEN[el.dataset.szene || ''], scr = el.querySelector('.scr') as HTMLElement | null;
    if (!bau || !scr) return;
    const { d, folien } = bau();
    const cv = document.createElement('canvas'); cv.className = 'live'; cv.setAttribute('aria-hidden', 'true'); scr.appendChild(cv);
    const ctx = cv.getContext('2d'), puffer = document.createElement('canvas');
    let sichtbar = false, raf = 0, start = 0, letztes = 0;
    function groesse() {
      const f = Math.min(devicePixelRatio || 1, 2), w = Math.round(scr.clientWidth * f), h = Math.round(scr.clientHeight * f);
      if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = puffer.width = w; cv.height = puffer.height = h; }
    }
    function bild(now: number) {
      raf = 0; if (!sichtbar) return;
      raf = requestAnimationFrame(bild);
      if (now - letztes < 32) return; letztes = now;
      groesse(); const w = cv.width, h = cv.height; if (!w) return;
      const t = (now - start) / 1000, i = Math.floor(t / DAUER) % folien.length, ft = t % DAUER, tt = still.matches ? 0 : ft;
      ctx.save(); ctx.clearRect(0, 0, w, h); ctx.textBaseline = 'alphabetic';
      if (ft < BLENDE && t > DAUER) {
        folien[(i + folien.length - 1) % folien.length](ctx, w, h, d, still.matches ? 0 : DAUER + ft);
        const p = puffer.getContext('2d'); p.save(); p.clearRect(0, 0, w, h); p.textBaseline = 'alphabetic'; folien[i](p, w, h, d, tt); p.restore();
        ctx.globalAlpha = 1 - (1 - ft / BLENDE) ** 3; ctx.drawImage(puffer, 0, 0);
      } else folien[i](ctx, w, h, d, tt);
      ctx.restore();
    }
    new IntersectionObserver(es => {
      const v = es.some(e => e.isIntersecting);
      if (v && !sichtbar) { if (!start) start = performance.now(); sichtbar = true; el.classList.add('an'); if (!raf) raf = requestAnimationFrame(bild); }
      else if (!v) sichtbar = false;
    }, { rootMargin: '80px' }).observe(el);
  });
}

// Schein des Fernsehers auf der Wand: eine kleine, unscharfe Kopie des Bildes hinter dem Fernseher.
// Wird nur ein paarmal pro Sekunde aus der großen Leinwand übernommen.
export function schein(stage: HTMLElement, quelle: HTMLCanvasElement) {
  const ziel = stage.querySelector('canvas.schein') as HTMLCanvasElement | null;
  if (!ziel) return () => {};
  const c = ziel.getContext('2d'); ziel.width = 32; ziel.height = 18;
  let zuletzt = 0;
  return (now: number) => {
    if (now - zuletzt < 250 || !quelle.width) return; zuletzt = now;
    c.drawImage(quelle, 0, 0, quelle.width, quelle.height, 0, 0, 32, 18);
  };
}

// Video der Hero-Szene: erst laden und starten, wenn die Seite steht und keine reduzierte Bewegung gewünscht ist.
// Ein Datensparmodus (Save-Data) lässt das Foto stehen. Das Video blendet ein, sobald es wirklich spielt.
export function filmStarten(stage: HTMLElement) {
  const v = stage.querySelector('video.film') as HTMLVideoElement | null;
  if (!v) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)'), sparen = (navigator as any).connection?.saveData;
  v.addEventListener('playing', () => v.classList.add('laeuft'));
  const los = () => { if (still.matches || sparen) { v.pause(); v.classList.remove('laeuft'); return; } v.preload = 'auto'; v.play().catch(() => {}); };
  still.addEventListener?.('change', los);
  if (document.readyState === 'complete') setTimeout(los, 300); else addEventListener('load', () => setTimeout(los, 300), { once: true });
}
