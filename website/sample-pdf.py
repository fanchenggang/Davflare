"""Refresh the checked-in demo samples on Windows with Python and reportlab.

Run from the repository root after editing the website locale catalogs.
The website build copies these assets and needs no Python installation.
"""
import json
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

base = Path(__file__).parent
fonts = {"zh-TW": "msjh.ttc", "ko": "malgun.ttf", "ja": "YuGothM.ttc", "de": "arial.ttf", "ru": "arial.ttf"}


def create(locale, font):
    copy = json.loads((base / "locales" / f"{locale}.json").read_text(encoding="utf-8"))["site"]
    pdfmetrics.registerFont(TTFont(locale, "C:/Windows/Fonts/" + font))
    page = canvas.Canvas(str(base / "samples" / f"{locale}.pdf"), pagesize=(612, 792), invariant=1)
    page.setTitle("Davflare · " + copy["demoTitle"])
    page.setAuthor("Davflare")
    page.setFillColor(HexColor("#fdfcf9"))
    page.rect(0, 0, 612, 792, fill=1, stroke=0)
    ink, orange = "#202329", "#af400b"

    def line(y, text, size, color):
        assert pdfmetrics.stringWidth(text, locale, size) <= 500, (locale, text)
        page.setFont(locale, size)
        page.setFillColor(HexColor(color))
        page.drawString(56, y, text)

    line(716, "DAVFLARE   /   01", 15, orange)
    first, second = copy["hero"].split("|")
    for y, title, color in [(578, first, ink), (497, second, orange)]:
        size = min(67, 495 / pdfmetrics.stringWidth(title, locale, 1))
        line(y, title, size, color)

    y = 390
    words = copy["demoIntro"].split(" ") if locale in ("de", "ru", "ko") else list(copy["demoIntro"])
    sep = " " if locale in ("de", "ru", "ko") else ""
    current = ""
    for word in words:
        addition = current + sep + word if current else word
        if pdfmetrics.stringWidth(addition, locale, 20) > 480:
            line(y, current, 20, ink)
            current, y = word, y - 32
        else:
            current = addition
    line(y, current, 20, ink)
    page.setStrokeColor(HexColor("#e3e2dc"))
    page.line(56, 115, 556, 115)
    line(72, "davflare.com", 14, ink)
    page.save()


(base / "samples").mkdir(exist_ok=True)
for locale, font in fonts.items():
    create(locale, font)
