"""Снимок страницы в реальном Chromium. Используется для визуальной QA-проверки."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8787/")
    parser.add_argument("--out", required=True)
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=1000)
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--lang", default="ru")
    parser.add_argument("--wait", type=int, default=2600)
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(
            viewport={"width": args.width, "height": args.height},
            device_scale_factor=1,
            locale="ru-RU",
            timezone_id="Europe/Moscow",
        )
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.on("console", lambda msg: errors.append(f"console {msg.type}: {msg.text}") if msg.type == "error" else None)
        page.goto(f"{args.url}?lang={args.lang}", wait_until="domcontentloaded", timeout=60_000)
        try:
            page.wait_for_selector(".map-pin", timeout=25_000)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"wait pins: {exc}")
        page.wait_for_timeout(args.wait)
        page.screenshot(path=str(out), full_page=args.full)
        info = page.evaluate(
            """() => ({
              title: document.title,
              lang: document.documentElement.lang,
              bodyScrollWidth: document.body.scrollWidth,
              documentScrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              bodyScrollHeight: document.body.scrollHeight,
              h1: document.querySelector('h1')?.innerText,
              pins: document.querySelectorAll('.map-pin').length,
              visiblePins: [...document.querySelectorAll('.map-pin')].filter(e => {
                const r = e.getBoundingClientRect();
                return r.bottom > 0 && r.top < window.innerHeight;
              }).length,
            })"""
        )
        print(json.dumps({"out": str(out), "info": info, "errors": errors[:25]}, ensure_ascii=False, indent=2))
        browser.close()


if __name__ == "__main__":
    main()
