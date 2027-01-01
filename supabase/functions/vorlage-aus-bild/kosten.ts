// Was eine Anfrage an die KI kostet, und wie lang eine Antwort höchstens werden darf, damit eine Generierung unter der
// Kostengrenze bleibt. Eigene Datei ohne Deno-Aufrufe, damit die Tests sie direkt prüfen können.

/** Preise in US-Dollar pro Million Tokens: [Eingabe, Ausgabe]. Unbekannte Modelle rechnen mit dem teuersten, damit die Grenze hält. */
const PREISE: [RegExp, number, number][] = [
  [/^claude-opus-5-[56]/, 4, 20], [/^claude-opus-(5|4-[678])/, 5, 25], [/^claude-sonnet-5/, 2, 10], [/^claude-sonnet-4-6/, 3, 15],
  [/^claude-haiku-5-5/, .5, 2.5], [/^claude-haiku-4-5/, 1, 5], [/^claude-fable-5-2/, 8, 40],
];
const preis = (modell: string) => { const p = PREISE.find(([r]) => r.test(modell)); return p ? [p[1], p[2]] : [10, 50]; };

export const MAX_RUNDEN = 2;
/** Kosten in US-Cent. */
export const kosten = (modell: string, ein: number, aus: number) => { const [e, a] = preis(modell); return (ein * e + aus * a) / 10_000; };
/** Tokens der Eingabe, großzügig geschätzt: Bilder nach Fläche (28 × 28 Pixel pro Token), Text nach Länge, dazu das Schema. */
export const eingabe = (bilder: [number, number][], zeichen: number) => bilder.reduce((s, [b, h]) => s + Math.min(4784, Math.ceil(b / 28) * Math.ceil(h / 28)), 0) + Math.ceil(zeichen / 2.5) + 2500;
/** Wie viele Tokens die Antwort noch haben darf, wenn rest Cent übrig sind. */
export const maxAntwort = (modell: string, ein: number, rest: number, hoechstens: number) => Math.max(0, Math.min(hoechstens, Math.floor((rest - kosten(modell, ein, 0)) * 10_000 / preis(modell)[1])));
