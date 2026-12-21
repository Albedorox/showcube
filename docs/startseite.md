# Startseite: Szenen und Bewegung

Die Startseite (`index.html`) zeigt ShowCube nicht als Zeichnung, sondern in echten Situationen: Fotos von Läden und
Lokalen, auf deren Bildschirmen die echten Player-Folien laufen. Dazu kommt ruhige Bewegung im Hero und
beim Scrollen. Stand: 21.12.2026.

## Was der Besucher sieht

- **Hero:** Eine Pizzeria-Wand mit Fernseher, darunter die ShowCube-Box auf dem Regal. Das Foto zoomt ganz langsam
  heran, ein warmes Licht von oben links atmet leise. Beides bewegt sich zusammen mit dem Bildschirm. Auf dem Fernseher laufen die echten
  Folien (Mittagskarte, Deal, Bewertungen, Countdown, QR-Code). Ein Handy fliegt herein, ändert einen Preis, die Box
  leuchtet kurz auf, der neue Preis steht im Fernseher. Der Bildschirm wirft einen leichten Schein auf die Wand.
- **Laufband** mit Branchen direkt unter dem Hero.
- **Für wen:** Jede der vier Branchen-Karten hat ein Foto (Imbiss, Modeladen-Schaufenster mit Hochformat-Bildschirm,
  Makler-Schaufenster, Wartezimmer). Auf jedem Bildschirm läuft ein kleiner Player mit Folien der passenden Vorlage.
- **Steuerung per Handy:** Der Panel-Screenshot steckt in einem Laptop-Rahmen, das Handy gleitet beim Hineinscrollen dazu.
- **Bewegung:** Texte im Hero kommen nacheinander herein, Abschnitte und Karten blenden beim Scrollen von unten ein,
  die Symbole der Funktionen zeichnen sich, die Schrittnummern springen auf, Karten heben sich beim Überfahren,
  im Abschluss drehen sich Würfel in den Markenfarben. Oben im Kopf zeigt eine dünne Linie, wie weit man gescrollt hat.
- **Bewegung reduzieren** (Einstellung im Betriebssystem): Kein Zoom, kein atmendes Licht, nichts fliegt. Alles ist sofort
  sichtbar, die Folien wechseln mit ruhiger Überblendung.

Das Foto ist mit KI erzeugt, das steht unter dem Hero.

Warum kein Video: Das KI-Video (MAGI-2) flackerte an der Wand, die Pflanze veränderte sich von Bild zu Bild und eine
schwingende Lampe schob sich vor den Fernseher. Weil die Folien als Ebene über dem Foto liegen, sah man dadurch, dass der
Bildschirm nur aufgelegt ist. Deshalb steht die Szene jetzt still (21.12.2026). Ein neues Video nur dann, wenn Kamera,
Wand und Gegenstände darin wirklich ruhig bleiben und nichts vor den Bildschirm kommt.

## Wo was liegt

| Datei | Inhalt |
|---|---|
| `assets/szenen/*.webp` | Fotos der Szenen, Bildschirm darin dunkel. `pizzeria-klein.webp` ist die Handy-Größe. |
| `startseite/demo.ts` | Hero: Folien, Handy, Preisänderung. |
| `startseite/szenen.ts` | Branchen-Player und Schein des Bildschirms. |
| `scripts/szenen-bilder.py` | Macht aus einem KI-Foto mit grünem Bildschirm die Datei für `assets/szenen/` und nennt die Lage des Bildschirms. |
| `index.html` | Lage jedes Bildschirms als Prozent am `.scr` der Szene, Animationen im CSS-Block „Bewegung“, Einblenden im Skript unten. |

Die Originale mit grünem Bildschirm liegen in den Projektdateien unter `website-szenen/`.

## Eine Szene neu machen oder dazunehmen

1. **Foto erzeugen** (Higgsfield, Nano Banana 3, 2K): Gerade von vorn, Bildschirm „perfectly uniform flat chroma-key
   green (#00FF00), no reflections, no text“, keine Personen, keine Schilder, keine Logos. Für den Hero die Box mit
   dem Gehäuse-Bild (`hardware/gehaeuse/1-front.png`) und dem Würfel-Logo als Referenz.
2. **Vorbereiten:** `python3 scripts/szenen-bilder.py foto.png name 1100` (braucht `pip install pillow numpy`).
   Das Skript färbt den Bildschirm dunkel und gibt `left/top/width/height` aus.
3. **Einbauen:** In `index.html` eine `.szene` mit `data-szene="name"`, dem Foto und `<div class="scr" style="…">`
   mit den Werten aus Schritt 2. Die Folien dafür stehen in `SZENEN` in `startseite/szenen.ts`.
4. `npm run build`, `npm test`, bei sichtbaren Änderungen `npm run test:bilder`.

## Tests

`tests/startseite.spec.ts` prüft unter anderem: Der Bildschirm liegt auf dem Fernseher im Foto und steckt in derselben
Ebene wie Foto und Licht (kein Video, das Foto bewegt sich nicht für sich), bei „Bewegung reduzieren“ stehen Zoom und
Licht still, Abschnitte blenden beim Scrollen ein, alle vier Branchen zeigen Fotos mit
echten Folien, der Laptop-Rahmen ist da.
