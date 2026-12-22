// Render the store images from store/screenshots/compose.html:
//   - listing screenshots (1280x800, shared by AMO and Chrome Web Store)
//   - Chrome Web Store small promo tile (440x280)
//   - Chrome Web Store icon (128x128 with 16 px transparent margin around 96x96 artwork)
//
// Uses Python's Playwright with Chromium.
//
//   npm run screenshots
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const composeUrl = pathToFileURL(resolve(ROOT, "store/screenshots/compose.html")).href;

const IMAGES = [
  ["1", 1280, 800, "store/screenshots/screenshot-1.png", false],
  ["2", 1280, 800, "store/screenshots/screenshot-2.png", false],
  ["3", 1280, 800, "store/screenshots/screenshot-3.png", false],
  ["tile", 440, 280, "chrome-web-store/promo-tile-440x280.png", false],
  ["icon", 128, 128, "chrome-web-store/store-icon-128.png", true],
];

const py = `
import json, sys
from playwright.sync_api import sync_playwright

url, specs = sys.argv[1], json.loads(sys.argv[2])
with sync_playwright() as p:
    browser = p.chromium.launch()
    try:
        for shot, w, h, out_file, omit_bg in specs:
            page = browser.new_page(viewport={"width": w, "height": h}, color_scheme="light")
            page.goto(f"{url}?shot={shot}")
            page.wait_for_timeout(250)
            page.screenshot(path=out_file, omit_background=omit_bg)
            page.close()
            print(f"wrote {out_file}")
    finally:
        browser.close()
`;

const specs = IMAGES.map(([shot, w, h, file, omitBg]) => [shot, w, h, resolve(ROOT, file), omitBg]);
execFileSync("python3", ["-c", py, composeUrl, JSON.stringify(specs)], { stdio: "inherit" });
