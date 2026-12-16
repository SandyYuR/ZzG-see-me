"""Real browser round trips for rich popup profiles, long press and toolbar folders."""
import copy
import functools
import json
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def upload(page, selector, value, name="fixture.json"):
    page.locator(selector).set_input_files({"name": name, "mimeType": "application/json", "buffer": json.dumps(value, ensure_ascii=False).encode()})

def fixture():
    return {"selected": "work", "marker": {"future": True}, "definitions": {"actions": {"copy": {"type": "edit", "action": "copy"}}, "macros": {"tools": ["copy", {"type": "app", "id": "js_app:js:calc/calc"}]}}, "profiles": {"work": {"keep": 42, "definitions": {"keys": {"menu": {"label": "工具", "tap": {"macro": "tools"}}}}, "schemas": {"default": {"q": ["基准"], "a": {"normal": ["a"], "shifted": ["A"]}}, "luna": {"q": {"normal": ["方案"], "shifted": ["SHIFT"], "futureState": 9}, "off": {"shifted": None}, "empty": {"normal": []}, "rich": {"normal": [{"ref": "menu", "future": {"keep": 1}}], "shifted": [{"type": "app", "command": "expand_toolbar", "container": "a"}]}}}}, "personal": {"schemas": {"default": {"x": ["personal"]}}}}}

def data(page):
    return json.loads(page.locator("#popup-json").input_value())

def prompt(page, value):
    page.once("dialog", lambda dialog: dialog.accept(value))

def row(page, key):
    return page.locator("#popup-entry-list .popup-entry-row").filter(has=page.locator(".popup-entry-key").filter(has_text=key))

def run(browser, url, width, height):
    context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=width < 600, has_touch=width < 600, color_scheme="light", accept_downloads=True)
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url, wait_until="domcontentloaded")
    expect(page.locator("#theme-qr-meta")).not_to_be_empty()
    page.locator("#tabbtn-popup").click()
    original = fixture()
    upload(page, "#popup-import-file", original, "PopupPreset.json")
    expect(page.locator("#popup-profile-select")).to_have_value("work")
    assert data(page) == original
    page.locator("#popup-schema-select").select_option("luna")
    expect(row(page, "rich").locator(".popup-chip-object")).to_contain_text("menu")
    # Editing one candidate leaves other states, schemas, profiles and definitions untouched.
    edited_candidate = {"ref": "menu", "label": "工具菜单", "future": {"keep": 2}}
    prompt(page, json.dumps(edited_candidate, ensure_ascii=False))
    row(page, "rich").locator(".popup-chip-object").click()
    expected = copy.deepcopy(original)
    expected["profiles"]["work"]["schemas"]["luna"]["rich"]["normal"] = [edited_candidate]
    assert data(page) == expected
    page.locator("#popup-state-select").select_option("shifted")
    expect(row(page, "off")).to_be_visible()
    row(page, "q").locator("[data-action=disable]").click()
    expected["profiles"]["work"]["schemas"]["luna"]["q"]["shifted"] = []
    assert data(page) == expected
    row(page, "q").locator("[data-action=inherit]").click()
    del expected["profiles"]["work"]["schemas"]["luna"]["q"]["shifted"]
    assert data(page) == expected
    # Selected profile is persisted, while schema/state browsing leaves the JSON intact.
    page.locator("#popup-profile-select").select_option("personal")
    expected["selected"] = "personal"
    assert data(page) == expected
    page.locator("#popup-profile-select").select_option("work")
    expected["selected"] = "work"
    page.reload(wait_until="domcontentloaded")
    expect(page.locator("#popup-profile-select")).to_have_value("work")
    assert data(page) == expected
    page.locator("#tabbtn-popup").click()
    with page.expect_download() as info:
        page.locator("#popup-export-json").click()
    assert json.loads(Path(info.value.path()).read_text(encoding="utf-8")) == expected
    invalid = copy.deepcopy(expected)
    invalid["profiles"]["work"]["schemas"]["default"]["bad"] = [{"action": "missing"}]
    upload(page, "#popup-import-file", invalid)
    expect(page.locator("#popup-editor-status")).to_contain_text("失败")
    assert data(page) == expected
    # Reference remains selectable even when the current popup profile lacks the key.
    page.locator("#tabbtn-layout").click()
    layout = {"default": [[{"type": "AlphabetKey", "main": "a", "alt": "1", "longPress": {"popupKey": "old-missing"}, "future": 4}, {"type": "SpaceKey"}, {"type": "BackspaceKey"}]]}
    upload(page, "#layout-import-file", layout, "TextKeyboardLayout.json")
    page.locator("#layout-rows .layout-chip").first.click()
    expect(page.locator("#layout-key-popup-key")).to_have_value("old-missing")
    page.locator("#layout-key-main").fill("b")
    page.locator("#layout-key-save").click()
    saved = json.loads(page.locator("#layout-json").input_value())
    assert saved["default"][0][0]["longPress"] == {"popupKey": "old-missing"}
    assert saved["default"][0][0]["future"] == 4
    page.locator("#layout-rows .layout-chip").first.click()
    page.locator("#layout-key-popup-key").select_option("rich")
    page.locator("#layout-key-save").click()
    assert json.loads(page.locator("#layout-json").input_value())["default"][0][0]["longPress"] == {"popupKey": "rich"}
    # Toolbar folders open in preview, with a real cover and a usable close control.
    simulation = page.locator("#preview-simulation")
    if not simulation.evaluate("node => node.open"):
        simulation.locator(":scope > summary").click()
    config = {"kawaiiBarButtons": [{"id": "common", "label": "常用", "tapFirst": True, "members": [{"id": "clipboard"}, {"id": "undo"}]}], "statusAreaButtons": [], "kawaiiBarPosition": 75}
    upload(page, "#pt-toolbar-config-file", config, "ButtonsLayout.json")
    expect(page.locator("#pt-toolbar-config-status")).to_contain_text("已载入")
    folder = page.locator(".kb-tb-group [data-kb-tb-folder=common]")
    expect(folder).to_be_visible()
    folder.click()
    dialog = page.locator("#preview-toolbar-folder-dialog")
    expect(dialog).to_be_visible()
    expect(page.locator("#preview-toolbar-folder-content .kb-tb-cell")).to_have_count(2)
    expect(page.locator("#preview-toolbar-folder-note")).to_contain_text("首个成员")
    contrast = page.locator("#preview-toolbar-folder-content .kb-tb-celllabel").first.evaluate(r"""node => {
      const rgba = value => { const p = value.match(/[\d.]+/g).map(Number); return { rgb: p.slice(0, 3).map(v => v / 255), a: p.length > 3 ? p[3] : 1 }; };
      const over = (front, back) => ({ rgb: front.rgb.map((v, i) => v * front.a + back.rgb[i] * (1 - front.a)), a: front.a + back.a * (1 - front.a) });
      const luminance = color => color.rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const dialogBg = rgba(getComputedStyle(node.closest("dialog")).backgroundColor);
      const backing = over(rgba(getComputedStyle(node.closest("#preview-toolbar-folder-content")).backgroundColor), dialogBg);
      const surface = rgba(getComputedStyle(node.closest(".kb-tb-folder-members")).backgroundColor);
      const label = rgba(getComputedStyle(node).color);
      const finalSurface = over(surface, backing);
      const finalLabel = over(label, finalSurface);
      const a = luminance(finalLabel), b = luminance(finalSurface);
      const toolbar = getComputedStyle(document.querySelector("#layout-preview .kb-tb-shell")).backgroundColor;
      return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), surface: getComputedStyle(node.closest(".kb-tb-folder-members")).backgroundColor, toolbar, backing: getComputedStyle(node.closest("#preview-toolbar-folder-content")).backgroundColor };
    }""")
    assert contrast["ratio"] >= 3, contrast
    if contrast["toolbar"] != "rgba(0, 0, 0, 0)":
        assert contrast["surface"] == contrast["toolbar"], contrast
    box = dialog.bounding_box()
    assert box["width"] <= width and box["x"] >= 0, box
    if os.environ.get("F5A_SHOTS"):
        output = Path(os.environ["F5A_SHOTS"])
        output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(output / ("popup-folder-" + str(width) + ".png")))
    dialog.get_by_role("button", name="关闭", exact=True).click()
    expect(dialog).not_to_be_visible()
    appearance = page.locator("#preview-appearance")
    if not appearance.evaluate("node => node.open"):
        appearance.locator(":scope > summary").click()
    border = page.locator("#pt-border")
    border.set_checked(True)
    folder = page.locator(".kb-tb-group [data-kb-tb-folder=common]")
    folder.click()
    expect(dialog).to_be_visible()
    transparent_surface = page.locator("#preview-toolbar-folder-content .kb-tb-folder-members").evaluate("node => getComputedStyle(node).backgroundColor")
    assert transparent_surface in ("rgba(0, 0, 0, 0)", "transparent"), transparent_surface
    transparent_contrast = page.locator("#preview-toolbar-folder-content .kb-tb-celllabel").first.evaluate(r"""node => {
      const rgba = value => { const p = value.match(/[\d.]+/g).map(Number); return { rgb: p.slice(0, 3).map(v => v / 255), a: p.length > 3 ? p[3] : 1 }; };
      const over = (front, back) => ({ rgb: front.rgb.map((v, i) => v * front.a + back.rgb[i] * (1 - front.a)), a: front.a + back.a * (1 - front.a) });
      const lum = color => color.rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const dialog = rgba(getComputedStyle(node.closest("dialog")).backgroundColor);
      const backing = over(rgba(getComputedStyle(node.closest("#preview-toolbar-folder-content")).backgroundColor), dialog);
      const surface = over(rgba(getComputedStyle(node.closest(".kb-tb-folder-members")).backgroundColor), backing);
      const label = over(rgba(getComputedStyle(node).color), surface);
      const a = lum(label), b = lum(surface);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }""")
    assert transparent_contrast >= 3, {"ratio": transparent_contrast}
    dialog.get_by_role("button", name="关闭", exact=True).click()
    expect(dialog).not_to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "horizontal overflow"
    assert not errors, errors
    print("PASS popup profiles/import/edit/download/draft, long-press reference and toolbar folders at", width)
    context.close()

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), headless=True)
            try:
                for dimensions in [(1440, 1000), (390, 844)]:
                    run(browser, "http://127.0.0.1:" + str(server.server_port), *dimensions)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
