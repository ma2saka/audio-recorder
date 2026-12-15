#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.64.1"]
# ///
"""録音・再読込・失敗時・3分制限を検証する。使い方: uv run tests/browser.py"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
(ROOT / "artifacts").mkdir(exist_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://localhost:{server.server_port}"
errors: list[str] = []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(chromium_sandbox=True, args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        ])
        context = browser.new_context(viewport={"width": 390, "height": 844})
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        expect(page.locator("#record")).to_be_enabled()
        page.screenshot(path=str(ROOT / "artifacts/mobile-empty.png"), full_page=True)
        page.get_by_role("button", name="録音する", exact=True).click()
        expect(page.locator("#record")).to_have_text("停止して保存")
        page.wait_for_timeout(1200)
        page.locator("#record").click()
        expect(page.locator("#count")).to_have_text("1件")
        page.reload()
        expect(page.locator("#count")).to_have_text("1件")
        page.locator("audio").evaluate("audio => audio.play()")
        page.wait_for_function("document.querySelector('audio').currentTime > 0")
        assert page.locator(".filename").inner_text().endswith(".webm")
        page.screenshot(path=str(ROOT / "artifacts/mobile-saved.png"), full_page=True)

        # Advance the deadline while MediaRecorder itself uses the real audio device clock.
        page.clock.install()
        page.locator("#record").click()
        expect(page.locator("#record")).to_have_text("停止して保存")
        page.wait_for_timeout(1100)
        page.clock.fast_forward(180_000)
        expect(page.locator("#count")).to_have_text("2件")
        expect(page.locator("#status")).to_contain_text("3分")
        expect(page.locator("#remaining")).to_have_text("0:00")

        page.evaluate("""() => {
          window.originalTransaction = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function(...args) {
            if (args[1] === 'readwrite') throw new DOMException('Full', 'QuotaExceededError');
            return window.originalTransaction.apply(this, args);
          };
        }""")
        page.locator("#record").click()
        expect(page.locator("#record")).to_have_text("停止して保存")
        page.wait_for_timeout(1100)
        page.locator("#record").click()
        expect(page.locator("#retry")).to_be_visible()
        expect(page.locator("#status")).to_contain_text("IndexedDB")
        expect(page.locator("#status")).to_contain_text("QuotaExceededError")
        expect(page.locator("#status")).to_contain_text("Full")
        expect(page.locator("#opfs")).to_be_enabled()
        expect(page.locator("#record")).to_be_disabled()
        page.evaluate("IDBDatabase.prototype.transaction = window.originalTransaction")
        page.locator("#retry").click()
        expect(page.locator("#count")).to_have_text("3件")
        expect(page.locator("#retry")).to_be_hidden()

        page.locator('label[for="opfs"]').click()
        page.locator("#record").click()
        expect(page.locator("#record")).to_have_text("停止して保存")
        expect(page.locator("#idb")).to_be_disabled()
        page.wait_for_timeout(1200)
        page.locator("#record").click()
        expect(page.locator("#count")).to_have_text("4件")
        page.reload()
        expect(page.locator("#opfs")).to_be_checked()
        expect(page.locator(".metadata").first).to_contain_text("OPFS")
        expect(page.locator(".metadata").last).to_contain_text("IndexedDB")
        page.locator('label[for="idb"]').click()
        expect(page.locator("#count")).to_have_text("4件")
        page.locator("audio").first.evaluate("audio => audio.play()")
        page.wait_for_function("document.querySelector('audio').currentTime > 0")

        for ua, supports, label in [
            ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) Version/18.4 Mobile Safari/604.1", True, "Mobile Safari"),
            ("Mozilla/5.0 (Linux; Android 15) Chrome/135.0 Mobile Safari/537.36", True, "Chrome"),
            ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) Version/18.3 Mobile Safari/604.1", False, "Mobile Safari"),
        ]:
            mobile = browser.new_context(user_agent=ua)
            if not supports:
                mobile.add_init_script("MediaRecorder.isTypeSupported = () => false")
            tab = mobile.new_page()
            tab.goto(url)
            expect(tab.locator("#browser")).to_contain_text(label)
            if supports:
                expect(tab.locator("#record")).to_be_enabled()
            else:
                expect(tab.locator("#status")).to_contain_text("Opus録音に対応していません")
                expect(tab.locator("#record")).to_be_disabled()
            mobile.close()

        denied = browser.new_context()
        denied.add_init_script("""navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException('Denied', 'NotAllowedError');
        }""")
        tab = denied.new_page()
        tab.goto(url)
        tab.locator("#record").click()
        expect(tab.locator("#status")).to_contain_text("マイクの使用が許可されていません")
        expect(tab.locator("#record")).to_be_enabled()
        denied.close()
        browser.close()
        assert not errors, errors
        print("PASS: recording, playback, persistence, 3-minute deadline, save retry, browser policies, permission denial")
finally:
    server.shutdown()
    server.server_close()
