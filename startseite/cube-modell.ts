// ShowCube als 3D-Modell für die Startseite.
//
// Gebaut aus den Maßen der Gehäuse-Konstruktion (hardware/gehaeuse/ShowCube-Gehaeuse.script.json), nicht aus der
// STL-Datei: Die hat 48.000 Dreiecke und 2,3 MB, das hier sind ein paar Zeilen und die Rundungen sind trotzdem glatt.
// tests/startseite.spec.ts vergleicht MASSE mit der Konstruktion. Ändert sich das Gehäuse, fällt es dort auf.
//
// Achsen: x nach rechts, y nach oben, z nach vorn, alles in Millimetern, Nullpunkt in der Mitte des Würfels.
// In der Konstruktion zeigt y nach hinten und z nach oben, der Boden liegt dort bei 0.
import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector3, type Material,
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
  /** Vorderteil mit Logo, Platine, Rückwand: lassen sich für die Explosionsansicht einzeln verschieben. */
  vorn: Group; platine: Group; hinten: Mesh;
  /** Leuchtendes Innenquadrat des Logos. */
  licht: MeshStandardMaterial;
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

  // Kleiner Rechner. Platine, Anschlussblock und Kühler haben die Maße der Platzhalter aus der Konstruktion.
  const { b, h, dicke, y, z } = MASSE.platine, vz = -y + dicke / 2, my = hoch(z), uk = my - h / 2;
  const gruen = new MeshStandardMaterial({ color: '#1c7a45', roughness: .55 });
  const metall = new MeshStandardMaterial({ color: '#c9d0ce', roughness: .3, metalness: .9 });
  const schwarz = new MeshStandardMaterial({ color: '#15191a', roughness: .5 });
  const gold = new MeshStandardMaterial({ color: '#e0b04a', roughness: .3, metalness: .9 });
  const blau = new MeshStandardMaterial({ color: '#2a6fd0', roughness: .5 });
  netz(quader(b, h, dicke, 0, my, -y), gruen, platine);
  const k = MASSE.kuehler, kz = vz + k.t, ky = hoch(k.z);
  netz(vereint([
    quader(k.b, k.h, 2.4, k.x, ky, vz + 1.2),
    ...Array.from({ length: 11 }, (_, i) => quader(1.3, k.h, k.t - 2.4, k.x - k.b / 2 + .65 + i * (k.b - 1.3) / 10, ky, vz + 2.4 + (k.t - 2.4) / 2)),
    // Netzwerk- und USB-Buchsen: Gehäuse aus Blech, die Öffnungen zeigen nach rechts.
    quader(21, 15.5, 13.5, 33.2, my - 17.8, vz + 6.75), quader(17.5, 14.8, 16, 35.7, my + 1, vz + 8), quader(17.5, 14.8, 16, 35.7, my + 18.6, vz + 8),
    // USB-C und zweimal Micro-HDMI an der Unterkante.
    quader(9, 7.4, 3.2, MASSE.usbC, uk + 2.9, vz + 1.6), quader(6.6, 7.4, 3, MASSE.hdmi[0], uk + 2.9, vz + 1.5), quader(6.6, 7.4, 3, MASSE.hdmi[1], uk + 2.9, vz + 1.5),
  ]), metall, platine);
  netz(vereint([
    new CylinderGeometry(12.5, 12.5, .8, 40).rotateX(Math.PI / 2).translate(k.x, ky, kz + .1),
    quader(50.8, 5, 2.6, -13.5, my + h / 2 - 3.4, vz + 1.3), quader(9, 9, 1.4, 14.5, my - 12, vz + .7), quader(6, 6, 1.2, -36, my - 4, vz + .6), quader(5, 4, 1.2, 8, my - 20, vz + .6),
    quader(.6, 11, 9.5, 43.75, my - 17.8, vz + 6.6), ...[1, 18.6].flatMap(o => [4.4, 11.6].map(t => quader(.6, 12.6, 5.4, 44.2, my + o, vz + t))),
  ]), schwarz, platine);
  netz(vereint(Array.from({ length: 5 }, (_, i) => new BoxGeometry(1.6, 10, .5).translate(0, 5.6, 0).rotateZ(i / 5 * Math.PI * 2).translate(k.x, ky, kz + .75))
    .concat([new CircleGeometry(4, 28).translate(k.x, ky, kz + 1.05) as any])), new MeshStandardMaterial({ color: '#4a5553', roughness: .5 }), platine);
  netz(vereint(Array.from({ length: 40 }, (_, i) => quader(.65, .65, 8.4, -37.6 + (i % 20) * 2.54, my + h / 2 - 4.6 + (i < 20 ? 0 : 2.54), vz + 4.2))), gold, platine);
  netz(vereint([1, 18.6].flatMap(o => [4.4, 11.6].map(t => quader(.7, 11, 1.6, 44.4, my + o, vz + t)))), blau, platine);

  gruppe.add(vorn, platine);
  return { gruppe, vorn, platine, hinten, licht };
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
