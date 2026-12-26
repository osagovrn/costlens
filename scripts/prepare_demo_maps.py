"""Собирает офлайн-подложку карты для демо-режима GitHub Pages.

Скачивает тайлы OpenStreetMap (User-Agent, пауза между запросами), склеивает
6×5 тайлов на город и обрезает ровно по центру города. Результат:
public/demo-map-<city>.webp и src/data/demo-maps.json.
"""
from __future__ import annotations

import io
import json
import math
import time
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ZOOM = 12
COLS, ROWS = 6, 5
CROP_W, CROP_H = 1080, 860
UA = "CostLens/1.0 (+https://github.com/osagovrn/costlens)"


def lat_lon_to_global_px(lat: float, lon: float, zoom: int) -> tuple[float, float]:
    n = 2**zoom
    x = (lon + 180.0) / 360.0 * n * 256.0
    lat_r = math.radians(lat)
    y = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n * 256.0
    return x, y


def global_px_to_lat_lon(x: float, y: float, zoom: int) -> tuple[float, float]:
    n = 2**zoom
    lon = x / (n * 256.0) * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / (n * 256.0)))))
    return lat, lon


def fetch_tile(z: int, x: int, y: int) -> Image.Image:
    url = f"https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    last: Exception | None = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(request, timeout=20) as response:
                data = response.read()
            return Image.open(io.BytesIO(data)).convert("RGB")
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.0 + attempt)
    raise RuntimeError(f"tile {z}/{x}/{y}: {last}")


def main() -> None:
    catalog = json.loads((ROOT / "shared" / "catalog.json").read_text(encoding="utf-8"))
    out = {}
    public = ROOT / "public"
    public.mkdir(exist_ok=True)
    for city in catalog["cities"]:
        lat, lng = city["center"]["lat"], city["center"]["lng"]
        gx, gy = lat_lon_to_global_px(lat, lng, ZOOM)
        tile_x, tile_y = gx / 256.0, gy / 256.0
        x0 = round(tile_x - COLS / 2)
        y0 = round(tile_y - ROWS / 2)
        canvas = Image.new("RGB", (COLS * 256, ROWS * 256))
        print(city["id"], "tiles", x0, y0, "center fraction", round(tile_x - x0, 3), round(tile_y - y0, 3))
        for row in range(ROWS):
            for col in range(COLS):
                tile = fetch_tile(ZOOM, x0 + col, y0 + row)
                canvas.paste(tile, (col * 256, row * 256))
                time.sleep(0.18)
        center_in_canvas_x = (tile_x - x0) * 256.0
        center_in_canvas_y = (tile_y - y0) * 256.0
        left = round(center_in_canvas_x - CROP_W / 2)
        top = round(center_in_canvas_y - CROP_H / 2)
        assert left >= 0 and top >= 0 and left + CROP_W <= canvas.width and top + CROP_H <= canvas.height
        cropped = canvas.crop((left, top, left + CROP_W, top + CROP_H))
        file_name = f"demo-map-{city['id']}.webp"
        cropped.save(public / file_name, "WEBP", quality=88, method=6)
        # Границы изображения в координатах карты (центр — ровно center города).
        nw_lat, nw_lng = global_px_to_lat_lon(x0 * 256.0 + left, y0 * 256.0 + top, ZOOM)
        se_lat, se_lng = global_px_to_lat_lon(
            x0 * 256.0 + left + CROP_W, y0 * 256.0 + top + CROP_H, ZOOM
        )
        out[city["id"]] = {
            "file": file_name,
            "bounds": [[round(se_lat, 6), round(nw_lng, 6)], [round(nw_lat, 6), round(se_lng, 6)]],
        }
        print(" ->", file_name, (public / file_name).stat().st_size, "bytes", out[city["id"]]["bounds"])
    target = ROOT / "src" / "data" / "demo-maps.json"
    target.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Wrote", target)


if __name__ == "__main__":
    main()
