"""Work out each item picture's colour for the catalogue's Colour sort.

Writes imgs/items/colors.json ({"<file>.webp": [r, g, b]}). Same rule as
pickItemColor() in js/pages/catalog.js: ignore outlines, shadows and white
highlights, take the strongest common hue, or a grey for colourless items.
Run again after adding item pictures:  python3 scripts/item-colors.py
"""
import colorsys
import json
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
ITEMS = ROOT / "imgs" / "items"


def pick(img):
    img = img.convert("RGBA")
    img = img.resize((min(img.width, 100), min(img.height, 100)), Image.BILINEAR)
    buckets = [[0.0, 0.0, 0.0, 0.0] for _ in range(24)]
    opaque = colorful = total = 0
    for r, g, b, a in img.getdata():
        if a < 128:
            continue
        opaque += 1
        total += r + g + b
        mx, mn = max(r, g, b), min(r, g, b)
        s = (mx - mn) / mx if mx else 0
        v = mx / 255
        if s < 0.3 or v < 0.25:
            continue
        colorful += 1
        w = s * v
        hue = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)[0] * 360
        k = buckets[int(hue // 15) % 24]
        k[0] += w; k[1] += r * w; k[2] += g * w; k[3] += b * w
    if not opaque:
        return None
    if colorful >= max(4, opaque * 0.08):
        best = max(range(24), key=lambda k: buckets[k][0] + 0.5 * (buckets[(k - 1) % 24][0] + buckets[(k + 1) % 24][0]))
        w, r, g, b = buckets[best]
        return [round(r / w), round(g / w), round(b / w)]
    grey = round(total / (3 * opaque))
    return [grey, grey, grey]


def main():
    out = {}
    for path in sorted((ITEMS / "t").glob("*.webp")):
        try:
            with Image.open(path) as img:
                color = pick(img)
        except OSError:
            continue
        if color:
            out[path.name] = color
    (ITEMS / "colors.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"{len(out)} item colours written")


if __name__ == "__main__":
    main()
