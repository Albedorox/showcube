# Startseite: Szenen, Video und Bewegung

Die Startseite (`index.html`) zeigt ShowCube nicht als Zeichnung, sondern in echten Situationen: Fotos von Läden und
Lokalen, auf deren Bildschirmen die echten Player-Folien laufen. Dazu kommen ein kurzes Video im Hero und ruhige
Bewegung beim Scrollen. Stand: 20.12.2026.

## Was der Besucher sieht

- **Hero:** Eine Pizzeria-Wand mit Fernseher, darunter die ShowCube-Box auf dem Regal. Im Hintergrund läuft ein
  8-Sekunden-Video derselben Szene (die Lampe schwingt ins Bild, das Licht atmet). Auf dem Fernseher laufen die echten
  Folien (Mittagskarte, Deal, Bewertungen, Countdown, QR-Code). Ein Handy fliegt herein, ändert einen Preis, die Box
  leuchtet kurz auf, der neue Preis steht im Fernseher. Der Bildschirm wirft einen leichten Schein auf die Wand.
- **Laufband** mit Branchen direkt unter dem Hero.
- **Für wen:** Jede der vier Branchen-Karten hat ein Foto (Imbiss, Modeladen-Schaufenster mit Hochformat-Bildschirm,
  Makler-Schaufenster, Wartezimmer). Auf jedem Bildschirm läuft ein kleiner Player mit Folien der passenden Vorlage.
- **Steuerung per Handy:** Der Panel-Screenshot steckt in einem Laptop-Rahmen, das Handy gleitet beim Hineinscrollen dazu.
- **Bewegung:** Texte im Hero kommen nacheinander herein, Abschnitte und Karten blenden beim Scrollen von unten ein,
  die Symbole der Funktionen zeichnen sich, die Schrittnummern springen auf, Karten heben sich beim Überfahren,
  im Abschluss drehen sich Würfel in den Markenfarben. Oben im Kopf zeigt eine dünne Linie, wie weit man gescrollt hat.
- **Bewegung reduzieren** (Einstellung im Betriebssystem): Kein Video, kein Zoom, nichts fliegt. Alles ist sofort
  sichtbar, die Folien wechseln mit ruhiger Überblendung.

Foto und Video sind mit KI erzeugt, das steht unter dem Hero.

## Wo was liegt

| Datei | Inhalt |
|---|---|
| `assets/szenen/*.webp` | Fotos der Szenen, Bildschirm darin dunkel. `pizzeria-klein.webp` ist die Handy-Größe. |
| `assets/szenen/pizzeria-{800,1280}.{webm,mp4}` | Hero-Video ohne Ton, Bildschirm dunkel. 800 für Handys, 1280 sonst. |
| `startseite/demo.ts` | Hero: Folien, Handy, Preisänderung. |
| `startseite/szenen.ts` | Branchen-Player, Schein des Bildschirms, Start des Videos. |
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

## Video neu machen

Das Video entsteht aus dem Hero-Foto als Start- und Endbild (damit es nahtlos wiederholt), mit ruhiger Kamera und
grünem Bildschirm. Im Probe-Tarif von Higgsfield läuft dafür nur MAGI-2 (Seedance, Wan und Happy Wan sind gesperrt).
Danach den Bildschirm dunkel färben und in beide Größen umwandeln:

```sh
for w in 1280 800; do h=$((w*3/4))
  ffmpeg -i video.mp4 -filter_complex "color=c=0x0c0e0d:s=${w}x${h}:r=25[bg];[0:v]scale=${w}:${h},colorkey=0x00FF00:0.32:0.06[k];[bg][k]overlay=shortest=1,format=yuv420p" \
    -c:v libx264 -preset slow -crf 25 -movflags +faststart -an assets/szenen/pizzeria-$w.mp4
  ffmpeg -i assets/szenen/pizzeria-$w.mp4 -c:v libvpx-vp9 -b:v 0 -crf 38 -an assets/szenen/pizzeria-$w.webm
done
```

Wichtig: Die Kamera darf sich nicht bewegen, sonst liegen die Folien nicht mehr auf dem Fernseher. Vorher ein paar
Einzelbilder ansehen. Das Video lädt erst, wenn die Seite fertig ist, und blendet ein, sobald es läuft. Bei
„Bewegung reduzieren“ oder Datensparmodus bleibt das Foto stehen.

## Tests

`tests/startseite.spec.ts` prüft unter anderem: Der Bildschirm liegt auf dem Fernseher im Foto, das Video läuft und
bleibt bei „Bewegung reduzieren“ stehen, Abschnitte blenden beim Scrollen ein, alle vier Branchen zeigen Fotos mit
echten Folien, der Laptop-Rahmen ist da. Die Bildvergleiche sperren das Video und zeigen das Standbild, weil das
Video unabhängig von der angehaltenen Uhr läuft.
