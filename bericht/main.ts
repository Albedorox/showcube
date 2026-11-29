// Bericht für einen Werbepartner: öffentlich lesbar, ohne Anmeldung.
// Alle Zahlen stecken im Link selbst (nach dem #), das Panel erzeugt ihn unter „Partner“ → „Bericht-Link“.
// Den Link kann jeder bauen. Darum trägt er ein Siegel vom ShowCube-Server: #<daten>.<siegel>.
// Die Seite fragt den Server (bericht_pruefen), ob das Siegel zu genau diesen Daten passt. Nur dann steht oben
// „Von ShowCube bestätigt“, und nur dann heißt es „Gezählt von den ShowCube-Boxen“. Der Server sieht dabei nur den Link.
import '../shared/fonts.css';
import cfg from '../shared/backend.json';
import { berichtLesen, type Bericht } from '../shared/werbung';

const app = document.getElementById('app')!;
const STARTSEITE = '../'; // release/bericht.html und /bericht/ liegen beide eine Ebene unter der Startseite
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const zahl = (n: number) => Math.round(n).toLocaleString('de-DE');
const datum = (s: string) => { const [y, m, d] = s.split('-'); return esc(+d + '.' + +m + '.' + y); };
const kurz = (s: string) => { const [, m, d] = s.split('-'); return esc(+d + '.' + +m + '.'); };
function dauer(sek: number) { const h = Math.floor(sek / 3600), m = Math.round(sek % 3600 / 60); return h ? h + ' h ' + m + ' min' : m + ' min'; }

function leer() {
  app.innerHTML = `<div class="brand"><span class="cube" aria-hidden="true"></span><span>ShowCube</span><span>Werbebericht</span></div>
  <div class="card"><h1 style="font-size:26px">Dieser Bericht-Link ist unvollständig.</h1><p class="sub">Bitte den Link noch einmal ganz kopieren oder beim Laden einen neuen anfragen.</p></div>`;
}

function chart(tage: [string, number][]) {
  const W = 800, H = 220, L = 44, B = 26, T = 8, max = Math.max(1, ...tage.map(t => t[1]));
  const step = Math.pow(10, Math.floor(Math.log10(max))), nice = Math.ceil(max / step) * step, ticks = [0, nice / 2, nice];
  const bw = (W - L) / Math.max(1, tage.length), gap = Math.min(6, bw * .25), y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const every = Math.ceil(tage.length / 10);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Einblendungen pro Tag">
    <g class="grid">${ticks.map(v => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g>
    <g class="axis">${ticks.map(v => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${zahl(v)}</text>`).join('')}
      ${tage.map((t, i) => i % every ? '' : `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${kurz(t[0])}</text>`).join('')}</g>
    ${tage.map((t, i) => { const x = L + i * bw + gap / 2, w = Math.max(2, bw - gap), yy = y(t[1]), hh = Math.max(0, H - B - yy), r = Math.min(4, w / 2, hh);
      // Oben abgerundet, unten gerade auf der Grundlinie.
      const d = hh ? `M${x},${H - B}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + w - r}Q${x + w},${yy} ${x + w},${yy + r}V${H - B}Z` : '';
      return `<g data-i="${i}"><rect class="hit" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}"/><path class="bar" d="${d}" fill="var(--accent)"/></g>`; }).join('')}
  </svg><div class="tip" hidden></div>`;
}

// ---------- Siegel prüfen ----------
type Siegel = 'pruefe' | 'ok' | 'falsch' | 'ohne' | 'offline';
const env = (import.meta as any).env || {};
const SERVER = { url: (env.VITE_SUPABASE_URL || cfg.url || '').replace(/\/$/, ''), key: env.VITE_SUPABASE_KEY || cfg.key || '' };
async function siegelPruefen(link: string): Promise<Siegel> {
  if (!link.includes('.')) return 'ohne';
  if (!SERVER.url || !SERVER.key) return 'offline';
  try {
    // Publishable Keys gehören nur in den Header apikey, ältere JWT-Schlüssel zusätzlich als Bearer.
    const kopf: Record<string, string> = { apikey: SERVER.key, 'content-type': 'application/json' };
    if (SERVER.key.startsWith('eyJ')) kopf.authorization = 'Bearer ' + SERVER.key;
    const r = await fetch(SERVER.url + '/rest/v1/rpc/bericht_pruefen', { method: 'POST', headers: kopf, body: JSON.stringify({ p_link: link }) });
    if (!r.ok) return 'offline';
    return (await r.json()) === true ? 'ok' : 'falsch';
  } catch (e) { return 'offline'; }
}
const HAKEN = '<svg class="zeichen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>';
const ACHTUNG = '<svg class="zeichen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/></svg>';
function siegelText(s: Siegel, b: Bericht, stand: Date) {
  const tag = stand.toLocaleDateString('de-DE');
  if (s === 'ok') return `<div class="siegel ok" role="status">${HAKEN}<span><b>Von ShowCube bestätigt.</b> Erstellt am ${tag} mit dem ShowCube-Konto von ${esc(b.betrieb)}. Seitdem hat niemand etwas daran verändert.</span></div>`;
  if (s === 'falsch') return `<div class="siegel warn" role="alert">${ACHTUNG}<span><b>Nicht bestätigt.</b> Dieser Link wurde nach dem Erstellen verändert oder stammt nicht von ShowCube. Die Zahlen können falsch sein. Frag bei ${esc(b.betrieb)} nach einem neuen Link.</span></div>`;
  if (s === 'ohne') return `<div class="siegel warn" role="note">${ACHTUNG}<span><b>Ohne ShowCube-Siegel.</b> ShowCube hat diese Zahlen nicht bestätigt.</span></div>`;
  if (s === 'offline') return `<div class="siegel" role="status">${ACHTUNG}<span><b>Echtheit gerade nicht prüfbar.</b> Der ShowCube-Server ist nicht erreichbar. Lade die Seite später noch einmal.</span></div>`;
  return '<div class="siegel" role="status"><span>Echtheit wird geprüft …</span></div>';
}

function zeigen(b: Bericht, siegel: Siegel) {
  const summe = b.tage.reduce((a, t) => a + t[1], 0), tageMit = b.tage.filter(t => t[1] > 0).length;
  const lauf = b.von && b.bis ? datum(b.von) + ' bis ' + datum(b.bis) : b.von ? 'seit ' + datum(b.von) : b.bis ? 'bis ' + datum(b.bis) : 'ohne Ende';
  const stand = new Date(b.stand);
  document.title = 'Werbebericht ' + b.partner + ' · ShowCube';
  app.innerHTML = `
  <div class="brand"><span class="cube" aria-hidden="true"></span><span>ShowCube</span><span>Werbebericht</span></div>
  <div><h1>${esc(b.partner)}</h1><p class="sub">Deine Anzeige auf den Bildschirmen von ${esc(b.betrieb)}.</p></div>
  ${siegelText(siegel, b, stand)}
  ${b.echt ? '' : '<div class="demo" role="note">Beispielwerte: Diese Zahlen sind aus dem Zeitplan hochgerechnet, nicht von einer Box gezählt.</div>'}
  <section class="card top">
    ${b.bild ? `<img src="${esc(b.bild)}" alt="So sieht deine Anzeige auf dem Bildschirm aus">` : ''}
    <dl class="facts">
      <dt>Laufzeit</dt><dd>${lauf}</dd>
      <dt>Wie oft</dt><dd>jede ${esc(b.takt)}. Folie, je ${esc(b.sek)} Sekunden</dd>
      <dt>Bildschirme</dt><dd>${b.bildschirme.length}</dd>
      <dt>Stand</dt><dd>${stand.toLocaleDateString('de-DE')}, ${stand.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</dd>
    </dl>
  </section>
  <section class="stats">
    <div class="card"><span>Einblendungen</span><b>${zahl(summe)}</b></div>
    <div class="card"><span>Sendezeit</span><b>${dauer(summe * b.sek)}</b></div>
    <div class="card"><span>Pro Tag im Schnitt</span><b>${zahl(tageMit ? summe / tageMit : 0)}</b></div>
    <div class="card"><span>Tage gelaufen</span><b>${tageMit}</b></div>
  </section>
  <section class="card">
    <h2>Einblendungen pro Tag</h2>
    ${b.tage.length ? `<div class="chart" id="chart">${chart(b.tage)}</div>` : '<p class="note">Noch keine Einblendungen. Die Anzeige startet ' + (b.von ? 'am ' + datum(b.von) : 'bald') + '.</p>'}
    <details><summary>Als Tabelle</summary>
      <table><thead><tr><th>Tag</th><th class="n">Einblendungen</th></tr></thead><tbody>${b.tage.map(t => `<tr><td>${datum(t[0])}</td><td class="n">${zahl(t[1])}</td></tr>`).join('')}</tbody></table>
    </details>
  </section>
  <section class="card">
    <h2>Nach Bildschirm</h2>
    <table><thead><tr><th>Bildschirm</th><th>Standort</th><th class="n">Einblendungen</th></tr></thead>
    <tbody>${b.bildschirme.map(s => `<tr><td>${esc(s[0])}</td><td>${esc(s[1])}</td><td class="n">${zahl(s[2])}</td></tr>`).join('')}</tbody></table>
  </section>
  <div class="row"><button class="btn" id="csv">Als CSV speichern</button><span class="note">Für Excel oder Numbers.</span></div>
  <p class="note">${b.echt && siegel === 'ok' ? 'Gezählt von den ShowCube-Boxen: jede Einblendung, die tatsächlich auf dem Bildschirm lief.' : ''} Der Bericht zeigt den Stand von ${stand.toLocaleDateString('de-DE')}. Für neuere Zahlen schickt dir ${esc(b.betrieb)} einen neuen Link. Abgerechnet wird direkt mit ${esc(b.betrieb)}, nicht über ShowCube.</p>
  <footer>Gezeigt mit ShowCube. Auch einen Bildschirm, der für dein Geschäft wirbt? <a href="${STARTSEITE}">ShowCube ansehen</a></footer>`;

  const c = document.getElementById('chart');
  if (c) {
    const tip = c.querySelector('.tip') as HTMLElement;
    c.addEventListener('pointermove', (e: PointerEvent) => {
      const g = (e.target as Element).closest('g[data-i]') as SVGGElement | null;
      c.querySelectorAll('g.on').forEach(x => x.classList.remove('on'));
      if (!g) { tip.hidden = true; return; }
      g.classList.add('on'); const t = b.tage[+g.dataset.i!], r = c.getBoundingClientRect(), br = g.querySelector('.hit')!.getBoundingClientRect();
      tip.textContent = datum(t[0]) + ': ' + zahl(t[1]) + ' Einblendungen'; tip.hidden = false;
      tip.style.left = Math.min(r.width - 70, Math.max(70, br.left - r.left + br.width / 2)) + 'px'; tip.style.top = (e.clientY - r.top) + 'px';
    });
    c.addEventListener('pointerleave', () => { tip.hidden = true; c.querySelectorAll('g.on').forEach(x => x.classList.remove('on')); });
  }
  document.getElementById('csv')!.onclick = () => {
    const rows = [['Partner', 'Betrieb', 'Tag', 'Einblendungen'], ...b.tage.map(t => [b.partner, b.betrieb, datum(t[0]), String(t[1])])];
    const csv = rows.map(r => r.map(x => '"' + String(x).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'werbebericht-' + b.partner.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-') + '.csv';
    document.body.append(a); a.click(); a.remove();
  };
}

// Ältere Links ohne Siegel: nur Daten. Neue: Daten, ein Punkt, das Siegel.
let ladeNr = 0;
async function laden() {
  const link = location.hash.slice(1), nr = ++ladeNr;
  const b = berichtLesen(link.split('.')[0]);
  if (!b) { leer(); return; }
  const mitSiegel = link.includes('.');
  zeigen(b, mitSiegel ? 'pruefe' : 'ohne');
  if (!mitSiegel) return;
  const s = await siegelPruefen(link);
  if (nr === ladeNr) zeigen(b, s);
}
laden();
addEventListener('hashchange', laden);
