"""Опциональный E2E-сценарий в Playwright. Требует `pip install playwright` и Chromium.

Запускает отдельный API на временной БД, проверяет три ширины и полный поток:
пример чека -> OCR -> проверка -> точка на карте -> публикация.
В ограниченной песочнице DSH запуск Chromium через pipe может быть запрещён.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.parse
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8791
BASE = f"http://127.0.0.1:{PORT}"


def wait_for_health(timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE}/api/health", timeout=2) as response:
                if response.status == 200:
                    return
        except Exception:  # noqa: BLE001
            time.sleep(0.4)
    raise RuntimeError("API did not start")


def main() -> int:
    out = ROOT / "qa-output"
    out.mkdir(exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="costlens-e2e-"))
    env = os.environ.copy()
    env.update(
        {
            "PORT": str(PORT),
            "HOST": "127.0.0.1",
            "DB_PATH": str(tmp / "e2e.sqlite"),
            "SEED_DEMO": "1",
            "NODE_ENV": "development",
            "STATIC_DIR": str(ROOT / "dist"),
        }
    )
    server = subprocess.Popen(
        ["node", "server/index.mjs"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    try:
        wait_for_health()
        with sync_playwright() as p:
            browser = p.chromium.launch()
            context = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow")
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            for width, height in [(1440, 1000), (768, 1024), (390, 844)]:
                page.set_viewport_size({"width": width, "height": height})
                page.goto(f"{BASE}/?lang=ru", wait_until="domcontentloaded")
                page.wait_for_selector(".map-pin", timeout=30_000)
                page.wait_for_timeout(1200)
                page.screenshot(path=str(out / f"e2e-{width}.png"), full_page=True)
                over = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                if over > 1:
                    raise AssertionError(f"horizontal overflow at {width}px: {over}px")

            page.set_viewport_size({"width": 1440, "height": 1000})
            page.goto(f"{BASE}/?lang=ru", wait_until="domcontentloaded")
            page.wait_for_selector(".map-pin", timeout=30_000)
            page.get_by_role("button", name="Попробовать пример", exact=True).click()
            page.wait_for_selector("text=Сверьте с чеком", timeout=120_000)
            assert page.get_by_label("Категория", exact=True).input_value() == "fuel"
            assert page.get_by_label("Что именно", exact=True).input_value() == "ai95"
            assert page.get_by_label("Итого по чеку, ₽", exact=True).input_value() == "2336"
            assert page.get_by_label(re.compile("^Объём / площадь / период")).input_value() == "40"
            page.get_by_label("Адрес дома или АЗС", exact=True).fill("улица Тестовая, 1")
            page.get_by_role("button", name="Указать на карте", exact=True).click()
            page.wait_for_selector(".picker-map", timeout=10_000)
            page.wait_for_timeout(500)
            box = page.locator(".picker-map").bounding_box()
            assert box
            page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            page.get_by_role("button", name="Выбрать эту точку", exact=True).click()
            page.get_by_label(re.compile("^Я сверил")).check()
            page.get_by_role("button", name="Опубликовать анонимно", exact=True).click()
            page.wait_for_selector("text=Готово. Чек учтён", timeout=20_000)
            data = json.loads(
                urllib.request.urlopen(
                    f"{BASE}/api/records?q=" + urllib.parse.quote("Тестовая"), timeout=5
                ).read().decode("utf-8")
            )
            assert any(r["address"] == "улица Тестовая, 1" and not r["demo"] for r in data["records"])
            print(json.dumps({"ok": True, "errors": errors, "screenshots": ["e2e-1440.png", "e2e-768.png", "e2e-390.png"]}))
            browser.close()
        return 0
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"E2E failed: {exc}", file=sys.stderr)
        sys.exit(1)
