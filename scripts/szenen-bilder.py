#!/usr/bin/env python3
# Bereitet ein KI-Foto mit grünem Bildschirm für die Startseite vor (assets/szenen/), siehe docs/startseite.md.
#
# Das Foto wird mit grünem Bildschirm erzeugt (Chroma-Grün #00FF00). Dieses Skript
# - findet die grüne Fläche (die größte zusammenhängende Zeilengruppe, damit Spiegelungen nicht mitzählen),
# - färbt sie und ihren grünen Saum fast schwarz (darüber legt die Startseite die echten Folien),
# - entsättigt übrige grelle grüne Spiegelungen (z. B. im Glas einer Theke),
# - speichert WebP in der gewünschten Breite und gibt die Lage des Bildschirms in Prozent aus,
#   so wie sie in index.html an .scr steht (left, top, width, height).
#
# Aufruf: python3 scripts/szenen-bilder.py foto.png name breite [kleine_breite]
# Beispiel: python3 scripts/szenen-bilder.py ~/Downloads/praxis.png praxis 1100
# Braucht: pip install pillow numpy
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def vorbereiten(quelle: str, name: str, breite: int, klein: int = 0):
    ziel = Path(__file__).resolve().parent.parent / 'assets' / 'szenen'
    ziel.mkdir(parents=True, exist_ok=True)
    a = np.asarray(Image.open(quelle).convert('RGB')).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (g > 150) & (g - r > 80) & (g - b > 80)
    zeilen = m.sum(1)
    ok = zeilen > zeilen.max() * .5
    k = int(np.argmax(zeilen)); a0 = a1 = k
    while a0 > 0 and ok[a0 - 1]: a0 -= 1
    while a1 < len(ok) - 1 and ok[a1 + 1]: a1 += 1
    nur = np.zeros_like(m); nur[a0:a1 + 1] = m[a0:a1 + 1]
    ys, xs = np.nonzero(nur)
    H, W = m.shape
    saum = np.zeros_like(m)
    saum[max(0, a0 - 8):a1 + 9, max(0, xs.min() - 8):xs.max() + 9] = True
    saum &= (g - np.maximum(r, b) > 25)
    a[saum] = [12, 14, 13]
    rest = (a[..., 1] - np.maximum(a[..., 0], a[..., 2]) > 55) & (a[..., 1] > 130)
    lum = a[..., 0] * .3 + a[..., 1] * .55 + a[..., 2] * .15
    a[rest] = np.stack([lum * 1.02, lum * .97, lum * .9], -1)[rest].clip(0, 255)
    bild = Image.fromarray(a.astype('uint8'))
    for w, datei in [(breite, f'{name}.webp')] + ([(klein, f'{name}-klein.webp')] if klein else []):
        bild.resize((w, round(w * H / W)), Image.LANCZOS).save(ziel / datei, quality=80, method=6)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    p = lambda v, n: round(100 * v / n, 2)
    print(f'{name}: left:{p(x0, W)}%;top:{p(y0, H)}%;width:{p(x1 - x0, W)}%;height:{p(y1 - y0, H)}%  (Foto {W}x{H})')


if __name__ == '__main__':
    if len(sys.argv) < 4:
        sys.exit(__doc__ or 'Aufruf: python3 scripts/szenen-bilder.py foto.png name breite [kleine_breite]')
    vorbereiten(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 0)
