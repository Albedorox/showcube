// Eigene Vorlagen aus dem Vorlagen-Designer.
//
// Eine Design-Vorlage ist eine Liste von Elementen (Text, Preisliste, Fläche, Bild, Video, Logo, QR-Code) mit Lage, Farbe,
// Schrift und Animation, einmal für quer und auf Wunsch eigens für hoch. Farben und Schriften sind Rollen
// der Marke ("primaer", "titel"), keine festen Werte: Ändert sich die Marke, ändern sich alle Vorlagen mit.
//
// Wer gestaltet (Kunde oder Agentur), legt fest, welche Elemente der Kunde später im Panel ausfüllen darf
// (`frei` = Beschriftung des Feldes). Alles andere bleibt so, wie gestaltet. So bleibt das CI sauber,
// und der Kunde ändert trotzdem in 30 Sekunden den Preis.
//
// Video-Ebenen sind immer freie Felder: Der Film kommt aus den Medien des Kunden im Panel (Wert = Nummer der Datei),
// nicht aus der Vorlage. So bleibt das Markenpaket klein. Wer zeichnet, gibt mit d.video(nummer) das <video> dazu.
//
// Preislisten (typ 'liste') haben eine Zeile pro Eintrag: „Name | Preis | Beschreibung“ (Preis und Beschreibung dürfen
// fehlen). Die Namen stehen links, die Preise rechtsbündig, die Zeilen verteilen sich gleichmäßig auf die Höhe.
import { font, wrap, rr, pal, DISP, BODY } from './templates';
import { drawQR } from './bausteine';

export type ElTyp = 'text' | 'liste' | 'form' | 'bild' | 'logo' | 'qr' | 'video';
export type Anim = 'keine' | 'blende' | 'hoch' | 'links' | 'rechts' | 'zoom' | 'pop' | 'schreiben' | 'puls' | 'kenburns';
export type Farbe = string;   // 'primaer' | 'zweit' | 'dunkel' | 'hell' | '#rrggbb'
export interface El {
  id: string; typ: ElTyp;
  x: number; y: number; w: number; h: number;      // Prozent der Folie
  text?: string;                                    // Text oder Link (QR). Platzhalter: {name}, {zeiten}, {datum}, {1.2} = Eintrag 1, Spalte 2
  rolle?: 'titel' | 'text'; gr?: number; gewicht?: number; ausr?: 'left' | 'center' | 'right'; vert?: 'oben' | 'mitte' | 'unten'; gross?: boolean;
  schriftart?: string;                              // feste Schrift (Name aus SCHRIFTEN) statt der Rolle, z. B. aus „Vorlage aus Bild“
  preisschrift?: string; preisfarbe?: Farbe; punkte?: boolean;   // Liste: eigene Schrift/Farbe für Preise, Punkte zwischen Name und Preis
  zeilenabstand?: number;                           // Text: Abstand der Zeilen als Vielfaches der Schriftgröße (Standard 1,12)
  drehung?: number;                                 // Grad im Uhrzeigersinn, gedreht um die Mitte
  name?: string;                                    // was die Ebene zeigt („Steak mit Gemüse“), nur für die Anzeige im Designer
  farbe?: Farbe; fuell?: Farbe; form?: 'rechteck' | 'kreis'; ecken?: number; deck?: number;
  hinterlegt?: Farbe;                               // Text: Farbfläche hinter jeder Zeile (wie ein Textmarker), nur Rollen der Marke
  fokus?: number;                                   // Bild „Füllen“: welcher Teil bleibt, wenn beschnitten wird (0 = links/oben, 50 = Mitte, 100 = rechts/unten)
  bild?: string; passt?: 'cover' | 'contain' | 'fill';   // fill = verzerrt auf die ganze Fläche (Rahmen, Linien)
  anim?: Anim; start?: number; dauer?: number;
  frei?: string;                                    // Beschriftung, wenn der Kunde dieses Element im Panel ausfüllen darf
}
export interface DesignVorlage { id: string; name: string; hinter: Farbe; hinter2?: Farbe; quer: El[]; hoch?: El[] | null; }

export const FARBROLLEN: [string, string][] = [['primaer', 'Hauptfarbe'], ['zweit', 'Zweitfarbe'], ['dunkel', 'Dunkel'], ['hell', 'Hell']];
export const ANIMS: [Anim, string][] = [['keine', 'Keine'], ['blende', 'Einblenden'], ['hoch', 'Von unten'], ['links', 'Von links'], ['rechts', 'Von rechts'], ['zoom', 'Heranzoomen'], ['pop', 'Aufploppen'], ['schreiben', 'Schreibmaschine'], ['puls', 'Pulsieren'], ['kenburns', 'Langsamer Zoom (Foto)']];

export function farbe(f: Farbe | undefined, d: any): string {
  const P = pal(d);
  if (!f) return P.tinte;
  if (f === 'primaer') return P.primaer; if (f === 'zweit') return P.zweit; if (f === 'dunkel') return P.dunkel; if (f === 'hell') return P.hell; if (f === 'tinte') return P.tinte; if (f === 'papier') return P.papier;
  return f;
}
export function platzhalter(text: string, d: any) {
  return (text || '').replace(/\{(name|zeiten|datum|(\d+)\.(\d+))\}/g, (_, k, r, c) => {
    if (k === 'name') return d.name || ''; if (k === 'zeiten') return d.hours || '';
    if (k === 'datum') return new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const row = (d.items || [])[+r - 1]; return row ? row[+c - 1] || '' : '';
  });
}

const bilder = new Map<string, HTMLImageElement>();
export function bildVon(src: string) {
  if (!src) return null;
  if (!bilder.has(src)) { const i = new Image(); i.src = src; bilder.set(src, i); }
  const i = bilder.get(src); return i.complete && i.naturalWidth ? i : null;
}

/** Zeilen einer Preisliste: „Name | Preis | Beschreibung“. Ohne Strich wird ein Preis am Zeilenende erkannt. */
export function listenZeilen(text: string): { name: string; preis: string; info: string }[] {
  return (text || '').split('\n').map(z => z.trim()).filter(Boolean).map(z => {
    const t = z.split('|').map(x => x.trim());
    if (t.length === 1) { const m = /^(.*\S)\s+((?:ab\s+)?(?:[€$£]|CHF|EUR)?\s?\d+(?:[.,]\d{1,2})?(?:\s?(?:€|EUR|CHF|Fr\.?|[.,]-+))?)$/.exec(z); if (m && /[€$£]|CHF|EUR|Fr|[.,]\d{2}$/.test(m[2])) return { name: m[1], preis: m[2], info: '' }; }
    return { name: t[0], preis: t[1] || '', info: t.slice(2).join(' | ') };
  });
}

/** Wartet, bis alle Bilder einer Vorlage geladen sind, damit ein einzelnes Zeichnen vollständig ist. */
export const bilderLaden = (els: El[]) => Promise.all(els.map(e => { const i = e.bild && (bildVon(e.bild), bilder.get(e.bild)); return i ? i.decode().catch(() => {}) : null; }));

/** Einzug von Aufzählungen als Vielfaches der Schriftgröße. */
export const EINZUG = .9;
/** Zeilen eines Textes. Nach einem Aufzählungspunkt („• …“) stehen auch die Folgezeilen eingerückt, bis zur nächsten Leerzeile. */
export function punktZeilen(text: string): { text: string; punkt?: string; ein: boolean }[] {
  let ein = false;
  return text.split('\n').map(z => { const m = /^\s*([•●▪◦‣✓✔])\s*(.*)$/.exec(z); if (m) ein = true; else if (!z.trim()) ein = false; return m ? { text: m[2], punkt: m[1], ein } : { text: z, ein }; });
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const backOut = (p: number) => { const c = 1.7; return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2; };

// Zeichnet die Vorlage. t = Sekunden seit Beginn der Folie, steuert die Animationen.
// werte: was der Kunde in freie Felder eingetragen hat (Schlüssel = Element-id).
export function drawDesign(ctx: CanvasRenderingContext2D, w: number, h: number, d: any, t: number, v: DesignVorlage, werte: Record<string, string> = {}, opt: { platz?: boolean } = {}) {
  const port = h > w, els = (port && v.hoch) || v.quer, u = Math.min(w, h) / 100;
  const b1 = farbe(v.hinter, d);
  if (v.hinter2) { const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, b1); g.addColorStop(1, farbe(v.hinter2, d)); ctx.fillStyle = g; } else ctx.fillStyle = b1;
  ctx.fillRect(0, 0, w, h);
  for (const el of els) {
    const x = el.x / 100 * w, y = el.y / 100 * h, bw = el.w / 100 * w, bh = el.h / 100 * h;
    const a = el.anim || 'keine', st = el.start || 0, du = Math.max(.1, el.dauer || .8), p = a === 'keine' ? 1 : clamp((t - st) / du), e = easeOut(p);
    ctx.save(); ctx.globalAlpha = el.deck == null ? 1 : el.deck;
    const cx = x + bw / 2, cy = y + bh / 2, sc = (k: number) => { ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-cx, -cy); };
    if (a === 'blende') ctx.globalAlpha *= e;
    else if (a === 'hoch') { ctx.globalAlpha *= e; ctx.translate(0, (1 - e) * u * 10); }
    else if (a === 'links') { ctx.globalAlpha *= e; ctx.translate(-(1 - e) * u * 16, 0); }
    else if (a === 'rechts') { ctx.globalAlpha *= e; ctx.translate((1 - e) * u * 16, 0); }
    else if (a === 'zoom') { ctx.globalAlpha *= e; sc(.7 + .3 * e); }
    else if (a === 'pop') { ctx.globalAlpha *= clamp(p * 3); sc(Math.max(.01, backOut(p))); }
    else if (a === 'puls') { ctx.globalAlpha *= clamp((t - st) * 3); sc(1 + .035 * Math.sin(Math.max(0, t - st) * 3.2)); }
    if (p <= 0 && a !== 'kenburns' && a !== 'puls') { ctx.restore(); continue; }
    if (el.drehung) { ctx.translate(cx, cy); ctx.rotate(el.drehung * Math.PI / 180); ctx.translate(-cx, -cy); }
    const val = el.frei && werte[el.id] != null && werte[el.id] !== '' ? werte[el.id] : null;
    if (el.typ === 'form') {
      ctx.fillStyle = farbe(el.fuell || 'primaer', d);
      if (el.form === 'kreis') { ctx.beginPath(); ctx.ellipse(cx, cy, bw / 2, bh / 2, 0, 0, 7); ctx.fill(); }
      else { rr(ctx, x, y, bw, bh, (el.ecken || 0) / 100 * Math.min(bw, bh)); ctx.fill(); }
    } else if (el.typ === 'bild' || el.typ === 'logo') {
      const img = el.typ === 'logo' ? d.logo : bildVon(val || el.bild);
      ctx.save(); rr(ctx, x, y, bw, bh, (el.ecken || 0) / 100 * Math.min(bw, bh)); ctx.clip();
      if (img) {
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        let s = (el.passt || (el.typ === 'logo' ? 'contain' : 'cover')) === 'contain' ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih);
        if (a === 'kenburns') s *= 1 + .08 * clamp((t - st) / 12);
        if (el.passt === 'fill') ctx.drawImage(img, x, y, bw, bh);
        else { const dx = el.typ === 'logo' ? (el.ausr === 'left' ? x : el.ausr === 'right' ? x + bw - iw * s : cx - iw * s / 2) : cx - iw * s / 2;
        const f = el.typ === 'bild' && !val && el.fokus != null && el.passt !== 'contain' ? el.fokus / 100 : .5;   // gilt nur fürs Bild der Vorlage, nicht für das des Kunden
        ctx.drawImage(img, dx + (bw - iw * s) * (f - .5), cy - ih * s / 2 + (bh - ih * s) * (f - .5), iw * s, ih * s); }
      } else if (el.typ === 'logo') {
        font(ctx, 800, Math.min(bh * .5, u * 6), DISP); ctx.fillStyle = farbe(el.farbe || 'tinte', d); ctx.textBaseline = 'middle'; ctx.textAlign = el.ausr || 'center';
        ctx.fillText(d.name || 'Logo', el.ausr === 'left' ? x : el.ausr === 'right' ? x + bw : cx, cy);
      } else if (opt.platz) {
        ctx.fillStyle = 'rgba(127,127,127,.25)'; ctx.fillRect(x, y, bw, bh); ctx.strokeStyle = 'rgba(127,127,127,.5)'; ctx.lineWidth = u * .3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bw, y + bh); ctx.moveTo(x + bw, y); ctx.lineTo(x, y + bh); ctx.stroke();
      }
      ctx.restore();
    } else if (el.typ === 'video') {
      const vid: HTMLVideoElement | null = d.video ? d.video(val || el.id) : null, r = (el.ecken || 0) / 100 * Math.min(bw, bh);
      ctx.save(); rr(ctx, x, y, bw, bh, r); ctx.clip();
      if (vid && vid.readyState >= 2 && vid.videoWidth) {
        const iw = vid.videoWidth, ih = vid.videoHeight, s = (el.passt || 'cover') === 'contain' ? Math.min(bw / iw, bh / ih) : Math.max(bw / iw, bh / ih);
        try { ctx.drawImage(vid, cx - iw * s / 2, cy - ih * s / 2, iw * s, ih * s); } catch (e) {}
      } else if (opt.platz || d.vorschau) {
        // Platzhalter, solange noch kein Film gewählt ist: dunkle Fläche mit Abspiel-Dreieck.
        ctx.fillStyle = 'rgba(20,20,20,.55)'; ctx.fillRect(x, y, bw, bh);
        const k = Math.min(bw, bh) * .16; ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.moveTo(cx - k * .6, cy - k); ctx.lineTo(cx + k, cy); ctx.lineTo(cx - k * .6, cy + k); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    } else if (el.typ === 'qr') {
      const s = Math.min(bw, bh); drawQR(ctx, platzhalter(val || el.text || '', d), cx - s / 2, cy - s / 2, s, farbe(el.farbe || 'dunkel', d), farbe(el.fuell || 'hell', d));
    } else if (el.typ === 'liste') {
      zeichneListe(ctx, el, platzhalter(val ?? el.text ?? '', d), x, y, bw, bh, u, d);
    } else {
      let txt = platzhalter(val ?? el.text ?? '', d); if (el.gross) txt = txt.toUpperCase();
      if (a === 'schreiben') txt = txt.slice(0, Math.round(txt.length * p));
      const fam = familie(el.schriftart, el.rolle), wt = el.gewicht || (el.rolle === 'titel' ? 800 : 500);
      // Hinterlegter Text: jede Zeile bekommt eine Farbfläche, so breit wie die Zeile plus etwas Rand.
      // Die Zeilen liegen dann dichter beieinander, die Flächen schließen ohne Lücke aneinander an.
      const hl = el.hinterlegt ? farbe(el.hinterlegt, d) : null, zh = hl ? 1.3 : el.zeilenabstand || 1.12, rand = (s: number) => hl ? s * .3 : 0;
      let size = (el.gr || 6) * u, lines: { text: string; punkt?: string; ein: boolean }[] = [];
      const absatz = !el.ausr || el.ausr === 'left' ? punktZeilen(txt) : txt.split('\n').map(text => ({ text, ein: false }));
      // Zu langer Text wird kleiner, nie abgeschnitten: das hält auch, wenn der Kunde viel einträgt.
      for (let i = 0; i < 40; i++) { font(ctx, wt, size, fam); const bb = bw - 2 * rand(size); const ez = (l: { ein: boolean }) => l.ein ? size * EINZUG : 0; lines = absatz.flatMap(a => (wrap(ctx, a.text, bb - ez(a)) as string[]).map((text, j) => ({ ...a, text, punkt: j ? undefined : (a as any).punkt }))); const widest = Math.max(0, ...lines.map(l => ctx.measureText(l.text).width + ez(l))); if ((lines.length * size * zh <= bh && widest <= bb) || size < u * 1.5) break; size *= .93; }
      const lh = size * zh, total = lines.length * lh, top = el.vert === 'mitte' ? cy - total / 2 : el.vert === 'unten' ? y + bh - total : y, pad = rand(size);
      const tx = el.ausr === 'center' ? cx : el.ausr === 'right' ? x + bw - pad : x + pad;
      if (hl) {
        ctx.fillStyle = hl;
        lines.forEach((l, i) => {
          if (!l.text.trim()) return;
          const lw = ctx.measureText(l.text).width + (l.ein ? size * EINZUG : 0), lx = el.ausr === 'center' ? tx - lw / 2 : el.ausr === 'right' ? tx - lw : tx;
          const x0 = Math.round(lx - pad), y0 = Math.round(top + i * lh);
          ctx.fillRect(x0, y0, Math.round(lx + lw + pad) - x0, Math.round(top + (i + 1) * lh) - y0);
        });
      }
      ctx.fillStyle = farbe(el.farbe, d); ctx.textBaseline = 'alphabetic'; ctx.textAlign = el.ausr || 'left';
      lines.forEach((l, i) => { const gy = top + i * lh + (hl ? size * 1.01 : size * .9 + (zh - 1.12) * size / 2); if (l.punkt) ctx.fillText(l.punkt, tx, gy); ctx.fillText(l.text, tx + (l.ein ? size * EINZUG : 0), gy); });
    }
    ctx.restore();
  }
}

const familie = (schriftart: string | undefined, rolle: El['rolle']) => { const r = rolle === 'titel' ? DISP : BODY; return schriftart ? `"${schriftart}", ${r}` : r; };
// Preisliste: Namen links, Preise rechtsbündig, Beschreibung klein darunter. Passt etwas nicht, wird alles gemeinsam kleiner.
function zeichneListe(ctx: CanvasRenderingContext2D, el: El, text: string, x: number, y: number, bw: number, bh: number, u: number, d: any) {
  const zeilen = listenZeilen(text); if (!zeilen.length) return;
  const gross = (s: string) => el.gross ? s.toUpperCase() : s, wt = el.gewicht || 500;
  const fName = familie(el.schriftart, el.rolle), fPreis = el.preisschrift ? familie(el.preisschrift, el.rolle) : fName, wPreis = Math.max(600, wt), KLEIN = .6;
  const mitInfo = zeilen.some(z => z.info), rh = bh / zeilen.length, bedarf = mitInfo ? 1.1 + KLEIN * 1.15 : 1.1;
  let size = (el.gr || 4) * u;
  const breit = (s: number) => Math.max(...zeilen.map(z => {
    font(ctx, wPreis, s, fPreis); const p = z.preis ? ctx.measureText(z.preis).width + s * .6 : 0;
    font(ctx, wt, s, fName); const n = ctx.measureText(gross(z.name)).width;
    font(ctx, 400, s * KLEIN, fName); return Math.max(n + p, z.info ? ctx.measureText(z.info).width + p : 0);
  }));
  for (let i = 0; i < 40 && size > u * 1.2 && (size * bedarf > rh || breit(size) > bw); i++) size *= .94;
  ctx.textBaseline = 'alphabetic';
  zeilen.forEach((z, i) => {
    const hoehe = size * (z.info ? bedarf : 1.1), base = y + rh * i + (rh - hoehe) / 2 + size * .88, name = gross(z.name);
    let px = x + bw;
    if (z.preis) { font(ctx, wPreis, size, fPreis); ctx.textAlign = 'right'; ctx.fillStyle = farbe(el.preisfarbe || el.farbe, d); ctx.fillText(z.preis, x + bw, base); px -= ctx.measureText(z.preis).width; }
    font(ctx, wt, size, fName); ctx.textAlign = 'left'; ctx.fillStyle = farbe(el.farbe, d); ctx.fillText(name, x, base);
    if (el.punkte && z.preis) { const r = size * .035; for (let q = x + ctx.measureText(name).width + size * .35; q < px - size * .3; q += size * .24) { ctx.beginPath(); ctx.arc(q, base - r, r, 0, 7); ctx.fill(); } }
    if (z.info) { const a = ctx.globalAlpha; ctx.globalAlpha = a * .8; font(ctx, 400, size * KLEIN, fName); ctx.fillText(z.info, x, base + size * KLEIN * 1.25); ctx.globalAlpha = a; }
  });
}

// Wie lange die Animationen einer Vorlage dauern (für "Abspielen" im Designer).
export const animEnde = (v: DesignVorlage) => Math.max(1, ...[...v.quer, ...(v.hoch || [])].filter(e => e.anim && e.anim !== 'keine' && e.anim !== 'puls' && e.anim !== 'kenburns').map(e => (e.start || 0) + (e.dauer || .8)));
// Welche Filme eine eigene Vorlage braucht: die Nummern der Medien, die der Kunde in Video-Ebenen gewählt hat.
export function videosVon(v: DesignVorlage | null | undefined, werte: Record<string, string> = {}): string[] {
  if (!v) return [];
  return [...new Set([...v.quer, ...(v.hoch || [])].filter(e => e.typ === 'video' && werte[e.id]).map(e => werte[e.id]))];
}
export const freieFelder = (v: DesignVorlage) => { const seen = new Set<string>(); return [...v.quer, ...(v.hoch || [])].filter(e => e.frei && !seen.has(e.id) && seen.add(e.id)); };

// ---------- Startpunkte für den Designer ----------
let n = 0; const id = () => 'e' + (++n).toString(36) + Math.random().toString(36).slice(2, 5);
const T = (o: Partial<El>): El => ({ id: id(), typ: 'text', x: 6, y: 10, w: 50, h: 12, rolle: 'text', gr: 5, farbe: 'hell', ausr: 'left', anim: 'keine', start: 0, dauer: .8, ...o });
function paar(quer: El[], hoch: Partial<El>[]): [El[], El[]] { return [quer, quer.map((e, i) => ({ ...e, ...(hoch[i] || {}) }))]; }
export const STARTER: { key: string; name: string; desc: string; make: () => DesignVorlage }[] = [
  { key: 'angebot', name: 'Angebot groß', desc: 'Große Zeile, Preis im Kreis, Logo oben. Für Aktionen und Tagesangebote.', make: () => {
    const [q, hh] = paar([
      T({ typ: 'form', x: 58, y: 18, w: 36, h: 64, form: 'kreis', fuell: 'primaer', anim: 'pop', start: .5, dauer: .7 }),
      T({ text: 'Nur heute', x: 6, y: 16, w: 48, h: 8, gr: 4.4, gewicht: 700, gross: true, farbe: 'zweit', anim: 'links', start: .1 }),
      T({ text: 'Unser Tagesangebot', frei: 'Angebot', x: 6, y: 27, w: 48, h: 40, rolle: 'titel', gr: 13, farbe: 'hell', anim: 'hoch', start: .25 }),
      T({ text: '9,90 €', frei: 'Preis', x: 60, y: 35, w: 32, h: 30, rolle: 'titel', gr: 14, ausr: 'center', vert: 'mitte', farbe: 'hell', anim: 'zoom', start: .9 }),
      T({ text: '{name}', x: 6, y: 84, w: 50, h: 7, gr: 3.4, gewicht: 600, farbe: 'hell', deck: .75 }),
      T({ typ: 'logo', x: 74, y: 4, w: 22, h: 11, ausr: 'right', anim: 'blende', start: 1.2 }),
    ], [{ x: 20, y: 52, w: 60, h: 34 }, { x: 8, y: 10, w: 84, h: 6 }, { x: 8, y: 17, w: 84, h: 28, gr: 14 }, { x: 22, y: 60, w: 56, h: 18 }, { x: 8, y: 91, w: 70, h: 4 }, { x: 64, y: 3, w: 30, h: 6 }]);
    return { id: id(), name: 'Angebot groß', hinter: 'dunkel', quer: q, hoch: hh };
  } },
  { key: 'foto', name: 'Foto mit Botschaft', desc: 'Bild über die ganze Fläche, darüber eine klare Botschaft. Bild tauscht der Kunde selbst.', make: () => {
    const [q, hh] = paar([
      T({ typ: 'bild', frei: 'Foto', x: 0, y: 0, w: 100, h: 100, anim: 'kenburns' }),
      T({ typ: 'form', x: 0, y: 58, w: 100, h: 42, fuell: 'dunkel', deck: .78, anim: 'hoch', start: .1, dauer: .6 }),
      T({ text: 'Neu bei uns', frei: 'Überschrift', x: 6, y: 64, w: 70, h: 16, rolle: 'titel', gr: 10, farbe: 'hell', anim: 'hoch', start: .4 }),
      T({ text: 'Kommen Sie vorbei und probieren Sie es aus.', frei: 'Text', x: 6, y: 81, w: 66, h: 12, gr: 4.2, farbe: 'hell', anim: 'blende', start: .8 }),
      T({ typ: 'form', x: 0, y: 58, w: 100, h: 1.2, fuell: 'primaer', anim: 'links', start: .3 }),
      T({ typ: 'logo', x: 74, y: 78, w: 20, h: 14, ausr: 'right', anim: 'blende', start: 1 }),
    ], [{}, { y: 60, h: 40 }, { x: 7, y: 64, w: 86, h: 14, gr: 11 }, { x: 7, y: 79, w: 86, h: 10 }, { y: 60 }, { x: 60, y: 90, w: 34, h: 7 }]);
    return { id: id(), name: 'Foto mit Botschaft', hinter: 'dunkel', quer: q, hoch: hh };
  } },
  { key: 'event', name: 'Termin und QR', desc: 'Datum, Titel, kurzer Text und ein QR-Code zur Anmeldung. Für Events, Kurse, Verkostungen.', make: () => {
    const [q, hh] = paar([
      T({ typ: 'form', x: 6, y: 14, w: 24, h: 44, fuell: 'hell', ecken: 12, anim: 'pop', start: .1 }),
      T({ text: '24.', frei: 'Tag', x: 6, y: 17, w: 24, h: 24, rolle: 'titel', gr: 15, ausr: 'center', vert: 'mitte', farbe: 'primaer', anim: 'blende', start: .4 }),
      T({ text: 'NOV', frei: 'Monat', x: 6, y: 42, w: 24, h: 12, gr: 6, gewicht: 800, ausr: 'center', farbe: 'dunkel', anim: 'blende', start: .5 }),
      T({ text: 'Weinabend mit Live-Musik', frei: 'Titel', x: 35, y: 14, w: 38, h: 30, rolle: 'titel', gr: 9, farbe: 'hell', anim: 'hoch', start: .3 }),
      T({ text: 'Ab 19 Uhr. Plätze sind begrenzt, jetzt anmelden.', frei: 'Text', x: 35, y: 47, w: 38, h: 14, gr: 4.2, farbe: 'hell', deck: .9, anim: 'blende', start: .7 }),
      T({ typ: 'qr', text: 'https://showcube.de', frei: 'Link zur Anmeldung', x: 76, y: 22, w: 18, h: 32, farbe: 'dunkel', fuell: 'hell', anim: 'zoom', start: 1 }),
      T({ text: '{name}', x: 6, y: 84, w: 60, h: 7, gr: 3.6, gewicht: 700, farbe: 'hell' }),
    ], [{ x: 8, y: 6, w: 34, h: 20 }, { x: 8, y: 7, w: 34, h: 12 }, { x: 8, y: 19, w: 34, h: 6 }, { x: 8, y: 30, w: 84, h: 20, gr: 10 }, { x: 8, y: 51, w: 84, h: 10 }, { x: 30, y: 63, w: 40, h: 22 }, { x: 8, y: 92, w: 84, h: 4 }]);
    return { id: id(), name: 'Termin und QR', hinter: 'primaer', hinter2: 'dunkel', quer: q, hoch: hh };
  } },
  { key: 'willkommen', name: 'Willkommen', desc: 'Logo in der Mitte, Begrüßung und Öffnungszeiten. Ruhig, für Empfang und Wartebereich.', make: () => {
    const [q, hh] = paar([
      T({ typ: 'logo', x: 30, y: 14, w: 40, h: 28, ausr: 'center', anim: 'zoom', start: .1, dauer: 1.1 }),
      T({ text: 'Schön, dass Sie da sind', frei: 'Begrüßung', x: 10, y: 50, w: 80, h: 16, rolle: 'titel', gr: 9, ausr: 'center', farbe: 'dunkel', anim: 'hoch', start: .6 }),
      T({ typ: 'form', x: 44, y: 70, w: 12, h: 1, fuell: 'primaer', anim: 'blende', start: 1 }),
      T({ text: '{zeiten}', frei: 'Kleiner Text', x: 10, y: 75, w: 80, h: 9, gr: 4, ausr: 'center', farbe: 'dunkel', deck: .8, anim: 'blende', start: 1.1 }),
    ], [{ x: 15, y: 18, w: 70, h: 20 }, { x: 8, y: 46, w: 84, h: 16, gr: 10 }, { x: 40, y: 66, w: 20, h: .6 }, { x: 8, y: 70, w: 84, h: 8 }]);
    return { id: id(), name: 'Willkommen', hinter: 'hell', quer: q, hoch: hh };
  } },
];
export const leereVorlage = (): DesignVorlage => ({ id: id(), name: 'Neue Vorlage', hinter: 'dunkel', quer: [T({ text: 'Ihre Überschrift', frei: 'Überschrift', x: 8, y: 36, w: 84, h: 22, rolle: 'titel', gr: 12, ausr: 'center', vert: 'mitte', anim: 'hoch' })], hoch: null });
export const neueId = id;
