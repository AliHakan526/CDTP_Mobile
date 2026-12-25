"""Salınım işaretinden uygulama ikonlarını ve açılış görselini üretir.

Gerekenler: pip install pillow. Çalıştırma: python3 scripts/icons.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).parent.parent / "assets/images"
FOREST, NIGHT, LIME = "#0B3A2D", "#061F18", "#C5F26A"


def mark(size, scale, line):
    """Sönen salınım ve ucundaki nokta, ortalanmış, saydam zeminde."""
    n = size * 4
    image = Image.new("RGBA", (n, n))
    draw = ImageDraw.Draw(image)
    unit = n * scale / 100

    def at(x, y):
        return n / 2 + (x - 51) * unit, n / 2 + (y - 42) * unit

    def dot(x, y, r):
        cx, cy = at(x, y)
        draw.ellipse([cx - r * unit, cy - r * unit, cx + r * unit, cy + r * unit], fill=line)

    for i in range(4001):
        t = i / 4000
        dot(12 + t * 74, 50 - 46 * math.exp(-3.1 * t) * math.sin(2 * math.pi * 2 * t), 4.6)
    dot(86, 50, 9)
    return image.resize((size, size), Image.LANCZOS)


def save(name, size, scale, line, back=None):
    image = mark(size, scale, line)
    if back:
        base = Image.new("RGB", (size, size), back)
        base.paste(image, mask=image)
        image = base
    image.save(OUT / name, optimize=True)


save("icon.png", 1024, 0.8, LIME, FOREST)
save("icon-dark.png", 1024, 0.8, LIME, NIGHT)
save("icon-tinted.png", 1024, 0.8, "#FFFFFF", "#000000")
save("splash-icon.png", 1024, 0.96, LIME)
save("android-icon-foreground.png", 512, 0.46, LIME)
save("android-icon-monochrome.png", 432, 0.46, "#FFFFFF")
save("favicon.png", 48, 0.8, LIME, FOREST)
