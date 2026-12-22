// ShowCube in 3D auf der Startseite (index.html, Abschnitt „Die Box“).
//
// Der Abschnitt ist mehrere Bildschirme hoch, die Bühne darin bleibt beim Scrollen stehen. Wie weit man gescrollt hat,
// bestimmt, was der Würfel tut: hereindrehen, aufgehen und den Chip im Inneren zeigen, sich umdrehen und zwei Kabel
// bekommen, dann neben dem Fernseher stehen, der angeht. Rückwärts scrollen spult zurück.
// Auf dem Fernseher laufen echte Player-Folien, wie im Hero.
//
// Diese Datei wird erst geladen, wenn man in die Nähe kommt (Skript in index.html). Gezeichnet wird nur, solange die
// Bühne zu sehen ist und sich etwas ändert. Ohne WebGL, ohne JavaScript oder mit „Bewegung reduzieren“ bleibt es bei
// der einfachen Fassung mit vier Bildern und Texten (dieselben Schritte, Bilder aus scripts/cube-bilder.mjs).
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, DirectionalLight, DoubleSide,
  ExtrudeGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  PointLight, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer, type Material,
} from 'three';
import { TEMPLATES } from '../shared/templates';
import { drawLeiste, leisteH } from '../shared/bausteine';
import { beispielDaten, LEISTE, WETTER } from './beispiel';
import { MASSE } from './cube-masse';
import { cubeModell, rundesRechteck, stecker } from './cube-modell';

const KOPF = 64;   // Höhe der mitlaufenden Kopfzeile in px, darunter darf nichts verschwinden
const BODEN = -MASSE.S / 2;
const { clamp, lerp, degToRad } = MathUtils;
const weich = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** Wert zwischen Stützpunkten [Stelle, Wert], mit ruhigem Anfahren und Anhalten. */
type Spur = [number, number][];
function auf(spur: Spur, u: number) {
  if (u <= spur[0][0]) return spur[0][1];
  for (let i = 1; i < spur.length; i++) if (u <= spur[i][0]) return lerp(spur[i - 1][1], spur[i][1], weich(spur[i - 1][0], spur[i][0], u));
  return spur[spur.length - 1][1];
}

// ---------- Drehbuch ----------
// u läuft mit dem Scrollen: von -1 bis 0 kommt der Abschnitt ins Bild, danach gehört jedem der vier Schritte eine Einheit.
const DREHUNG: Spur = [[-1, -190], [0, -34], [.7, -26], [1.3, -37], [1.7, -41], [2.25, -204], [2.95, -212], [3.4, -382], [4, -386]];
const HOEHE: Spur = [[-1, 26], [0, 13], [1, 15], [1.5, 17], [2.3, 13], [2.9, 11], [3.35, 3], [4, 3]];           // Kamera über dem Würfel, in Grad
const BREITE: Spur = [[0, 175], [.9, 175], [1.35, 256], [1.7, 256], [2.2, 205], [2.9, 205], [3.35, 830], [4, 800]];    // So viel muss ins Bild passen, in mm
const HOCH: Spur = [[0, 165], [.9, 165], [1.35, 185], [1.7, 185], [2.2, 175], [2.9, 175], [3.35, 650], [4, 600]];
const BLICK_X: Spur = [[1, 0], [1.35, -17], [1.7, -17], [2.1, 0], [2.95, 0], [3.35, -190]];
const BLICK_Y: Spur = [[0, -4], [2, -4], [2.3, -12], [2.95, -12], [3.35, 185]];
const AUFGEHEN: Spur = [[.92, 0], [1.38, 1], [1.68, 1], [2.05, 0]];
const STROM: [number, number] = [2.2, 2.46], HDMI: [number, number] = [2.45, 2.7];
const FERNSEHER = { x: -190, y: 280, z: -70, b: 730, h: 418, t: 22 };

const buehne = document.querySelector('.cube3d') as HTMLElement | null;
if (buehne) {
  try { starten(buehne); } catch (e) { zurueck(buehne); }
}
/** 3D geht nicht: zurück zur einfachen Fassung mit Bildern. */
function zurueck(el: HTMLElement) { el.classList.remove('an'); el.dataset.bereit = 'bilder'; }

function starten(el: HTMLElement) {
  const cv = el.querySelector('canvas.raum') as HTMLCanvasElement;
  const texte = [...el.querySelectorAll<HTMLElement>('.schritte > li')];
  const r = new WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.outputColorSpace = SRGBColorSpace; r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = .95;
  r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap;
  cv.addEventListener('webglcontextlost', () => { tot = true; zurueck(el); });

  const szene = new Scene(), kamera = new PerspectiveCamera(26, 1, 20, 9000);
  szene.environment = studio(r); szene.environmentIntensity = .62;
  const sonne = new DirectionalLight('#fff3e2', 2.1); sonne.position.set(-260, 420, 420); sonne.castShadow = true;
  sonne.shadow.mapSize.set(1024, 1024); sonne.shadow.bias = -.0006; sonne.shadow.normalBias = .6; sonne.shadow.radius = 5;
  Object.assign(sonne.shadow.camera, { left: -210, right: 210, top: 210, bottom: -210, near: 100, far: 1200 });
  const kante = new DirectionalLight('#5fe3c8', 1.5); kante.position.set(380, 160, -320);
  szene.add(sonne, kante);

  const cube = cubeModell(); szene.add(cube.gruppe);
  const innen = new PointLight('#7dffe2', 0, 150, 1.4); innen.position.set(4, 14, 8); cube.gruppe.add(innen);
  const leuchten = schein('rgba(150,255,228,.55)', 92); leuchten.position.set(0, 0, 26); cube.vorn.add(leuchten);

  const masse = masslinien(); cube.gruppe.add(masse.gruppe);
  const kabel = [
    neuesKabel(MASSE.usbC, 11, 6.4, STROM, '#39423f', new Vector3(-72, -90, -150), new Vector3(-150, -330, -230), [new Vector3(120, BODEN + 3, -72), new Vector3(330, BODEN + 3, -66)]),
    neuesKabel(MASSE.hdmi[0], 10.5, 7, HDMI, '#1e2624', new Vector3(24, -85, -150), new Vector3(60, -330, -240), [new Vector3(-62, BODEN + 26, -66), new Vector3(-84, 90, FERNSEHER.z - 4)]),
  ];
  const tv = fernseher(); szene.add(tv.gruppe);

  // ---------- Zustand für eine Stelle u herstellen ----------
  // Offener Würfel: Die Leiterbahnen glimmen, Lichtpunkte laufen vom Chip nach außen.
  const funken = Array.from({ length: 14 }, () => { const m = schein('rgba(170,255,235,1)', 7); cube.platine.add(m); return m; });
  function chip(offen: number, zeit: number) {
    cube.spuren.opacity = .25 + offen * (.6 + .15 * Math.sin(zeit * 2));
    funken.forEach((m, i) => {
      m.visible = offen > .3; if (!m.visible) return;
      const t = zeit * .55 + i * .37, weg = cube.wege[(i * 5 + Math.floor(t) * 11) % cube.wege.length], s = t % 1;
      const laengen = weg.slice(1).map((q, k) => q.distanceTo(weg[k])); let rest = s * laengen.reduce((a, b) => a + b), k = 0;
      while (k < laengen.length - 1 && rest > laengen[k]) rest -= laengen[k++];
      m.position.lerpVectors(weg[k], weg[k + 1], laengen[k] ? rest / laengen[k] : 0); m.material.opacity = offen * Math.sin(s * Math.PI);
    });
  }
  const p = new Vector3(), hilf = new Vector3();
  let gezogen = 0;
  function stelle(u: number, zeit: number) {
    const auf1 = auf(AUFGEHEN, u), ende = weich(2.98, 3.38, u);
    cube.gruppe.rotation.y = degToRad(auf(DREHUNG, u) + gezogen * (1 - ende));
    cube.gruppe.position.y = u < 0 ? u * -14 : 0;
    // Erst nach vorn und hinten auseinander, dann zur Seite, damit nichts durch die Wände fährt.
    const tief = weich(0, .65, auf1), seit = weich(.5, 1, auf1);
    cube.vorn.position.set(seit * -20, 0, tief * 95); cube.platine.position.set(seit * 54, 0, tief * 35); cube.hinten.position.set(seit * 30, 0, tief * -40);
    chip(auf1, zeit);
    masse.zeige(weich(.08, .3, u) * (1 - weich(.72, .92, u)));

    const an = weich(STROM[1], STROM[1] + .14, u), hell = an * (.92 + .08 * Math.sin(zeit * 2.4));
    cube.licht.emissiveIntensity = hell * 1.5; innen.intensity = an * 900 * (1 - ende * .85);
    leuchten.material.opacity = hell * .9;

    cube.gruppe.updateMatrixWorld();
    for (const k of kabel) k.stelle(u, ende, zeit);
    tv.stelle(u, zeit);

    // Kamera: weit genug weg, dass Breite und Höhe in den freien Teil der Bühne passen.
    const w = cv.clientWidth, h = cv.clientHeight, f = feld(), tan = Math.tan(degToRad(kamera.fov / 2)) * 2;
    const d = Math.max(auf(HOCH, u) / (tan * f.h), auf(BREITE, u) / (tan * (w / h) * f.b));
    const neig = degToRad(auf(HOEHE, u));
    p.set(auf(BLICK_X, u), auf(BLICK_Y, u), 0);
    kamera.position.copy(p).add(hilf.set(0, Math.sin(neig) * d, Math.cos(neig) * d)); kamera.lookAt(p);
    kamera.setViewOffset(w, h, (.5 - f.x) * w, (.5 - f.y) * h, w, h);
  }
  /** Freier Teil der Bühne neben (Rechner) oder über (Handy hochkant) dem Text: Mitte und Größe als Anteil. */
  const hochkant = matchMedia('(max-width: 980px) and (orientation: portrait)');
  const feld = () => hochkant.matches ? { x: .5, y: .45, b: .94, h: .44 } : { x: .69, y: .5 + KOPF / 2 / cv.clientHeight, b: .56, h: .85 * (1 - KOPF / cv.clientHeight) };

  // ---------- Scrollen, Ziehen, Zeichnen ----------
  let ziel = -1, u = NaN, vorher = 0, raf = 0, sichtbar = false, neu = true, tot = false, zieht = -1, xAlt = 0, schritt = -1;
  const lage = () => {
    const b = el.getBoundingClientRect(), weg = b.height - innerHeight;
    ziel = b.top > 0 ? -Math.min(1, b.top / innerHeight) : clamp(-b.top / Math.max(1, weg), 0, 1) * 4;
  };
  function groesse() {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setSize(w, h, false); kamera.aspect = w / h; neu = true; weiter();
  }
  function beschriften() {
    const s = clamp(Math.floor(u + .08), 0, 3); if (s === schritt) return;
    schritt = s; el.dataset.schritt = String(s + 1); texte.forEach((t, i) => t.classList.toggle('jetzt', i === s));
  }
  function bild(jetzt: number) {
    raf = 0; if (!sichtbar || tot) return;
    const dt = Math.min(.1, (jetzt - vorher) / 1000 || 0); vorher = jetzt;
    if (Number.isNaN(u)) u = ziel;
    u += (ziel - u) * (1 - Math.exp(-dt * 8)); if (Math.abs(ziel - u) < .0008) u = ziel;
    if (zieht < 0) { gezogen *= Math.exp(-dt * 1.6); if (Math.abs(gezogen) < .05) gezogen = 0; }
    const bewegt = u !== ziel || gezogen !== 0 || zieht >= 0 || u > STROM[1] || auf(AUFGEHEN, u) > 0;   // dann pulsiert Licht im Chip oder in den Kabeln
    stelle(u, jetzt / 1000); beschriften(); r.render(szene, kamera); neu = false;
    if (el.dataset.bereit !== '3d') el.dataset.bereit = '3d';
    if (bewegt || neu) raf = requestAnimationFrame(bild);
  }
  function weiter() { if (!raf && sichtbar && !tot) { vorher = performance.now(); raf = requestAnimationFrame(bild); } }
  addEventListener('scroll', () => { lage(); weiter(); }, { passive: true });
  new ResizeObserver(() => { groesse(); lage(); }).observe(cv);
  new IntersectionObserver(es => { sichtbar = es[es.length - 1].isIntersecting; if (sichtbar) { lage(); weiter(); } }).observe(cv);

  // Mit Maus oder Finger drehen. Senkrecht wischen scrollt weiter (touch-action im CSS), danach dreht er sich von selbst zurück.
  cv.addEventListener('pointerdown', e => { if (e.button) return; zieht = e.pointerId; xAlt = e.clientX; cv.setPointerCapture(e.pointerId); el.classList.add('zieht'); weiter(); });
  cv.addEventListener('pointermove', e => { if (e.pointerId !== zieht) return; gezogen = ((gezogen + (e.clientX - xAlt) * .45 + 540) % 360) - 180; xAlt = e.clientX; });
  const los = (e: PointerEvent) => { if (e.pointerId === zieht) { zieht = -1; el.classList.remove('zieht'); weiter(); } };
  cv.addEventListener('pointerup', los); cv.addEventListener('pointercancel', los);

  lage(); groesse();

  // ---------- Kabel ----------
  /** Kabel mit Stecker. Der Stecker fährt von hinten in die Kabelbucht und dann nach oben in die Buchse. */
  function neuesKabel(x: number, b: number, t: number, [von, bis]: [number, number], farbe: string, nah: Vector3, fern: Vector3, amEnde: Vector3[]) {
    const kopf = stecker(b, t); cube.gruppe.add(kopf);
    const buchse = MASSE.platine.z - MASSE.platine.h / 2 + BODEN, tiefe = -MASSE.platine.y + MASSE.platine.dicke / 2 + 1.6;
    const strang = new Mesh(new TubeGeometry(undefined, 1, 2, 3), new MeshStandardMaterial({ color: farbe, roughness: .6 })); strang.castShadow = true; strang.frustumCulled = false; szene.add(strang);
    const blitz = schein('rgba(140,255,226,1)', 1); blitz.position.set(x, buchse - 2, tiefe - 8); cube.gruppe.add(blitz);
    const punkte = Array.from({ length: 4 }, () => { const m = schein('rgba(150,255,230,1)', 17); szene.add(m); return m; });
    const teil = (a: Vector3, z: Vector3, k: number) => cube.gruppe.localToWorld(a.clone()).lerp(z, k);
    return {
      stelle(u: number, ende: number, zeit: number) {
        const da = u > von - .12; kopf.visible = strang.visible = da; blitz.visible = false; punkte.forEach(m => { m.visible = false; });
        if (!da) return;
        const k = clamp((u - von) / (bis - von), 0, 1), rein = weich(0, .7, k), hoch = weich(.7, 1, k);
        const dy = -8 * (1 - hoch), dz = -170 * (1 - rein);
        kopf.position.set(x, buchse + dy, tiefe + dz);
        // Verlauf: aus dem Stecker nach unten, in der Kabelbucht nach hinten, dann in den Raum.
        const fuss = buchse - 19 + dy, seite = Math.sign(amEnde[0].x);
        const c = new CatmullRomCurve3([
          cube.gruppe.localToWorld(new Vector3(x, fuss, tiefe + dz)), cube.gruppe.localToWorld(new Vector3(x, fuss - 3.6, tiefe + dz - 3)),
          cube.gruppe.localToWorld(new Vector3(x, BODEN + 5.4, tiefe + dz - 13)), cube.gruppe.localToWorld(new Vector3(x + seite * 2, BODEN + 5, tiefe + dz - 26)),
          teil(nah.clone().setZ(nah.z + dz), amEnde[0], ende), teil(fern.clone().setZ(fern.z + dz), amEnde[1], ende),
        ], false, 'centripetal');
        strang.geometry.dispose(); strang.geometry = new TubeGeometry(c, 90, 2, 10);
        // Beim Einrasten blitzt die Buchse kurz auf, danach laufen Lichtpunkte durchs Kabel.
        const f = (u - bis) / .16; if (f > 0 && f < 1) { blitz.visible = true; blitz.scale.setScalar(26 + 62 * f); blitz.material.opacity = (1 - f) ** 1.5; }
        const fluss = weich(bis + .05, bis + .2, u);
        if (fluss > 0) punkte.forEach((m, i) => {
          let s = (zeit * .22 + i / punkte.length) % 1; if (amEnde[0].x > 0) s = 1 - s;           // Strom kommt herein, Bild geht hinaus
          m.visible = true; c.getPoint(s, m.position); m.scale.setScalar(lerp(13, 30, ende)); m.material.opacity = fluss * Math.sin(s * Math.PI) * .9;
        });
      },
    };
  }

  // ---------- Fernseher und Regal ----------
  function fernseher() {
    const g = new Group(), { x, y, z, b, h, t } = FERNSEHER;
    const bild = document.createElement('canvas'); bild.width = 1024; bild.height = 576;
    const c = bild.getContext('2d'), textur = new CanvasTexture(bild); textur.colorSpace = SRGBColorSpace; textur.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
    const d = beispielDaten(), folien = (TEMPLATES.gastro.slides as any)(0, d).slice(0, 2);
    const stoffe: Material[] = [], stoff = <M extends Material>(m: M) => { m.transparent = true; stoffe.push(m); return m; };
    const rahmen = new Mesh(new ExtrudeGeometry(rundesRechteck(b, h, 7), { depth: t, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 }).translate(x, y, z), stoff(new MeshStandardMaterial({ color: '#101413', roughness: .4 })));
    const glas = new Mesh(new PlaneGeometry(b - 12, h - 12), stoff(new MeshBasicMaterial({ map: textur, toneMapped: false }))); glas.position.set(x, y, z + t + 1.6);
    const brett = new Mesh(new BoxGeometry(800, 24, 190), stoff(new MeshStandardMaterial({ map: holz(), roughness: .7 }))); brett.position.set(-160, BODEN - 12, -8); brett.receiveShadow = true;
    const hof = schein('rgba(43,181,150,.75)', 1); hof.scale.set(1900, 1300, 1); hof.position.set(x, y, z - 60);
    g.add(hof, rahmen, glas, brett);
    let zuletzt = -1;
    return {
      gruppe: g,
      stelle(u: number, zeit: number) {
        const da = weich(3.18, 3.42, u), an = weich(3.45, 3.62, u);
        g.visible = da > 0; if (!da) { zuletzt = -1; return; }
        for (const s of stoffe) s.opacity = da;
        rahmen.position.y = (1 - da) * 70; glas.position.y = y + (1 - da) * 70; brett.position.y = BODEN - 12 - (1 - da) * 60;
        // Einschalten: erst ein heller Streifen in der Mitte, dann das ganze Bild.
        const flackern = an > 0 && an < 1 ? .85 + .15 * Math.sin(an * 40) : 1;
        (glas.material as MeshBasicMaterial).color.setScalar(.03 + .97 * an * flackern);
        hof.material.opacity = an * .5;
        if (zuletzt < 0 || (an > 0 && zeit - zuletzt > 1 / 24)) {
          zuletzt = zeit; const lh = leisteH(1024, 576), sh = 576 - lh, i = Math.floor(zeit / 8) % 2, tf = zeit % 8;
          c.save(); c.clearRect(0, 0, 1024, 576); c.textBaseline = 'alphabetic';
          c.beginPath(); c.rect(0, 0, 1024, sh); c.clip(); folien[i](c, 1024, sh, d, tf); c.restore();
          drawLeiste(c, sh, 1024, lh, LEISTE, d, zeit, WETTER); textur.needsUpdate = true;
        }
      },
    };
  }
}

// ---------- Kleinteile ----------
/** Weicher Lichtfleck, der immer zur Kamera zeigt. */
function schein(farbe: string, gross: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const v = x.createRadialGradient(64, 64, 0, 64, 64, 64); v.addColorStop(0, farbe); v.addColorStop(.35, farbe.replace(/[\d.]+\)$/, a => parseFloat(a) * .35 + ')')); v.addColorStop(1, farbe.replace(/[\d.]+\)$/, '0)'));
  x.fillStyle = v; x.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); s.scale.setScalar(gross); return s;
}
/** Fotostudio aus hellen Flächen, das sich im Lack spiegelt. */
function studio(r: WebGLRenderer) {
  const s = new Scene(), flaeche = (farbe: string, staerke: number, b: number, h: number, x: number, y: number, z: number) => {
    const m = new Mesh(new PlaneGeometry(b, h), new MeshBasicMaterial({ color: new Color(farbe).multiplyScalar(staerke), side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  s.add(new Mesh(new SphereGeometry(40, 24, 16), new MeshBasicMaterial({ color: '#3b4f4a', side: BackSide })));
  flaeche('#ffffff', 9, 14, 9, -10, 17, 9); flaeche('#fff1dc', 5, 5, 20, -20, 2, 6); flaeche('#d8fff5', 5, 4, 22, 19, 3, -4); flaeche('#ffffff', 3, 16, 4, 5, 6, 21); flaeche('#ffffff', 3, 18, 6, 0, 10, -20);
  const g = new PMREMGenerator(r), t = g.fromScene(s, .03).texture; g.dispose(); return t;
}
function holz() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#a9773f'; x.fillRect(0, 0, 1024, 64);
  for (let i = 0; i < 70; i++) { const y = (i * 37.7) % 64, k = (i * 7919) % 10; x.strokeStyle = `rgba(${k < 5 ? '70,40,15' : '225,175,115'},${.05 + k * .012})`; x.lineWidth = .6 + k * .16; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(300, y + k - 5, 700, y - k + 5, 1024, y + 1); x.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
/** Maßlinien unter dem Würfel: Breite vorn, Tiefe an der Seite. */
function masslinien() {
  const g = new Group(), stoff = new MeshBasicMaterial({ color: '#46c9b0', transparent: true, toneMapped: false }), H = MASSE.S / 2, T = MASSE.D / 2, y = -H - 9;
  const stab = (b: number, h: number, t: number, x: number, yy: number, z: number) => { const m = new Mesh(new BoxGeometry(b, h, t), stoff); m.position.set(x, yy, z); g.add(m); };
  stab(MASSE.S, .6, .6, 0, y, T); stab(.6, 6, .6, -H, y, T); stab(.6, 6, .6, H, y, T);
  stab(.6, .6, MASSE.D, H + 8, y, 0); stab(.6, 6, .6, H + 8, y, T); stab(.6, 6, .6, H + 8, y, -T);
  const zahl = (text: string, x: number, z: number) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const k = c.getContext('2d');
    k.font = '700 56px Figtree, "Segoe UI", sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#eaf4f1'; k.fillText(text, 128, 50);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
    const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false })); s.scale.set(32, 12, 1); s.position.set(x, y - 9, z); g.add(s); return s;
  };
  const zahlen = [zahl(`${(MASSE.S / 10).toLocaleString('de-DE')} cm`, 0, T), zahl(`${MASSE.D / 10} cm`, H + 14, 0)];
  return { gruppe: g, zeige(k: number) { g.visible = k > 0; stoff.opacity = k; zahlen.forEach(z => { z.material.opacity = k; }); } };
}
