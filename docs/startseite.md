# Startseite: Szenen und Bewegung

Die Startseite (`index.html`) zeigt ShowCube nicht als Zeichnung, sondern in echten Situationen: Fotos von Läden und
Lokalen, auf deren Bildschirmen die echten Player-Folien laufen. Dazu kommt ruhige Bewegung im Hero und
beim Scrollen. Stand: 23.12.2026.

## Was der Besucher sieht

- **Hero:** Eine Pizzeria-Wand mit Fernseher, darunter die ShowCube-Box auf dem Regal. Im Hintergrund läuft ein
  kurzes Video: Von der Pizza unten steigt Dampf auf, ein warmes Licht oben links atmet leise. Kamera, Wand, Fernseher,
  Regal und Pflanze stehen Bild für Bild still, nichts zoomt. Auf dem Fernseher laufen die echten
  Folien (Mittagskarte, Deal, Bewertungen, Countdown, QR-Code). Ein Handy fliegt herein, ändert einen Preis, die Box
  leuchtet kurz auf, der neue Preis steht im Fernseher. Der Bildschirm wirft einen leichten Schein auf die Wand.
- **Laufband** mit Branchen direkt unter dem Hero.
- **Die Box in 3D** („Das ist ShowCube“): Der Abschnitt bleibt beim Scrollen stehen und der Würfel bewegt sich mit.
  1. Er dreht sich herein, Maßlinien zeigen 9,6 cm und 4 cm.
  2. Er geht auf: Gehäuse, ein leuchtender Chip mit Leiterbahnen und die Rückwand schweben auseinander. Der Chip ist
     bewusst abstrakt gezeichnet, man soll nicht erkennen, welcher Rechner im Prototyp steckt (Wunsch von Black, 22.12.2026).
  3. Er dreht sich um, Strom und HDMI stecken sich ein, die Buchsen blitzen auf, innen geht das Licht an.
  4. Er dreht sich nach vorn, die Kamera fährt zurück, der Würfel steht auf dem Regal unter einem Fernseher. Der geht an
     und zeigt echte Player-Folien, Lichtpunkte laufen durch die Kabel.

  Zurückscrollen spult zurück. Mit Maus oder Finger lässt sich der Würfel drehen.
- **Für wen:** Jede der vier Branchen-Karten hat ein Foto (Imbiss, Modeladen-Schaufenster mit Hochformat-Bildschirm,
  Makler-Schaufenster, Wartezimmer). Auf jedem Bildschirm läuft ein kleiner Player mit Folien der passenden Vorlage.
- **Steuerung per Handy:** Der Panel-Screenshot steckt in einem Laptop-Rahmen, das Handy gleitet beim Hineinscrollen dazu.
- **Bewegung:** Texte im Hero kommen nacheinander herein, Abschnitte und Karten blenden beim Scrollen von unten ein,
  die Symbole der Funktionen zeichnen sich, die Schrittnummern springen auf, Karten heben sich beim Überfahren,
  im Abschluss drehen sich Würfel in den Markenfarben. Oben im Kopf zeigt eine dünne Linie, wie weit man gescrollt hat.
- **Bewegung reduzieren** (Einstellung im Betriebssystem): Kein Video, kein atmendes Licht, nichts fliegt. Alles ist sofort
  sichtbar, die Folien wechseln mit ruhiger Überblendung. Statt 3D stehen dort vier Bilder mit denselben Texten.

Foto und Video sind mit KI erzeugt, das steht unter dem Hero.

**Warum das Video so gebaut ist:** Die Folien liegen als feste Ebene über dem Foto. Ein KI-Video verändert Wand,
Pflanze und Licht ein wenig von Bild zu Bild, und der Bildschirm darüber bewegt sich nicht mit. Dann sieht man, dass er
nur aufgelegt ist (Feedback von Black, 21. und 23.12.2026; damals schwang auch eine Lampe ins Bild, und ein langsamer
Zoom ließ Foto und Bildschirm leicht gegeneinander laufen). Deshalb:

- Kein Zoom und nichts, was Foto, Video und Bildschirm gegeneinander verschiebt.
- `scripts/szenen-video.py` nimmt für jedes Bild das fertige Foto und übernimmt aus dem KI-Video nur den Dampf
  (heller und farbloser als das Foto, nur unterhalb des Fernsehers). Alles andere ist in jedem Bild das Foto.
- Ein Test zeichnet ein Bild mitten aus dem Video und vergleicht den oberen Teil mit dem Foto.

## Wo was liegt

| Datei | Inhalt |
|---|---|
| `assets/szenen/*.webp` | Fotos der Szenen, Bildschirm darin dunkel. `pizzeria-klein.webp` ist die Handy-Größe. |
| `startseite/demo.ts` | Hero: Folien, Handy, Preisänderung. |
| `assets/szenen/pizzeria-film.{webm,mp4}` | Hero-Video ohne Ton, 1280 × 960, 8 Sekunden in der Schleife. |
| `startseite/szenen.ts` | Branchen-Player, Schein des Bildschirms, Start des Videos. |
| `startseite/cube.ts` | 3D-Abschnitt: Drehbuch (was wann passiert), Kamera, Kabel, Fernseher. |
| `startseite/cube-modell.ts`, `cube-masse.ts` | Der Würfel als 3D-Modell, gebaut aus den Maßen der Gehäuse-Konstruktion. |
| `startseite/beispiel.ts` | Beispiel-Pizzeria, die auf beiden Fernsehern läuft (Hero und 3D). |
| `assets/cube/*.webp`, `scripts/cube-bilder.mjs` | Bilder für die Fassung ohne 3D und das Skript, das sie aufnimmt. |
| `scripts/szenen-video.py` | Macht aus dem KI-Video der Hero-Szene das Video, in dem sich nur der Dampf bewegt. |
| `scripts/szenen-bilder.py` | Macht aus einem KI-Foto mit grünem Bildschirm die Datei für `assets/szenen/` und nennt die Lage des Bildschirms. |
| `index.html` | Lage jedes Bildschirms als Prozent am `.scr` der Szene, Animationen im CSS-Block „Bewegung“, Einblenden im Skript unten. |

Die Originale mit grünem Bildschirm liegen in den Projektdateien unter `website-szenen/`.

## Den 3D-Würfel ändern

- **Das Gehäuse hat sich geändert:** Maße in `startseite/cube-masse.ts` anpassen. Ein Test vergleicht sie mit
  `hardware/gehaeuse/ShowCube-Gehaeuse.script.json` und schlägt an, wenn beides auseinanderläuft.
- **Der Ablauf soll anders sein:** Oben in `startseite/cube.ts` steht das Drehbuch als Tabelle aus Stelle und Wert
  (Drehung, Kamerahöhe, Bildausschnitt, Aufgehen, Stecker). Jedem der vier Schritte gehört eine Einheit: 0 bis 1 ist Schritt 1.
- **Danach** `npm run build` und `node scripts/cube-bilder.mjs`, damit auch die vier Bilder den neuen Stand zeigen.

Technik: Three.js, rund 160 KB komprimiert (`release/startseite-cube.js`). Das Skript lädt erst, wenn jemand scrollt, und
zeichnet nur, solange der Abschnitt zu sehen ist. Startet der Browser kein WebGL, erscheinen die vier Bilder.

Drei Dinge sind schöner als der Prototyp: Das Gehäuse ist grün, das Quadrat vorn leuchtet, und innen sitzt ein
abstrakter Chip statt der echten Platine, auch die Anschlüsse an der Seite sind nur eine glatte Blende. In der Konstruktion ist
die Front noch glatt und ohne Licht. Deshalb steht unter dem Abschnitt, dass sich Farbe und Details noch ändern können.

## Eine Szene neu machen oder dazunehmen

1. **Foto erzeugen** (Higgsfield, Nano Banana 3, 2K): Gerade von vorn, Bildschirm „perfectly uniform flat chroma-key
   green (#00FF00), no reflections, no text“, keine Personen, keine Schilder, keine Logos. Für den Hero die Box mit
   dem Gehäuse-Bild (`hardware/gehaeuse/1-front.png`) und dem Würfel-Logo als Referenz.
2. **Vorbereiten:** `python3 scripts/szenen-bilder.py foto.png name 1100` (braucht `pip install pillow numpy`).
   Das Skript färbt den Bildschirm dunkel und gibt `left/top/width/height` aus.
3. **Einbauen:** In `index.html` eine `.szene` mit `data-szene="name"`, dem Foto und `<div class="scr" style="…">`
   mit den Werten aus Schritt 2. Die Folien dafür stehen in `SZENEN` in `startseite/szenen.ts`.
4. `npm run build`, `npm test`, bei sichtbaren Änderungen `npm run test:bilder`.

## Video neu machen

1. **Video erzeugen** (Higgsfield): Das Original mit grünem Bildschirm (`website-szenen/pizzeria-original.png` in den
   Projektdateien) als Start- und Endbild, damit die Schleife nahtlos ist. Prompt: Kamera auf Stativ, nichts bewegt
   sich außer dem Dampf, nichts kommt ins Bild. Im Probe-Tarif von Higgsfield ist dafür nur MAGI-2 freigeschaltet
   (Seedance, Kling, MiniMax, FLUX, Cinema Studio brauchen den bezahlten Tarif, Stand 23.12.2026).
2. **Umbauen:** `python3 scripts/szenen-video.py video.mp4`. Das Skript bricht ab, wenn sich der grüne Bildschirm
   im Video bewegt, dann ist die Kamera nicht ruhig und ein neues Video nötig.
3. Einzelbilder ansehen, `npm test`.

Das Video lädt erst, wenn die Seite fertig ist, und blendet ein, sobald es läuft. Bei „Bewegung reduzieren“ oder
Datensparmodus bleibt das Foto stehen.

## Tests

`tests/startseite.spec.ts` prüft unter anderem: Der Bildschirm liegt auf dem Fernseher im Foto, nichts zoomt, das Video
läuft und ist mitten im Dampf oben Bild für Bild das Foto, bei „Bewegung reduzieren“ stehen Video und Licht still.
Die Bildvergleiche sperren das Video und zeigen das Standbild. Abschnitte blenden beim Scrollen ein, alle vier Branchen zeigen Fotos mit
echten Folien, der Laptop-Rahmen ist da. Zum 3D-Würfel: Beim Scrollen kommt Schritt für Schritt der richtige Text (Rechner
und Handy), das Skript lädt erst beim Scrollen, er lässt sich drehen, ohne WebGL und bei „Bewegung reduzieren“ stehen
dort die vier Bilder, die Maße passen zur Gehäuse-Konstruktion.
