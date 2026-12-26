"""Рисует вымышленный пример чека для проверки OCR. Все персональные данные — тестовые."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "sample-receipt.png"

W, H = 900, 1260
paper = Image.new("RGB", (W, H), "#fbfaf6")
draw = ImageDraw.Draw(paper)

REGULAR = "C:/Windows/Fonts/consola.ttf"
BOLD = "C:/Windows/Fonts/consolab.ttf"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(BOLD if bold else REGULAR, size)


def centered(text: str, y: int, f: ImageFont.FreeTypeFont, fill: str = "#141414") -> int:
    box = draw.textbbox((0, 0), text, font=f)
    x = (W - (box[2] - box[0])) // 2
    draw.text((x, y), text, font=f, fill=fill)
    return y + (box[3] - box[1])


draw.rectangle((34, 30, W - 34, H - 30), outline="#c9c5bc", width=2)
centered("ПРИМЕР ЧЕКА", 62, font(46, True))
centered("НЕ РЕАЛЬНЫЙ ДОКУМЕНТ · ТОЛЬКО ДЛЯ ПРОВЕРКИ OCR", 126, font(23, True), "#4e4e4e")
draw.line((86, 176, W - 86, 176), fill="#555555", width=2)

centered("АЗС «СЕВЕР»", 200, font(37, True))
centered("Москва, проспект Мира, 42", 252, font(30))
centered("Кассовый чек № 0042", 292, font(28))
draw.line((86, 346, W - 86, 346), fill="#777777", width=1)

rows = [
    ("Дата: 20.12.2026", "Время: 14:35"),
    ("АИ-95", "58,40 ₽/л"),
    ("Количество", "40,000 л"),
    ("Цена за литр", "58,40 ₽"),
]
y = 368
for left, right in rows:
    draw.text((92, y), left, font=font(31, bold=(left == "АИ-95" or left.startswith("Дата"))), fill="#141414")
    box = draw.textbbox((0, 0), right, font=font(31, bold=True))
    draw.text((W - 92 - (box[2] - box[0]), y), right, font=font(31, bold=True), fill="#141414")
    y += 54

draw.line((86, 618, W - 86, 618), fill="#555555", width=2)
draw.text((92, 642), "ИТОГО К ОПЛАТЕ", font=font(36, True), fill="#141414")
pay = "2 336,00 ₽"
pay_box = draw.textbbox((0, 0), pay, font=font(39, True))
draw.text((W - 92 - (pay_box[2] - pay_box[0]), 638), pay, font=font(39, True), fill="#141414")

draw.text((92, 710), "Оплата картой", font=font(29), fill="#303030")
paid = "2 336,00 ₽"
paid_box = draw.textbbox((0, 0), paid, font=font(29))
draw.text((W - 92 - (paid_box[2] - paid_box[0]), 710), paid, font=font(29), fill="#303030")
draw.line((86, 770, W - 86, 770), fill="#777777", width=1)

personal = [
    "Покупатель: Иванов Иван",
    "Телефон: +7 999 000-00-00",
    "Карта: 4111 1111 1111 1111",
    "Адрес: проспект Мира, 42, кв. 15",
]
y = 796
for line in personal:
    draw.text((92, y), line, font=font(28), fill="#3d3d3d")
    y += 45

draw.line((86, 1006, W - 86, 1006), fill="#777777", width=1)
centered("СПАСИБО ЗА ПОКУПКУ!", 1034, font(32, True))
centered("Это вымышленный пример. Личные данные в нём тестовые.", 1090, font(23), "#5a5a5a")
centered("Фото и текст не покидают ваш браузер.", 1128, font(23), "#5a5a5a")

OUT.parent.mkdir(parents=True, exist_ok=True)
paper.save(OUT, "PNG", optimize=True)
print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")
