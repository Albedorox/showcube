// Liest die Gehäuse-Konstruktion (Solidcraft-Befehle) für den Vergleich mit dem 3D-Modell der Startseite.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const konstruktion = () => JSON.parse(readFileSync(resolve(import.meta.dirname, '../hardware/gehaeuse/ShowCube-Gehaeuse.script.json'), 'utf8')).commands;
