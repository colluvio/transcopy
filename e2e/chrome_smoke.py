"""Smoke test of the Chrome build in a real Chromium, through the real popup.

    npm run test:chrome
    CHROMIUM_PATH=/path/to/chromium npm run test:chrome

Never contacts live YouTube: https://www.youtube.com/** is intercepted and served from
test/fixtures/. Needs Python's `playwright` with its Chromium; not part of CI.

Two passes run in Chromium:
1. Loads the unmodified `dist/chrome` package and checks that Chrome accepts its manifest
   with zero manifest/runtime errors and opens the popup cleanly.
2. Loads a temporary copy of `dist/chrome` with `host_permissions: ["https://www.youtube.com/*"]`
   added solely to stand in for the `activeTab` toolbar-click grant (which `chrome.action.openPopup()`
   does not synthesize in automated Chromium), and exercises the real popup, `chrome.scripting.executeScript`,
   clipboard writing, `chrome.storage.local`, modern/legacy fixtures, and error paths.
"""

import json
import os
import shutil
import sys
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import BrowserContext, Page, Route, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist" / "chrome"
FIXTURES = ROOT / "test" / "fixtures"
CHROMIUM = os.environ.get("CHROMIUM_PATH")  # default: Playwright's bundled Chromium
SENTINEL = "clipboard-sentinel-not-a-transcript"


def find_chromium(default_path: str) -> str:
    if CHROMIUM:
        return CHROMIUM
    if Path(default_path).exists():
        return default_path
    cache = Path.home() / ".cache" / "ms-playwright"
    candidates = sorted(cache.glob("chromium-*/chrome-linux*/chrome"), reverse=True)
    if candidates:
        return str(candidates[0])
    return default_path


def serve_youtube(route: Route) -> None:
    parts = urlsplit(route.request.url)
    if parts.path == "/watch":
        video_id = parse_qs(parts.query).get("v", [""])[0]
        if video_id == "TESTVIDEO01":
            html = (FIXTURES / "modern.html").read_text("utf-8")
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
            return
        if video_id == "TESTVIDEO02":
            html = (FIXTURES / "legacy.html").read_text("utf-8")
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
            return
        if video_id == "NOTRANSCRIPT":
            html = (
                "<!doctype html><html><body>"
                '<ytd-watch-flexy video-id="NOTRANSCRIPT"></ytd-watch-flexy>'
                "</body></html>"
            )
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
            return
    route.fulfill(status=200, content_type="text/html; charset=utf-8", body="<h1>YouTube Home</h1>")


class Popup:
    """The open action popup, controlled over CDP."""

    def __init__(self, browser: "Browser", target_id: str) -> None:
        self.browser = browser
        self.replies: dict[int, Any] = {}
        self.cdp = browser.cdp
        self.cdp.on("Target.receivedMessageFromTarget", self._receive)
        attached = self.cdp.send("Target.attachToTarget", {"targetId": target_id, "flatten": False})
        self.session = attached["sessionId"]

    def _receive(self, event: dict[str, Any]) -> None:
        if event["sessionId"] == self.session:
            message = json.loads(event["message"])
            self.replies[message.get("id", 0)] = message

    def eval(self, expression: str, await_promise: bool = False) -> Any:
        number = len(self.replies) + 1000
        params = {
            "expression": expression,
            "returnByValue": True,
            "userGesture": True,
            "awaitPromise": await_promise,
        }
        message = json.dumps({"id": number, "method": "Runtime.evaluate", "params": params})
        self.cdp.send("Target.sendMessageToTarget", {"sessionId": self.session, "message": message})
        reply = self.browser.wait_for("CDP reply", lambda: self.replies.get(number))
        if "exceptionDetails" in reply.get("result", {}):
            raise RuntimeError(f"Popup eval failed: {reply['result']['exceptionDetails']}")
        return reply.get("result", {}).get("result", {}).get("value")

    def wait_status(self, previous: str | None = None) -> tuple[str, str]:
        """Wait until the popup finishes copying and sets data-kind='ok' or 'error'."""

        def read() -> tuple[str, str] | None:
            res = self.eval(
                "(() => { const el = document.getElementById('status'); "
                "const btn = document.getElementById('copy'); "
                "return el && btn ? [el.dataset.kind || '', el.textContent || '', btn.disabled] : null; })()"
            )
            if isinstance(res, list) and not res[2] and res[0] in ("ok", "error") and res[1]:
                if previous is None or res[1] != previous:
                    return (str(res[0]), str(res[1]))
            return None

        return self.browser.wait_for("popup status", read)

    def wait_clipboard_change(self, previous: str) -> str:
        def read() -> str | None:
            current = self.read_clipboard()
            return current if current != previous else None

        return str(self.browser.wait_for("clipboard update", read))

    def toggle(self, checkbox_id: str) -> None:
        self.eval(f"document.getElementById({json.dumps(checkbox_id)}).click()")

    def read_clipboard(self) -> str:
        return str(self.eval("navigator.clipboard.readText()", await_promise=True))

    def write_clipboard(self, text: str) -> None:
        self.eval(f"navigator.clipboard.writeText({json.dumps(text)})", await_promise=True)


class Browser:
    def __init__(self, context: BrowserContext) -> None:
        self.context = context
        self.home = context.pages[0]
        chromium = context.browser
        if chromium is None:
            raise RuntimeError("Playwright gave no browser handle")
        self.cdp = chromium.new_browser_cdp_session()
        self.home.goto("chrome://extensions")
        info = self.home.evaluate(
            """async () => {
              await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
              const list = await chrome.developerPrivate.getExtensionsInfo();
              return list.find((e) => e.name === "Transcopy");
            }"""
        )
        if not info:
            raise RuntimeError("Transcopy extension did not load in Chromium")
        self.extension_info = info
        self.extension_id = str(info["id"])
        self.helper: Page | None = None

    def wait_for(self, what: str, probe: Callable[[], Any], seconds: float = 15) -> Any:
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            found = probe()
            if found:
                return found
            self.home.wait_for_timeout(100)
        raise AssertionError(f"timed out waiting for {what}")

    def ensure_helper(self) -> Page:
        if self.helper is None or self.helper.is_closed():
            self.helper = self.context.new_page()
            self.helper.goto(f"chrome-extension://{self.extension_id}/popup/popup.html?helper")
        return self.helper

    def evaluate(self, expression: str) -> Any:
        return self.ensure_helper().evaluate(expression)

    def popup_target(self) -> str | None:
        for target in self.cdp.send("Target.getTargets")["targetInfos"]:
            if target["url"] == f"chrome-extension://{self.extension_id}/popup/popup.html":
                return str(target["targetId"])
        return None

    def open_popup(self, tab: Page) -> Popup:
        """Open the action popup over `tab`."""
        self.evaluate("() => true")
        tab.bring_to_front()
        self.evaluate("async () => { await chrome.action.openPopup(); }")
        target = self.wait_for("the popup", self.popup_target, seconds=5)
        return Popup(self, target)

    def close_popup(self) -> None:
        target = self.popup_target()
        if target:
            self.cdp.send("Target.closeTarget", {"targetId": target})
            self.wait_for("the popup to close", lambda: self.popup_target() is None)


def check(label: str, ok: object, detail: str = "") -> None:
    suffix = f" — {detail}" if detail else ""
    print(("ok    " if ok else "FAIL  ") + label + suffix, flush=True)
    if not ok:
        sys.exit(1)


def launch(p: Any, profile: str, ext_dir: Path) -> BrowserContext:
    env = {**os.environ, "XDG_CONFIG_HOME": profile, "XDG_CACHE_HOME": profile}
    context = p.chromium.launch_persistent_context(
        profile,
        executable_path=find_chromium(p.chromium.executable_path),
        headless=False,
        env=env,
        args=[
            "--headless=new",
            f"--disable-extensions-except={ext_dir}",
            f"--load-extension={ext_dir}",
        ],
    )
    context.grant_permissions(["clipboard-read", "clipboard-write"])
    return context


def check_unmodified_package(p: Any, expected_version: str) -> None:
    with tempfile.TemporaryDirectory() as profile:
        context = launch(p, profile, DIST)
        try:
            print("Chromium", context.browser.version if context.browser else "")
            browser = Browser(context)
            check(
                f"unmodified dist/chrome loads version {expected_version} with no manifest or runtime errors",
                browser.extension_info["version"] == expected_version
                and not browser.extension_info.get("manifestErrors")
                and not browser.extension_info.get("runtimeErrors"),
                json.dumps(
                    {
                        "version": browser.extension_info["version"],
                        "manifestErrors": browser.extension_info.get("manifestErrors"),
                        "runtimeErrors": browser.extension_info.get("runtimeErrors"),
                    }
                ),
            )
            page = context.new_page()
            page.goto("about:blank")
            popup = browser.open_popup(page)
            kind, status = popup.wait_status()
            check("unmodified popup opens and reports NOT_A_VIDEO on non-YouTube tabs", kind == "error" and "Open a YouTube video page" in status, status)
            browser.close_popup()
        finally:
            context.close()


def check_end_to_end(p: Any) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        ext_copy = Path(tmp) / "chrome-test-ext"
        shutil.copytree(DIST, ext_copy)
        manifest_path = ext_copy / "manifest.json"
        manifest = json.loads(manifest_path.read_text("utf-8"))
        manifest["host_permissions"] = ["https://www.youtube.com/*"]
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", "utf-8")

        profile = str(Path(tmp) / "profile")
        os.makedirs(profile, exist_ok=True)
        context = launch(p, profile, ext_copy)
        try:
            context.route("https://www.youtube.com/**", serve_youtube)
            browser = Browser(context)
            yt = context.new_page()

            # 1. Non-video YouTube page
            yt.goto("https://www.youtube.com/")
            popup = browser.open_popup(yt)
            kind, status = popup.wait_status()
            check("youtube.com home reports NOT_A_VIDEO", kind == "error" and "Open a YouTube video page" in status, status)
            browser.close_popup()

            # 2. Modern YouTube watch page: default options (details=true, timestamps=false)
            yt.goto("https://www.youtube.com/watch?v=TESTVIDEO01")
            popup = browser.open_popup(yt)
            kind, status = popup.wait_status()
            check("modern fixture copies on popup open", kind == "ok" and status == "Copied 6 segments (up to 13:29).", status)
            copied = popup.read_clipboard()
            lines = copied.split("\n")
            check(
                "copied text starts with video details header",
                lines[:6]
                == [
                    "Title: How rivers carry sand",
                    "URL: https://www.youtube.com/watch?v=TESTVIDEO01",
                    "Channel: River Lab",
                    "Published: 2026-03-07",
                    "",
                    "Transcript:",
                ],
                repr(lines[:6]),
            )
            check(
                "copied text has 6 clean transcript lines without a11y labels",
                len(lines) == 12
                and lines[6] == "All right. Today we look at how a river carries sand downstream."
                and lines[8] == "So I'm going to pour the water now."
                and "minute" not in copied,
            )

            # 3. Toggle timestamps on -> re-copies with [MM:SS]
            popup.toggle("timestamps")
            copied_ts = popup.wait_clipboard_change(copied)
            kind, status = popup.wait_status()
            check(
                "toggling timestamps re-copies with [MM:SS] labels",
                kind == "ok" and "[00:00] All right." in copied_ts and "[01:08] So I'm going to pour" in copied_ts,
            )

            # 4. Toggle details off -> re-copies transcript only and persists in storage
            popup.toggle("details")
            copied_only = popup.wait_clipboard_change(copied_ts)
            kind, status = popup.wait_status()
            check(
                "unticking details copies transcript alone with timestamps",
                kind == "ok"
                and copied_only.startswith("[00:00] All right.")
                and "Title:" not in copied_only
                and len(copied_only.split("\n")) == 6,
            )
            stored = browser.evaluate("() => chrome.storage.local.get(['timestamps', 'details'])")
            check(
                "checkbox preferences persist in chrome.storage.local",
                stored == {"timestamps": True, "details": False},
                repr(stored),
            )
            browser.close_popup()

            # 5. Legacy hour-long Spanish video remembers preferences ([HH:MM:SS], no details) and shows language
            yt.goto("https://www.youtube.com/watch?v=TESTVIDEO02")
            popup = browser.open_popup(yt)
            kind, status = popup.wait_status()
            check(
                "legacy fixture copies with language label and remembered options",
                kind == "ok" and status == "Copied 3 segments (up to 1:02:03) · Spanish (auto-generated).",
                status,
            )
            legacy_text = popup.read_clipboard()
            check(
                "legacy hour-long copy uses [HH:MM:SS] without header",
                legacy_text
                == "[00:00:02] Hola a todos y bienvenidos.\n"
                "[00:59:58] Hoy hablamos de sedimentos.\n"
                "[01:02:03] Hasta la próxima.",
                repr(legacy_text),
            )

            # 6. Video with no transcript leaves clipboard untouched
            popup.write_clipboard(SENTINEL)
            browser.close_popup()
            yt.goto("https://www.youtube.com/watch?v=NOTRANSCRIPT")
            popup = browser.open_popup(yt)
            kind, status = popup.wait_status()
            check("missing transcript reports NO_TRANSCRIPT", kind == "error" and "doesn't offer a transcript" in status, status)
            check("missing transcript leaves clipboard untouched", popup.read_clipboard() == SENTINEL)
            browser.close_popup()
        finally:
            context.close()


def main() -> None:
    if not (DIST / "manifest.json").exists():
        print(f"Missing {DIST / 'manifest.json'}. Run `node scripts/build.mjs --target=chrome` first.", file=sys.stderr)
        sys.exit(2)

    expected_version = json.loads((ROOT / "package.json").read_text("utf-8"))["version"]
    with sync_playwright() as p:
        check_unmodified_package(p, expected_version)
        check_end_to_end(p)


if __name__ == "__main__":
    main()
