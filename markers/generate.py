"""Robot ve kutu işaretlerini A4 PDF olarak üretir.

Gerekenler: pip install opencv-contrib-python reportlab  (ve npm ci)
Çalıştırma: python3 markers/generate.py
"""
from pathlib import Path

import cv2
from reportlab.lib.colors import HexColor, black, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).parent
FONTS = ROOT.parent / "node_modules/@expo-google-fonts/onest"
OUT = ROOT / "isaretler-A4.pdf"
DICTIONARY = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
# src/markers.ts ve modules/robot/ios/DengeMarkers.cpp aynı kimlikleri kullanır.
BOX = {0: "Kutu üst", 1: "Kutu ön", 2: "Kutu sağ", 3: "Kutu arka", 4: "Kutu sol"}
ROBOT = {10: "Robot ön", 11: "Robot sağ", 12: "Robot arka", 13: "Robot sol"}
FACES = {**BOX, **ROBOT}
FOREST, INK, MUTED, LINE = map(HexColor, ("#0B3A2D", "#0A241B", "#4A6157", "#9DB0A7"))
W, H = A4


def text(c, x, y, value, size=10, font="Onest", color=INK, center=False):
    c.setFillColor(color)
    c.setFont(font, size)
    (c.drawCentredString if center else c.drawString)(x, y, value)


def marker(c, code, x, y, side):
    """Sol alt köşesi (x, y) olan, vektörel çizilmiş işaret."""
    cells = cv2.aruco.generateImageMarker(DICTIONARY, code, 6)
    step = side / 6
    c.setFillColor(black)
    c.rect(x, y, side, side, stroke=0, fill=1)
    c.setFillColor(white)
    for row in range(6):
        for col in range(6):
            if cells[row][col] < 128:
                continue
            # Komşu beyaz hücreler biraz üst üste biner, arada ince çizgi kalmaz.
            right = 0.3 if cells[row][col + 1] > 127 else 0
            down = 0.3 if cells[row + 1][col] > 127 else 0
            c.rect(x + col * step, y + (5 - row) * step - down, step + right, step + down, stroke=0, fill=1)


def tile(c, code, x, y, side):
    """Kesim çizgili parça. Beyaz kenar en az bir hücre genişliğinde."""
    edge = side / 6
    width, height = side + 2 * edge, side + 2 * edge + 6 * mm
    c.setStrokeColor(LINE)
    c.setLineWidth(0.4)
    c.setDash(2, 2)
    c.rect(x, y, width, height, stroke=1, fill=0)
    c.setDash()
    marker(c, code, x + edge, y + 6 * mm + edge, side)
    text(c, x + 3 * mm, y + 2.6 * mm, f"{FACES[code]} · {code}", 8, "OnestB", MUTED)
    text(c, x + width - 21 * mm, y + 2.6 * mm, f"{side / mm:.0f} mm · üst", 8, color=MUTED)
    c.setFillColor(MUTED)
    p = c.beginPath()
    px, py = x + width - 3.2 * mm, y + 2.4 * mm
    p.moveTo(px - 1.1 * mm, py)
    p.lineTo(px + 1.1 * mm, py)
    p.lineTo(px, py + 2.4 * mm)
    p.close()
    c.drawPath(p, stroke=0, fill=1)


def guide(c):
    c.setFillColor(FOREST)
    c.rect(0, H - 46 * mm, W, 46 * mm, stroke=0, fill=1)
    text(c, 18 * mm, H - 24 * mm, "Robot ve kutu işaretleri", 26, "OnestB", white)
    text(c, 18 * mm, H - 34 * mm, "ÇDTP Denge · ArUco 4×4", 12, color=HexColor("#C5F26A"))

    y = H - 62 * mm
    steps = [
        ("Gerçek boyutta yazdır", "Ölçek %100. “Sayfaya sığdır” kapalı. Mat kâğıt kullan, parlama okumayı bozar."),
        ("Cetvelle kontrol et", "Aşağıdaki çizgi tam 100 mm olmalı. Değilse yazıcı ölçeği yanlıştır."),
        ("Kesik çizgiden kes", "Siyah karenin çevresindeki beyaz boşluğu bırak. İşaret onsuz okunmaz."),
        ("Düz yapıştır", "Kırışık, kıvrım ve üstüne bant olmasın. Küçük üçgen yukarıyı gösterir."),
        ("Tek boy seç", "Yüze sığıyorsa 80 mm, sığmıyorsa 48 mm. Aynı numarayı iki yere yapıştırma."),
    ]
    for i, (head, body) in enumerate(steps, 1):
        text(c, 18 * mm, y, str(i), 15, "OnestB", FOREST)
        text(c, 27 * mm, y, head, 12, "OnestB")
        text(c, 27 * mm, y - 5.4 * mm, body, 10, color=MUTED)
        y -= 14 * mm

    c.setStrokeColor(INK)
    c.setLineWidth(1)
    y -= 1 * mm
    c.line(27 * mm, y, 127 * mm, y)
    for i in range(11):
        c.line((27 + 10 * i) * mm, y, (27 + 10 * i) * mm, y + (4 if i % 5 == 0 else 2.4) * mm)
    text(c, 131 * mm, y - 0.6 * mm, "100 mm", 10, "OnestB")

    def face(x, y, code, w, h):
        c.setStrokeColor(LINE)
        c.setLineWidth(0.8)
        c.rect(x, y, w, h, stroke=1, fill=0)
        marker(c, code, x + (w - 15 * mm) / 2, y + h - 19 * mm, 15 * mm)
        text(c, x + w / 2, y + 3.4 * mm, f"{FACES[code].split()[1]} · {code}", 9, "OnestB", center=True)

    size = 27 * mm
    base = 38 * mm
    text(c, 18 * mm, base + 2 * size + 6 * mm, "İlaç kutusu (açılımı)", 12, "OnestB")
    for i, code in enumerate((4, 1, 2, 3)):
        face(18 * mm + i * size, base, code, size, size)
    face(18 * mm + size, base + size, 0, size, size)
    left = 142 * mm
    text(c, left, base + 2 * size + 6 * mm, "Robot gövdesi", 12, "OnestB")
    for i, code in enumerate((10, 11, 12, 13)):
        face(left + (i % 2) * size, base + (1 - i // 2) * size, code, size, size)
    text(c, 18 * mm, 26 * mm, "Sağ ve sol, robotun kendi sağı ve soludur. Ön, ileri giderken bakan yüzdür.", 10, color=MUTED)
    text(c, 18 * mm, 20 * mm, "Robot işaretini kutunun ve tekerleklerin kapatmadığı bir yere yapıştır.", 10, color=MUTED)
    c.showPage()


def main():
    pdfmetrics.registerFont(TTFont("Onest", FONTS / "400Regular/Onest_400Regular.ttf"))
    pdfmetrics.registerFont(TTFont("OnestB", FONTS / "600SemiBold/Onest_600SemiBold.ttf"))
    c = canvas.Canvas(str(OUT), pagesize=A4, invariant=1)
    c.setTitle("ÇDTP Denge robot ve kutu işaretleri")
    guide(c)

    big = 80 * mm
    width, height = big * 8 / 6, big * 8 / 6 + 6 * mm
    order = [*FACES, 0]  # Son boşlukta kutu üstü yedeği var.
    for page in range(0, len(order), 2):
        for slot, code in enumerate(order[page : page + 2]):
            tile(c, code, (W - width) / 2, H - 20 * mm - (slot + 1) * height - slot * 10 * mm, big)
        c.showPage()

    small = 48 * mm
    width, height = small * 8 / 6, small * 8 / 6 + 6 * mm
    for i, code in enumerate(FACES):
        tile(c, code, (W - 3 * width) / 2 + (i % 3) * width, H - 30 * mm - (i // 3 + 1) * height - (i // 3) * 6 * mm, small)
    c.showPage()
    c.save()
    print(OUT)


if __name__ == "__main__":
    main()
