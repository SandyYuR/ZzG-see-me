# Capture key UI states for UX audit.
import functools, os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("F5A_SHOTS", ".")) / "ux"
OUT.mkdir(parents=True, exist_ok=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

def capture(browser, url, width, height, base_url=None):
    mobile = width < 600
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=mobile, is_mobile=mobile, color_scheme="dark" if mobile else "light")
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base_url or url) else route.abort())
    page = context.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
    page.goto(url, wait_until="domcontentloaded")
    try:
        expect(page.locator("#theme-qr-meta")).not_to_be_empty(timeout=12000)
    except Exception:
        print("INIT TIMEOUT", width, errors[:4])
        raise
    def shot(name):
        page.screenshot(path=str(OUT / f"{name}-{width}.png"))
    shot("01-initial")
    key = page.locator("#layout-preview [data-preview-row=\"1\"][data-preview-key=\"0\"]").first
    key.tap() if mobile else key.click()
    page.wait_for_timeout(250)
    shot("02-key-inspector")
    # open color section for inspector full view
    colors = page.locator("#inspector-colors summary")
    if colors.count():
        colors.first.click()
        page.wait_for_timeout(150)
    shot("03-inspector-colors")
    for tab, name in [("#tabbtn-layout","layout"),("#tabbtn-theme","theme"),("#tabbtn-popup","popup"),("#tabbtn-icon-theme","icons"),("#tabbtn-symbols","symbols")]:
        btn = page.locator(tab)
        if btn.count():
            btn.first.tap() if mobile else btn.first.click()
            page.wait_for_timeout(300)
            shot("04-tab-" + name)
    page.locator("#tabbtn-layout").first.click()
    more = page.locator("#top-menu-button, #menu-button, [id*=menu]").first
    if more.count():
        try:
            more.click(timeout=1500)
            page.wait_for_timeout(200)
            shot("05-menu")
            page.keyboard.press("Escape")
        except Exception: pass
    context.close()


def capture_lower(browser, url, width, height, base_url):
    mobile = width < 600
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=mobile, is_mobile=mobile, color_scheme="dark" if mobile else "light")
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base_url) else route.abort())
    page = context.new_page()
    page.set_default_timeout(5000)
    page.goto(url, wait_until="domcontentloaded")
    expect(page.locator("#theme-qr-meta")).not_to_be_empty(timeout=12000)
    def shot(name):
        page.screenshot(path=str(OUT / f"{name}-{width}.png"))
    # layout rows area
    rows = page.locator("#layout-rows")
    if rows.count():
        rows.first.scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        shot("10-layout-rows")
    # row settings dialog
    settings = page.locator("#layout-rows .row-settings").first
    if settings.count():
        settings.click()
        page.wait_for_timeout(250)
        shot("11-row-settings")
        page.keyboard.press("Escape")
    # key edit dialog via chip click
    chip = page.locator("#layout-rows .layout-chip").first
    if chip.count():
        chip.click()
        page.wait_for_timeout(300)
        shot("12-chip-editor")
        page.keyboard.press("Escape")
    # theme tab full form
    tab = page.locator("#tabbtn-theme").first
    tab.click()
    page.wait_for_timeout(350)
    form = page.locator("#tab-theme")
    if form.count():
        form.first.scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        shot("13-theme-form")
        # pick a theme swatch if any editable
        sw = page.locator(".theme-card, .theme-swatch, [data-theme-id]").first
        if sw.count():
            try:
                sw.click(timeout=1500)
                page.wait_for_timeout(350)
                shot("14-theme-editing")
            except Exception: pass
    context.close()
def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    base_url = f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=None, executable_path=os.environ["CHROMIUM_PATH"])
        capture(browser, url, 1440, 960, base_url)
        capture(browser, url, 390, 844, base_url)
        capture_lower(browser, url, 1440, 960, base_url)
        capture_lower(browser, url, 390, 844, base_url)
        browser.close()
    server.shutdown()
    print("CAPTURED", len(list(OUT.glob("*.png"))))

main()