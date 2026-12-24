"""Exercise real inspector drafts, quick actions, and native editing-grid keys."""
import functools
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT.parent / "Zhongzhou-Goose"
if not APP.exists():
    APP = ROOT.parent / "fx-rime-only"
ASSETS = Path(os.environ.get("FXR_ASSETS", Path(os.environ.get("FXR_ROOT", APP)) / "app/src/main/assets/bundled"))


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(browser, url, width, height):
    mobile = width < 600
    context = browser.new_context(viewport={"width": width, "height": height}, has_touch=mobile,
                                  is_mobile=mobile, color_scheme="dark" if mobile else "light")
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
    page = context.new_page()
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url, wait_until="domcontentloaded")
    expect(page.locator("#theme-qr-meta")).not_to_be_empty()

    def field(name):
        return page.locator("#inspector-" + name)

    def upload(rows):
        page.locator("#layout-import-file").set_input_files({
            "name": "quick.json", "mimeType": "application/json", "buffer": json.dumps({"default": rows}).encode(),
        })

    def data(base="default"):
        rows = json.loads(page.locator("#layout-json").input_value())[base]
        return (rows["default"] if isinstance(rows, dict) else rows)[0]

    def choose(i):
        button = page.locator(f'#layout-preview [data-preview-row="0"][data-preview-key="{i}"]').first
        button.tap() if mobile else button.click()

    def shot(name):
        bounds = page.locator(".inspector-body").evaluate("node => [node.scrollWidth, node.clientWidth]")
        assert bounds[0] <= bounds[1] + 1, bounds
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        if os.environ.get("F5A_SHOTS"):
            out = Path(os.environ["F5A_SHOTS"])
            out.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(out / f"inspector-{name}-{width}.png"))

    macro = {"type": "MacroKey", "label": "问候", "tap": {"future": 11, "macro": [{"type": "text", "text": "hi", "ext": 7}]},
             "displayText": {"schema": " hi "}, "future": ["x", 0], "composeOverride": {"type": "ReturnKey"},
             "swipeUp": {"macro": [{"type": "edit", "action": "copy"}]}, "swipeUpLabel": "复制",
             "swipeDown": {"macro": [{"type": "tap", "keys": [{"fcitx": "Down", "future": 1}]}]},
             "swipeDownLabel": "下", "backgroundColor": 0, "shadowColor": None, "splitRowDisabled": True}
    complex_key = {"type": "MacroKey", "label": "两步", "tap": {"macro": [
        {"type": "text", "text": "first"}, {"type": "text", "text": "last", "future": 17}]},
        "longPress": {"macro": [{"type": "app", "command": "custom", "opaque": [7]}]}}
    upload([[macro, complex_key, {"type": "AlphabetKey", "main": "B", "alt": "2"}]])
    choose(0)
    expect(field("tap-value")).to_have_value("hi")
    expect(field("display")).to_be_hidden()
    expect(field("map")).to_be_visible()
    before = data()
    shot("quick")
    field("label").fill("招呼")
    field("tap-value").fill(" hello ")
    field("swipeUp-value").select_option("cut")
    field("swipeUp-label").fill("剪切")
    field("swipeDown-value").fill("Left")
    field("longPress-kind").select_option("popup")
    field("longPress-value").fill("MyTools")
    field("swipe-menu").click()
    page.locator("#layout-swipe-menu-swap").click()
    expect(field("swipeUp-value")).to_have_value("Left")
    expect(field("swipeDown-label")).to_have_value("剪切")
    assert data() == before
    expect(page.locator("dialog[open]")).to_have_count(0)
    choose(1)
    page.locator("#workspace-leave-stay").click()
    expect(field("tap-value")).to_have_value(" hello ")
    page.reload(wait_until="domcontentloaded")
    expect(field("swipeDown-value")).to_have_value("cut")
    expect(field("longPress-value")).to_have_value("MyTools")
    field("colors").locator("summary").click()
    expect(field("backgroundColor")).to_have_value("#00000000")
    field("textColor").fill("#oops")
    field("apply").click()
    expect(field("apply")).to_be_enabled()
    assert data() == before
    field("textColor").fill("#FF112233")
    field("textColorMonet").fill("theme:keyTextColor")
    field("apply").click()
    expected = dict(before[0], label="招呼", textColor=-15654349, textColorMonet="theme:keyTextColor",
                    tap={"future": 11, "macro": [{"type": "text", "text": " hello ", "ext": 7}]},
                    swipeUp={"macro": [{"type": "tap", "keys": [{"fcitx": "Left", "future": 1}]}]},
                    swipeDown={"macro": [{"type": "edit", "action": "cut"}]}, swipeUpLabel="下",
                    swipeDownLabel="剪切", longPress={"popupKey": "MyTools"})
    assert data() == [expected, *before[1:]], (data()[0], expected)
    page.locator("#top-undo").click()
    assert data() == before
    choose(1)
    expect(field("tap-kind")).to_be_disabled()
    expect(field("longPress-kind")).to_be_disabled()
    field("label").fill("只改标签")
    field("apply").click()
    assert data()[1] == dict(before[1], label="只改标签")
    choose(2)
    expect(field("slot-swipeUp")).to_be_hidden()
    field("longPress-kind").select_option("popup")
    field("longPress-value").fill("missing-reference")
    field("apply").click()
    assert data()[2]["longPress"] == {"popupKey": "missing-reference"}
    field("longPress-kind").select_option("")
    field("apply").click()
    assert data()[2] == before[2]
    page.locator("#layout-import-file").set_input_files(str(ASSETS / "keyboard_layouts/TextKeyboardLayout.水彩.json"))
    page.locator("#layout-base-select").select_option("editor")
    choose(0)
    original = data("editor")[0]
    assert original["sym"] == 65361 and original["rowSpan"] == 3
    for i in (0, 1, 2):
        arrow = page.locator(f'#layout-preview [data-preview-row="0"][data-preview-key="{i}"]').first
        ink = arrow.evaluate("node => getComputedStyle(node).color")
        channels = [int(x) for x in ink.split("(")[1].split(")")[0].split(",")[:3]]
        assert max(channels) < 150, (i, ink)
    assert "textColor" not in original
    expect(field("rowSpan")).to_have_value("3")
    expect(field("weight")).to_be_hidden()
    expect(field("gestures")).to_be_hidden()
    field("columnSpan").fill("7")
    field("apply").click()
    expect(field("status")).to_contain_text("重叠")
    assert data("editor")[0] == original
    field("columnSpan").fill("6")
    field("label").fill("向左")
    field("apply").click()
    assert data("editor")[0] == dict(original, label="向左")
    field("rowSpan").fill("2")
    field("apply").click()
    assert data("editor")[0] == dict(original, label="向左", rowSpan=2)
    page.locator("#top-undo").click()
    choose(0)
    expect(field("rowSpan")).to_have_value("3")
    shot("watercolor")
    choose(3)
    expect(field("tap-value")).to_have_value("selectAll")
    field("tap-value").select_option("toggleSelection")
    field("apply").click()
    assert data("editor")[3]["tap"] == {"macro": [{"type": "edit", "action": "toggleSelection"}]}
    page.locator("#tabbtn-icon-theme").click()
    size = page.locator("#icon-theme-preview-size")
    size.focus()
    size.press("End")
    expect(page.locator("#icon-theme-preview-value")).to_have_text("160%")
    page.locator("#icon-theme-preview-reset").click()
    expect(size).to_have_value("100")
    expect(page.locator("#icon-theme-preview-reset")).to_be_disabled()
    page.locator("#tabbtn-layout").click()
    upload([[{"type": "AlphabetKey", "main": "A"}], [{"type": "AlphabetKey", "main": "B"}], [{"type": "AlphabetKey", "main": "C"}]])

    def mains():
        rows = json.loads(page.locator("#layout-json").input_value())["default"]
        rows = rows["default"] if isinstance(rows, dict) else rows
        return [row[0]["main"] for row in rows]

    assert mains() == ["A", "B", "C"]
    handle = page.locator('#layout-rows .layout-row-editor[data-row-index="0"] .row-drag-handle')
    handle.press("ArrowDown")
    assert mains() == ["B", "A", "C"], mains()
    focused_row = page.evaluate("document.activeElement.closest('.layout-row-editor')?.dataset.rowIndex")
    assert focused_row == "1", focused_row
    page.locator('#layout-rows .layout-row-editor[data-row-index="1"] .row-drag-handle').press("ArrowUp")
    assert mains() == ["A", "B", "C"], mains()
    page.locator('#layout-rows .layout-row-editor[data-row-index="2"] .row-drag-handle').press("ArrowDown")
    assert mains() == ["A", "B", "C"], mains()
    expect(page.locator("dialog[open]")).to_have_count(0)
    shot("rows")
    assert not errors, errors
    context.close()
    print(f"PASS {width}: quick edits, gesture swap, restore, lossless apply/undo, grid validation, icon size")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as driver:
            browser = driver.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            for viewport in [(1440, 960), (390, 844)]:
                check(browser, f"http://127.0.0.1:{server.server_port}", *viewport)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
