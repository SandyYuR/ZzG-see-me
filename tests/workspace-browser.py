"""Browser regression coverage for workspace transactions and toolbar previews.
Run: python tests/workspace-browser.py
Requires Python Playwright and Chromium (override CHROMIUM_PATH if needed).
Set F5A_SHOTS to save the reviewed desktop, mobile, and symbols screenshots.
"""
import functools
import json
import os
import re
import time
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}'
shots = os.environ.get('F5A_SHOTS')


def snapshot(page, name):
    if shots:
        Path(shots).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(shots) / f'{name}.png'), full_page='mobile' not in name)


def layout(page):
    return json.loads(page.locator('#layout-json').input_value())


def key(page, row=0, index=0):
    return page.locator(f'#layout-preview [data-preview-row="{row}"][data-preview-key="{index}"]').first


def site_palette(page, mode):
    menu = page.locator('.site-options')
    if not menu.evaluate('node => node.open'):
        menu.locator('summary').click()
    menu.locator(f'[data-site-theme="{mode}"]').click()
    menu.locator('summary').press('Escape')


def upload(page, data, target='layout-import-file'):
    page.locator(f'#{target}').set_input_files({
        'name': 'fixture.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode(),
    })


def alpha(main):
    return {'type': 'AlphabetKey', 'main': main, 'alt': '1'}


def wait_for_preview_route(page, pending):
    # Playwright emits Request before dispatching the Route callback. Pump its dispatcher
    # until the route is actually paused, rather than using elapsed time as evidence.
    deadline = time.monotonic() + 5
    while not pending and time.monotonic() < deadline:
        page.wait_for_timeout(10)
    assert len(pending) == 1, f'expected one shared preview request: {[r.request.url for r in pending]}'


def offline(route):
    if '/api/v1/' in route.request.url:
        route.fulfill(status=404, content_type='application/json', body='{"message":"offline"}')
    elif route.request.url.startswith(url):
        route.continue_()
    else:
        route.abort()


def check_early_json_draft(browser):
    context = browser.new_context(viewport={'width': 1440, 'height': 1000})
    context.route('**/*', offline)
    page = context.new_page()
    try:
        page.goto(url, wait_until='domcontentloaded')
        expect(page.locator('#theme-qr-meta')).to_have_text('点击“分享当前激活主题”可自动导出 ZIP 或二维码长图')
        expect(page.locator('#layout-json')).not_to_be_empty()
        original = layout(page)
        page.evaluate('''() => {
            const input = document.querySelector('#layout-json');
            const draft = JSON.parse(input.value);
            draft.default[0][0].main = 'Ω';
            document.querySelector('#workspace-json-toggle').click();
            input.value = JSON.stringify(draft);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            document.querySelector('#layout-download-json').click();
        }''')
        expect(page.locator('#workspace-json-dialog')).to_be_visible()
        assert json.loads(page.evaluate('localStorage.getItem("f5a-workspace-layout-json-v2")'))['default'][0][0]['main'] == 'Ω'
        with page.expect_download() as download:
            page.locator('#workspace-json-current').click()
        assert json.loads(Path(download.value.path()).read_text()) == original
        snapshot(page, 'workspace-early-json-draft')
        print('PASS JSON draft and export guard before the first disclosure toggle event')
    except Exception:
        snapshot(page, 'workspace-early-json-failure')
        raise
    finally:
        context.close()


try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
        check_early_json_draft(browser)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, color_scheme='light')
        context.route('**/*', offline)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url, wait_until='domcontentloaded')
        expect(page.locator('body')).to_have_class('layout-workspace-active')
        assert page.evaluate('''() => {
            const ids = Array.from(document.querySelectorAll('[id]'), e => e.id);
            return ids.length === new Set(ids).size;
        }'''), 'duplicate DOM IDs'
        expect(page.locator('#layout-json-card')).to_be_visible()
        expect(page.locator('#layout-json')).not_to_be_empty()
        preview = page.locator('.keyboard-preview-panel').bounding_box()
        assert page.locator('.tabs').bounding_box()['y'] >= preview['y'] + preview['height'] - 1
        assert page.locator('#key-inspector').bounding_box()['x'] >= preview['x'] + preview['width'] - 1
        assert page.locator('#editing-workspace > :not(#shared-preview-host)').evaluate_all('(nodes) => nodes.map(node => node.id)') == ['key-inspector']
        assert page.locator('#tab-layout > #layout-file-card').bounding_box()['y'] >= page.locator('.tabs').bounding_box()['y'] + page.locator('.tabs').bounding_box()['height'] - 1
        assert page.locator('#layout-file-card').bounding_box()['y'] < page.locator('#layout-arrangement-card').bounding_box()['y']
        controls = [page.locator(f'#preview-{name} > summary') for name in ['simulation', 'appearance']]
        anchors = [control.bounding_box() for control in controls]
        for index in [0, 1]:
            controls[index].click()
            assert controls[index].evaluate('node => node.parentElement.open')
            assert not controls[1-index].evaluate('node => node.parentElement.open')
            assert all(abs(control.bounding_box()['y'] - anchor['y']) <= 1 for control, anchor in zip(controls, anchors))
        controls[1].click()
        assert page.locator('.keyboard-preview-panel').evaluate('(p) => p.parentElement.id') == 'shared-preview-host'
        key(page).click()
        expect(page.locator('#inspector-main')).to_have_value('Q')
        page.locator('#inspector-main').fill('Ω')
        page.locator('#inspector-weight').click()
        expect(key(page)).to_contain_text('Ω')
        assert layout(page)['default'][0][0]['main'] == 'Q', 'blur must not commit a draft'
        key(page, 0, 1).click()
        expect(page.locator('#workspace-leave-dialog')).to_be_visible()
        page.locator('#workspace-leave-stay').click()
        expect(page.locator('#inspector-main')).to_have_value('Ω')
        key(page, 0, 1).click()
        page.locator('#workspace-leave-apply').click()
        expect(page.locator('#inspector-main')).to_have_value('W')
        assert layout(page)['default'][0][0]['main'] == 'Ω'
        page.locator('#inspector-main').fill('AB')
        page.locator('#inspector-apply').click()
        expect(page.locator('#inspector-status')).to_contain_text('单个字符')
        assert layout(page)['default'][0][1]['main'] == 'W'
        page.locator('#inspector-revert').click()
        page.locator('#inspector-weight').fill('0.15')
        page.locator('#inspector-position > summary').click()
        page.locator('#inspector-right').click()
        assert layout(page)['default'][0][1]['main'] == 'W'
        expect(page.locator('#inspector-key-position')).to_contain_text('第 3 键')
        page.locator('#inspector-revert').click()
        expect(page.locator('#inspector-key-position')).to_contain_text('第 2 键')
        page.locator('#inspector-main').fill('Ж')
        page.locator('#inspector-right').click()
        page.locator('#inspector-apply').click()
        assert layout(page)['default'][0][2]['main'] == 'Ж'
        page.locator('#top-undo').click()
        assert layout(page)['default'][0][1]['main'] == 'W', 'one undo restores movement and fields together'
        page.locator('#top-redo').click()
        assert layout(page)['default'][0][2]['main'] == 'Ж'
        # Row chips retain the complete modal editor; cancel keeps committed data.
        page.locator('#layout-rows .layout-chip').first.click()
        expect(page.locator('#layout-key-dialog')).to_be_visible()
        page.locator('#layout-key-main').fill('X')
        page.locator('#layout-key-cancel').click()
        assert layout(page)['default'][0][0]['main'] == 'Ω'
        # Refresh preserves an unfinished key independently from the layout document.
        key(page).click()
        page.locator('#inspector-main').fill('Д')
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('#inspector-main')).to_have_value('Д')
        assert layout(page)['default'][0][0]['main'] == 'Ω'
        page.locator('#tabbtn-theme').click()
        page.locator('#workspace-leave-discard').click()
        expect(page.locator('#tab-theme')).to_be_visible()
        page.locator('#tabbtn-layout').click()
        key(page).click()
        expect(page.locator('#inspector-main')).to_have_value('Ω')
        # JSON is an explicit draft, survives malformed input/refresh, and guards export.
        source = layout(page)
        source['default'][0][0]['main'] = 'K'
        page.locator('#workspace-json-toggle').click()
        page.locator('#layout-json').fill(json.dumps(source))
        expect(key(page)).to_contain_text('Ω')
        page.locator('#layout-download-json').click()
        expect(page.locator('#workspace-json-dialog')).to_be_visible()
        with page.expect_download() as download:
            page.locator('#workspace-json-current').click()
        assert json.loads(Path(download.value.path()).read_text())['default'][0][0]['main'] == 'Ω'
        page.locator('#layout-json-format').click()
        expect(key(page)).to_contain_text('Ω')
        expect(page.locator('#layout-json-status')).to_contain_text('未应用')
        page.locator('#layout-json-apply').click()
        # CapsState.None renders a single ASCII letter in lowercase; JSON retains 'K'.
        expect(key(page).locator('.layout-key-main')).to_have_text('k')
        page.locator('#layout-json').fill('{unfinished')
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('#layout-json')).to_have_value('{unfinished')
        expect(key(page).locator('.layout-key-main')).to_have_text('k')
        page.locator('#layout-download-json').click()
        page.locator('#workspace-json-apply').click()
        expect(page.locator('#layout-json-status')).to_contain_text('JSON 错误')
        expect(page.locator('#layout-json')).to_have_value('{unfinished')
        page.locator('#layout-json-revert').click()
        assert layout(page)['default'][0][0]['main'] == 'K'
        # Split simulation suspends the draft and resumes it on the same source key.
        key(page).click()
        page.locator('#inspector-main').fill('D')
        page.locator('#preview-simulation > summary').click()
        page.locator('#pt-split').check()
        expect(page.locator('#inspector-empty')).to_be_visible()
        page.locator('#pt-split').uncheck()
        key(page).click()
        expect(page.locator('#inspector-main')).to_have_value('D')
        page.locator('#inspector-revert').click()
        # The split preview edits its actual variant; regular layout remains untouched.
        upload(page, {'default': {'default': [[alpha('A'), alpha('B')]], '__variant__:split': [[alpha('X'), alpha('Y')]]}})
        page.locator('#pt-split').check()
        key(page).click()
        expect(page.locator('#layout-split-mode')).to_be_checked()
        expect(page.locator('#inspector-main')).to_have_value('X')
        page.locator('#inspector-main').fill('Z')
        page.locator('#inspector-apply').click()
        data = layout(page)['default']
        assert data['default'][0][0]['main'] == 'A'
        assert data['__variant__:split'][0][0]['main'] == 'Z'
        page.locator('#layout-split-mode').uncheck()
        # A guarded selector change must retain the requested destination after apply.
        upload(page, {'first': [[alpha('A')]], 'second': [[alpha('B')]]})
        key(page).click()
        page.locator('#inspector-main').fill('C')
        page.locator('#layout-base-select').select_option('second')
        expect(page.locator('#layout-base-select')).to_have_value('first')
        page.locator('#workspace-leave-apply').click()
        expect(page.locator('#layout-base-select')).to_have_value('second')
        assert layout(page)['first'][0][0]['main'] == 'C'
        # Preserve Android-specific nested actions and display maps during quick edits.
        fixture = {'custom': [[{'type': 'MacroKey', 'label': 'hello', 'tap': {'macro': [{'type': 'text', 'text': 'hi'}]}, 'displayText': {'schema': 'Hello'}, 'composeOverride': {'type': 'MacroKey', 'label': 'composing', 'tap': {'macro': [{'type': 'text', 'text': 'ok'}]}}}]]}
        upload(page, fixture)
        key(page).click()
        original = layout(page)['custom'][0][0]
        page.locator('#inspector-label').fill('greeting')
        page.locator('#inspector-apply').click()
        edited = layout(page)['custom'][0][0]
        for prop in ['tap', 'displayText', 'composeOverride']:
            assert edited[prop] == original[prop], prop
        # Copying a row creates an independent copy and one undo removes it.
        page.locator('#layout-rows .row-copy').first.click()
        assert len(layout(page)['custom']) == 2
        page.locator('#top-undo').click()
        assert len(layout(page)['custom']) == 1
        # Desktop drag remains functional after explicit edits.
        upload(page, {'drag': [[alpha('A'), alpha('B'), alpha('C')]]})
        chips = page.locator('#layout-rows .layout-chip')
        chips.nth(0).drag_to(chips.nth(2), target_position={'x': 30, 'y': 15})
        assert layout(page)['drag'][0][-1]['main'] == 'A'
        print('PASS workspace drafts, guards, JSON, undo, split, and drag')

        # Layer creation, source copying, shared height, and deleting only its split variant.
        page.locator('#pt-split').uncheck()
        upload(page, {'rime': [[alpha('A')]], 'number': [[alpha('1')]]})
        page.locator('#layout-base-select').select_option('rime')
        page.locator('#layout-add-layout').click()
        page.locator('#layout-add-kind').select_option('layer')
        expect(page.locator('#layout-add-source')).to_be_visible()
        page.locator('#layout-add-source').select_option('number')
        page.locator('#layout-add-name').fill('数字')
        page.locator('#layout-add-dialog-save').click()
        expect(page.locator('#layout-submode-select')).to_have_value('__layer__:数字')
        expect(page.locator('#layout-submode-select option:checked')).to_have_text('层：数字')
        assert layout(page)['rime']['__layer__:数字']['default'][0][0]['main'] == '1'
        page.locator('#layout-settings-card > summary').click()
        page.locator('#layout-height-override').fill('35')
        page.locator('#layout-height-override').press('Tab')
        page.locator('#layout-height-override-landscape').fill('48')
        page.locator('#layout-height-override-landscape').press('Tab')
        page.locator('#layout-split-mode').check()
        expect(page.locator('#layout-height-override')).to_have_value('35')
        page.locator('#layout-height-override').fill('40')
        page.locator('#layout-height-override').press('Tab')
        child = layout(page)['rime']['__layer__:数字']
        assert child['__meta__']['keyboard_height_percent'] == 40
        assert child['__meta__']['keyboard_height_percent_landscape'] == 48
        assert isinstance(child['__variant__:split'], list), 'height must not add variant metadata'
        page.once('dialog', lambda dialog: dialog.accept())
        page.locator('#layout-delete-layout').click()
        expect(page.locator('#layout-split-mode')).not_to_be_checked()
        expect(page.locator('#layout-submode-select')).to_have_value('__layer__:数字')
        child = layout(page)['rime']['__layer__:数字']
        assert child['default'][0][0]['main'] == '1'
        assert '__variant__:split' not in child
        with page.expect_download() as download:
            page.locator('#layout-download-json').click()
        exported = json.loads(Path(download.value.path()).read_text())
        upload(page, exported)
        assert layout(page) == exported, 'layer/height data must survive export and reimport'
        print('PASS layer creation, source selection, shared height, split deletion, and round trip')

        upload(page, {'numeric': [[{'type': 'NumPadKey', 'sym': 65513, 'label': '定制', 'weight': 0.2}]]})
        page.locator('#layout-rows .layout-chip').first.click()
        expect(page.locator('#layout-key-numpad-sym')).to_have_value('65513')
        page.locator('#layout-key-weight').fill('0.3')
        page.locator('#layout-key-save').click()
        edited = layout(page)['numeric'][0][0]
        assert edited['sym'] == 65513 and edited['label'] == '定制' and edited['weight'] == 0.3

        upload(page, {'letters': [[{'type': 'AlphabetKey', 'main': 'a', 'alt': '1', 'displayText': {'': 'fallback'}}]]})
        page.locator('#layout-rows .layout-chip').first.click()
        page.locator('#layout-key-open-display-text').click()
        expect(page.locator('.display-map-key')).to_have_value('')
        page.locator('.display-map-value').fill(' padded ')
        page.locator('#layout-key-display-save').click()
        page.locator('#layout-key-save').click()
        assert layout(page)['letters'][0][0]['displayText'] == {'': ' padded '}
        print('PASS complete key editing preserves NumPad keysym/label and display mapping whitespace')

        upload(page, {'row-settings': [[alpha('A'), alpha('B'), alpha('C')]]})
        page.locator('#layout-split-mode').check()
        before_settings = layout(page)
        page.locator('#layout-rows .row-settings').first.click()
        page.locator('#layout-row-settings-height').fill('101')
        page.locator('#layout-row-settings-save').click()
        expect(page.locator('#layout-row-settings-dialog')).to_be_visible()
        expect(page.locator('#layout-row-settings-status')).to_contain_text('1..100')
        assert layout(page) == before_settings
        page.locator('#layout-row-settings-height').fill('30')
        page.locator('#layout-row-settings-boundary').select_option('1')
        page.locator('#layout-row-settings-keep-together').check()
        expect(page.locator('#layout-row-settings-boundary')).to_be_disabled()
        page.locator('#layout-row-settings-save').click()
        saved_row = layout(page)['row-settings']['__variant__:split'][0]
        assert all(item['rowHeightPercent'] == 30 for item in saved_row)
        assert saved_row[0]['splitRowDisabled'] is True
        assert saved_row[1]['splitAfter'] is True
        page.locator('#top-undo').click()
        assert layout(page) == before_settings
        page.locator('#top-redo').click()
        assert layout(page)['row-settings']['__variant__:split'][0] == saved_row
        page.locator('#layout-split-mode').uncheck()
        print('PASS row height, split continuity/boundary, validation, undo, and redo')

        # Selecting an icon set for editing and binding it to a theme are separate actions.
        toolbar = page.locator('#layout-preview > .kb-tb-host')
        page.locator('#tabbtn-icon-theme').click()
        icon_theme = page.locator('.icon-theme-card').nth(1)
        theme_id = icon_theme.get_attribute('data-icon-theme-id')
        assert theme_id
        icon_theme.click()
        expect(page.locator(f'.icon-theme-card.active[data-icon-theme-id="{theme_id}"]')).to_be_visible()
        upload(page, {'name': 'Toolbar test', 'icons': {'system.toolbar_toggle': 'TEST-A'}}, 'icon-theme-import-json-file')
        icon_theme = page.locator('.icon-theme-card').filter(has_text='Toolbar test')
        expect(icon_theme).to_be_visible()
        theme_id = icon_theme.get_attribute('data-icon-theme-id')
        assert theme_id
        page.locator('#tabbtn-theme').click()
        page.locator('#theme-binding-icons').select_option(value=theme_id)
        page.locator('#tabbtn-layout').click()
        toggle = page.locator('#layout-preview [data-kb-tb-btn="toolbar_toggle"]')
        expect(toggle).to_contain_text('TEST-A')
        page.locator('#tabbtn-icon-theme').click()
        page.locator('.icon-slot-edit-btn[data-slot="system.toolbar_toggle"]').click()
        page.locator('#icon-slot-emoji').fill('TEST-B')
        page.locator('#icon-slot-save').click()
        page.locator('#tabbtn-layout').click()
        expect(toggle).to_contain_text('TEST-B')
        # Async file icons repaint on completion, deduplicate requests, and ignore late old themes.
        page.locator('#tabbtn-icon-theme').click()
        bind_icons = page.locator('#icon-theme-bind-current')
        pending = []
        page.route(re.compile(r'/api/v1/icon-theme/preview\?'), lambda route: pending.append(route))
        with page.expect_request(re.compile(r'/api/v1/icon-theme/preview\?')):
            upload(page, {'name': 'Async icons', 'icons': {'system.toolbar_toggle': 'file:button_icons/one.png'}}, 'icon-theme-import-json-file')
        bind_icons.click()
        wait_for_preview_route(page, pending)
        pending.pop().fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="red"/></svg>')
        expect(toggle.locator('.kb-tb-mask')).to_have_attribute('style', re.compile('mask-image:url.*blob:'))
        with page.expect_request(re.compile(r'/api/v1/icon-theme/preview\?')):
            upload(page, {'name': 'Late icons', 'icons': {'system.toolbar_toggle': 'file:button_icons/late.png'}}, 'icon-theme-import-json-file')
        bind_icons.click()
        wait_for_preview_route(page, pending)
        page.locator('.icon-theme-card', has_text='Toolbar test').click()
        bind_icons.click()
        expect(toggle).to_contain_text('TEST-B')
        pending.pop().fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="12"/></svg>')
        page.wait_for_timeout(100)
        expect(toggle).to_contain_text('TEST-B')
        expect(page.locator('.icon-slot-row[data-slot="system.toolbar_toggle"] .icon-slot-custom-preview img')).to_have_count(0)
        expect(page.locator('.icon-slot-row[data-slot="system.toolbar_toggle"] .icon-slot-custom-preview')).to_contain_text('TEST')
        # A different file in the same theme/slot must not reuse the previous blob.
        page.locator('.icon-theme-card', has_text='Async icons').click()
        expect(toggle).to_contain_text('TEST-B')
        bind_icons.click()
        icon_source = json.loads(page.locator('#icon-theme-json').input_value())
        icon_source['icons']['system.toolbar_toggle'] = 'file:button_icons/two.png'
        page.locator('#icon-theme-json-card > summary').click()
        page.locator('#icon-theme-json').fill(json.dumps(icon_source))
        page.locator('#icon-theme-json-format').click()
        page.wait_for_timeout(150)
        assert len(pending) == 1, 'changed file reference must fetch a new preview'
        pending.pop().fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="12" height="12"/></svg>')
        expect(toggle.locator('.kb-tb-mask')).to_have_attribute('style', re.compile('mask-image:url.*blob:'))
        page.locator('.icon-theme-card', has_text='Toolbar test').click()
        bind_icons.click()
        # Symbol categories and group clicks keep their toolbar sibling intact.
        page.locator('#tabbtn-symbols').click()
        expect(toolbar).to_be_visible()
        expect(toggle).to_contain_text('TEST-B')
        for kind in ['symbols', 'emoji', 'kaomoji']:
            page.locator('#sym-kind').select_option(kind)
            expect(toolbar).to_be_visible()
            groups = page.locator('#layout-preview [data-group-index]')
            if groups.count() > 1:
                groups.nth(1).click()
                expect(toolbar).to_be_visible()
        h = page.locator('#layout-preview').bounding_box()['height']
        page.locator('#pt-kb-toolbar-status').check()
        expect(page.locator('#layout-preview .kb-tb-status')).to_be_visible()
        assert abs(page.locator('#layout-preview').bounding_box()['height'] - h) <= 2
        page.locator('#pt-kb-toolbar-status').uncheck()
        page.locator('#pt-kb-toolbar').uncheck()
        expect(toolbar).to_have_count(0)
        page.locator('#pt-kb-toolbar').check()
        expect(toolbar).to_be_visible()
        # Keep documentation screenshots free of test-only icon text.
        page.locator('#tabbtn-icon-theme').click()
        page.locator('.icon-theme-card[data-icon-theme-id="builtin-default"]').click()
        bind_icons.click()
        page.locator('#tabbtn-symbols').click()
        snapshot(page, 'workspace-symbols-toolbar')
        print('PASS theme selection, slot save, async icon refresh/race, and symbol toolbar')

        # Full default keyboard screenshots, including selected inspector and dark mode.
        page.locator('#tabbtn-layout').click()
        page.on('dialog', lambda d: d.accept())
        page.locator('#layout-reset').click()
        key(page).click()
        page.evaluate('window.scrollTo(0,0)')
        snapshot(page, 'workspace-desktop-light')
        site_palette(page, 'dark')
        snapshot(page, 'workspace-desktop-dark')
        site_palette(page, 'light')
        mobile = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, color_scheme='light')
        mobile.route('**/*', offline)
        mp = mobile.new_page()
        mp.on('pageerror', lambda e: errors.append(str(e)))
        mp.goto(url, wait_until='domcontentloaded')
        expect(mp.locator('body')).to_have_class('layout-workspace-active')
        preview = mp.locator('.keyboard-preview-panel').bounding_box()
        assert mp.locator('.tabs').bounding_box()['y'] >= preview['y'] + preview['height'] - 1
        key(mp).tap()
        expect(mp.locator('#inspector-form')).to_be_visible()
        mp.locator('#inspector-main').fill('M')
        expect(mp.locator('#inspector-main')).to_have_value('M')
        expect(key(mp).locator('.layout-key-main')).to_have_text('m')
        assert layout(mp)['default'][0][0]['main'] == 'Q'
        mp.locator('#inspector-apply').tap()
        assert layout(mp)['default'][0][0]['main'] == 'M'
        snapshot(mp, 'workspace-mobile')
        mp.set_viewport_size({'width': 390, 'height': 480})
        mp.wait_for_function('() => document.querySelector(".inspector-actions").getBoundingClientRect().bottom <= innerHeight + 1')
        for selector in ['.keyboard-preview-panel', '.inspector-actions']:
            box = mp.locator(selector).bounding_box()
            assert 0 <= box['y'] and box['y'] + box['height'] <= 481, selector
        pinned = mp.locator('.keyboard-preview-panel').bounding_box()
        moved = mp.locator('.inspector-body').evaluate('node => { node.scrollTop = node.scrollHeight; return node.scrollTop }')
        assert moved > 0 and mp.locator('.keyboard-preview-panel').bounding_box() == pinned
        key(mp, 0, 1).tap()
        expect(mp.locator('#inspector-main')).to_have_value('W')
        mp.locator('#inspector-close').tap()
        mp.locator('#layout-rows .layout-chip').first.tap()
        expect(mp.locator('#layout-key-dialog')).to_be_visible()
        mp.locator('#layout-key-cancel').tap()
        assert mp.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'mobile horizontal overflow'
        for width in [360, 768, 980, 981, 1024, 1080, 1081, 1440, 1920]:
            page.set_viewport_size({'width': width, 'height': 900})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'overflow at {width}px'
            page.wait_for_function('''() => {
                const root = document.querySelector('#layout-preview');
                const row = root.querySelector('.layout-row .keys');
                if (!row) return true;
                const expected = parseFloat(root.style.getPropertyValue('--preview-keyboard-max-width'));
                return Math.abs(row.getBoundingClientRect().width - expected) < 2;
            }''')
        assert not errors, errors
        print('PASS desktop/mobile geometry, touch, and zero page errors')
        parity = context.new_page()
        parity.goto(url, wait_until='domcontentloaded')
        # The parity helpers dispatch events directly, so wait for async startup
        # and draft restoration to finish before importing their first fixture.
        expect(parity.locator('#theme-qr-meta')).to_have_text('点击“分享当前激活主题”可自动导出 ZIP 或二维码长图')
        expect(parity.locator('#layout-json')).not_to_be_empty()
        expect(key(parity)).to_be_visible()
        parity.add_script_tag(path=str(ROOT / 'tests/browser-parity.js'))
        result = parity.evaluate('async () => await F5aBrowserParity.runCore()')
        assert len(result['pass']) == 6 and not result['errors'], result
        labels = parity.evaluate('async () => await F5aBrowserParity.runAltLabels()')
        assert len(labels['pass']) == 7 and not labels['errors'], labels
        text = parity.evaluate('async () => await F5aBrowserParity.runTextPreview()')
        assert len(text['pass']) == 8 and not text['errors'], text
        for mode in ['light', 'dark', 'auto']:
            site_palette(parity, mode)
            button = parity.locator('.text-editor-titlebar .te-btn').first
            button.hover()
            assert button.evaluate('(n) => getComputedStyle(n).backgroundColor') == 'rgba(0, 0, 0, 0)'
            button.focus()
            assert button.evaluate('(n) => getComputedStyle(n).backgroundColor') == 'rgba(0, 0, 0, 0)'
        workbench = parity.evaluate('async () => await F5aBrowserParity.runWorkbenchUpdate()')
        assert len(workbench['pass']) == 3 and not workbench['errors'], workbench
        ink = workbench['watercolorInk']
        assert min(ink['ink'], ink['gray'], ink['pink']) > 0 and ink['oldInk'] == 0, ink
        parity.evaluate('F5aBrowserParity.restoreStorage()')
        print('PASS source parity: layers, row settings, macros, symbols, orientation, labels, fonts, and title surfaces')
        browser.close()
finally:
    server.shutdown()
