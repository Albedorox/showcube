// Beispiel-Pizzeria der Startseite in den ShowCube-Farben. Benutzen beide Fernseher: der im Hero (demo.ts) und
// der im 3D-Abschnitt (cube.ts), damit auf beiden dasselbe läuft.
import { TEMPLATES } from '../shared/templates';
import type { Leiste } from '../shared/bausteine';

const T = TEMPLATES.gastro;
// ShowCube-Farben als Marke: Grün als Hauptfarbe, Gold als Zweitfarbe, das tiefe Grün der Startseite als Hintergrund.
export const FARBEN = { primaer: '#2bb596', zweit: '#f2b441', dunkel: '#0f2a25', hell: '#f6f5f1' };
export const beispielDaten = (): any => ({
  name: T.name, accent: FARBEN.primaer, hours: 'Mo bis Sa, 11:30 bis 23 Uhr',
  items: T.items.split('\n').map(l => l.split('|').map(s => s.trim())), logo: null, marke: { farben: FARBEN, vorlagen: [] },
});
export const LEISTE: Leiste = { on: true, ticker: 'Heute frisch: Kürbis-Pizza mit Salbei   •   Jeden Mittwoch Pasta-Abend   •   Auch zum Mitnehmen', clock: true, weather: true, place: '' };
export const WETTER = { temp: 9, code: 2, at: 0 };
