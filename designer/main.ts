import '../shared/fonts.css';
import '../shared/fonts-marke.css';
import { fontsReady, TEMPLATES } from '../shared/templates';
import { BAUSTEINE, bausteinSlide, type Baustein } from '../shared/bausteine';
import { neueMarke, markeAusDatei, markeAlsDatei, useMarke, logoBild, farbenAusBild, kontrast, SCHRIFTEN, UEBERGAENGE, type Marke } from '../shared/marke';
import { bildKlein } from '../shared/bild';
import { quelleLaden, erkennungAusSvg, vorlageAusErkennung, zusammenfassung, kiStand, kiErkennen, kiMoeglich, KiFehler, schriftenLaden, MAX_WUNSCH, STANDARD, type Quelle, type Erkennung, type Optionen, type KiStand } from './aus-bild';
import { lesbarBis } from './aufteilung';
import { selbstkontrolle, GUT, RUNDEN, type Kontrolle } from './pruefung';
import { drawDesign, STARTER, ANIMS, FARBROLLEN, leereVorlage, neueId, animEnde, farbe, type DesignVorlage, type El, type ElTyp } from '../shared/design';

// Vorlagen-Designer: hier entsteht die Marke eines Betriebs (Logo, Farben, Schriften, Übergänge)
// und seine eigenen Vorlagen mit Animationen. Für Kunden selbst und für Werbeagenturen.
//
// - Marke: alles, was hier eingestellt wird, gilt sofort für alle Branchenvorlagen und Bausteine.
// - Vorlagen: Elemente frei anordnen, Farben und Schriften als Rollen der Marke, Animation pro Element.
//   "Für Kunden änderbar" macht ein Element zum Feld, das der Kunde im Panel ausfüllt. Der Rest bleibt fest.
// - Partner-Modus: eine Agentur verwaltet hier mehrere Kunden. Übergabe ans Panel über localStorage
//   (gleicher Browser) oder als Datei showcube-marke.json.
//
// Prototyp: Alles liegt nur in diesem Browser. Echte Partner-Zugänge brauchen das Backend (docs/vorlagen-designer.md).

// ---------- Helfer ----------
const $ = (id: string) => document.getElementById(id) as any;
type Kid = Node | string | number | null | undefined | false | Kid[];
function h(tag: string, props: Record<string, any> | null = null, ...kids: Kid[]): any {
  const e: any = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'hidden', 'selected'].includes(k)) e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  const add = (c: Kid) => { if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false) e.append(c as any); };
  kids.forEach(add); return e;
}
function fill(e: Element, ...kids: Kid[]) { const f = h('div', null, ...kids); e.replaceChildren(...f.childNodes); }
const ICONS: Record<string, string> = {
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', list: '<path d="M4 6h9M4 12h9M4 18h9M17 6h3M17 12h3M17 18h3"/>', rect: '<rect x="4" y="6" width="16" height="12" rx="2"/>', circle: '<circle cx="12" cy="12" r="8"/>',
  video: '<rect x="3" y="5" width="13" height="14" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/>',
  logo: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM17 17h4v4h-4"/>',
  play: '<path d="M7 5l12 7-12 7z"/>', plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/>',
  drehen: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 3v4.5H16"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M10 10v10"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  wand: '<path d="M4 20L16 8M14 4v2M18 4l-1 1M20 8h-2M19 12l-1-1"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
const icon = (n: string) => { const t = document.createElement('template'); t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`; return t.content.firstChild as SVGElement; };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
let toastT: any;
function toast(t: string) { const el = $('toast'); el.textContent = t; el.classList.remove('gone'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('gone'), 4200); }
const fileToDataURL = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(f); });
const REL = /\.html$/.test(location.pathname);
const PANEL_URL = REL ? 'panel.html' : '../panel/';
const UEBERGABE = 'showcube-marke-uebergabe', BEARBEITEN = 'showcube-marke-bearbeiten', KEY = 'showcube-designer-v1';

// ---------- Beispiel-Kunden ----------
function svgLogo(text: string, a: string, b: string, serif = false) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="200" viewBox="0 0 520 200"><circle cx="100" cy="100" r="78" fill="${a}"/><circle cx="100" cy="100" r="44" fill="${b}"/><text x="200" y="122" font-family="${serif ? 'Georgia, serif' : 'Arial, sans-serif'}" font-weight="700" font-size="62" fill="${a}">${text}</text></svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
// Beispielfoto für die Demo-Vorlagen: warmes Licht mit Unschärfe, gezeichnet statt geladen.
function beispielFoto(seed: number, hue: number) {
  const c = h('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 960, 540); g.addColorStop(0, `hsl(${hue},45%,30%)`); g.addColorStop(1, `hsl(${hue + 25},55%,12%)`); x.fillStyle = g; x.fillRect(0, 0, 960, 540);
  let r = seed; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  x.filter = 'blur(18px)';
  for (let i = 0; i < 26; i++) { x.globalAlpha = .18 + rnd() * .35; x.fillStyle = `hsl(${hue + rnd() * 40 - 10},${60 + rnd() * 30}%,${55 + rnd() * 30}%)`; x.beginPath(); x.arc(rnd() * 960, rnd() * 360, 20 + rnd() * 70, 0, 7); x.fill(); }
  x.filter = 'none'; x.globalAlpha = 1;
  x.fillStyle = `hsl(${hue + 10},30%,88%)`; x.beginPath(); x.ellipse(560, 420, 230, 70, 0, 0, 7); x.fill();
  x.fillStyle = `hsl(${hue},45%,22%)`; x.beginPath(); x.ellipse(560, 405, 150, 42, 0, 0, 7); x.fill();
  return c.toDataURL('image/jpeg', .82);
}
function beispiele(): Marke[] {
  const a = neueMarke('Café Morgenrot');
  Object.assign(a, { agentur: 'Werbeagentur Nord (Beispiel)', logo: svgLogo('Morgenrot', '#c2410c', '#fbbf24'), farben: { primaer: '#c2410c', zweit: '#fbbf24', dunkel: '#2a1a12', hell: '#fff7ed' }, schrift: { titel: { name: 'Playfair Display' }, text: { name: 'Nunito' } }, bewegung: { uebergang: 'schieben', tempo: .9, einflug: true } });
  a.vorlagen = [STARTER[0].make(), STARTER[1].make(), STARTER[2].make()];
  [a.vorlagen[1].quer[0], a.vorlagen[1].hoch[0]].forEach(e => { e.bild = beispielFoto(7, 22); });
  a.vorlagen[1].quer[2].text = a.vorlagen[1].hoch[2].text = 'Jetzt neu: Kürbis-Latte';
  a.vorlagen[0].quer[2].text = 'Hausgemachter Apfelkuchen'; a.vorlagen[0].hoch[2].text = 'Hausgemachter Apfelkuchen'; a.vorlagen[0].quer[3].text = '3,80 €'; a.vorlagen[0].hoch[3].text = '3,80 €';
  const b = neueMarke('Hausmann Immobilien');
  Object.assign(b, { agentur: 'Werbeagentur Nord (Beispiel)', logo: svgLogo('Hausmann', '#1f4e79', '#9cc3e6', true), farben: { primaer: '#1f4e79', zweit: '#d4a24c', dunkel: '#101c2a', hell: '#f4f6f9' }, schrift: { titel: { name: 'Oswald' }, text: { name: 'Figtree' } }, bewegung: { uebergang: 'zoom', tempo: 1.1, einflug: true } });
  b.vorlagen = [STARTER[3].make(), STARTER[1].make()];
  [b.vorlagen[1].quer[0], b.vorlagen[1].hoch[0]].forEach(e => { e.bild = beispielFoto(3, 205); });
  b.vorlagen[1].quer[2].text = b.vorlagen[1].hoch[2].text = 'Ihr Zuhause am Stadtpark';
  return [a, b];
}

// ---------- Zustand ----------
interface Store { kunden: Marke[]; aktiv: number; }
let S: Store = { kunden: [], aktiv: 0 };
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.kunden && s.kunden.length) S = { kunden: s.kunden.map((m: any) => markeAusDatei(JSON.stringify(m))), aktiv: Math.min(s.aktiv || 0, s.kunden.length - 1) }; } catch (e) {}
if (!S.kunden.length) S = { kunden: beispiele(), aktiv: 0 };
let vonPanel = false;
// Aus dem Panel geöffnet: die Marke des Betriebs kommt mit und wird der aktive Kunde.
if (new URLSearchParams(location.search).get('von') === 'panel') {
  vonPanel = true; history.replaceState(null, '', location.pathname);
  try {
    const raw = localStorage.getItem(BEARBEITEN); localStorage.removeItem(BEARBEITEN);
    if (raw) { const m = markeAusDatei(raw), i = S.kunden.findIndex(k => k.name === m.name); if (i >= 0) S.kunden[i] = m; else S.kunden.unshift(m); S.aktiv = i >= 0 ? i : 0; }
    else { S.kunden.unshift(neueMarke('Mein Betrieb')); S.aktiv = 0; }
  } catch (e) {}
}
let saveT: any;
function save() { M().geaendert = new Date().toISOString(); clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Speicher im Browser ist voll. Große Bilder oder Schriften entfernen.'); } }, 300); }
const M = () => S.kunden[S.aktiv];
let tab: 'marke' | 'vorlagen' | 'partner' = 'marke';
let vi = 0;                   // gewählte Vorlage
let orient: 'quer' | 'hoch' = 'quer';
let galOrient: 'quer' | 'hoch' = 'quer';
let sel: string | null = null;  // Element, das rechts bearbeitet wird (zuletzt angeklickt)
let mehr: string[] = [];        // Mehrfachauswahl (Umschalt oder Strg + Klick): alle gewählten Elemente, sonst leer
function waehle(id: string | null) { sel = id; mehr = []; }
let playAt = 0;               // Zeitpunkt "Abspielen" (0 = Endzustand zeigen)
const undo: string[] = [];
function merke() { undo.push(JSON.stringify(M())); if (undo.length > 60) undo.shift(); }
function zurueck() { const s = undo.pop(); if (!s) return toast('Nichts mehr rückgängig zu machen.'); S.kunden[S.aktiv] = JSON.parse(s); save(); useMarke(M()); render(); }

// Daten wie auf der Box, mit Beispieleinträgen.
const ITEMS: Record<string, string[][]> = Object.fromEntries(Object.entries(TEMPLATES).map(([k, T]: any) => [k, T.items.split('\n').map((l: string) => l.split('|').map(s => s.trim()))]));
// Testfilme für Video-Ebenen: nur zum Ansehen hier im Designer, sie werden nicht gespeichert.
// Den echten Film wählt der Kunde im Panel aus seinen Medien.
const testFilme = new Map<string, HTMLVideoElement>();
function testFilm(elId: string) { const v = testFilme.get(elId); if (v && v.paused && !v.ended) v.play().catch(() => {}); return v || null; }
function testFilmSetzen(elId: string, f: File) {
  const alt = testFilme.get(elId); if (alt) { alt.pause(); URL.revokeObjectURL(alt.src); }
  const v = h('video') as HTMLVideoElement; v.muted = true; v.loop = true; v.playsInline = true; v.src = URL.createObjectURL(f); testFilme.set(elId, v); v.play().catch(() => {});
}
function daten(m: Marke, items = ITEMS.gastro) { return { name: m.name, accent: m.farben.primaer, logo: logoBild(m), marke: m, hours: 'Montag bis Samstag, 9 bis 19 Uhr', items, video: testFilm, vorschau: true }; }

// ---------- Kopf ----------
function renderKopf() {
  const ks = $('kunde'); ks.replaceChildren(...S.kunden.map((k, i) => h('option', { value: i, selected: i === S.aktiv }, k.name || 'Ohne Namen')));
  ks.onchange = () => { S.aktiv = +ks.value; vi = 0; waehle(null); undo.length = 0; save(); useMarke(M()).then(render); render(); };
  $('neuKunde').replaceChildren(icon('plus'), 'Kunde');
  $('neuKunde').onclick = () => { S.kunden.push(neueMarke('Neuer Kunde')); S.aktiv = S.kunden.length - 1; vi = 0; waehle(null); tab = 'marke'; save(); useMarke(M()); render(); setTimeout(() => { const n = $('mName'); if (n) { n.focus(); n.select(); } }, 50); };
  $('partnerBadge').hidden = S.kunden.length < 2;
  $('partnerBadge').textContent = 'Partner · ' + S.kunden.length + ' Kunden';
  const T: [typeof tab, string, string][] = [['marke', 'Marke', 'palette'], ['vorlagen', 'Vorlagen', 'layout'], ['partner', 'Für Agenturen', 'users']];
  $('tabs').replaceChildren(...T.map(([k, l, ic]) => h('button', { role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; render(); } }, icon(ic), l)));
  $('ladenBtn').replaceChildren(icon('upload'), 'Datei laden', $('laden')); $('ladenBtn').title = 'Markenpaket aus Datei laden'; $('speichern').title = 'Markenpaket als Datei speichern';
  $('speichern').replaceChildren(icon('download'), 'Als Datei');
  $('uebergabe').replaceChildren(icon('send'), 'Ins Panel übernehmen');
  const n = $('note');
  n.hidden = !vonPanel;
  if (vonPanel) n.replaceChildren(h('span', null, 'Aus dem Panel geöffnet: Du bearbeitest die Marke deines Betriebs. Fertig? Dann „Ins Panel übernehmen“.'), h('button', { class: 'btn sm ghost', onclick: () => { vonPanel = false; renderKopf(); } }, 'Ausblenden'));
}
$('laden').onchange = async (e: any) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const m = markeAusDatei(await f.text()); S.kunden.push(m); S.aktiv = S.kunden.length - 1; vi = 0; waehle(null); save(); await useMarke(m); render(); toast('Markenpaket „' + m.name + '“ geladen.'); }
  catch (err) { toast('Konnte die Datei nicht lesen: ' + (err as Error).message); }
};
$('speichern').onclick = () => {
  const a = h('a', { href: URL.createObjectURL(markeAlsDatei(M())), download: 'showcube-marke-' + (M().name || 'kunde').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-') + '.json' });
  document.body.append(a); a.click(); a.remove(); toast('Markenpaket gespeichert. Diese Datei kann der Kunde im Panel unter „Vorlagen“ laden.');
};
$('uebergabe').onclick = () => {
  try { localStorage.setItem(UEBERGABE, JSON.stringify(M())); } catch (e) { toast('Zu groß für die direkte Übergabe. Bitte „Als Datei“ nehmen.'); return; }
  window.open(PANEL_URL + '?marke', '_blank'); toast('Panel geöffnet. Dort ist die Marke jetzt übernommen.');
};

// ---------- Vorschau-Leinwände: ein Takt für alle ----------
type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
const canv = new Set<{ c: HTMLCanvasElement; draw: Draw; t0: number; loop: number; scharf?: boolean }>();
function leinwand(draw: Draw, loop = 6, scharf = false) { const c = h('canvas'); canv.add({ c, draw, t0: performance.now(), loop, scharf }); return c; }
/** Bildpunkte pro CSS-Pixel für eine große Ansicht: so fein wie das Display, auch beim Hineinzoomen mit zwei Fingern, höchstens Full HD an der langen Seite. */
const feinheit = (r: DOMRect) => Math.min(Math.max(1, devicePixelRatio || 1) * Math.max(1, visualViewport?.scale || 1), Math.max(Math.min(devicePixelRatio || 1, 2), 1920 / Math.max(r.width, r.height, 1)));
let last = 0;
function takt(now: number) {
  requestAnimationFrame(takt);
  if (now - last < 40 || document.hidden) return; last = now;
  for (const L of canv) {
    if (!L.c.isConnected) { canv.delete(L); continue; }
    const r = L.c.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const f = L.scharf ? feinheit(r) : Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width * f), hh = Math.round(r.height * f);
    if (L.c.width !== w || L.c.height !== hh) { L.c.width = w; L.c.height = hh; }
    const x = L.c.getContext('2d'); x.save(); L.draw(x, w, hh, Math.max(0, (now - L.t0) / 1000) % L.loop); x.restore();
  }
  if (tab === 'vorlagen') malBuehne(now);
}

// ---------- Reiter: Marke ----------
function galerie(m: Marke) {
  const T: any = TEMPLATES, fs: { label: string; fn: any; items: string[][] }[] = [];
  const g = T.gastro.slides(false, daten(m, ITEMS.gastro)); fs.push({ label: 'Gastro: Menütafel', fn: g[0], items: ITEMS.gastro }, { label: 'Gastro: Angebot', fn: g[1], items: ITEMS.gastro });
  const mk = T.makler.slides(true, daten(m, ITEMS.makler)); fs.push({ label: 'Makler: Objekt', fn: mk[0], items: ITEMS.makler }, { label: 'Makler: QR zum Exposé', fn: mk[mk.length - 1], items: ITEMS.makler });
  const l = T.laden.slides(false, daten(m, ITEMS.laden)); fs.push({ label: 'Laden: Angebot', fn: l[0], items: ITEMS.laden }, { label: 'Laden: Angebot dunkel', fn: l[1], items: ITEMS.laden });
  (['qr', 'reviews', 'countdown'] as const).forEach(k => { const b: Baustein = { id: k, kind: k, on: true, when: 'always', f: { ...BAUSTEINE[k].f, ...(k === 'countdown' ? { until: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 16) } : {}) } }; fs.push({ label: 'Baustein: ' + BAUSTEINE[k].label, fn: bausteinSlide(b), items: ITEMS.gastro }); });
  m.vorlagen.forEach(v => fs.push({ label: 'Eigene Vorlage: ' + v.name, fn: (ctx: any, w: number, hh: number, d: any, t: number) => drawDesign(ctx, w, hh, d, t, v), items: ITEMS.gastro }));
  return fs;
}
// Zeigt den Übergang der Marke: Folien wechseln alle 3,5 Sekunden, so wie auf der Box.
function showreel(m: Marke) {
  const fs = galerie(m), step = 3.5;
  return leinwand((x, w, hh, t) => {
    useMarke(m);
    const i = Math.floor(t / step) % fs.length, j = (i + fs.length - 1) % fs.length, tin = t - Math.floor(t / step) * step;
    const b = m.bewegung, dur = b.uebergang === 'hart' ? 0 : Math.max(.05, b.tempo), p = dur ? Math.min(1, tin / dur) : 1, e = 1 - (1 - p) ** 3;
    const draw = (k: number, tt: number) => fs[k].fn(x, w, hh, daten(m, fs[k].items), tt);
    if (p < 1) { x.save(); if (b.uebergang === 'schieben') x.translate(-w * .08 * e, 0); if (b.uebergang === 'zoom') { x.translate(w / 2, hh / 2); x.scale(1 - .03 * e, 1 - .03 * e); x.translate(-w / 2, -hh / 2); } draw(j, 99); x.restore(); }
    x.save(); x.globalAlpha = p;
    if (b.uebergang === 'schieben') x.translate(w * .08 * (1 - e), 0);
    if (b.uebergang === 'zoom') { const s = 1.06 - .06 * e; x.translate(w / 2, hh / 2); x.scale(s, s); x.translate(-w / 2, -hh / 2); }
    draw(i, tin); x.restore();
  }, fs.length * step);
}
// Vordefinierte Farbsets. Jede Farbe lässt sich danach mit dem Farbwähler oder als Hex-Wert frei ändern.
const PALETTEN: [string, Marke['farben']][] = [
  ['Trattoria', { primaer: '#d9482b', zweit: '#e9b866', dunkel: '#16120f', hell: '#fff6ea' }],
  ['Petrol', { primaer: '#0b7a67', zweit: '#f2b441', dunkel: '#14181a', hell: '#fbf8f1' }],
  ['Immobilie', { primaer: '#1f4e79', zweit: '#d4a24c', dunkel: '#101c2a', hell: '#f4f6f9' }],
  ['Boutique', { primaer: '#b8326b', zweit: '#f4c7d6', dunkel: '#1d1418', hell: '#fff5f8' }],
  ['Natur', { primaer: '#2f7d32', zweit: '#c5d86d', dunkel: '#13200f', hell: '#f6f8ef' }],
  ['Praxis', { primaer: '#2a7fb8', zweit: '#7cc6c0', dunkel: '#0f1d26', hell: '#f3f8fb' }],
];
function farbFeld(k: keyof Marke['farben'], label: string) {
  const m = M(), set = (v: string) => { if (!/^#[0-9a-f]{6}$/i.test(v)) return; m.farben[k] = v.toLowerCase(); save(); renderMarke(); };
  return h('div', { class: 'farbe' }, h('input', { type: 'color', value: m.farben[k], 'aria-label': label, onchange: (e: any) => set(e.target.value) }),
    h('div', null, h('label', null, label), h('input', { type: 'text', value: m.farben[k], 'aria-label': label + ' als Hex', onchange: (e: any) => set(e.target.value.trim()) })));
}
function kontrastZeile(a: string, b: string, text: string) {
  const k = kontrast(a, b), gut = k >= 4.5;
  return h('div', { class: 'kontrast' }, h('i', { class: gut ? 'gut' : 'mau' }, k.toFixed(1).replace('.', ',') + ' : 1'), h('span', { class: 'small' }, text + (gut ? ', gut lesbar' : k >= 3 ? ', nur für große Schrift' : ', schwer lesbar')));
}
function schriftWahl(rolle: 'titel' | 'text', label: string) {
  const m = M(), s = m.schrift[rolle], id = 'f' + rolle;
  const sel = h('select', { id, onchange: (e: any) => { m.schrift[rolle] = { name: e.target.value }; save(); useMarke(m).then(renderMarke); } },
    SCHRIFTEN.map(f => h('option', { value: f.name, selected: !s.data && s.name === f.name }, f.name + ' · ' + f.art)), s.data ? h('option', { value: s.name, selected: true, disabled: true }, 'Eigene: ' + s.name) : null);
  const up = h('span', { class: 'btn sm', title: 'Eigene Schrift hochladen (WOFF2, WOFF, TTF oder OTF). Bitte nur Schriften mit Lizenz für Bildschirme.' }, icon('upload'), 'Eigene',
    h('input', { type: 'file', accept: '.woff2,.woff,.ttf,.otf', 'aria-label': label + ': eigene Schrift', onchange: async (e: any) => {
      const f = e.target.files[0]; if (!f) return; if (f.size > 1.5e6) return toast('Die Schrift ist größer als 1,5 MB. Bitte eine WOFF2-Datei nehmen.');
      m.schrift[rolle] = { name: f.name.replace(/\.[^.]+$/, ''), data: await fileToDataURL(f) }; save(); await useMarke(m); renderMarke(); toast('Schrift „' + m.schrift[rolle].name + '“ übernommen. Sie reist im Markenpaket mit bis auf die Box.');
    } }));
  return h('div', null, h('label', { for: id }, label), h('div', { class: 'fontsel' }, sel, up));
}
function renderMarke() {
  const m = M(), main = $('main');
  useMarke(m);
  const logoIn = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logo hochladen', onchange: async (e: any) => {
    const f = e.target.files[0]; if (!f) return; merke();
    m.logo = f.type === 'image/svg+xml' ? await fileToDataURL(f) : await bildKlein(f, 800, true); save();
    const i = new Image(); i.onload = () => { const c = farbenAusBild(i); if (c) { m.farben.primaer = c.primaer; m.farben.zweit = c.zweit; save(); toast('Farben aus dem Logo übernommen. Rückgängig mit Strg + Z.'); } renderMarke(); }; i.src = m.logo;
  } });
  const fromLogo = () => { if (!m.logo) return; const i = new Image(); i.onload = () => { const c = farbenAusBild(i); if (!c) return toast('Im Logo sind keine kräftigen Farben.'); merke(); m.farben.primaer = c.primaer; m.farben.zweit = c.zweit; save(); renderMarke(); }; i.src = m.logo; };
  const gal = galerie(m);
  main.replaceChildren(h('div', { class: 'marke' },
    h('div', { class: 'form' },
      h('div', { class: 'box' }, h('h3', null, 'Betrieb'),
        h('div', null, h('label', { for: 'mName' }, 'Name auf den Folien'), h('input', { type: 'text', id: 'mName', value: m.name, oninput: (e: any) => { m.name = e.target.value; save(); renderKopf(); } })),
        h('div', null, h('label', { for: 'mAg' }, 'Gestaltet von (Agentur, freiwillig)'), h('input', { type: 'text', id: 'mAg', value: m.agentur || '', placeholder: 'z. B. Werbeagentur Nord', oninput: (e: any) => { m.agentur = e.target.value || undefined; save(); } })),
        h('div', { class: 'logobox' }, h('div', { class: 'pv' }, m.logo ? h('img', { src: m.logo, alt: 'Logo' }) : h('span', { class: 'small' }, 'Logo')),
          h('div', { class: 'row' }, h('span', { class: 'btn sm' }, icon('upload'), m.logo ? 'Logo ersetzen' : 'Logo hochladen', logoIn),
            m.logo ? h('button', { class: 'btn sm ghost', onclick: () => { merke(); m.logo = undefined; save(); renderMarke(); } }, 'Entfernen') : null))),
      h('div', { class: 'box' }, h('div', { class: 'row' }, h('h3', null, 'Farben'), h('span', { class: 'grow' }), m.logo ? h('button', { class: 'btn sm ghost', onclick: fromLogo, title: 'Haupt- und Zweitfarbe aus dem Logo lesen' }, icon('wand'), 'Aus dem Logo') : null),
        h('div', { class: 'farben' }, farbFeld('primaer', 'Hauptfarbe'), farbFeld('zweit', 'Zweitfarbe'), farbFeld('dunkel', 'Dunkel (Hintergrund)'), farbFeld('hell', 'Hell (Schrift)')),
        h('div', null, h('span', { class: 'label' }, 'Vorschläge (ein Klick setzt alle vier Farben)'), h('div', { class: 'paletten' }, PALETTEN.map(([n, f]) => h('button', { title: n, 'aria-label': 'Farbset ' + n, onclick: () => { merke(); m.farben = { ...f }; save(); renderMarke(); } }, [f.primaer, f.zweit, f.dunkel, f.hell].map(c => h('i', { style: 'background:' + c })))))),
        kontrastZeile(m.farben.hell, m.farben.dunkel, 'Hell auf Dunkel'), kontrastZeile('#ffffff', m.farben.primaer, 'Weiß auf Hauptfarbe'),
        h('span', { class: 'small' }, 'Die Vorlagen nehmen diese Farben als Rollen. Speisekarten bleiben dunkel mit heller Schrift, Angebote in der Hauptfarbe.')),
      h('div', { class: 'box' }, h('h3', null, 'Schriften'), schriftWahl('titel', 'Überschriften'), schriftWahl('text', 'Fließtext und Preise'),
        h('span', { class: 'small' }, 'Alle mitgelieferten Schriften gehen auch offline auf der Box.')),
      h('div', { class: 'box' }, h('h3', null, 'Bewegung'),
        h('div', null, h('label', { for: 'mUeb' }, 'Übergang zwischen den Folien'), h('select', { id: 'mUeb', onchange: (e: any) => { m.bewegung.uebergang = e.target.value; save(); renderMarke(); } }, UEBERGAENGE.map(([k, l]) => h('option', { value: k, selected: m.bewegung.uebergang === k }, l)))),
        m.bewegung.uebergang !== 'hart' ? h('div', null, h('label', { for: 'mTempo' }, 'Dauer: ' + m.bewegung.tempo.toFixed(1).replace('.', ',') + ' s'), h('input', { type: 'range', id: 'mTempo', min: .3, max: 2, step: .1, value: m.bewegung.tempo, oninput: (e: any) => { m.bewegung.tempo = +e.target.value; e.target.previousSibling.textContent = 'Dauer: ' + m.bewegung.tempo.toFixed(1).replace('.', ',') + ' s'; save(); }, onchange: () => renderMarke() })) : null,
        h('span', { class: 'small' }, 'Animationen einzelner Texte und Bilder stellst du in den eigenen Vorlagen ein.'))),
    h('div', null,
      h('div', { class: 'vorschau-h' }, h('h2', null, 'So sieht ' + (m.name || 'dein Betrieb') + ' auf dem Bildschirm aus'), h('span', { class: 'grow' }),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Ausrichtung der Vorschau' }, (['quer', 'hoch'] as const).map(o => h('button', { 'aria-pressed': String(galOrient === o), onclick: () => { galOrient = o; renderMarke(); } }, o === 'quer' ? 'Quer' : 'Hochkant')))),
      h('div', { class: 'slide', style: 'margin-bottom:18px' }, (() => { const c = showreel(m); c.style.cssText = 'width:100%;aspect-ratio:16/9;max-width:820px;border-radius:12px;box-shadow:var(--shadow-2);display:block'; return c; })(), h('span', null, 'Ablauf mit Übergang „' + UEBERGAENGE.find(u => u[0] === m.bewegung.uebergang)[1] + '“, alle Vorlagen in deiner Marke')),
      h('div', { class: 'gal' + (galOrient === 'hoch' ? ' hoch' : '') }, gal.map(s => h('div', { class: 'slide' }, leinwand((x, w, hh, t) => { useMarke(m); s.fn(x, w, hh, daten(m, s.items), t); }), h('span', null, s.label)))))));
}

// ---------- Reiter: Vorlagen ----------
const V = () => M().vorlagen[vi];
const GEO = ['x', 'y', 'w', 'h', 'gr'];
// Bearbeitet wird die Fassung für die gewählte Ausrichtung. Hochkant ohne eigene Fassung zeigt die Querfassung.
function els(v = V()): El[] { return orient === 'hoch' && v.hoch ? v.hoch : v.quer; }
function elById(id: string, list = els()) { return list.find(e => e.id === id); }
function beideListen(v = V()) { return [v.quer, ...(v.hoch ? [v.hoch] : [])]; }
// Was gerade gewählt ist: mehrere Elemente oder eins. Gelöschte (z. B. nach Strg + Z) fallen heraus.
function gewaehlt(): string[] { if (!V()) return []; return (mehr.length > 1 ? mehr : sel ? [sel] : []).filter(id => elById(id)); }
// Umschalt- oder Strg-Klick: Element zur Auswahl dazunehmen oder wieder herausnehmen.
function umschalten(id: string) {
  const ids = gewaehlt(), neu = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
  sel = neu.includes(id) ? id : neu[neu.length - 1] || null; mehr = neu.length > 1 ? neu : [];
}
const zusatzTaste = (ev: MouseEvent | KeyboardEvent) => ev.shiftKey || ev.ctrlKey || ev.metaKey;
const elName = (e: El) => ({ text: 'Text', liste: 'Liste', form: e.form === 'kreis' ? 'Kreis' : 'Fläche', bild: 'Bild', logo: 'Logo', qr: 'QR', video: 'Video' } as any)[e.typ] + (e.typ === 'text' || e.typ === 'qr' || e.typ === 'liste' ? ': ' + (e.text || '').slice(0, 18) : e.name ? ': ' + e.name.slice(0, 24) : '');
// Rahmen um alle gewählten Elemente (in % der Folie).
function rahmenVon(list: El[]) { const x = Math.min(...list.map(e => e.x)), y = Math.min(...list.map(e => e.y)); return { x, y, w: Math.max(...list.map(e => e.x + e.w)) - x, h: Math.max(...list.map(e => e.y + e.h)) - y }; }
// Gedreht wird im Seitenverhältnis der Folie, deshalb rechnet alles in Folienhöhen (1 % Breite = SEITE() % Höhe).
const SEITE = () => orient === 'hoch' ? 9 / 16 : 16 / 9;
const drehe = (x: number, y: number, grad: number): [number, number] => { const b = grad * Math.PI / 180, c = Math.cos(b), s = Math.sin(b); return [x * c - y * s, x * s + y * c]; };
// So viel Platz nimmt ein Element sichtbar ein (in % der Folie): ungedreht sein Feld, gedreht das Rechteck um alle vier Ecken.
function huelle(e: El) {
  if (!e.drehung) return e;
  const a = SEITE(), ecken = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => drehe(i * e.w * a / 2, j * e.h / 2, e.drehung));
  const w = 2 * Math.max(...ecken.map(p => p[0])) / a, hh = 2 * Math.max(...ecken.map(p => p[1]));
  return { ...e, x: e.x + e.w / 2 - w / 2, y: e.y + e.h / 2 - hh / 2, w, h: hh };
}
// Alle gewählten Elemente gemeinsam verschieben (Pfeiltasten, Felder rechts).
function gruppeVerschieben(dx: number, dy: number) {
  const ids = gewaehlt(); if (!ids.length || (!dx && !dy)) return; merke(); hochAnlegen();
  ids.forEach(id => { const e = elById(id); e.x = Math.round((e.x + dx) * 2) / 2; e.y = Math.round((e.y + dy) * 2) / 2; });
  save(); renderSel(); renderEig();
}
function hochAnlegen() { const v = V(); if (orient === 'hoch' && !v.hoch) { v.hoch = clone(v.quer); toast('Eigene Hochkant-Fassung angelegt. Lage und Größe gelten jetzt nur hochkant.'); } }
function setze(key: keyof El, val: any) {
  const v = V(); if (!v || !sel) return; merke();
  if (GEO.includes(key as string)) { hochAnlegen(); const e = elById(sel); if (e) (e as any)[key] = val; }
  else beideListen(v).forEach(l => { const e = l.find(x => x.id === sel); if (e) { if (val === undefined) delete (e as any)[key]; else (e as any)[key] = val; } });
  save(); renderEig(); renderListe(); renderZeit();
}
function neuesEl(typ: ElTyp, extra: Partial<El> = {}) {
  const v = V(); if (!v) return; merke();
  const base: El = { id: neueId(), typ, x: 30, y: 30, w: 40, h: 22, anim: 'blende', start: 0, dauer: .8, ...(typ === 'text' ? { text: 'Neuer Text', rolle: 'text', gr: 6, farbe: v.hinter === 'hell' ? 'dunkel' : 'hell', ausr: 'left' } : {}),
    ...(typ === 'liste' ? { text: 'Cappuccino | 3,20 €\nCafé Crème | 2,90 €\nApfelkuchen | 3,80 €', frei: 'Preisliste', rolle: 'text', gr: 5, farbe: v.hinter === 'hell' ? 'dunkel' : 'hell', w: 44, h: 32 } : {}),
    ...(typ === 'form' ? { fuell: 'primaer', ecken: 8 } : {}), ...(typ === 'logo' ? { x: 70, y: 6, w: 24, h: 14, ausr: 'right' } : {}), ...(typ === 'qr' ? { text: 'https://', frei: 'Link', x: 70, y: 30, w: 22, h: 40, farbe: 'dunkel', fuell: 'hell' } : {}), ...(typ === 'bild' ? { frei: 'Bild', anim: 'kenburns', passt: 'contain' } : {}), ...(typ === 'video' ? { frei: 'Video', x: 8, y: 12, w: 56, h: 76, ecken: 4 } : {}), ...extra } as El;
  beideListen(v).forEach(l => l.push(clone(base))); waehle(base.id); save(); renderVorlagen();
}
function loeschen() { const v = V(), ids = gewaehlt(); if (!v || !ids.length) return; merke(); beideListen(v).forEach(l => { for (let i = l.length - 1; i >= 0; i--) if (ids.includes(l[i].id)) l.splice(i, 1); }); waehle(null); save(); renderVorlagen(); if (ids.length > 1) toast(ids.length + ' Elemente gelöscht. Strg + Z holt sie zurück.'); }
// Verdoppelt alles Gewählte. Die Kopien liegen leicht versetzt und sind danach gewählt.
function verdoppeln() {
  const v = V(), ids = gewaehlt(); if (!v || !ids.length) return; merke();
  const neu = new Map(ids.map(id => [id, neueId()]));
  beideListen(v).forEach(l => l.filter(e => neu.has(e.id)).forEach(e => l.push({ ...clone(e), id: neu.get(e.id), x: Math.min(95, e.x + 3), y: Math.min(95, e.y + 3) })));
  const nids = [...neu.values()]; sel = nids[nids.length - 1]; mehr = nids.length > 1 ? nids : []; save(); renderVorlagen();
}
// Ebenen: Die Liste läuft von hinten (Index 0) nach vorn. Neue Reihenfolge gilt in Quer- und Hochkant-Fassung.
function ebenenOrdnen(ids: string[]) {
  const v = V(); if (!v) return; const pos = new Map(ids.map((id, i) => [id, i]));
  beideListen(v).forEach(l => l.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)));
}
function ebene(d: number) { const v = V(); if (!v || !sel) return; merke(); beideListen(v).forEach(l => { const i = l.findIndex(e => e.id === sel), j = i + d; if (i >= 0 && j >= 0 && j < l.length) l.splice(j, 0, l.splice(i, 1)[0]); }); save(); renderVorlagen(); }

let buehne: HTMLCanvasElement = null, rahmen: HTMLElement = null, overlay: HTMLElement = null, kopfEl: HTMLElement = null;
function malBuehne(now: number) {
  if (!buehne || !buehne.isConnected || !V()) return;
  const r = buehne.getBoundingClientRect(), f = feinheit(r), w = Math.round(r.width * f), hh = Math.round(r.height * f);
  if (!w || !hh) return; if (buehne.width !== w || buehne.height !== hh) { buehne.width = w; buehne.height = hh; }
  const v = V(), ende = skala(v), t = playAt ? Math.max(0, now - playAt) / 1000 : 99;
  if (playAt && t > ende) { playAt = 0; renderWerkzeuge(); }
  const x = buehne.getContext('2d'); x.save(); useMarke(M());
  const vv = orient === 'hoch' && !v.hoch ? { ...v, hoch: null } : v;
  drawDesign(x, w, hh, daten(M()), t, vv, {}, { platz: true }); x.restore();
  if (kopfEl) { kopfEl.hidden = !playAt; kopfEl.style.left = Math.min(100, t / ende * 100) + '%'; }
}
function renderSel() {
  if (!overlay) return; overlay.replaceChildren();
  const ids = gewaehlt(); if (!ids.length) return;
  const lage = (e: { x: number; y: number; w: number; h: number; drehung?: number }) => `${e.drehung ? `transform:rotate(${e.drehung}deg);` : ''}left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${e.h}%`;
  if (ids.length === 1) {
    const e = elById(ids[0]);
    overlay.append(h('div', { class: 'sel' + (e.frei ? ' frei' : ''), style: lage(e), 'data-frei': e.frei ? 'Kunde füllt aus: ' + e.frei : null },
      ['nw', 'ne', 'sw', 'se'].map(k => h('i', { 'data-h': k, style: 'cursor:' + eckZeiger(k, e.drehung || 0) })),
      h('div', { class: 'dreh ' + drehSeite(e) }, h('span', { 'data-h': 'dreh', title: 'Ziehen dreht das Element. Mit Umschalt in Schritten von 15 Grad.' }, icon('drehen')))));
    return;
  }
  // Mehrfachauswahl: jedes Element mit eigenem Rahmen, darum ein gestrichelter Rahmen für die Gruppe (ohne Griffe).
  const list = ids.map(id => elById(id));
  list.forEach(e => overlay.append(h('div', { class: 'sel mit', style: lage(e) })));
  overlay.append(h('div', { class: 'gruppe-sel', style: lage(rahmenVon(list.map(huelle))), 'data-anzahl': list.length + ' ausgewählt' }));
}
const renderAuswahl = () => { renderSel(); renderEig(); renderZeit(); };
// Welches Element liegt unter dem Zeiger? Gedrehte zählen dort, wo man sie sieht.
const trifft = (px: number, py: number) => [...els()].reverse().find(e => {
  const a = SEITE(), [x, y] = drehe((px - e.x - e.w / 2) * a, py - e.y - e.h / 2, -(e.drehung || 0));
  return Math.abs(x) <= e.w * a / 2 && Math.abs(y) <= e.h / 2;
});
// Mauszeiger an den Ecken: zeigt auch bei gedrehten Elementen in die Richtung, in die man zieht.
const eckZeiger = (k: string, grad: number) => ['ns', 'nesw', 'ew', 'nwse'][Math.round((((k === 'nw' || k === 'se' ? 135 : 45) + grad) % 180 + 180) / 45) % 4] + '-resize';
// Wo der Drehgriff sitzt: oben über dem Element. Ist dort kein Platz mehr, darunter, und füllt das Element die Höhe, innen.
function drehSeite(e: El) {
  const r = rahmen.getBoundingClientRect(), b = rahmen.parentElement.getBoundingClientRect(), weg = e.h / 100 * r.height / 2 + (e.frei ? 38 : 26);
  const passt = (d: number) => {
    const [dx, dy] = drehe(0, d * weg, e.drehung || 0), x = r.left + (e.x + e.w / 2) / 100 * r.width + dx, y = r.top + (e.y + e.h / 2) / 100 * r.height + dy;
    return x - 12 >= b.left && x + 12 <= b.right && y - 12 >= b.top && y + 12 <= b.bottom;
  };
  return passt(-1) ? 'oben' : passt(1) ? 'unten' : 'innen';
}
// Drehen am Griff wie in PowerPoint: um die Mitte des Elements. Rastet in der Nähe von 0, 45, 90 … Grad ein, mit Umschalt alle 15 Grad.
// Die Drehung gilt wie im Feld „Drehung in Grad“ für Quer- und Hochkant-Fassung.
function drehen(ev: PointerEvent, r: DOMRect) {
  const e = elById(sel); if (!e) return; ev.preventDefault(); merke();
  const mx = r.left + (e.x + e.w / 2) / 100 * r.width, my = r.top + (e.y + e.h / 2) / 100 * r.height, grad0 = e.drehung || 0;
  const winkel = (m: PointerEvent) => Math.atan2(m.clientY - my, m.clientX - mx) * 180 / Math.PI, w0 = winkel(ev); let moved = false;
  const kasten = overlay.querySelector<HTMLElement>('.sel'), anzeige = h('div', { class: 'gradzahl', style: `left:${e.x + e.w / 2}%;top:${e.y + e.h / 2}%` });
  kasten.classList.add('dreht'); document.documentElement.classList.add('dreht');
  const mv = (m: PointerEvent) => {
    if (m.pointerId !== ev.pointerId || !moved && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 3) return;
    moved = true;
    let g = grad0 + winkel(m) - w0; const nah = Math.round(g / 45) * 45;
    g = m.shiftKey ? Math.round(g / 15) * 15 : Math.abs(g - nah) <= 3 ? nah : Math.round(g);
    g = ((g % 360) + 360) % 360; if (g > 180) g -= 360;
    beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (x) { if (g) x.drehung = g; else delete x.drehung; } });
    kasten.style.transform = `rotate(${g}deg)`; anzeige.textContent = String(g).replace('-', '−') + '°'; if (!anzeige.isConnected) overlay.append(anzeige);
    const feld = $('eDreh'); if (feld) feld.value = g;
  };
  const up = (m: PointerEvent) => {
    if (m.pointerId !== ev.pointerId) return;
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.documentElement.classList.remove('dreht');
    if (moved) { save(); renderEig(); renderListe(); } else undo.pop();
    renderSel();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
// Ziehen und Größe ändern. Rastet auf 0,5 % ein und an der Mitte der Folie.
// Mehrere gewählte Elemente bewegen sich gemeinsam, eingerastet wird dann der Rahmen der Gruppe.
// Ziehen auf freier Fläche zieht ein Auswahlrechteck auf: gewählt wird, was ganz darin liegt.
function ziehen(ev: PointerEvent) {
  if (ev.button) return;
  const r = rahmen.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * 100, py = (ev.clientY - r.top) / r.height * 100;
  const handle = (ev.target as Element).closest<HTMLElement>('[data-h]')?.dataset.h, zusatz = zusatzTaste(ev);
  if (handle === 'dreh') { drehen(ev, r); return; }
  let nurDieses: string | null = null;  // Klick ohne Ziehen in eine Mehrfachauswahl: danach ist nur dieses Element gewählt
  if (!handle) {
    const hit = trifft(px, py);
    if (!hit) { if (!zusatz) { waehle(null); renderAuswahl(); } auswahlRechteck(ev, r, px, py); return; }
    if (zusatz) { umschalten(hit.id); renderAuswahl(); if (!gewaehlt().includes(hit.id)) return; }
    else if (gewaehlt().length > 1 && gewaehlt().includes(hit.id)) { nurDieses = hit.id; sel = hit.id; renderEig(); }
    else { waehle(hit.id); renderAuswahl(); }
  }
  ev.preventDefault(); merke(); hochAnlegen();
  const list = (handle ? [sel] : gewaehlt()).map(id => elById(id)).filter(Boolean), e = list[0];
  if (!e) { undo.pop(); return; }
  const st = list.map(x => ({ ...x })), box = rahmenVon(st), sicht = rahmenVon(st.map(huelle)), mx = sicht.x + sicht.w / 2 - box.x, my = sicht.y + sicht.h / 2 - box.y, sx = px, sy = py; let moved = false;
  const snap = (v: number) => Math.round(v * 2) / 2;
  const mv = (m: PointerEvent) => {
    const dx = (m.clientX - r.left) / r.width * 100 - sx, dy = (m.clientY - r.top) / r.height * 100 - sy;
    if (!moved && Math.abs(dx) < .2 && Math.abs(dy) < .2) return; moved = true;
    const hilfen: Kid[] = [];
    if (!handle) {
      let nx = snap(box.x + dx), ny = snap(box.y + dy);
      if (Math.abs(nx + mx - 50) < 1.2) { nx = 50 - mx; hilfen.push(h('div', { class: 'hilfs', style: 'left:50%;top:0;bottom:0;width:1px' })); }
      if (Math.abs(ny + my - 50) < 1.2) { ny = 50 - my; hilfen.push(h('div', { class: 'hilfs', style: 'top:50%;left:0;right:0;height:1px' })); }
      list.forEach((x, i) => { x.x = st[i].x + nx - box.x; x.y = st[i].y + ny - box.y; });
    } else if (e.drehung) {
      // Gedreht: Maus in die Richtung des Elements umrechnen, die gegenüberliegende Ecke bleibt liegen.
      const s0 = st[0], a = SEITE(), fx = handle.includes('e') ? 1 : -1, fy = handle.includes('s') ? 1 : -1, [lx, ly] = drehe(dx * a, dy, -e.drehung);
      e.w = Math.max(2, snap(s0.w + fx * lx / a)); e.h = Math.max(2, snap(s0.h + fy * ly));
      const [vx, vy] = drehe(fx * (e.w - s0.w) * a / 2, fy * (e.h - s0.h) / 2, e.drehung), rund = (v: number) => Math.round(v * 100) / 100;
      e.x = rund(s0.x + s0.w / 2 + vx / a - e.w / 2); e.y = rund(s0.y + s0.h / 2 + vy - e.h / 2);
    } else {
      const s0 = st[0];
      if (handle.includes('e')) e.w = Math.max(2, snap(s0.w + dx)); if (handle.includes('s')) e.h = Math.max(2, snap(s0.h + dy));
      if (handle.includes('w')) { e.x = snap(s0.x + dx); e.w = Math.max(2, snap(s0.w - dx)); } if (handle.includes('n')) { e.y = snap(s0.y + dy); e.h = Math.max(2, snap(s0.h - dy)); }
    }
    renderSel(); overlay.append(...(hilfen as Node[]));
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); renderSel();
    if (!moved) { undo.pop(); if (nurDieses) { waehle(nurDieses); renderAuswahl(); } }
    else { save(); renderEig(); renderListe(); }
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
function auswahlRechteck(ev: PointerEvent, r: DOMRect, sx: number, sy: number) {
  ev.preventDefault();
  const basis = gewaehlt(), feld = h('div', { class: 'lasso' }); let moved = false;
  const mv = (m: PointerEvent) => {
    const px = (m.clientX - r.left) / r.width * 100, py = (m.clientY - r.top) / r.height * 100;
    if (!moved && Math.abs(px - sx) < .5 && Math.abs(py - sy) < .5) return; moved = true;
    const x0 = Math.min(sx, px), y0 = Math.min(sy, py), x1 = Math.max(sx, px), y1 = Math.max(sy, py);
    const drin = els().filter(x => { const e = huelle(x); return e.x >= x0 - .01 && e.y >= y0 - .01 && e.x + e.w <= x1 + .01 && e.y + e.h <= y1 + .01; }).map(e => e.id);
    const ids = [...basis, ...drin.filter(id => !basis.includes(id))];
    sel = ids[ids.length - 1] || null; mehr = ids.length > 1 ? ids : [];
    feld.style.cssText = `left:${x0}%;top:${y0}%;width:${x1 - x0}%;height:${y1 - y0}%`;
    renderSel(); overlay.append(feld);
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); feld.remove(); if (moved) { renderEig(); renderZeit(); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
// Farbwahl: die vier Farben der Marke als Felder, daneben ein beschrifteter Knopf für eine ganz eigene Farbe.
// Über dem Feld steht, was gerade gilt („Hauptfarbe“ oder „Eigene Farbe #…“).
function farbWahl(label: string, wert: string | undefined, set: (v: string) => void, opt: { keine?: string; nurMarke?: boolean } = {}) {
  const m = M(), istRolle = !wert || FARBROLLEN.some(r => r[0] === wert), rolle = FARBROLLEN.find(r => r[0] === wert);
  const jetzt = !wert ? (opt.keine || '') : rolle ? rolle[1] : 'Eigene Farbe ' + wert;
  return h('div', { class: 'farbwahl' }, h('span', { class: 'label' }, label, jetzt ? h('em', null, ': ' + jetzt) : null), h('div', { class: 'rollen' },
    opt.keine ? h('button', { class: 'keine', title: opt.keine, 'aria-label': label + ': ' + opt.keine, 'aria-pressed': String(!wert), onclick: () => set(undefined) }) : null,
    FARBROLLEN.map(([k, l]) => h('button', { style: 'background:' + farbe(k, daten(m)), title: l + ' der Marke', 'aria-label': label + ': ' + l, 'aria-pressed': String(wert === k), onclick: () => set(k) })),
    opt.nurMarke ? null : h('label', { class: 'eigen', 'aria-pressed': String(!istRolle), title: 'Beliebige Farbe wählen, die nicht zur Marke gehört' },
      h('input', { type: 'color', value: istRolle ? '#888888' : wert, 'aria-label': label + ': eigene Farbe wählen', onchange: (e: any) => set(e.target.value) }), 'Eigene Farbe')));
}
let eigEl: HTMLElement = null, listeEl: HTMLElement = null, zeitEl: HTMLElement = null, werkEl: HTMLElement = null;
// Wie Bild oder Film in die Fläche passen: ganz zeigen (evtl. mit Rand) oder füllen (Ränder werden abgeschnitten).
function anzeigeWahl(e: El) {
  const jetzt = e.passt || (e.typ === 'logo' ? 'contain' : 'cover');
  return h('div', null, h('span', { class: 'label' }, 'Anzeige'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Anzeige' },
    ([['contain', 'Ganz zeigen'], ['cover', 'Füllen'], ...(jetzt === 'fill' ? [['fill', 'Strecken']] : [])] as ['contain' | 'cover' | 'fill', string][]).map(([p, l]) => h('button', { 'aria-pressed': String(jetzt === p), onclick: () => setze('passt', p) }, l))),
    h('span', { class: 'small' }, jetzt === 'contain' ? 'Das ganze Bild ist zu sehen, freie Ränder bleiben leer.' : jetzt === 'fill' ? 'Wird auf die Fläche gestreckt, gut für Rahmen und Linien.' : 'Füllt die Fläche ganz, überstehende Ränder werden abgeschnitten.'));
}
// Lage und Größe, klar getrennt: X/Y = Abstand der oberen linken Ecke vom Rand, Breite/Höhe = Größe. Alles in % der Folie.
type Lage = { x: number; y: number; w?: number; h?: number };
function lageFelder(e: Lage, set: (k: 'x' | 'y' | 'w' | 'h', wert: number) => void, titel = 'Position') {
  const feld = (k: 'x' | 'y' | 'w' | 'h', kurz: string, lang: string, hilfe: string) => h('label', { class: 'pfeld', title: hilfe },
    h('b', { 'aria-hidden': 'true' }, kurz), h('input', { type: 'number', step: .5, value: Math.round(e[k] * 10) / 10, 'aria-label': lang, onchange: (ev: any) => set(k, +ev.target.value) }), h('i', { 'aria-hidden': 'true' }, '%'));
  const hoch = orient === 'hoch' ? ' (hochkant)' : '';
  return h('div', { class: 'lage' },
    h('div', null, h('span', { class: 'label' }, titel + hoch, h('em', null, ' · obere linke Ecke')), h('div', { class: 'grid2' },
      feld('x', 'X', 'X (Abstand von links in %)', 'X: Abstand vom linken Rand der Folie, in Prozent der Breite'),
      feld('y', 'Y', 'Y (Abstand von oben in %)', 'Y: Abstand vom oberen Rand der Folie, in Prozent der Höhe'))),
    e.w == null ? null : h('div', null, h('span', { class: 'label' }, 'Größe' + hoch, h('em', null, ' · in % der Folie')), h('div', { class: 'grid2' },
      feld('w', 'Breite', 'Breite in %', 'Breite in Prozent der Folienbreite'),
      feld('h', 'Höhe', 'Höhe in %', 'Höhe in Prozent der Folienhöhe'))));
}
// Rechte Spalte bei Mehrfachauswahl: was gewählt ist, gemeinsame Position, Verdoppeln und Löschen für alle.
function renderEigMehr(ids: string[]) {
  const list = ids.map(id => elById(id)), b = rahmenVon(list);
  fill(eigEl, h('div', { class: 'box mehrfach' },
    h('div', { class: 'row' }, h('h3', null, ids.length + ' Elemente ausgewählt'), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', title: 'Alle verdoppeln (Strg + D)', 'aria-label': 'Alle verdoppeln', onclick: verdoppeln }, icon('copy')),
      h('button', { class: 'btn sm ghost danger', title: 'Alle löschen (Entf)', 'aria-label': 'Alle löschen', onclick: loeschen }, icon('trash'))),
    h('div', { class: 'chips' }, list.map(e => h('button', { class: 'chip', title: 'Nur dieses Element wählen', onclick: () => { waehle(e.id); renderAuswahl(); } }, elName(e)))),
    lageFelder({ x: b.x, y: b.y }, (k, wert) => gruppeVerschieben(k === 'x' ? wert - b.x : 0, k === 'y' ? wert - b.y : 0), 'Position der Gruppe'),
    h('span', { class: 'small' }, 'Auf der Folie ziehen bewegt alle zusammen, die Pfeiltasten auch (mit Umschalt in großen Schritten). Umschalt oder Strg + Klick nimmt ein Element dazu oder heraus, Esc hebt die Auswahl auf. Ein Klick in der Liste oben wählt nur dieses Element zum Bearbeiten.')));
}
const klemmeGrad = (g: number) => Math.max(-180, Math.min(180, Math.round(g * 10) / 10 || 0));
// Schrift einer Ebene: normalerweise die der Marke, auf Wunsch fest eine der mitgelieferten.
function schriftEbene(e: El, k: 'schriftart' | 'preisschrift', label: string) {
  const id = 'f' + k;
  return h('div', null, h('label', { for: id }, label), h('select', { id, onchange: (ev: any) => { setze(k, ev.target.value || undefined); useMarke(M()); } },
    h('option', { value: '', selected: !e[k] }, k === 'preisschrift' ? 'Wie die Namen' : 'Schrift der Marke'), SCHRIFTEN.map(f => h('option', { value: f.name, selected: e[k] === f.name }, f.name + ' · ' + f.art))));
}
function renderEig() {
  if (!eigEl) return; const v = V(); if (!v) { eigEl.replaceChildren(); return; }
  const ids = gewaehlt();
  if (ids.length > 1) { renderEigMehr(ids); return; }
  const e = ids.length ? elById(ids[0]) : null;
  if (!e) {
    eigEl.replaceChildren(h('div', { class: 'box' }, h('h3', null, 'Vorlage'),
      h('div', null, h('label', { for: 'vName' }, 'Name'), h('input', { type: 'text', id: 'vName', value: v.name, oninput: (ev: any) => { v.name = ev.target.value; save(); renderListeSoon(); } })),
      farbWahl('Hintergrund', v.hinter, k => { merke(); v.hinter = k; save(); renderEig(); }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!v.hinter2, onchange: (ev: any) => { merke(); v.hinter2 = ev.target.checked ? (v.hinter === 'dunkel' ? 'primaer' : 'dunkel') : undefined; save(); renderEig(); } }), 'Verlauf'),
      v.hinter2 ? farbWahl('Verlauf nach', v.hinter2, k => { merke(); v.hinter2 = k; save(); renderEig(); }) : null,
      h('div', null, h('span', { class: 'label' }, 'Hochkant'), v.hoch ? h('div', { class: 'row' }, h('span', { class: 'small' }, 'Eigene Fassung für hochkant.'), h('button', { class: 'btn sm ghost', onclick: () => { merke(); v.hoch = null; save(); renderVorlagen(); } }, 'Zurücksetzen'))
        : h('span', { class: 'small' }, 'Hochkant nutzt die Querfassung. Oben auf „Hochkant“ stellen und verschieben, dann entsteht eine eigene Fassung.')),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { merke(); const c = { ...clone(v), id: neueId(), name: v.name + ' (Kopie)' }; M().vorlagen.splice(vi + 1, 0, c); vi++; save(); renderVorlagen(); } }, icon('copy'), 'Duplizieren'),
        h('button', { class: 'btn sm ghost danger', onclick: () => { merke(); M().vorlagen.splice(vi, 1); vi = Math.max(0, vi - 1); waehle(null); save(); renderVorlagen(); toast('Vorlage gelöscht. Strg + Z holt sie zurück.'); } }, icon('trash'), 'Löschen'))),
      h('div', { class: 'box' }, h('h3', null, 'So geht’s'), h('span', { class: 'small' }, 'Element anklicken, ziehen, an den Ecken die Größe ändern, am runden Griff darüber drehen (mit Umschalt in Schritten von 15 Grad). Mit Umschalt oder Strg + Klick wählst du mehrere Elemente und schiebst sie zusammen, ebenso mit einem Rahmen, den du auf freier Fläche aufziehst. Pfeiltasten schieben, Entf löscht, Strg + D verdoppelt, Strg + A wählt alles, Strg + Z macht rückgängig. Farben und Schriften sind Rollen der Marke: ändert sich die Marke, ändert sich die Vorlage mit.')));
    return;
  }
  const num = (k: keyof El, label: string, step = .5) => { const id = 'n' + k; return h('div', null, h('label', { for: id }, label), h('input', { type: 'number', id, step, value: Math.round(((e as any)[k] ?? 0) * 10) / 10, onchange: (ev: any) => setze(k, +ev.target.value) })); };
  const typName = { text: 'Text', liste: 'Preisliste', form: 'Fläche', bild: 'Bild', logo: 'Logo', qr: 'QR-Code', video: 'Video' }[e.typ];
  const teile: Kid[] = [];
  if (e.typ === 'text' || e.typ === 'qr') teile.push(h('div', null, h('label', { for: 'eText' }, e.typ === 'qr' ? 'Link' : 'Text'), h('textarea', { id: 'eText', rows: e.typ === 'qr' ? 1 : 3, oninput: (ev: any) => { beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (x) x.text = ev.target.value; }); save(); } , onfocus: () => merke() }, e.text || '')),
    e.typ === 'text' ? h('span', { class: 'small' }, 'Platzhalter: {name}, {zeiten}, {datum}, {1.2} = Eintrag 1, Spalte 2 aus der Preisliste.') : null);
  if (e.typ === 'liste') teile.push(h('div', null, h('label', { for: 'eText' }, 'Einträge'), h('textarea', { id: 'eText', rows: 7, oninput: (ev: any) => { beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (x) x.text = ev.target.value; }); save(); }, onfocus: () => merke() }, e.text || '')),
    h('span', { class: 'small' }, 'Eine Zeile pro Eintrag: Name | Preis. Eine Beschreibung darunter: Name | Preis | Beschreibung.'),
    schriftEbene(e, 'schriftart', 'Schrift'), schriftEbene(e, 'preisschrift', 'Schrift der Preise'),
    h('div', { class: 'grid2' }, num('gr', 'Schriftgröße', .5), h('label', { class: 'check', style: 'align-self:end;height:30px' }, h('input', { type: 'checkbox', checked: !!e.punkte, onchange: (ev: any) => setze('punkte', ev.target.checked || undefined) }), 'Punkte bis zum Preis')),
    farbWahl('Schriftfarbe', e.farbe, k => setze('farbe', k)), farbWahl('Farbe der Preise', e.preisfarbe, k => setze('preisfarbe', k), { keine: 'wie die Schrift' }));
  if (e.typ === 'text') teile.push(schriftEbene(e, 'schriftart', 'Schriftart'),
    h('div', { class: 'grid2' }, h('div', null, h('span', { class: 'label' }, 'Schrift'), h('div', { class: 'seg' }, (['titel', 'text'] as const).map(r => h('button', { 'aria-pressed': String((e.rolle || 'text') === r), onclick: () => setze('rolle', r) }, r === 'titel' ? 'Titel' : 'Text')))),
      num('gr', 'Schriftgröße', .5)),
    e.hinterlegt ? null : h('div', { class: 'grid2' }, h('div', null, h('label', { for: 'eZeile' }, 'Zeilenabstand'), h('input', { id: 'eZeile', type: 'number', min: .8, max: 3, step: .05, value: e.zeilenabstand || 1.12, onchange: (ev: any) => setze('zeilenabstand', Math.round(Math.max(.8, Math.min(3, +ev.target.value || 1.12)) * 100) / 100) }))),
    h('div', { class: 'grid2' }, h('div', null, h('label', null, 'Stärke'), h('select', { onchange: (ev: any) => setze('gewicht', +ev.target.value) }, [[400, 'Normal'], [500, 'Mittel'], [600, 'Halbfett'], [700, 'Fett'], [800, 'Extrafett']].map(([w, l]) => h('option', { value: w, selected: (e.gewicht || (e.rolle === 'titel' ? 800 : 500)) === w }, l)))),
      h('div', null, h('span', { class: 'label' }, 'Ausrichtung'), h('div', { class: 'seg' }, (['left', 'center', 'right'] as const).map(a => h('button', { 'aria-pressed': String((e.ausr || 'left') === a), onclick: () => setze('ausr', a) }, a === 'left' ? 'links' : a === 'center' ? 'Mitte' : 'rechts'))))),
    h('div', { class: 'grid2' }, h('div', null, h('span', { class: 'label' }, 'Senkrecht'), h('div', { class: 'seg' }, (['oben', 'mitte', 'unten'] as const).map(a => h('button', { 'aria-pressed': String((e.vert || 'oben') === a), onclick: () => setze('vert', a) }, a)))),
      h('label', { class: 'check', style: 'align-self:end;height:30px' }, h('input', { type: 'checkbox', checked: !!e.gross, onchange: (ev: any) => setze('gross', ev.target.checked || undefined) }), 'Versalien')),
    farbWahl('Schriftfarbe', e.farbe, k => setze('farbe', k)),
    // Hinterlegt: Farbfläche hinter jeder Zeile, nur in den Farben der Marke. Passt die Schrift nicht dazu, wird sie lesbar gemacht.
    farbWahl('Hinterlegt', e.hinterlegt, k => {
      const dm = daten(M()), lesbar = (f: string) => kontrast(farbe('hell', dm), farbe(f, dm)) >= kontrast(farbe('dunkel', dm), farbe(f, dm)) ? 'hell' : 'dunkel';
      merke(); beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (!x) return; if (!k) { delete x.hinterlegt; return; } x.hinterlegt = k; if ((x.farbe || 'tinte') === k) x.farbe = lesbar(k); });
      save(); renderEig(); renderListe(); renderZeit();
    }, { keine: 'ohne Farbfläche', nurMarke: true }),
    e.hinterlegt ? null : h('span', { class: 'small' }, 'Hinterlegt legt eine Farbfläche hinter jede Zeile, wie ein Textmarker. Zum Beispiel weiße Schrift auf der Hauptfarbe.'));
  if (e.typ === 'form') teile.push(farbWahl('Füllfarbe', e.fuell, k => setze('fuell', k)),
    h('div', { class: 'grid2' }, h('div', null, h('span', { class: 'label' }, 'Form'), h('div', { class: 'seg' }, (['rechteck', 'kreis'] as const).map(f => h('button', { 'aria-pressed': String((e.form || 'rechteck') === f), onclick: () => setze('form', f) }, f === 'kreis' ? 'Kreis' : 'Rechteck')))), num('ecken', 'Runde Ecken (%)', 1)));
  if (e.typ === 'qr') teile.push(farbWahl('Farbe der Punkte', e.farbe, k => setze('farbe', k)), farbWahl('Farbe des Grunds', e.fuell, k => setze('fuell', k)));
  // Bild hochladen: Ist noch nichts eingestellt, zeigt es sich erst einmal ganz, nichts wird abgeschnitten.
  const bildLaden = async (ev: any) => {
    const f = ev.target.files[0]; if (!f) return; const data = await bildKlein(f, 1600); merke();
    beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (x) { x.bild = data; delete x.fokus; if (!x.passt) x.passt = 'contain'; } });
    save(); renderEig(); renderListe(); renderZeit();
  };
  if (e.typ === 'bild') teile.push(h('span', { class: 'btn sm voll' }, icon('upload'), e.bild ? 'Bild ersetzen' : 'Bild wählen', h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Bild wählen', onchange: bildLaden })),
    anzeigeWahl(e), num('ecken', 'Runde Ecken (%)', 1));
  if (e.typ === 'video') teile.push(h('span', { class: 'small' }, 'Den fertigen Film wählt der Kunde im Panel aus seinen Medien (MP4 oder WebM). Er läuft stumm, und die Folie dauert so lange wie der Film. Darüber liegende Ebenen wie Logo, Preis oder Text bleiben stehen.'),
    h('span', { class: 'btn sm voll' }, icon('upload'), testFilme.has(e.id) ? 'Anderen Testfilm' : 'Testfilm wählen', h('input', { type: 'file', accept: 'video/mp4,video/webm', 'aria-label': 'Testfilm wählen', onchange: (ev: any) => { const f = ev.target.files[0]; if (!f) return; testFilmSetzen(e.id, f); renderEig(); } })),
    anzeigeWahl(e),
    h('span', { class: 'small' }, 'Der Testfilm ist nur zum Ansehen hier und wird nicht gespeichert.'), num('ecken', 'Runde Ecken (%)', 1));
  if (e.typ === 'logo') teile.push(h('span', { class: 'small' }, 'Zeigt das Logo der Marke. Ohne Logo steht dort der Name.'), h('div', null, h('span', { class: 'label' }, 'Ausrichtung'), h('div', { class: 'seg' }, (['left', 'center', 'right'] as const).map(a => h('button', { 'aria-pressed': String((e.ausr || 'center') === a), onclick: () => setze('ausr', a) }, a === 'left' ? 'links' : a === 'center' ? 'Mitte' : 'rechts')))));
  fill(eigEl,
    h('div', { class: 'box' }, h('div', { class: 'row' }, h('h3', null, typName), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', title: 'Nach vorn', 'aria-label': 'Nach vorn', onclick: () => ebene(1) }, icon('up')), h('button', { class: 'btn sm ghost', title: 'Nach hinten', 'aria-label': 'Nach hinten', onclick: () => ebene(-1) }, icon('down')),
      h('button', { class: 'btn sm ghost', title: 'Verdoppeln (Strg + D)', 'aria-label': 'Verdoppeln', onclick: verdoppeln }, icon('copy')), h('button', { class: 'btn sm ghost danger', title: 'Löschen (Entf)', 'aria-label': 'Löschen', onclick: loeschen }, icon('trash'))),
      teile,
      lageFelder(e, (k, wert) => { setze(k, wert); renderSel(); }),
      h('div', null, h('label', { for: 'eDreh' }, 'Drehung in Grad'), h('input', { type: 'number', id: 'eDreh', min: -180, max: 180, step: 1, value: e.drehung || 0, onchange: (ev: any) => { setze('drehung', klemmeGrad(+ev.target.value) || undefined); renderSel(); } })),
      h('div', null, h('label', { for: 'eDeck' }, 'Deckkraft ', h('em', null, Math.round((e.deck ?? 1) * 100) + ' %')), h('input', { type: 'range', id: 'eDeck', min: .05, max: 1, step: .05, value: e.deck ?? 1,
        oninput: (ev: any) => { ev.target.previousSibling.lastChild.textContent = Math.round(ev.target.value * 100) + ' %'; }, onchange: (ev: any) => setze('deck', +ev.target.value === 1 ? undefined : +ev.target.value) }))),
    h('div', { class: 'box' }, h('h3', null, 'Animation'),
      h('select', { 'aria-label': 'Animation', onchange: (ev: any) => { setze('anim', ev.target.value); playAt = performance.now(); renderWerkzeuge(); } }, ANIMS.filter(([a]) => a !== 'kenburns' || e.typ === 'bild').map(([a, l]) => h('option', { value: a, selected: (e.anim || 'keine') === a }, l))),
      (e.anim || 'keine') !== 'keine' ? h('div', { class: 'grid2 zeitfelder' }, num('start', 'Start nach (s)', .1), e.anim !== 'puls' && e.anim !== 'kenburns' ? num('dauer', 'Dauer (s)', .1) : null) : null),
    e.typ !== 'form' ? h('div', { class: 'frei-box' },
      e.typ === 'video' ? h('span', { class: 'small' }, 'Der Kunde wählt den Film im Panel aus.') : h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!e.frei, onchange: (ev: any) => setze('frei', ev.target.checked ? (e.typ === 'bild' ? 'Bild' : e.typ === 'qr' ? 'Link' : e.typ === 'liste' ? 'Preisliste' : 'Text') : undefined) }), 'Kunde darf das im Panel ausfüllen'),
      e.frei ? h('div', null, h('label', { for: 'eFrei' }, 'Name des Feldes im Panel'), h('input', { type: 'text', id: 'eFrei', value: e.frei, oninput: (ev: any) => { beideListen().forEach(l => { const x = l.find(y => y.id === e.id); if (x) x.frei = ev.target.value || 'Feld'; }); save(); renderSel(); } }))
        : h('span', { class: 'small' }, icon('lock'), ' Gesperrt: bleibt genau so, wie gestaltet.')) : null);
}
let listeT: any; const renderListeSoon = () => { clearTimeout(listeT); listeT = setTimeout(renderListe, 300); };
function renderListe() {
  if (!listeEl) return; const m = M();
  fill(listeEl, h('section', { class: 'gruppe', 'aria-label': 'Vorlagen von ' + (m.name || 'Kunde') },
      h('div', { class: 'gkopf' }, h('h3', null, 'Vorlagen von ' + (m.name || 'Kunde')), h('span', { class: 'small' }, m.vorlagen.length ? m.vorlagen.length + (m.vorlagen.length === 1 ? ' Vorlage · zum Bearbeiten wählen' : ' Vorlagen · zum Bearbeiten wählen') : 'Noch keine. Unten einen Startpunkt wählen.')),
      m.vorlagen.length ? h('div', { class: 'reihe' }, m.vorlagen.map((v, i) => h('button', { class: 'vitem', 'aria-current': String(i === vi), onclick: () => { vi = i; waehle(null); renderVorlagen(); } }, leinwand((x, w, hh) => { useMarke(m); drawDesign(x, w, hh, daten(m), 99, v); }), h('b', null, v.name)))) : null),
    h('section', { class: 'gruppe', 'aria-label': 'Neue Vorlage anlegen' },
    h('div', { class: 'gkopf' }, h('h3', null, 'Neue Vorlage anlegen'), h('span', { class: 'small' }, 'Startpunkt wählen, er bekommt sofort die Farben und Schriften der Marke.')),
    h('div', { class: 'starter reihe' },
      h('button', { class: 'ausbild', onclick: () => ausBildOeffnen() }, h('b', null, 'Aus Bild erzeugen ', h('span', { class: 'badge pro' }, 'Pro')), h('span', null, 'Plakat, Flyer oder alte Folie hochladen. Die KI baut daraus Ebenen, SVG geht auch ohne KI.')),
      STARTER.map(s => h('button', { onclick: () => { merke(); m.vorlagen.push(s.make()); vi = m.vorlagen.length - 1; waehle(null); playAt = performance.now(); save(); renderVorlagen(); } }, h('b', null, s.name), h('span', null, s.desc))),
      h('button', { onclick: () => { merke(); m.vorlagen.push(leereVorlage()); vi = m.vorlagen.length - 1; waehle(null); save(); renderVorlagen(); } }, h('b', null, 'Leere Vorlage'), h('span', null, 'Nur eine Überschrift, alles andere baust du selbst.')))));
}
// Länge der Zeitleiste in Sekunden: etwas Luft hinter der letzten Animation, damit man Balken weiter nach rechts ziehen kann.
const skala = (v: DesignVorlage) => Math.max(4, Math.ceil(animEnde(v) + 1.5));
const sek = (n: number) => n.toFixed(1).replace('.', ',') + ' s';
const endlos = (e: El) => e.anim === 'puls' || e.anim === 'kenburns';
const balkenStil = (e: El, ende: number) => { const l = (e.start || 0) / ende * 100; return `left:${l}%;width:${endlos(e) ? 100 - l : Math.max(1.5, (e.dauer || .8) / ende * 100)}%`; };
const balkenTitel = (e: El) => endlos(e) ? 'Ab ' + sek(e.start || 0) + ', läuft bis zum Folienende' : sek(e.start || 0) + ' bis ' + sek((e.start || 0) + (e.dauer || .8));
// Start und Dauer gelten in Quer- und Hochkant-Fassung gleich, wie im Feld rechts.
function setzeZeit(id: string, start: number, dauer?: number) {
  beideListen().forEach(l => { const x = l.find(y => y.id === id); if (x) { x.start = start; if (dauer !== undefined) x.dauer = dauer; } });
}
// Balken ziehen: Mitte verschiebt den Start, die Kanten ändern Start oder Dauer. Rastet auf 0,1 s ein.
function balkenZiehen(ev: PointerEvent, e: El, b: HTMLElement, ende: number) {
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation();
  const bahn = b.parentElement, br = bahn.getBoundingClientRect(), r = b.getBoundingClientRect(), pps = br.width / ende;
  const modus = endlos(e) ? 'mitte' : ev.clientX - r.left < 8 ? 'links' : r.right - ev.clientX < 8 ? 'rechts' : 'mitte';
  if (!gewaehlt().includes(e.id)) { waehle(e.id); renderSel(); renderEig(); zeitEl.querySelectorAll('.zr').forEach(z => z.setAttribute('aria-current', String(z === b.closest('.zr')))); }
  merke(); const s0 = e.start || 0, d0 = e.dauer || .8, x0 = ev.clientX; let moved = false;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  b.classList.add('zieht'); b.setPointerCapture?.(ev.pointerId);
  const mv = (m: PointerEvent) => {
    const dt = (m.clientX - x0) / pps; if (!moved && Math.abs(m.clientX - x0) < 3) return; moved = true;
    let s = s0, d = d0;
    if (modus === 'mitte') s = Math.min(Math.max(0, r1(s0 + dt)), r1(ende - (endlos(e) ? .1 : d0)));
    else if (modus === 'rechts') d = Math.min(Math.max(.1, r1(d0 + dt)), r1(ende - s0));
    else { s = Math.min(Math.max(0, r1(s0 + dt)), r1(s0 + d0 - .1)); d = r1(s0 + d0 - s); }
    setzeZeit(e.id, s, endlos(e) ? undefined : d);
    b.style.cssText = balkenStil(e, ende); b.dataset.zeit = balkenTitel(e);
    const felder = eigEl.querySelectorAll<HTMLInputElement>('.zeitfelder input'); if (felder[0]) felder[0].value = String(e.start); if (felder[1]) felder[1].value = String(e.dauer);
  };
  const up = () => {
    b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); b.classList.remove('zieht');
    if (!moved) { undo.pop(); return; }
    save(); renderEig(); renderZeit(); playAt = performance.now(); renderWerkzeuge();
  };
  b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
}
// Tastatur: Pfeile verschieben, mit Umschalt ändern sie die Dauer.
function balkenTaste(ev: KeyboardEvent, e: El) {
  const d = ev.key === 'ArrowRight' ? .1 : ev.key === 'ArrowLeft' ? -.1 : 0; if (!d) return; ev.preventDefault(); ev.stopPropagation();
  merke(); waehle(e.id);
  if (ev.shiftKey && !endlos(e)) setzeZeit(e.id, e.start || 0, Math.max(.1, Math.round(((e.dauer || .8) + d) * 10) / 10));
  else setzeZeit(e.id, Math.max(0, Math.round(((e.start || 0) + d) * 10) / 10));
  save(); renderSel(); renderEig(); renderZeit();
  (zeitEl.querySelector(`[data-id="${e.id}"]`) as HTMLElement)?.focus();
}
// Zeitleiste = Ebenenliste: oben steht, was vorn liegt. Am Griff links ziehen sortiert die Ebenen um.
function zeilenZiehen(ev: PointerEvent, id: string, griff: HTMLElement) {
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation();
  const zeilen = [...zeitEl.querySelectorAll<HTMLElement>('.zr[data-ebene]')], zeile = griff.closest<HTMLElement>('.zr');
  const von = zeilen.indexOf(zeile), mitten = zeilen.map(z => { const r = z.getBoundingClientRect(); return r.top + r.height / 2; });
  const hoehe = zeile.getBoundingClientRect().height + 4, y0 = ev.clientY; let ziel = von, moved = false;
  griff.setPointerCapture?.(ev.pointerId);
  const mv = (m: PointerEvent) => {
    const dy = m.clientY - y0; if (!moved && Math.abs(dy) < 4) return;
    if (!moved) { moved = true; zeile.classList.add('zieht'); zeitEl.classList.add('sortiert'); }
    const y = mitten[von] + dy; ziel = mitten.filter((c, i) => i !== von && c < y).length;
    zeile.style.transform = `translateY(${dy}px)`;
    zeilen.forEach((z, i) => { if (i === von) return; const s = i > von && i <= ziel ? -1 : i < von && i >= ziel ? 1 : 0; z.style.transform = s ? `translateY(${s * hoehe}px)` : ''; });
  };
  const up = () => {
    griff.removeEventListener('pointermove', mv); griff.removeEventListener('pointerup', up); griff.removeEventListener('pointercancel', up);
    zeitEl.classList.remove('sortiert'); zeilen.forEach(z => { z.style.transform = ''; z.classList.remove('zieht'); });
    if (!moved) { if (sel !== id) { waehle(id); renderSel(); renderEig(); renderZeit(); } return; }
    if (ziel === von) return;
    const ids = zeilen.map(z => z.dataset.ebene); ids.splice(ziel, 0, ids.splice(von, 1)[0]);
    merke(); waehle(id); ebenenOrdnen(ids.reverse()); save(); renderVorlagen();
    toast(`Ebene ${von + 1} liegt jetzt auf Position ${ziel + 1}.`);
  };
  griff.addEventListener('pointermove', mv); griff.addEventListener('pointerup', up); griff.addEventListener('pointercancel', up);
}
function griffTaste(ev: KeyboardEvent, id: string) {
  const d = ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowDown' ? -1 : 0; if (!d) return; ev.preventDefault(); ev.stopPropagation();
  waehle(id); ebene(d); (zeitEl.querySelector(`.zr[data-ebene="${id}"] .griff`) as HTMLElement)?.focus();
}
function renderZeit() {
  if (!zeitEl) return; const v = V(); if (!v) return;
  const alle = els().slice().reverse(), an = alle.filter(e => e.anim && e.anim !== 'keine'), ende = skala(v), schritt = ende > 12 ? 2 : 1;
  const typN = elName, ids = gewaehlt();
  kopfEl = h('div', { class: 'kopf', hidden: true });
  fill(zeitEl, h('div', { class: 'row' }, h('h3', null, 'Zeitleiste und Ebenen'), h('span', { class: 'small' }, alle.length < 2 ? (an.length ? 'Balken ziehen verschiebt den Start, an den Kanten ziehen ändert die Dauer.' : 'Noch keine Animation. Element wählen, rechts unter „Animation“ einstellen.')
    : 'Oben liegt vorn. Am Griff links ziehen ändert die Reihenfolge der Ebenen. Balken ziehen verschiebt den Start, an den Kanten ziehen ändert die Dauer.')),
    alle.length ? h('div', { class: 'zr lineal', 'aria-hidden': 'true' }, h('span'), h('span'), h('div', { class: 'skala' }, Array.from({ length: Math.ceil(ende / schritt) }, (_, i) => h('i', { style: `left:${i * schritt / ende * 100}%` }, i * schritt + ' s')))) : null,
    alle.map((e, i) => {
      const animiert = an.includes(e);
      const griff: HTMLElement = h('button', { class: 'griff', title: 'Ziehen ändert die Reihenfolge der Ebenen (Pfeil hoch/runter mit der Tastatur)', 'aria-label': `Ebene ${i + 1} von ${alle.length}: ${typN(e)}. Pfeil hoch bringt sie nach vorn, Pfeil runter nach hinten.`,
        onclick: (ev: Event) => ev.stopPropagation(), onkeydown: (ev: KeyboardEvent) => griffTaste(ev, e.id) }, icon('grip'));
      griff.onpointerdown = (ev: PointerEvent) => zeilenZiehen(ev, e.id, griff);
      return h('div', { class: 'zr', 'data-ebene': e.id, 'aria-current': String(ids.includes(e.id)), onclick: (ev: MouseEvent) => { if (zusatzTaste(ev)) umschalten(e.id); else waehle(e.id); renderAuswahl(); } },
        griff, h('span', null, h('em', null, String(i + 1)), typN(e) + (animiert ? ' · ' + ANIMS.find(a => a[0] === e.anim)[1] : '')),
        h('div', { class: 'bahn' + (animiert ? '' : ' still') }, animiert ? (() => {
          const b: HTMLElement = h('b', { class: endlos(e) ? 'endlos' : null, style: balkenStil(e, ende), tabindex: 0, role: 'slider', 'data-id': e.id, 'data-zeit': balkenTitel(e), title: balkenTitel(e),
            'aria-label': 'Start der Animation', 'aria-valuemin': 0, 'aria-valuemax': ende, 'aria-valuenow': e.start || 0, 'aria-valuetext': balkenTitel(e),
            onclick: (ev: Event) => ev.stopPropagation(), onkeydown: (ev: KeyboardEvent) => balkenTaste(ev, e) });
          b.onpointerdown = (ev: PointerEvent) => balkenZiehen(ev, e, b, ende);
          b.onpointermove = (ev: PointerEvent) => { if (ev.buttons || endlos(e)) return; const r = b.getBoundingClientRect(); b.style.cursor = ev.clientX - r.left < 8 || r.right - ev.clientX < 8 ? 'ew-resize' : 'grab'; };
          return b;
        })() : h('i', null, 'ohne Animation, immer sichtbar')));
    }),
    an.length ? h('div', { class: 'bahn', style: 'margin:0 4px 0 calc(var(--griff) + var(--label) + 24px);background:transparent;height:6px' }, kopfEl) : null);
}
function renderWerkzeuge() {
  if (!werkEl) return;
  const add = (typ: ElTyp, ic: string, l: string, extra: Partial<El> = {}) => h('button', { class: 'btn sm', onclick: () => neuesEl(typ, extra) }, icon(ic), l);
  werkEl.replaceChildren(add('text', 'text', 'Text'), add('liste', 'list', 'Preisliste'), add('form', 'rect', 'Fläche'), add('form', 'circle', 'Kreis', { form: 'kreis', w: 20, h: 35.5 }), add('bild', 'image', 'Bild'), add('video', 'video', 'Video'), add('logo', 'logo', 'Logo'), add('qr', 'qr', 'QR'),
    h('span', { class: 'sep' }),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Ausrichtung' }, (['quer', 'hoch'] as const).map(o => h('button', { 'aria-pressed': String(orient === o), onclick: () => { orient = o; renderVorlagen(); } }, o === 'quer' ? 'Quer' : 'Hochkant' + (V() && !V().hoch && o === 'hoch' ? ' (aus Quer)' : '')))),
    h('span', { class: 'grow' }),
    h('button', { class: 'btn sm ghost', title: 'Rückgängig (Strg + Z)', 'aria-label': 'Rückgängig', onclick: zurueck }, icon('undo')),
    h('button', { class: 'btn sm primary', onclick: () => { playAt = performance.now(); testFilme.forEach(v => { try { v.currentTime = 0; } catch (e) {} }); renderWerkzeuge(); } }, icon('play'), playAt ? 'Läuft …' : 'Abspielen'));
}
function renderVorlagen() {
  const m = M(), main = $('main');
  useMarke(m);
  if (vi >= m.vorlagen.length) vi = Math.max(0, m.vorlagen.length - 1);
  listeEl = h('div', { class: 'liste' }); eigEl = h('div', { class: 'eig' }); zeitEl = h('div', { class: 'zeit' }); werkEl = h('div', { class: 'werkzeuge' });
  if (!m.vorlagen.length) {
    buehne = null; overlay = null;
    main.replaceChildren(h('div', { class: 'editor' }, listeEl, h('div', { class: 'mitte' }, h('div', { class: 'box', style: 'align-items:flex-start' }, h('h2', null, 'Noch keine eigene Vorlage'), h('p', { class: 'small' }, 'Unter „Neue Vorlage anlegen“ einen Startpunkt wählen. Er erscheint sofort in den Farben und Schriften von „' + m.name + '“. Danach Texte, Bilder und Animationen anpassen.'))), h('div')));
    renderListe(); return;
  }
  buehne = h('canvas'); overlay = h('div', { style: 'position:absolute;inset:0' });
  rahmen = h('div', { class: 'rahmen' + (orient === 'hoch' ? ' hoch' : ''), onpointerdown: ziehen, onpointermove: (ev: PointerEvent) => {
    if (ev.buttons) return; const r = rahmen.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * 100, py = (ev.clientY - r.top) / r.height * 100;
    rahmen.style.cursor = trifft(px, py) ? 'move' : 'default';
  } }, buehne, overlay);
  main.replaceChildren(h('div', { class: 'editor' }, listeEl, h('div', { class: 'mitte' }, werkEl, h('div', { class: 'buehne' }, rahmen), zeitEl), eigEl));
  renderListe(); renderWerkzeuge(); renderEig(); renderSel(); renderZeit();
}
addEventListener('keydown', (e: KeyboardEvent) => {
  const tag = (e.target as HTMLElement).tagName, typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (document.querySelector('dialog[open]')) return;   // „Vorlage aus Bild“ ist offen: Tasten gehören dem Fenster
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); zurueck(); return; }
  if (tab !== 'vorlagen' || typing || !V() || !buehne) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); const alle = els().map(x => x.id); sel = alle[alle.length - 1] || null; mehr = alle.length > 1 ? alle : []; renderAuswahl(); return; }
  if (!gewaehlt().length) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); loeschen(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); verdoppeln(); return; }
  if (e.key === 'Escape') { waehle(null); renderAuswahl(); return; }
  const d = e.shiftKey ? 5 : .5, mv: any = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
  if (mv) { e.preventDefault(); gruppeVerschieben(mv[0], mv[1]); }
});

// ---------- Vorlage aus Bild (Pro) ----------
// Bild oder SVG hochladen, Ebenen erkennen lassen, Ergebnis neben dem Original prüfen, übernehmen.
// Logik und KI-Aufruf: designer/aus-bild.ts. Die Optionen wirken sofort auf das Ergebnis, ohne neue Analyse.
function ausBildOeffnen() {
  const dlg: HTMLDialogElement = h('dialog', { class: 'dlg', 'aria-labelledby': 'abTitel' });
  let q: Quelle | null = null, teil: Quelle | null = null, wunsch = '', erk: Erkennung | null = null, opt: Optionen = { ...STANDARD }, laeuft = false, fehler: { code: string; text: string } | null = null;
  let stand: KiStand | null = null, rest: number | null = null, quelleUrl = '', teilUrl = '', kontrolle: Kontrolle | null = null, phase = '';
  const ergebnis = () => erk && q ? vorlageAusErkennung(erk, teil || q, M(), opt) : null;
  const zu = () => { dlg.close(); };
  dlg.addEventListener('close', () => dlg.remove());
  const kiLaden = () => { if (!kiMoeglich) return; kiStand().then(s => { stand = s; zeichne(); }, () => {}); };
  const waehleDatei = async (f: File | undefined) => {
    if (!f) return; fehler = null; erk = null; kontrolle = null; teil = null;
    try { q = await quelleLaden(f); quelleUrl = q.cv.toDataURL('image/png'); }
    catch (e) { q = null; fehler = { code: 'DATEI', text: (e as Error).message || 'Die Datei konnte nicht gelesen werden.' }; }
    zeichne();
  };
  const ohneKi = async () => {
    if (!q?.svg) return; laeuft = true; fehler = null; kontrolle = null; teil = null; phase = ''; zeichne();
    try { await schriftenLaden(); erk = await erkennungAusSvg(q); } catch (e) { fehler = { code: 'SVG', text: 'Die SVG-Datei ließ sich nicht zerlegen: ' + (e as Error).message }; }
    laeuft = false; zeichne();
  };
  const mitKi = async () => {
    if (!q) return; laeuft = true; fehler = null; phase = ''; zeichne();
    try {
      const [r] = await Promise.all([kiErkennen(q, wunsch), schriftenLaden()]); rest = r.rest; if (stand && r.rest != null) stand = { ...stand, genutzt: (stand.grenze ?? 0) - r.rest };
      // Selbstkontrolle: mit dem Original vergleichen, nur bei Auffälligkeiten nachbessern lassen. Geht dabei etwas schief, gilt das erste Ergebnis.
      phase = 'Das Ergebnis wird mit dem Original verglichen …'; zeichne();
      const k = await selbstkontrolle(r, M(), daten, n => { phase = `Noch nicht gut genug. Die KI bessert nach (Runde ${n} von höchstens ${RUNDEN}) …`; zeichne(); }).catch(() => null);
      erk = (k?.antwort || r).erkennung; kontrolle = k; teil = r.quelle === q ? null : r.quelle; if (teil) teilUrl = teil.cv.toDataURL('image/png');
    }
    catch (e) { fehler = e instanceof KiFehler ? { code: e.code, text: e.message } : { code: 'KI_FEHLER', text: 'Die KI ist gerade nicht erreichbar.' }; }
    laeuft = false; zeichne();
  };
  const uebernehmen = () => {
    const r = ergebnis(); if (!r) return; const m = M();
    merke(); m.vorlagen.push(r.vorlage); vi = m.vorlagen.length - 1; orient = r.hoch ? 'hoch' : 'quer'; waehle(null); playAt = performance.now(); save();
    zu(); tab = 'vorlagen'; render();
    toast(`„${r.vorlage.name}“ angelegt. ${zusammenfassung(r.vorlage)}. Prüf Texte und Lage, dann passt sie.`);
  };
  const check = (k: keyof Optionen, label: string, an: boolean, setzen: (v: boolean) => void) =>
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: an, onchange: (ev: any) => { setzen(ev.target.checked); zeichne(); } }), label);
  function kiZeile() {
    if (!kiMoeglich) return h('p', { class: 'small' }, 'Die KI braucht die ShowCube Cloud. In dieser Fassung gibt es keinen Server.');
    if (!stand) return h('p', { class: 'small' }, 'Anmeldung wird geprüft …');
    if (!stand.angemeldet) return h('p', { class: 'ab-hinweis' }, 'Für die KI melde dich im Panel mit deinem ShowCube-Konto an (Pro-Plan), dann hier noch einmal versuchen. ', h('a', { href: PANEL_URL, target: '_blank', rel: 'noopener' }, 'Panel öffnen'));
    if (stand.pro === false) return h('p', { class: 'ab-hinweis' }, `Angemeldet als ${stand.email || 'Nutzer'}. Die KI gehört zum Pro-Plan. SVG-Dateien kannst du auch so übernehmen.`);
    if (stand.pro) return h('p', { class: 'small' }, stand.grenze == null ? `Pro · angemeldet als ${stand.email || 'Admin'} · ohne Grenze` : `Pro · noch ${Math.max(0, stand.grenze - (stand.genutzt || 0))} von ${stand.grenze} Analysen in diesem Monat`);
    return h('p', { class: 'small' }, `Angemeldet als ${stand.email || 'Nutzer'}.`);
  }
  // Fehler stehen dort, wo das Ergebnis erscheinen sollte (sonst übersieht man sie unter dem Original).
  const fehlerText = () => fehler && h('p', { class: 'ab-fehler', role: 'alert' }, fehler.text,
    fehler.code === 'KI_NICHT_ANGEMELDET' ? [' ', h('a', { href: PANEL_URL, target: '_blank', rel: 'noopener' }, 'Panel öffnen')] : null);
  function zeichne() {
    const r = ergebnis();
    const kopf = h('div', { class: 'dlg-kopf' }, h('h2', { id: 'abTitel' }, 'Vorlage aus Bild ', h('span', { class: 'badge pro' }, 'Pro')), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', 'aria-label': 'Schließen', onclick: zu }, '✕'));
    const datei = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg', 'aria-label': 'Bild oder SVG wählen', onchange: (ev: any) => waehleDatei(ev.target.files[0]) });
    let inhalt: any;
    if (!q) {
      const zone: HTMLElement = h('label', { class: 'ab-zone' }, datei, icon('upload'), h('b', null, 'Bild oder SVG hierher ziehen oder wählen'),
        h('span', { class: 'small' }, 'Plakat, Flyer, Screenshot oder eine alte Folie. PNG, JPEG oder WebP liest die KI (Pro), SVG-Dateien mit Ebenen gehen auch ohne KI.'));
      zone.ondragover = (ev: DragEvent) => { ev.preventDefault(); zone.classList.add('drueber'); };
      zone.ondragleave = () => zone.classList.remove('drueber');
      zone.ondrop = (ev: DragEvent) => { ev.preventDefault(); waehleDatei(ev.dataTransfer?.files?.[0]); };
      inhalt = h('div', { class: 'ab-start' }, zone, kiZeile(), fehler ? h('p', { class: 'ab-fehler', role: 'alert' }, fehler.text) : null);
    } else {
      const svg = q.art === 'svg';
      const knoepfe = h('div', { class: 'row' },
        svg ? h('button', { class: 'btn primary', disabled: laeuft, onclick: ohneKi }, icon('layout'), 'Ebenen übernehmen (ohne KI)') : null,
        h('button', { class: 'btn' + (svg ? '' : ' primary'), disabled: laeuft || !kiMoeglich || stand?.pro === false || stand?.angemeldet === false, onclick: mitKi }, icon('wand'), erk && !svg ? 'Noch einmal erkennen' : 'Mit KI erkennen', h('span', { class: 'badge pro' }, 'Pro')));
      // Steht immer direkt über dem Knopf, der ihn mitschickt. Ohne KI gibt es niemanden, der ihn liest.
      const wunschFeld = kiMoeglich && !svg ? h('label', { class: 'ab-wunsch' }, 'Hinweis an die KI (optional)',
        h('textarea', { rows: 2, maxlength: MAX_WUNSCH, placeholder: 'Zum Beispiel: Nur die Karte „Health Kurse“ übernehmen', oninput: (ev: any) => { wunsch = ev.target.value; } }, wunsch)) : null;
      const meter = r && !laeuft ? lesbarBis((r.hoch && r.vorlage.hoch) || r.vorlage.quer) : null;
      const rechts = laeuft ? h('div', { class: 'ab-platz', role: 'status' }, h('span', { class: 'ab-spinner', 'aria-hidden': 'true' }), svg && !stand?.pro ? 'Ebenen werden gelesen …' : phase || 'Die KI liest das Bild. Das dauert meist 30 bis 90 Sekunden.')
        : r ? leinwand((x, w, hh, t) => { useMarke(M()); drawDesign(x, w, hh, daten(M()), opt.animieren ? t : 99, r.vorlage, {}, { platz: true }); }, 5, true)
        : h('div', { class: 'ab-platz' + (fehler ? ' mit-fehler' : '') }, fehler ? fehlerText() : svg ? 'SVG erkannt. Die Ebenen lassen sich direkt lesen.' : 'Noch nicht erkannt.', wunschFeld, knoepfe);
      if (r && !laeuft && rechts.tagName === 'CANVAS') { rechts.classList.add('ab-bild'); rechts.classList.toggle('hoch', r.hoch); rechts.setAttribute('aria-label', 'Ergebnis: ' + zusammenfassung(r.vorlage)); rechts.style.aspectRatio = r.hoch ? '9 / 16' : '16 / 9'; }
      inhalt = h('div', { class: 'ab-inhalt' },
        h('div', { class: 'ab-vergleich' },
          h('figure', null, h('figcaption', null, teil && r ? 'Original, dieser Ausschnitt' : 'Original'), h('img', { class: 'ab-bild', src: teil && r ? teilUrl : quelleUrl, alt: 'Original: ' + q.name })),
          h('figure', null, h('figcaption', null, 'Ergebnis'), rechts)),
        r ? h('p', { class: 'ab-ergebnis' }, h('b', null, r.vorlage.name), ' · ', zusammenfassung(r.vorlage), rest != null ? ` · noch ${rest} Analysen diesen Monat` : '') : null,
        r && erk?.kontext ? h('p', { class: 'small ab-kontext' }, 'Erkannt: ', [erk.kontext.branche, erk.kontext.art, erk.kontext.stil].filter(Boolean).join(' · ')) : null,
        meter ? h('p', { class: 'small ab-klein' }, `Kleine Schrift: Auf einem 43-Zoll-Bildschirm sind die kleinsten Absätze nur bis etwa ${String(meter).replace('.', ',')} Meter gut zu lesen. Kürze sie und mach die Schrift größer, wenn man sie von weiter weg lesen soll.`) : null,
        r && kontrolle ? h('p', { class: 'small ab-pruefung' }, `Selbst geprüft: ${Math.round(kontrolle.note)} % Übereinstimmung mit dem Original`, kontrolle.runden ? `, ${kontrolle.runden}-mal nachgebessert` : '', '.',
          kontrolle.note + Math.min(15, kontrolle.flecken * 5) < GUT ? ' Einige Stellen weichen noch ab, vergleich sie bitte mit dem Original.' : '',
          kontrolle.flecken ? ` An ${kontrolle.flecken === 1 ? 'einer Stelle' : kontrolle.flecken + ' Stellen'} ist das Foto hinter Text oder QR-Code nur ungefähr ergänzt. Lass dort etwas darüber liegen oder nimm dein eigenes Foto.` : '',
          stand?.admin && kontrolle.antwort.kosten != null ? ` KI-Kosten etwa ${Math.round(kontrolle.antwort.kosten)} Cent.` : '', stand?.admin && kontrolle.grund ? ` ${kontrolle.grund}` : '') : null,
        r && erk?.hinweis ? h('p', { class: 'ab-hinweis' }, erk.hinweis) : null,
        fehler && r ? fehlerText() : null,
        h('div', { class: 'ab-optionen' },
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Farben' }, ([['bild', 'Farben wie im Bild'], ['marke', 'In Markenfarben']] as const).map(([k, l]) => h('button', { 'aria-pressed': String(opt.farben === k), onclick: () => { opt.farben = k; zeichne(); } }, l))),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Schriften' }, ([['bild', 'Schriften wie im Bild'], ['marke', 'Schriften der Marke']] as const).map(([k, l]) => h('button', { 'aria-pressed': String(opt.schriften === k), onclick: () => { opt.schriften = k; zeichne(); } }, l))),
          erk?.elemente.some(e => e.beispiel || e.zeilen?.some(x => x.beispiel)) ? check('beispiele', 'Platzhalter durch passende Beispiele ersetzen', opt.beispiele, v => opt.beispiele = v) : null,
          erk?.elemente.some(e => e.freistellen) ? check('freistellen', 'Motive freistellen', opt.freistellen, v => opt.freistellen = v) : null,
          check('felder', 'Preise, Überschriften und Fotos als Felder freigeben', opt.felder, v => opt.felder = v),
          check('animieren', 'Animationen vorschlagen', opt.animieren, v => opt.animieren = v),
          check('textWeg', 'Texte und Formen aus ausgeschnittenen Bildern entfernen', opt.textWeg, v => opt.textWeg = v)),
        r && !laeuft ? wunschFeld : null, r ? knoepfe : null,
        q.art === 'bild' || erk ? kiZeile() : null);
    }
    const fuss = h('div', { class: 'dlg-fuss' },
      q ? h('span', { class: 'btn ghost' }, datei, 'Andere Datei') : null, h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: zu }, 'Abbrechen'),
      h('button', { class: 'btn primary', disabled: !r || laeuft, onclick: uebernehmen }, icon('plus'), 'Als Vorlage übernehmen'));
    dlg.replaceChildren(kopf, inhalt, fuss);
  }
  zeichne(); document.body.append(dlg); dlg.showModal(); kiLaden();
}

// ---------- Reiter: Für Agenturen ----------
function renderPartner() {
  const ja = '✓', nein = '–';
  $('main').replaceChildren(h('div', { class: 'info' },
    h('h2', { style: 'font-size:24px' }, 'So arbeiten Werbeagenturen mit ShowCube'),
    h('p', { class: 'small', style: 'font-size:14px' }, 'Die Agentur gestaltet Marke und Vorlagen, der Kunde füllt im Alltag nur Texte, Preise und Bilder aus. Das CI bleibt sauber, und niemand muss für eine Preisänderung die Agentur anrufen.'),
    h('div', { class: 'schritte' },
      [['Kunde lädt die Agentur ein', 'Im Panel unter „Vorlagen“ auf „Agentur einladen“. Die Agentur bekommt einen Partner-Zugang nur für Gestaltung.'],
       ['Agentur gestaltet hier', 'Logo, Farben, Schriften, Übergänge, dazu eigene Vorlagen mit Animationen. Für jeden Kunden getrennt, oben umschalten.'],
       ['Felder freigeben', 'Pro Element festlegen, ob der Kunde es ausfüllen darf (Preis, Überschrift, Foto) oder ob es fest bleibt (Logo, Formen, Farben).'],
       ['Übergeben', '„Ins Panel übernehmen“ oder das Markenpaket als Datei schicken. Ab dann laufen alle Folien des Kunden in seinem CI.']].map(([t, p], i) =>
        h('div', { class: 'box' }, h('div', { class: 'nr' }, String(i + 1)), h('b', null, t), h('span', { class: 'small' }, p)))),
    h('div', { class: 'box' }, h('h3', null, 'Wer darf was'),
      h('table', { class: 'rechte' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Kunde'), h('th', null, 'Agentur'))),
        h('tbody', null, [['Marke: Logo, Farben, Schriften, Übergänge', ja, ja], ['Eigene Vorlagen gestalten und Felder freigeben', 'auf Wunsch', ja], ['Freigegebene Felder ausfüllen (Preis, Text, Foto)', ja, ja],
          ['Slideshows veröffentlichen', ja, nein], ['Bildschirme steuern, Fernwartung', ja, nein], ['Abo und Rechnungen', ja, nein], ['Mehrere Kunden in einer Ansicht', nein, ja]].map(r => h('tr', null, r.map((c, i) => h(i ? 'td' : 'td', null, c))))))),
    h('div', { class: 'box' }, h('h3', null, 'Stand im Prototyp'),
      h('span', { class: 'small' }, 'Der Designer läuft ohne Konto, alles liegt in diesem Browser. Übergabe ans Panel geht im selben Browser direkt, sonst als Datei. Echte Partner-Zugänge mit Einladung per E-Mail kommen mit dem nächsten Backend-Schritt. Idee fürs Geschäft: Agenturen als Vertriebspartner, sie richten Kunden ein und bekommen eine Provision aufs Abo.'))));
}

function render() { renderKopf(); if (tab === 'marke') renderMarke(); else if (tab === 'vorlagen') renderVorlagen(); else renderPartner(); }
Promise.all([fontsReady(), useMarke(M())]).then(() => { render(); requestAnimationFrame(takt); }, () => { render(); requestAnimationFrame(takt); });
