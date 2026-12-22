// Maße des Gehäuses in Millimetern, übernommen aus hardware/gehaeuse/ShowCube-Gehaeuse.script.json.
// Eigene Datei ohne Three.js, damit der Test sie direkt mit der Konstruktion vergleichen kann.
// Werte mit x, y, z sind Mittelpunkte in den Achsen der Konstruktion: y nach hinten, z nach oben, Boden bei 0.
export const MASSE = {
  S: 96, D: 40, wand: 2.5, ecke: 8, kante: 2, m3: 3.4,
  usbLan: { y: 2.75, z: 58, t: 19.5, h: 54 },
  sd: { y: 13.5, z: 58, t: 5, h: 16 },
  luefterOben: { x: -21, y: -2, b: 3.5, t: 20, anzahl: 7, abstand: 7 },
  rueckwand: { b: 90.6, h: 65.3, unten: 28, dicke: 3 },
  luefterHinten: { x: -10, z: 40, b: 50, h: 3.5, anzahl: 6, abstand: 7 },
  platine: { b: 85, h: 56, dicke: 1.6, y: 11.2, z: 58 },
  kuehler: { b: 40, h: 35, t: 8.4, x: -12, z: 63 },
  // Lage der Buchsen an der Unterkante der Platine (Datenblatt des Rechners, von der linken Kante aus 11,2 / 25,8 / 39,2 mm).
  usbC: -31.3, hdmi: [-16.7, -3.3],
};
