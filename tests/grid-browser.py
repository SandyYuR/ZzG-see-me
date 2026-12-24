"""Run the bundled editing-grid regression in Playwright Chromium.

Set CHROMIUM_PATH for an existing browser, F5A_SHOTS for proof images,
and FXR_ASSETS or FXR_ROOT to override the sibling Zhongzhou-Goose checkout.
"""
import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent.parent
APP_ROOT = ROOT.parent / 'Zhongzhou-Goose'
if not APP_ROOT.exists() and (ROOT.parent / 'fx-rime-only').exists():
    APP_ROOT = ROOT.parent / 'fx-rime-only'
ASSETS = Path(os.environ.get('FXR_ASSETS', Path(os.environ.get('FXR_ROOT', APP_ROOT)) / 'app/src/main/assets/bundled'))
WATERCOLOR = ASSETS / 'keyboard_layouts' / 'TextKeyboardLayout.水彩.json'


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def app_with_grid_probe():
    source = (ROOT / 'js/app.js').read_text(encoding='utf-8')
    marker = '  main();'
    assert source.count(marker) == 1, 'app initialization marker changed'
    hook = '  window.__f5aGridTest = { state, renderLayoutPreview, resolveCanvasPreviewGeometry, renderPreviewCanvas };'
    return source.replace(marker, hook + '\n' + marker, 1)


def route_local(route, origin, app):
    url = route.request.url
    path = urlsplit(url).path
    if not url.startswith(f'{origin}/'):
        route.abort()
    elif path == '/js/app.js':
        route.fulfill(content_type='application/javascript; charset=utf-8', body=app)
    elif path.startswith('/api/v1/'):
        route.fulfill(status=404, content_type='application/json', body='{}')
    else:
        route.continue_()


def near(actual, expected, what, tolerance=0.15):
    assert abs(actual - expected) < tolerance, f'{what}: {actual} != {expected}'


def check_grid(browser, origin, app, rows, name, viewport, shots):
    mobile = name == 'mobile'
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, color_scheme='light')
    context.route('**/*', lambda route: route_local(route, origin, app))
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(origin, wait_until='domcontentloaded')
        expect(page.locator('body')).to_have_class('layout-workspace-active')
        page.locator('#layout-import-file').set_input_files(str(WATERCOLOR))
        page.wait_for_function('window.__f5aGridTest?.state.layout.editor?.[0]?.[0]?.rowSpan === 3')
        page.locator('#layout-base-select').select_option('editor')
        root = page.locator('#layout-preview')
        grid = root.locator('.layout-editing-grid')
        expect(grid).to_be_visible()
        expect(grid.locator('[data-preview-key]')).to_have_count(15)
        expect(page.locator('#layout-preview-meta')).to_contain_text('编辑网格 26 列 × 4 行')
        expect(page.locator('#pt-split')).to_be_disabled()
        page.evaluate('''() => {
            const probe = window.__f5aGridTest;
            probe.state.previewSplit = true;
            probe.renderLayoutPreview();
        }''')
        expect(page.locator('#pt-split')).not_to_be_checked()
        assert not root.evaluate("node => node.classList.contains('layout-preview-split')")

        boxes = grid.evaluate('''node => {
            const style = getComputedStyle(node);
            const rect = node.getBoundingClientRect();
            const px = value => parseFloat(value) || 0;
            const left = px(style.paddingLeft) + px(style.borderLeftWidth);
            const right = px(style.paddingRight) + px(style.borderRightWidth);
            const top = px(style.paddingTop) + px(style.borderTopWidth);
            const bottom = px(style.paddingBottom) + px(style.borderBottomWidth);
            return {
                x: rect.x + left, y: rect.y + top, width: rect.width - left - right, height: rect.height - top - bottom,
                cells: Array.from(node.querySelectorAll('[data-preview-key]'), key => {
                    const rect = key.parentElement.getBoundingClientRect();
                    return { row: Number(key.dataset.previewRow), index: Number(key.dataset.previewKey),
                        x: rect.x, y: rect.y, w: rect.width, h: rect.height };
                }),
            };
        }''')
        assert boxes['width'] > 0 and boxes['height'] > 0, boxes
        col_width, row_height = boxes['width'] / 26, boxes['height'] / 4
        assert [(cell['row'], cell['index']) for cell in boxes['cells']] == [
            (i, j) for i, row in enumerate(rows) for j, _ in enumerate(row)
        ]
        for cell in boxes['cells']:
            source = rows[cell['row']][cell['index']]
            address = f"{name} DOM {cell['row']}/{cell['index']}"
            near(cell['x'], boxes['x'] + source['column'] * col_width, f'{address} x')
            near(cell['y'], boxes['y'] + cell['row'] * row_height, f'{address} y')
            near(cell['w'], source.get('columnSpan', 1) * col_width, f'{address} width')
            near(cell['h'], source.get('rowSpan', 1) * row_height, f'{address} height')
        if shots:
            page.screenshot(path=str(shots / f'editing-grid-{name}.png'))

        # Click below the source row: the whole three-row key must map to row 0.
        for index, ordinal, label in [(0, 1, '左'), (2, 3, '右')]:
            key = grid.locator(f'[data-preview-row="0"][data-preview-key="{index}"]')
            expect(key).to_contain_text(label)
            box = key.bounding_box()
            assert box and box['height'] > row_height * 2, box
            point = {'x': box['width'] / 2, 'y': box['height'] * 0.8}
            (key.tap if mobile else key.click)(position=point)
            expect(page.locator('#inspector-key-position')).to_contain_text(f'第 {ordinal} 键')
            expect(page.locator('#inspector-key-position')).to_contain_text('第 1 行')
        if shots:
            page.screenshot(path=str(shots / f'editing-grid-{name}-selected.png'))

        export = page.evaluate('''async target => {
            const probe = window.__f5aGridTest;
            const old = { keyHGap: probe.state.themeAppSync.keyHGap, keyVGap: probe.state.themeAppSync.keyVGap };
            try {
                Object.assign(probe.state.themeAppSync, { keyHGap: 0, keyVGap: 0 });
                const geometry = probe.resolveCanvasPreviewGeometry(target);
                const canvas = await probe.renderPreviewCanvas(target);
                return { width: canvas.width, height: canvas.height, mainHeight: geometry.mainHeight,
                    keys: geometry.keys.filter(k => !k.auxiliary).map(k => ({ address: k.themeKeyAddress,
                        x: k.keyX, y: k.keyY, w: k.keyW, h: k.keyH })), png: canvas.toDataURL() };
            } finally {
                Object.assign(probe.state.themeAppSync, old);
            }
        }''', viewport['width'])
        assert export['width'] == viewport['width'] and export['height'] > 0, name
        assert len(export['keys']) == 15 and export['png'].startswith('data:image/png;base64,'), name
        start = export['keys'][0]
        c_width, c_height = start['w'] / 6, export['mainHeight'] / 4
        assert c_width > 0 and c_height > 0, name
        for key, dom in zip(export['keys'], boxes['cells']):
            address = f"text/{dom['row'] + 1}/{dom['index'] + 1}"
            assert key['address'] == address, (name, key, address)
            near((key['x'] - start['x']) / c_width, (dom['x'] - boxes['x']) / col_width, f'{name} {address} x', 0.02)
            near((key['y'] - start['y']) / c_height, (dom['y'] - boxes['y']) / row_height, f'{name} {address} y', 0.02)
            near(key['w'] / c_width, dom['w'] / col_width, f'{name} {address} width', 0.02)
            near(key['h'] / c_height, dom['h'] / row_height, f'{name} {address} height', 0.02)
        if shots:
            (shots / f'editing-grid-{name}-canvas.png').write_bytes(base64.b64decode(export['png'].split(',', 1)[1]))

        export_error = page.evaluate('''async () => {
            const probe = window.__f5aGridTest;
            probe.state.layout.editor[0][2].column = 0;
            probe.renderLayoutPreview();
            try {
                await probe.renderPreviewCanvas(596);
            } catch (error) {
                return error.message;
            }
        }''')
        expect(grid).to_have_count(0)
        expect(root.locator('.layout-editing-grid-error')).to_contain_text('第 1 行、第 3 键')
        assert export_error and '重叠' in export_error, export_error
        expect(page.locator('#layout-preview-meta')).to_have_text(export_error)
        assert not errors, f'{name} page errors: {errors}'
        print(f'{name}: 26 × 4, 15 DOM and Canvas cells, selected source [0,0] and [0,2], rejected overlap, no page errors')
    finally:
        context.close()


def main():
    app = app_with_grid_probe()
    rows = json.loads(WATERCOLOR.read_text(encoding='utf-8'))['editor']
    shots = Path(os.environ['F5A_SHOTS']) if os.environ.get('F5A_SHOTS') else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_port}'
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
                try:
                    check_grid(browser, origin, app, rows, 'desktop', {'width': 1440, 'height': 960}, shots)
                    check_grid(browser, origin, app, rows, 'mobile', {'width': 390, 'height': 844}, shots)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == '__main__':
    main()
