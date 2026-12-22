// ShowCube als 3D-Modell für die Startseite.
//
// Gebaut aus den Maßen der Gehäuse-Konstruktion (hardware/gehaeuse/ShowCube-Gehaeuse.script.json), nicht aus der
// STL-Datei: Die hat 48.000 Dreiecke und 2,3 MB, das hier sind ein paar Zeilen und die Rundungen sind trotzdem glatt.
// tests/startseite.spec.ts vergleicht MASSE mit der Konstruktion. Ändert sich das Gehäuse, fällt es dort auf.
//
// Achsen: x nach rechts, y nach oben, z nach vorn, alles in Millimetern, Nullpunkt in der Mitte des Würfels.
// In der Konstruktion zeigt y nach hinten und z nach oben, der Boden liegt dort bei 0.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MASSE } from './cube-masse';

const { S, D, wand, ecke, kante } = MASSE;
const H = S / 2, T = D / 2;                       // halbe Breite, halbe Tiefe
const G = H - ecke;                               // bis hierhin sind die Seiten gerade
const hoch = (zCad: number) => zCad - H;          // Höhe aus der Konstruktion

const rechteck = <P extends Path>(p: P, x0: number, y0: number, x1: number, y1: number): P => { p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1); p.lineTo(x0, y1); p.closePath(); return p; };
const loch = (cx: number, cy: number, b: number, h: number) => rechteck(new Path(), cx - b / 2, cy - h / 2, cx + b / 2, cy + h / 2);
const bohrung = (cx: number, cy: number, r: number) => { const p = new Path(); p.absarc(cx, cy, r, 0, Math.PI * 2); return p; };
export function rundesRechteck(b: number, h: number, r: number) {
  const s = new Shape(), x = b / 2, y = h / 2;
  s.moveTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); s.closePath(); return s;
}
/** Platte aus einer Form: a, b und die Dicke c werden auf die angegebenen Achsen gelegt. */
function platte(form: Shape, dicke: number, a: Vector3, b: Vector3, c: Vector3, start: number) {
  return new ExtrudeGeometry(form, { depth: dicke, bevelEnabled: false, curveSegments: 10 })
    .applyMatrix4(new Matrix4().makeBasis(a, b, c).setPosition(c.clone().multiplyScalar(start)));
}
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const minus = (v: Vector3) => v.clone().negate();

/** Zieht ein Profil (Abstand nach innen, Tiefe z, Normale) um die runden Ecken, auf Wunsch auch entlang der geraden Seiten. */
function umlauf(profil: { d: number; z: number; n: [number, number] }[], rundum: boolean) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const punkte: { c: [number, number]; w: number; bruch: boolean }[] = [];
  [[G, G, 0], [-G, G, 90], [-G, -G, 180], [G, -G, 270]].forEach(([x, y, a]) => {
    for (let i = 0; i <= 14; i++) punkte.push({ c: [x, y], w: (a + i / 14 * 90) * Math.PI / 180, bruch: i === 14 && !rundum });
  });
  const ecke3 = (p: typeof punkte[0], q: typeof profil[0]) => {
    const c = Math.cos(p.w), s = Math.sin(p.w), r = ecke - q.d;
    return { p: new Vector3(p.c[0] + c * r, p.c[1] + s * r, q.z), n: new Vector3(c * q.n[0], s * q.n[0], q.n[1]) };
  };
  punkte.forEach((p, i) => {
    if (p.bruch) return; const p2 = punkte[(i + 1) % punkte.length];
    for (let k = 0; k + 1 < profil.length; k += 1) {
      if (profil[k].d === profil[k + 1].d && profil[k].z === profil[k + 1].z) continue; // harte Kante: gleicher Punkt, neue Normale
      const v = [ecke3(p, profil[k]), ecke3(p2, profil[k]), ecke3(p2, profil[k + 1]), ecke3(p, profil[k + 1])];
      const richtung = v[1].p.clone().sub(v[0].p).cross(v[2].p.clone().sub(v[0].p)).dot(v[0].n) >= 0;
      for (const j of richtung ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...v[j].p.toArray()); nor.push(...v[j].n.toArray()); uv.push(0, 0); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}
const vereint = (gs: BufferGeometry[]) => mergeGeometries(gs.map(g => g.index ? g.toNonIndexed() : g));
const quader = (b: number, h: number, t: number, x: number, y: number, z: number) => new BoxGeometry(b, h, t).translate(x, y, z);

function gehaeuse() {
  const v = T - kante;                             // hier beginnt die runde Frontkante
  const { usbLan, sd, luefterOben, m3 } = MASSE;
  // Vier gerade Wände mit ihren Ausschnitten.
  const oben = rechteck(new Shape(), -G, -v, G, T);
  for (let i = 0; i < luefterOben.anzahl; i++) oben.holes.push(loch(luefterOben.x + i * luefterOben.abstand, luefterOben.y, luefterOben.b, luefterOben.t));
  oben.holes.push(bohrung(35, 12, m3 / 2), bohrung(-35, 12, m3 / 2));
  const rechts = rechteck(new Shape(), -G, -T, G, v);
  rechts.holes.push(loch(hoch(usbLan.z), -usbLan.y, usbLan.h, usbLan.t));
  const links = rechteck(new Shape(), -T, -G, v, G);
  links.holes.push(loch(-sd.y, hoch(sd.z), sd.t, sd.h), bohrung(-14.75, hoch(44), m3 / 2));
  const unten = rechteck(new Shape(), -G, -T, G, v);
  const waende = [
    platte(oben, wand, X, minus(Z), Y, H - wand), platte(rechts, wand, Y, Z, X, H - wand),
    platte(links, wand, Z, Y, minus(X), H - wand), platte(unten, wand, X, Z, minus(Y), H - wand),
  ];
  const ecken = umlauf([
    { d: 0, z: v, n: [1, 0] }, { d: 0, z: -T, n: [1, 0] }, { d: 0, z: -T, n: [0, -1] }, { d: wand, z: -T, n: [0, -1] },
    { d: wand, z: -T, n: [-1, 0] }, { d: wand, z: T - wand, n: [-1, 0] }], false);
  const rundung = umlauf(Array.from({ length: 9 }, (_, i) => { const w = i / 8 * Math.PI / 2; return { d: kante * (1 - Math.cos(w)), z: v + kante * Math.sin(w), n: [Math.cos(w), Math.sin(w)] as [number, number] }; }), true);
  const front = new ShapeGeometry(rundesRechteck(S - 2 * kante, S - 2 * kante, ecke - kante), 14).translate(0, 0, T);
  const innen = new ShapeGeometry(rundesRechteck(S - 2 * wand, S - 2 * wand, ecke - wand), 14).rotateY(Math.PI).translate(0, 0, T - wand);
  return vereint([...waende, ecken, rundung, front, innen]);
}

function rueckwand() {
  const { b, h, unten, dicke } = MASSE.rueckwand, r = 5.3, x = b / 2, y0 = hoch(unten), y1 = y0 + h;
  const f = new Shape(); f.moveTo(-x, y0); f.lineTo(x, y0); f.lineTo(x, y1 - r); f.absarc(x - r, y1 - r, r, 0, Math.PI / 2); f.lineTo(-x + r, y1); f.absarc(-x + r, y1 - r, r, Math.PI / 2, Math.PI); f.closePath();
  const l = MASSE.luefterHinten;
  for (let i = 0; i < l.anzahl; i++) f.holes.push(loch(l.x, hoch(l.z + i * l.abstand), l.b, l.h));
  const teile: BufferGeometry[] = [platte(f, dicke, X, Y, Z, -T)];
  for (const px of [-39, 19]) for (const pz of [33.5, 82.5]) teile.push(new CylinderGeometry(3, 3, 5, 20).rotateX(Math.PI / 2).translate(px, hoch(pz), -T + dicke + 2.5));
  teile.push(quader(10, 4, 10, 35, hoch(91.3), -12), quader(10, 4, 10, -35, hoch(91.3), -12));
  return vereint(teile);
}

export interface CubeModell {
  /** Alles zusammen, Mitte im Nullpunkt. */
  gruppe: Group;
  /** Vorderteil mit Logo, Chip-Platte, Rückwand: lassen sich für die Explosionsansicht einzeln verschieben. */
  vorn: Group; platine: Group; hinten: Mesh;
  /** Leuchtendes Innenquadrat des Logos. */
  licht: MeshStandardMaterial;
  /** Verlauf der Leiterbahnen auf der Platte und ihr leuchtendes Bild. */
  wege: Vector3[][]; spuren: MeshBasicMaterial;
}

export function cubeModell(): CubeModell {
  const gruppe = new Group(), vorn = new Group(), platine = new Group();
  const netz = (g: BufferGeometry, m: Material, ziel: Group) => { const n = new Mesh(g, m); n.castShadow = n.receiveShadow = true; ziel.add(n); return n; };

  const lack = new MeshPhysicalMaterial({ color: '#0b7a67', roughness: .46, clearcoat: .35, clearcoatRoughness: .4 });
  netz(gehaeuse(), lack, vorn);
  // Logo wie in docs/brand: Innenquadrat 36 % der Kante, Ecken 10 %.
  const licht = new MeshStandardMaterial({ color: '#f4fbf8', roughness: .35, emissive: '#c9fff1', emissiveIntensity: 0 });
  const logo = netz(new ShapeGeometry(rundesRechteck(S * .36, S * .36, S * .1), 16).translate(0, 0, T + .08), licht, vorn); logo.castShadow = false;

  const hinten = netz(rueckwand(), new MeshStandardMaterial({ color: '#232b29', roughness: .62 }), gruppe);

  // Innenleben: bewusst abstrakt, ein leuchtender Chip mit Leiterbahnen statt der echten Platine. Man soll nicht erkennen,
  // welcher Rechner im Prototyp steckt. Nur Außenmaß und Lage der Platte kommen aus der Konstruktion.
  const { b, h, dicke, y, z } = MASSE.platine, vz = -y + dicke / 2, my = hoch(z), uk = my - h / 2;
  const graphit = new MeshPhysicalMaterial({ color: '#0c2b26', roughness: .38, clearcoat: .6, clearcoatRoughness: .25 });
  const dunkel = new MeshPhysicalMaterial({ color: '#1d4a41', roughness: .3, metalness: .5, clearcoat: .5 });
  const glut = new MeshStandardMaterial({ color: '#0d3d34', emissive: '#5ff0d2', emissiveIntensity: .6, roughness: .4 });
  const kachel = (kb: number, kh: number, kt: number, x: number, ky: number, kz: number, r = 2.4) =>
    new ExtrudeGeometry(rundesRechteck(kb - 1, kh - 1, r), { depth: kt - .5, bevelSize: .5, bevelThickness: .5, bevelSegments: 3, curveSegments: 8 }).translate(x, ky, kz);
  netz(new ExtrudeGeometry(rundesRechteck(b, h, 6), { depth: dicke, bevelEnabled: false, curveSegments: 10 }).translate(0, my, vz - dicke), graphit, platine);
  // Leuchtende Kante rund um die Platte.
  const rand = rundesRechteck(b + 1.2, h + 1.2, 6.6); rand.holes.push(rundesRechteck(b, h, 6));
  netz(new ExtrudeGeometry(rand, { depth: .7, bevelEnabled: false, curveSegments: 10 }).translate(0, my, vz - 1.1), glut, platine).castShadow = false;
  const bahnen = leiterbahnen(b, h);
  const spuren = new MeshBasicMaterial({ map: spurenBild(bahnen, b, h), transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
  netz(new PlaneGeometry(b, h).translate(0, my, vz + .12), spuren, platine).castShadow = false;
  // Der Chip: zwei Stufen, darauf das Quadrat aus dem Logo.
  netz(vereint([kachel(CHIP, CHIP, 3, 0, my, vz, 4), ...[[-31, 16], [-31, -16], [31, 16], [31, -16]].map(([x, d]) => kachel(10, 10, 2.2, x, my + d, vz))]), dunkel, platine);
  netz(kachel(CHIP - 7, CHIP - 7, 2.6, 0, my, vz + 3, 3.4), graphit, platine);
  const kern = netz(new ShapeGeometry(rundesRechteck(9.5, 9.5, 2.7), 12).translate(0, my, vz + 5.75), new MeshStandardMaterial({ color: '#dffff7', emissive: '#7dffe2', emissiveIntensity: 1.2 }), platine); kern.castShadow = false;
  const saum = rundesRechteck(CHIP - 9, CHIP - 9, 3); saum.holes.push(rundesRechteck(CHIP - 9.8, CHIP - 9.8, 2.6));
  netz(new ShapeGeometry(saum, 12).translate(0, my, vz + 5.7), glut, platine).castShadow = false;
  // Buchsen für die beiden Kabel an der Unterkante.
  netz(vereint([kachel(10, 7, 3.4, MASSE.usbC, uk + 3, vz, 1.2), kachel(8, 7, 3.4, MASSE.hdmi[0], uk + 3, vz, 1.2)]), dunkel, platine);
  // Seitlicher Ausschnitt: glatte Blende mit Lichtlinie statt sichtbarer Anschlüsse. Sie gehört zum Vorderteil.
  const u = MASSE.usbLan;
  netz(quader(1.2, u.h + 2, u.t + 2, H - wand - .7, hoch(u.z), -u.y), graphit, vorn);
  netz(quader(.4, u.h - 16, 1.1, H - wand, hoch(u.z), -u.y), glut, vorn).castShadow = false;

  gruppe.add(vorn, platine);
  // Leiterbahnen in den Achsen des Würfels, für die Lichtpunkte in cube.ts.
  const wege = bahnen.map(w => w.map(([x, yy]) => new Vector3(x, my + yy, vz + 1)));
  return { gruppe, vorn, platine, hinten, licht, wege, spuren };
}

const CHIP = 27;
/** Leiterbahnen vom Chip nach außen: gerade, ein Knick von 45 Grad, wieder gerade. Nullpunkt ist die Mitte der Platte. */
function leiterbahnen(b: number, h: number) {
  const wege: [number, number][][] = [], k = CHIP / 2;
  for (const seite of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const y0 = i * 2.6, dy = i * 2.3, x1 = k + 2.5 + (4 - Math.abs(i)) * 1.1, x2 = x1 + Math.abs(dy);
      wege.push([[seite * k, y0], [seite * x1, y0], [seite * x2, y0 + dy], [seite * (b / 2 - 4 - (i % 2 ? 4 : 0)), y0 + dy]]);
    }
    for (let i = -4; i <= 4; i++) {
      const x0 = i * 2.6, dx = i * 1.1, y1 = k + 1.5 + (4 - Math.abs(i)) * .5;
      wege.push([[x0, seite * k], [x0, seite * y1], [x0 + dx, seite * (y1 + Math.abs(dx))], [x0 + dx, seite * (h / 2 - 3 - (i % 2 ? 2.5 : 0))]]);
    }
  }
  return wege;
}
function spurenBild(wege: [number, number][][], b: number, h: number) {
  const m = 16, c = document.createElement('canvas'); c.width = b * m; c.height = h * m; const k = c.getContext('2d');
  k.translate(c.width / 2, c.height / 2); k.scale(m, -m); k.lineJoin = k.lineCap = 'round';
  for (const [breite, farbe] of [[1.5, 'rgba(70,201,176,.16)'], [.42, 'rgba(110,235,210,.85)']] as [number, string][]) {
    k.lineWidth = breite; k.strokeStyle = farbe;
    for (const w of wege) { const [ex, ey] = w[w.length - 1]; k.beginPath(); w.forEach(([x, y], i) => i ? k.lineTo(x, y) : k.moveTo(x, y)); k.stroke(); k.beginPath(); k.arc(ex, ey, .8, 0, Math.PI * 2); k.stroke(); }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Stecker: steht aufrecht, die Spitze zeigt nach oben. Nullpunkt = Unterkante der Buchse. */
export function stecker(b: number, t: number) {
  const g = new Group();
  const huelle = new Mesh(new ExtrudeGeometry(rundesRechteck(b, t, Math.min(t / 2 - .1, 2.4)), { depth: 15, bevelSize: .5, bevelThickness: .5, bevelSegments: 2, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(0, -16.2, 0), new MeshStandardMaterial({ color: '#2b3331', roughness: .55 }));
  const spitze = new Mesh(quader(b * .66, 6, t * .42, 0, 2, 0), new MeshStandardMaterial({ color: '#d5dbd9', roughness: .25, metalness: .95 }));
  const knick = new Mesh(new CylinderGeometry(2.4, 2.1, 4, 16).translate(0, -18, 0), huelle.material);
  g.add(huelle, spitze, knick); g.traverse(o => { o.castShadow = true; });
  return g;
}
