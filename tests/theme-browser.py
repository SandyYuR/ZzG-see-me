"""Real theme ZIP/tgskin, IndexedDB and skin-preview browser regression.
Run: python tests/theme-browser.py
Requires existing Python Playwright and Chromium; CHROMIUM_PATH overrides its binary.
JSZIP_PATH may supply the existing JSZip 3.10.1 CDN file (SHA-256 is always checked).
F5A_SHOTS saves screenshots captured by Page.screenshot plus downloaded test archives.
"""
import base64
import functools
import hashlib
import io
import json
import os
import struct
import urllib.request
import zipfile
import zlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
JSZIP_SHA256 = 'acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e'
DRAFT_KEY = 'f5a-editor-draft-v1'
COLORS = [
    'backgroundColor', 'barColor', 'keyboardColor', 'keyBackgroundColor', 'keyTextColor',
    'candidateTextColor', 'candidateLabelColor', 'candidateCommentColor', 'altKeyBackgroundColor',
    'altKeyTextColor', 'accentKeyBackgroundColor', 'accentKeyTextColor', 'keyPressHighlightColor',
    'keyShadowColor', 'popupBackgroundColor', 'popupTextColor', 'spaceBarColor', 'dividerColor',
    'clipboardEntryColor', 'genericActiveBackgroundColor', 'genericActiveForegroundColor',
]


def encoded(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def signed(value):
    return value - (1 << 32) if value >= 1 << 31 else value


def png(color, nine_patch=False):
    """Make a source .9.png with valid Android stretch/content markers using stdlib only."""
    width = height = 18
    pixels = []
    for y in range(height):
        row = bytearray([0])  # PNG filter None
        for x in range(width):
            if nine_patch and (x in (0, width - 1) or y in (0, height - 1)):
                mark = (y in (0, height - 1) and 5 <= x <= 12) or (x in (0, width - 1) and 5 <= y <= 12)
                rgba = (0, 0, 0, 255) if mark else (0, 0, 0, 0)
            else:
                edge = x in (1, width - 2) or y in (1, height - 2)
                rgba = tuple(max(0, component - 35) for component in color) + (255,) if edge else color + (255,)
            row.extend(rgba)
        pixels.append(bytes(row))

    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b''.join(pixels))) + chunk(b'IEND', b'')


def theme(name, dark=False):
    colors = {key: signed(0xFFE8EEF0 if not dark else 0xFF273538) for key in COLORS}
    colors.update({key: signed(0xFF1F4348 if not dark else 0xFFE3F1F3) for key in COLORS if 'Text' in key or 'Foreground' in key})
    return dict(colors, name=name, version='2.1', isDark=dark,
                keyIconColor=signed(0xFF112233), keyAltTextColor=None, altKeyIconColor=0,
                accentKeyIconColor=signed(0xFFFFEECC), spaceKeyTextColor=None, spaceKeyIconColor=None,
                backspaceKeyTextColor=None, backspaceKeyIconColor=None,
                candidateBarUsesNinePatch=True, floatingCandidatesUseNinePatch=True,
                standaloneBarBackground=False, barUsesSurfaceImage=True,
                boundKeyboardLayout=None, boundSoundSet=None, boundIconTheme='Fixture Icons', boundFontSet='Fixture Font',
                surfaceImages={'LETTER': 'surfaces/key.9.png', 'LETTER_PRESSED': 'surfaces/pressed.9.png',
                               'BAR': 'surfaces/bar.9.png', 'CANDIDATE': 'surfaces/bar.9.png'},
                keySurfaceImages={'text/1/1': {'normal': 'surfaces/key.9.png', 'pressed': 'surfaces/pressed.9.png',
                                              'preserveArt': True, 'joinLeft': False, 'joinRight': True}},
                futureExtension={'nested': [None, False, 0, '中文'], 'mode': 'preserve'})


def single_entries():
    definition = theme('Browser Single')
    definition['backgroundImage'] = {'srcFilePath': 'background/source.png', 'croppedFilePath': 'background/cropped.png',
                                     'brightness': 80, 'blurRadius': 0, 'cropRect': None, 'cropRotation': 0,
                                     'futureBackground': {'keep': True}}
    return {
        'single.json': encoded(definition),
        'surfaces/key.9.png': png((167, 223, 209), True),
        'surfaces/pressed.9.png': png((237, 179, 111), True),
        'surfaces/bar.9.png': png((124, 173, 179), True),
        'background/source.png': png((214, 230, 237)),
        'background/cropped.png': png((208, 224, 231)),
        'extras/unknown.bin': bytes(range(256)), 'extras/empty.txt': b'',
    }


def bundle_entries():
    manifest = {'type': 'tigcitr_theme_bundle', 'version': 1, 'name': 'Browser Dual',
                'themeEntry': 'theme/theme.json', 'darkThemeEntry': 'theme_dark/theme.json',
                'iconTheme': {'name': 'Fixture Icons', 'entry': 'icons/theme.json'},
                'fontSet': {'name': 'Fixture Font', 'entry': 'fonts/config.json', 'filesDir': 'fonts/files'},
                'futureManifest': {'keep': 'yes'}}
    entries = {
        'manifest.json': encoded(manifest),
        'theme/theme.json': encoded(theme('Browser Light')),
        'theme_dark/theme.json': encoded(theme('Browser Dark', True)),
        'theme/surfaces/key.9.png': png((177, 226, 211), True),
        'theme/surfaces/pressed.9.png': png((241, 193, 143), True),
        'theme/surfaces/bar.9.png': png((124, 173, 179), True),
        'theme_dark/surfaces/key.9.png': png((54, 101, 110), True),
        'theme_dark/surfaces/pressed.9.png': png((147, 96, 48), True),
        'theme_dark/surfaces/bar.9.png': png((38, 67, 74), True),
        'icons/theme.json': encoded({'name': 'Fixture Icons', 'icons': {'keys.space': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 12h16"/></svg>'}}),
        'fonts/config.json': encoded({'fonts': {'key': ['fixture.ttf']}, 'sizes': {'key': 18}}),
        # The editor preserves font files as opaque bytes; this fixture does not claim font rendering validation.
        'fonts/files/fixture.ttf': b'\x00\x01\x00\x00font-preservation-fixture',
        'extras/license.txt': '保留集合包附件\n'.encode(), 'extras/empty.bin': b'',
    }
    return entries


def zip_bytes(entries):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
    return buffer.getvalue()


def read_zip(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        assert len(archive.namelist()) == len(set(archive.namelist())), 'duplicate output ZIP names'
        return {name: archive.read(name) for name in archive.namelist()}


def wrapped_entries():
    return {'wrapper/' + path: data for path, data in single_entries().items()}


def assert_single_root_references(output, definition_path):
    definition = json.loads(output[definition_path])
    refs = list(definition.get('surfaceImages', {}).values())
    for images in definition.get('keySurfaceImages', {}).values():
        refs.extend(images[state] for state in ('normal', 'pressed') if images.get(state))
    if definition.get('backgroundImage'):
        refs.extend(definition['backgroundImage'][field] for field in ('srcFilePath', 'croppedFilePath'))
    for ref in refs:
        assert ref in output, f'Android root lookup cannot resolve {ref}'
    return definition


def assert_resources(original, output, definitions):
    expected = set(original)
    if 'manifest.json' in original:
        # The package keeps the source files and adds the effective resource bindings.
        manifest = json.loads(original['manifest.json'])
        icons = manifest['iconTheme']
        fonts = manifest['fontSet']
        icon_data = json.loads(original[icons['entry']])
        font_data = json.loads(original[fonts['entry']])
        font_bytes = original[fonts['filesDir'] + '/fixture.ttf']
        icons['entry'] = 'web_resources/icons/theme.json'
        fonts['entry'] = 'web_resources/fonts/fontset.json'
        fonts['filesDir'] = 'web_resources/fonts/files'
        assert json.loads(output['manifest.json']) == manifest
        exported_icons = json.loads(output[icons['entry']])
        assert exported_icons['name'] == icon_data['name']
        assert exported_icons['icons'] == icon_data['icons']
        assert json.loads(output[fonts['entry']]) == font_data
        font_path = fonts['filesDir'] + '/fixture.ttf'
        assert output[font_path] == font_bytes
        expected.update((icons['entry'], fonts['entry'], font_path))
    assert set(output) == expected, ('archive entries changed', expected - set(output), set(output) - expected)
    for name, data in original.items():
        if name not in definitions and name != 'manifest.json':
            assert output[name] == data, f'changed resource bytes: {name}'
    for name in definitions:
        data = json.loads(output[name])
        assert data['version'] == '2.1'
        assert data['futureExtension'] == {'nested': [None, False, 0, '中文'], 'mode': 'preserve'}
        assert data['keyAltTextColor'] is None and data['altKeyIconColor'] == 0
        assert data['keySurfaceImages']['text/1/1']['preserveArt'] is True
        assert data['keySurfaceImages']['text/1/1']['joinRight'] is True


def main():
    path = os.environ.get('JSZIP_PATH')
    library = Path(path).read_bytes() if path else urllib.request.urlopen(JSZIP_URL, timeout=30).read()
    assert hashlib.sha256(library).hexdigest() == JSZIP_SHA256, 'JSZip 3.10.1 SHA-256 mismatch'
    shots = Path(os.environ['F5A_SHOTS']) if os.environ.get('F5A_SHOTS') else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)

    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f'http://127.0.0.1:{server.server_port}'

    def screenshot(page, name):
        if shots:
            page.screenshot(path=str(shots / (name + '.png')), full_page=False)

    def offline(route):
        address = route.request.url
        if address == JSZIP_URL:
            route.fulfill(status=200, content_type='text/javascript', body=library)
        elif address.split('?', 1)[0] == origin + '/js/app.js':
            source = (ROOT / 'js/app.js').read_text(encoding='utf-8')
            anchor = '  main();'
            assert source.count(anchor) == 1, 'app boot anchor changed'
            source = source.replace(anchor, '  window.__alignmentTest = { renderPreviewCanvas };\n' + anchor)
            route.fulfill(status=200, content_type='text/javascript', body=source)
        elif '/api/v1/' in address:
            route.fulfill(status=404, content_type='application/json', body='{"message":"offline fixture"}')
        elif address.startswith(origin + '/'):
            route.continue_()
        else:
            route.abort()

    def current(page):
        return json.loads(page.locator('#theme-json').input_value())

    def wait_current(page, name, token=None, value=None):
        page.wait_for_function('''({name, token, value}) => {
            try { const item = JSON.parse(document.querySelector('#theme-json').value);
                return item.name === name && (!token || item.colors[token] === value); } catch { return false; }
        }''', arg={'name': name, 'token': token, 'value': value})

    def saved(page, name, value):
        expect(page.locator('#draft-save-status')).to_have_text('浏览器草稿已保存')
        page.wait_for_function('''({key,name,value}) => {
            const snap = JSON.parse(localStorage.getItem(key) || '{}');
            return snap.themes?.some(theme => theme.name === name && theme.colors.keyIconColor === value);
        }''', arg={'key': DRAFT_KEY, 'name': name, 'value': value})

    def upload(page, name, entries):
        page.locator('#theme-import-file').set_input_files({'name': name, 'mimeType': 'application/zip', 'buffer': zip_bytes(entries)})

    def select(page, name):
        page.locator('#theme-list .theme-card').filter(has_text=name).click()
        wait_current(page, name)

    def open_extensions(page):
        card = page.locator('#theme-compatibility-card')
        if not card.evaluate('node => node.open'):
            card.locator('summary').click()

    def edit_icon_color(page, name, color):
        open_extensions(page)
        row = page.locator('[data-optional-color="keyIconColor"]')
        row.locator('.theme-color-input').fill(color)
        row.locator('.theme-color-input').press('Tab')
        wait_current(page, name, 'keyIconColor', signed(int(color[1:], 16)))

    def skin_ready(page):
        expect(page.locator('#layout-preview .layout-key[data-theme-surface="LETTER"]').first).to_be_visible()
        expect(page.locator('#layout-preview .layout-key[data-theme-surface="key"]').first).to_be_visible()
        page.wait_for_function('''() => [...document.querySelectorAll('#layout-preview .theme-key-surface-layer')]
            .some(node => getComputedStyle(node).backgroundImage.startsWith('url("data:image/png'))''')

    def canvas_pixels(page, color):
        result = page.evaluate('''async color => {
            const canvas = await window.__alignmentTest.renderPreviewCanvas(720);
            const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
            let matches=0;
            for(let i=0;i<pixels.length;i+=4) if(color.every((v,c)=>pixels[i+c]===v) && pixels[i+3]===255) matches++;
            return {matches,width:canvas.width,height:canvas.height};
        }''', list(color))
        assert result['width'] == 720 and result['height'] > 0
        assert result['matches'] > 500, f'Canvas export omitted the theme skin: {result}'
        return result

    def screenshot_pixels(page, data, color):
        # Read the actual browser screenshot; this canvas is only an image decoder for assertions.
        return page.evaluate('''async ({encoded,color}) => {
            const bytes = Uint8Array.from(atob(encoded), value => value.charCodeAt(0));
            const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            const canvas=document.createElement('canvas'); canvas.width=bitmap.width; canvas.height=bitmap.height;
            const context=canvas.getContext('2d'); context.drawImage(bitmap,0,0); bitmap.close();
            const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
            let matches=0;
            for(let i=0;i<pixels.length;i+=4) if(color.every((v,c)=>pixels[i+c]===v) && pixels[i+3]===255) matches++;
            return matches;
        }''', {'encoded': base64.b64encode(data).decode(), 'color': list(color)})

    def pressed_pixels(page):
        first = page.locator('#layout-preview .layout-key[data-theme-surface="LETTER"]').first
        row = first.get_attribute("data-preview-row")
        column = first.get_attribute("data-preview-key")
        target = page.locator(f'#layout-preview .layout-key[data-preview-row="{row}"][data-preview-key="{column}"]').first
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        normal = page.screenshot(clip=box)
        assert screenshot_pixels(page, normal, (167, 223, 209)) > 30, 'actual key screenshot misses normal skin'
        page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
        page.mouse.down()
        try:
            expect(target).to_have_attribute('data-theme-surface', 'LETTER_PRESSED')
            pressed = page.screenshot(clip=box)
            assert screenshot_pixels(page, pressed, (237, 179, 111)) > 30, 'actual pressed key screenshot misses pressed skin'
            if shots:
                (shots / 'theme-key-normal.png').write_bytes(normal)
                (shots / 'theme-key-pressed.png').write_bytes(pressed)
        finally:
            page.mouse.up()
        expect(page.locator('#layout-preview .layout-key[data-theme-surface="LETTER"]').first).to_be_visible()

    def subtitle_bounds(page):
        geometry = page.evaluate('''async () => {
            const key = document.querySelector('#layout-preview .layout-key[data-preview-row="0"][data-preview-key="0"]');
            const label=key.querySelector('.layout-key-native-alt'), layer=key.querySelector('.theme-key-surface-layer');
            const url=getComputedStyle(layer).backgroundImage.slice(5,-2);
            const bitmap=await createImageBitmap(await (await fetch(url)).blob());
            const canvas=document.createElement('canvas'); canvas.width=bitmap.width; canvas.height=bitmap.height;
            const context=canvas.getContext('2d'); context.drawImage(bitmap,0,0);
            const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
            let left=canvas.width, top=canvas.height, right=0, bottom=0;
            for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++) if(pixels[(y*canvas.width+x)*4+3]>0) {
                left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
            }
            const bounds=layer.getBoundingClientRect(), text=label.getBoundingClientRect();
            const main=key.querySelector('.layout-key-main').getBoundingClientRect(); bitmap.close();
            return { inline:[label.style.top,label.style.width,label.style.height],
                main:{left:main.left,top:main.top,right:main.right,bottom:main.bottom},
                label:{left:text.left,top:text.top,right:text.right,bottom:text.bottom},
                art:{left:bounds.left+left*bounds.width/canvas.width,top:bounds.top+top*bounds.height/canvas.height,
                     right:bounds.left+right*bounds.width/canvas.width,bottom:bounds.top+bottom*bounds.height/canvas.height},
                visible:getComputedStyle(label).visibility };
        }''')
        assert all(geometry['inline']) and geometry['visible'] != 'hidden', geometry
        label, art = geometry['label'], geometry['art']
        assert label['left'] >= art['left'] - 1 and label['top'] >= art['top'] - 1, geometry
        assert label['right'] <= art['right'] + 1 and label['bottom'] <= art['bottom'] + 1, geometry
        assert geometry['main']['bottom'] <= label['top'] + 0.5, f'Main label overlaps the fitted subtitle: {geometry}'
        return geometry

    def download(page, name):
        with page.expect_download() as result:
            page.locator('#theme-export-zip').click()
        item = result.value
        data = Path(item.path()).read_bytes()
        if shots:
            (shots / name).write_bytes(data)
        return read_zip(data)

    browser = None
    context = None
    page = None
    errors = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, color_scheme='light')
            context.route('**/*', offline)
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            try:
                page.goto(origin, wait_until='domcontentloaded')
                expect(page.locator('#layout-json')).not_to_be_empty()
                page.locator('#tabbtn-theme').click()
                expect(page.locator('#tab-theme')).to_be_visible()
                original = wrapped_entries()
                upload(page, 'single.zip', original)
                expect(page.locator('#theme-qr-meta')).to_contain_text('已导入 1 个文件')
                select(page, 'Browser Single')
                wait_current(page, 'Browser Single')
                skin_ready(page)
                print('PASS preserveArt subtitle inside actual art bounds:', subtitle_bounds(page), flush=True)
                print('PASS normal theme Canvas pixels:', canvas_pixels(page, (167, 223, 209)), flush=True)
                pressed_pixels(page)
                print('PASS actual Page.screenshot pixels switch between normal and pressed nine-patch skin', flush=True)
                before = current(page)['colors']['keyIconColor']
                edit_icon_color(page, 'Browser Single', '#FF25A477')
                changed = signed(0xFF25A477)
                saved(page, 'Browser Single', changed)
                page.locator('#top-undo').click()
                wait_current(page, 'Browser Single', 'keyIconColor', before)
                page.locator('#top-redo').click()
                wait_current(page, 'Browser Single', 'keyIconColor', changed)
                saved(page, 'Browser Single', changed)
                output = download(page, 'theme-single-roundtrip.zip')
                assert_resources(original, output, {'wrapper/single.json'})
                assert assert_single_root_references(output, 'wrapper/single.json')['keyIconColor'] == changed
                print('PASS real JSZip: source nine-patch, unchanged background source/crop, empty and opaque attachments, color undo/redo', flush=True)

                page.reload(wait_until='domcontentloaded')
                page.locator('#tabbtn-theme').click()
                wait_current(page, 'Browser Single', 'keyIconColor', changed)
                skin_ready(page)
                saved(page, 'Browser Single', changed)
                restored = download(page, 'theme-single-restored.zip')
                assert_resources(original, restored, {'wrapper/single.json'})
                assert assert_single_root_references(restored, 'wrapper/single.json')['keyIconColor'] == changed
                print('PASS actual IndexedDB refresh restores source bytes and normalized root references', flush=True)

                # Cropping art.jpg to PNG must not overwrite art.png or any retained attachment.
                collision = single_entries()
                definition = json.loads(collision.pop('single.json'))
                definition['name'] = 'Browser Collision'
                definition['surfaceImages']['LETTER'] = 'art.png'
                definition['backgroundImage'].update(srcFilePath='source.jpg', croppedFilePath='art.jpg')
                collision['collision.json'] = encoded(definition)
                collision['source.jpg'] = png((210, 230, 240))
                collision['art.jpg'] = png((215, 225, 235))
                collision['art.png'] = png((167, 223, 209), True)
                collision['art.generated-1.png'] = b'retained attachment'
                collision['other/art.generated-2.png'] = b'retained matching basename'
                upload(page, 'collision.zip', collision)
                expect(page.locator('#theme-qr-meta')).to_contain_text('已导入 1 个文件')
                select(page, 'Browser Collision')
                wait_current(page, 'Browser Collision')
                editor = page.locator('#theme-json')
                panel = editor.locator('xpath=ancestor::details[1]')
                if not panel.evaluate('node => node.open'):
                    panel.locator('summary').first.click()
                edited = current(page)
                edited['backgroundImage']['cropRotation'] = 90
                editor.fill(json.dumps(edited))
                editor.press('Tab')
                expect(page.locator('#theme-json-status')).to_contain_text('已实时应用')
                crop_output = download(page, 'theme-collision-roundtrip.zip')
                crop_theme = assert_single_root_references(crop_output, 'collision.json')
                for path, data in collision.items():
                    if path != 'collision.json':
                        assert crop_output[path] == data, f'crop replaced existing resource: {path}'
                crop_ref = crop_theme['backgroundImage']['croppedFilePath']
                assert crop_ref not in collision and crop_ref.endswith('.png'), crop_ref
                assert crop_output[crop_ref].startswith(b'\x89PNG\r\n\x1a\n')
                assert crop_theme['backgroundImage']['cropRotation'] == 90
                assert crop_theme['surfaceImages']['LETTER'] == 'art.png'
                print('PASS actual crop export preserves colliding surface/attachment bytes with a new PNG filename', flush=True)

                bundle = bundle_entries()
                upload(page, 'dual.tgskin', bundle)
                expect(page.locator('#theme-qr-meta')).to_contain_text('已导入 1 个文件')
                select(page, 'Browser Light')
                wait_current(page, 'Browser Light')
                skin_ready(page)
                edit_icon_color(page, 'Browser Light', '#FF228855')
                light = signed(0xFF228855)
                select(page, 'Browser Dark')
                skin_ready(page)
                edit_icon_color(page, 'Browser Dark', '#FFAA1234')
                dark = signed(0xFFAA1234)
                saved(page, 'Browser Dark', dark)
                print('PASS dark theme Canvas pixels:', canvas_pixels(page, (54, 101, 110)), flush=True)
                dual = download(page, 'theme-dual-roundtrip.tgskin')
                assert_resources(bundle, dual, {'theme/theme.json', 'theme_dark/theme.json'})
                assert json.loads(dual['theme/theme.json'])['keyIconColor'] == light
                assert json.loads(dual['theme_dark/theme.json'])['keyIconColor'] == dark
                print('PASS both palette edits export together; manifest resolves both resources and original attachments stay exact', flush=True)

                page.reload(wait_until='domcontentloaded')
                page.locator('#tabbtn-theme').click()
                wait_current(page, 'Browser Dark', 'keyIconColor', dark)
                skin_ready(page)
                select(page, 'Browser Light')
                wait_current(page, 'Browser Light', 'keyIconColor', light)
                skin_ready(page)
                page.evaluate('window.scrollTo(0, 0)')
                screenshot(page, 'theme-desktop-skin')
                open_extensions(page)
                page.locator('#theme-compatibility-card').evaluate("node => node.scrollIntoView({block:'start'})")
                screenshot(page, 'theme-desktop-controls')
                page.locator('#theme-extension-fields').evaluate("node => node.scrollIntoView({block:'start'})")
                screenshot(page, 'theme-desktop-bindings')
                select(page, 'Browser Dark')
                skin_ready(page)
                restored_dual = download(page, 'theme-dual-restored.tgskin')
                assert_resources(bundle, restored_dual, {'theme/theme.json', 'theme_dark/theme.json'})
                assert json.loads(restored_dual['theme/theme.json'])['keyIconColor'] == light
                assert json.loads(restored_dual['theme_dark/theme.json'])['keyIconColor'] == dark

                page.set_viewport_size({'width': 390, 'height': 844})
                page.evaluate('window.scrollTo(0, 0)')
                skin_ready(page)
                print('PASS mobile preserveArt subtitle bounds:', subtitle_bounds(page), flush=True)
                screenshot(page, 'theme-mobile-skin')
                open_extensions(page)
                page.locator('#theme-compatibility-card').evaluate("node => node.scrollIntoView({block:'start'})")
                screenshot(page, 'theme-mobile-controls')
                page.locator('#theme-extension-fields').evaluate("node => node.scrollIntoView({block:'start'})")
                screenshot(page, 'theme-mobile-bindings')
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'mobile theme controls overflow horizontally'
                # A bad second variant must leave the complete current library unchanged.
                broken = dict(bundle)
                del broken['theme_dark/surfaces/pressed.9.png']
                previous_cards = page.locator('#theme-list .theme-card').count()
                previous = current(page)
                upload(page, 'broken.tgskin', broken)
                expect(page.locator('#theme-qr-meta')).to_contain_text('失败')
                assert page.locator('#theme-list .theme-card').count() == previous_cards
                assert current(page) == previous
                print('PASS invalid second palette rejects the whole bundle without changing the library', flush=True)

                # Pressed-only skins still constrain labels while at rest, just as KeyView does.
                pressed_only = theme('Browser Pressed Only')
                pressed_only['surfaceImages'] = {'LETTER_PRESSED': 'pressed.9.png'}
                pressed_only['keySurfaceImages'] = {'text/1/1': {'pressed': 'pressed.9.png', 'preserveArt': True}}
                upload(page, 'pressed-only.zip', {'theme.json': encoded(pressed_only), 'pressed.9.png': png((237, 179, 111), True)})
                expect(page.locator('#theme-qr-meta')).to_contain_text('已导入 1 个文件')
                select(page, 'Browser Pressed Only')
                wait_current(page, 'Browser Pressed Only')
                for width in (1440, 390):
                    page.set_viewport_size({'width': width, 'height': 1000 if width == 1440 else 844})
                    page.evaluate('window.scrollTo(0, 0)')
                    target = page.locator('#layout-preview .layout-key[data-preview-row="0"][data-preview-key="0"]').first
                    target.scroll_into_view_if_needed()
                    page.wait_for_function('''() => !!document.querySelector('#layout-preview .layout-key[data-preview-row="0"][data-preview-key="0"] .layout-key-native-alt').style.top''')
                    page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
                    def label_position():
                        return target.evaluate('''key => {
                            const main = key.querySelector('.layout-key-main').getBoundingClientRect();
                            const label = key.querySelector('.layout-key-native-alt').getBoundingClientRect();
                            return {mainBottom: main.bottom, top: label.top, bottom: label.bottom};
                        }''')
                    before_press = label_position()
                    assert before_press['mainBottom'] <= before_press['top'] + 0.5, before_press
                    assert target.locator('.theme-key-surface-layer').evaluate('node => getComputedStyle(node).backgroundImage') == 'none'
                    box = target.bounding_box()
                    page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
                    page.mouse.down()
                    try:
                        expect(target).to_have_attribute('data-theme-surface', 'key')
                        assert label_position() == before_press, 'pressed-only labels shifted on press'
                    finally:
                        page.mouse.move(box['x'] - 5, box['y'] - 5)
                        page.mouse.up()
                    expect(target).to_have_attribute('data-theme-surface', '')
                    assert label_position() == before_press, 'pressed-only labels shifted on release'
                    print(f'PASS pressed-only skin keeps rest/press/release label anchors at {width}: {before_press}', flush=True)

                assert not errors, 'browser JavaScript errors: ' + '\n'.join(errors)
                print('PASS desktop/mobile real Page.screenshot captures and zero pageerror events', flush=True)
            except Exception:
                screenshot(page, 'theme-browser-failure')
                if page is not None:
                    print('Theme import status:', page.locator('#theme-qr-meta').text_content(), flush=True)
                    print('Draft status:', page.locator('#draft-save-status').text_content(), flush=True)
                raise
            finally:
                context.close()
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


if __name__ == '__main__':
    main()
