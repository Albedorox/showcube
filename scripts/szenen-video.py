#!/usr/bin/env python3
# Macht aus einem KI-Video der Hero-Szene ein Video, in dem sich nur der Dampf bewegt (siehe docs/startseite.md).
#
# Warum: KI-Videos verändern Wand, Pflanze und Licht ein wenig von Bild zu Bild. Der Bildschirm der Startseite
# liegt als feste Ebene darüber, dann sieht man, dass er nur aufgelegt ist. Darum nimmt dieses Skript für jedes Bild
# das fertige Foto (assets/szenen/pizzeria.webp) und übernimmt aus dem Video nur, was heller und farbloser ist als
# das Foto, also Dampf. Wand, Fernseher, Regal, Box und Pflanze sind in jedem Bild genau das Foto.
#
# Ablauf:
# - Der grüne Bildschirm im Video legt fest, welcher Ausschnitt dem Foto entspricht (Lage wie .stage .scr).
#   Bewegt sich der grüne Bildschirm zwischen den Bildern, bricht das Skript ab: dann ist die Kamera nicht ruhig.
# - Dampf darf nur unterhalb des Fernsehers erscheinen und läuft nach oben weich aus.
# - Ergebnis: assets/szenen/pizzeria-film.mp4 und .webm (ohne Ton, Endlosschleife).
#
# Aufruf: python3 scripts/szenen-video.py video.mp4
# Braucht: pip install pillow numpy, dazu ffmpeg.
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

# Lage des Bildschirms im Foto, so wie in index.html an .stage .scr (Anteile von Breite und Höhe).
SCR = (0.119, 0.0597, 0.7745, 0.5702)
BREITE, HOEHE = 1280, 960
DAMPF = 1.8


def gruen(a):
    return (a[..., 1] > 150) & (a[..., 1].astype(int) - a[..., 0] > 80) & (a[..., 1].astype(int) - a[..., 2] > 80)


def kasten(m):
    sp, ze = m.sum(0), m.sum(1)
    xs = np.nonzero(sp > sp.max() * .5)[0]
    ys = np.nonzero(ze > ze.max() * .5)[0]
    return xs.min(), xs.max() + 1, ys.min(), ys.max() + 1


def groesse(video):
    aus = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                   'stream=width,height', '-of', 'csv=p=0', video], text=True)
    w, h = aus.strip().split(',')
    return int(w), int(h)


def bilder(video, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', video, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(w * h * 3)
        if len(b) < w * h * 3:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)


def main(video):
    ziel = Path(__file__).resolve().parent.parent / 'assets' / 'szenen'
    w, h = groesse(video)
    erstes = np.frombuffer(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', video, '-frames:v', '1', '-f', 'rawvideo',
                                                    '-pix_fmt', 'rgb24', '-']), np.uint8).reshape(h, w, 3)
    x0, x1, y0, y1 = kasten(gruen(erstes))
    cw = (x1 - x0) / SCR[2]
    ch = cw * HOEHE / BREITE
    links, oben = x0 - SCR[0] * cw, y0 - SCR[1] * ch
    ausschnitt = (links, oben, links + cw, oben + ch)
    if links < 0 or oben < 0 or links + cw > w or oben + ch > h:
        sys.exit('Der Ausschnitt des Fotos passt nicht ins Video.')

    foto = np.asarray(Image.open(ziel / 'pizzeria.webp').convert('RGB').resize((BREITE, HOEHE), Image.LANCZOS))
    fotof = foto.astype(np.float32)
    lum_foto = fotof @ np.float32([.3, .55, .15])
    # Dampf nur unter dem Fernseher, nach oben weich auslaufend (0 bis 1 % unter der Unterkante, voll ab 9 %).
    y = np.arange(HOEHE, dtype=np.float32)[:, None] / HOEHE
    unten = SCR[1] + SCR[3]
    hoehe = np.clip((y - unten - .01) / .08, 0, 1)
    hoehe = hoehe * hoehe * (3 - 2 * hoehe)

    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{BREITE}x{HOEHE}',
                           '-r', '25', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p',
                           '-movflags', '+faststart', '-an', str(ziel / 'pizzeria-film.mp4')], stdin=subprocess.PIPE)
    n = 0
    for a in bilder(video, w, h):
        if kasten(gruen(a)) != (x0, x1, y0, y1):
            ff.kill()
            sys.exit(f'Bild {n}: Der grüne Bildschirm hat sich bewegt, die Kamera ist nicht ruhig.')
        b = np.asarray(Image.fromarray(a).resize((BREITE, HOEHE), Image.LANCZOS, box=ausschnitt)).astype(np.float32)
        lum = b @ np.float32([.3, .55, .15])
        satt = b.max(-1) - b.min(-1)
        heller = np.clip((lum - lum_foto - 2) / 10, 0, 1)
        grau = np.clip((60 - satt) / 30, 0, 1)
        alpha = Image.fromarray((heller * grau * hoehe * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))
        al = np.asarray(alpha).astype(np.float32)[..., None] / 255
        # Dampf etwas kräftiger als im Video, damit er auch im kleinen Hero zu sehen ist.
        aus = fotof + al * (b - fotof) * DAMPF
        ff.stdin.write(aus.clip(0, 255).astype(np.uint8).tobytes())
        n += 1
    ff.stdin.close()
    ff.wait()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(ziel / 'pizzeria-film.mp4'), '-c:v', 'libvpx-vp9',
                    '-b:v', '0', '-crf', '36', '-row-mt', '1', '-an', str(ziel / 'pizzeria-film.webm')], check=True)
    print(f'{n} Bilder, Ausschnitt {tuple(round(v, 1) for v in ausschnitt)}, Bildschirm im Video {x0}-{x1} x {y0}-{y1}')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('Aufruf: python3 scripts/szenen-video.py video.mp4')
    main(sys.argv[1])
