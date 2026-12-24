"""Browser coverage for December symbols, toolbar config and auxiliary metadata.
Run with existing Python Playwright; set CHROMIUM_PATH and optionally F5A_SHOTS.
"""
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

def upload(page, selector, value, name='fixture.json'):
    page.locator(selector).set_input_files({'name': name, 'mimeType': 'application/json', 'buffer': json.dumps(value, ensure_ascii=False).encode()})

def open_state(page):
    control = page.locator('#preview-simulation')
    if not control.evaluate('node => node.open'):
        control.locator('summary').click()

def shot(page, name):
    if os.environ.get('F5A_SHOTS'):
        folder = Path(os.environ['F5A_SHOTS'])
        folder.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(folder / (name + '.png')), full_page=False)

def run(browser, url, width, height):
    context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=width < 600, has_touch=width < 600, color_scheme='light')
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url, wait_until='domcontentloaded')
    expect(page.locator('#theme-qr-meta')).not_to_be_empty()
    page.locator('#tabbtn-symbols').click()
    page.locator('#sym-kind').select_option('emoji')
    data = {'multiLine': False, 'keywords': {'🐱': ['cat', '猫'], '🐶': ['dog']}, 'future': {'retained': True}, 'groups': [
        {'names': {'zh-CN': '动物', 'en': 'Animals'}, 'symbols': ['🐱', '🐶'], 'groupExtra': 42},
        {'names': {'zh-CN': '天气'}, 'symbols': ['☀️', '🌧️']}
    ]}
    upload(page, '#sym-import-file', data)
    open_state(page)
    page.locator('#pt-symbol-style').select_option('swan')
    expect(page.locator('.sym-pv-swan-footer')).to_be_visible()
    before = page.locator('#layout-preview').bounding_box()['height']
    page.locator('.sym-pv-search').click()
    expect(page.locator('#pt-symbol-search')).to_be_focused()
    page.locator('#pt-symbol-search').fill('cat')
    expect(page.locator('.sym-pv-cell')).to_have_count(1)
    expect(page.locator('.sym-pv-cell')).to_have_text('🐱')
    assert abs(page.locator('#layout-preview').bounding_box()['height'] - before) < 2
    page.locator('#pt-symbol-search').fill('no-such-keyword')
    expect(page.locator('.sym-pv-empty')).to_have_text('没有匹配的条目')
    page.locator('#pt-symbol-search').fill('')
    page.locator('.sym-pv-group').nth(1).click()
    expect(page.locator('.sym-pv-group').nth(1)).to_have_attribute('aria-pressed', 'true')
    page.locator('.sym-pv-group').nth(0).click()
    # A horizontal group swipe changes groups; a vertical scroll does not.
    pane = page.locator('.sym-pv-cell').first.locator('..').locator('..').locator('..')
    pane.dispatch_event('pointerdown', {'pointerId': 9, 'clientX': 100, 'clientY': 80, 'button': 0, 'isPrimary': True})
    pane.dispatch_event('pointerup', {'pointerId': 9, 'clientX': 105, 'clientY': 180, 'button': 0, 'isPrimary': True})
    expect(page.locator('.sym-pv-group').nth(0)).to_have_attribute('aria-pressed', 'true')
    pane.dispatch_event('pointerdown', {'pointerId': 10, 'clientX': 180, 'clientY': 80, 'button': 0, 'isPrimary': True})
    pane.dispatch_event('pointerup', {'pointerId': 10, 'clientX': 30, 'clientY': 82, 'button': 0, 'isPrimary': True})
    expect(page.locator('.sym-pv-group').nth(1)).to_have_attribute('aria-pressed', 'true')
    with page.expect_download() as info:
        page.locator('#sym-export-json').click()
    result = json.loads(Path(info.value.path()).read_text(encoding='utf-8'))
    assert result['keywords'] == data['keywords'] and result['future'] == data['future']
    assert result['groups'][0]['groupExtra'] == 42
    page.locator('.sym-pv-action[aria-label="颜文字"]').click()
    expect(page.locator('#sym-kind')).to_have_value('kaomoji')
    expect(page.locator('.sym-pv-swan-footer')).to_be_visible()
    page.locator('#preview-simulation > summary').click()
    shot(page, 'alignment-swan-' + str(width))
    page.locator('.sym-pv-action[aria-label="返回键盘"]').click()
    expect(page.locator('#tabbtn-layout')).to_have_attribute('aria-selected', 'true')

    open_state(page)
    toolbar = {'kawaiiBarButtons': [{'id': 'language_switch', 'label': '语言', 'icon': '中', 'iconAscii': '英'}], 'statusAreaButtons': []}
    upload(page, '#pt-toolbar-config-file', toolbar, 'ButtonsLayout.json')
    expect(page.locator('#pt-toolbar-config-status')).to_contain_text('已载入')
    expect(page.locator('.kb-tb-group .kb-tb-btn')).to_have_count(1)
    original_icon = page.locator('.kb-tb-group .kb-tb-mask').get_attribute('style')
    page.locator('#pt-toolbar-ascii').check()
    expect(page.locator('.kb-tb-group .kb-tb-mask')).not_to_have_attribute('style', original_icon)
    upload(page, '#pt-toolbar-config-file', {'kawaiiBarButtons': 'broken'})
    expect(page.locator('#pt-toolbar-config-status')).to_contain_text('载入失败')
    expect(page.locator('.kb-tb-group .kb-tb-btn')).to_have_count(1)
    upload(page, '#pt-toolbar-config-file', {'kawaiiBarButtons': [], 'statusAreaButtons': []})
    expect(page.locator('.kb-tb-group .kb-tb-btn')).to_have_count(0)
    page.locator('#pt-toolbar-config-reset').click()
    assert page.locator('.kb-tb-group .kb-tb-btn').count() > 0
    page.locator('#preview-simulation > summary').click()

    alpha = lambda value: {'type': 'AlphabetKey', 'main': value}
    aux_key = {'type': 'MacroKey', 'label': 'Esc', 'tap': {'macro': [{'type': 'tap', 'keys': [{'fcitx': 'Escape'}]}]}}
    layout = {'default': {'default': [[alpha('a'), alpha('b')], [{'type': 'SpaceKey'}, {'type': 'BackspaceKey'}]], '__meta__': {'aux_bar': {
        'position': 'left', 'size_percent': 16, 'tab_visible_count': 6.5, 'pin_last_key': True, 'keys': [alpha('X')], 'future': 'retained',
        't9': {'keys': [aux_key], 'symbols': ['。', '……'], 'extra': 1}
    }}}}
    upload(page, '#layout-import-file', layout)
    settings = page.locator('#layout-open-aux-bar').locator('xpath=ancestor::details[1]')
    if not settings.evaluate('node => node.open'):
        settings.locator(':scope > summary').click()
    page.locator('#layout-open-aux-bar').click()
    expect(page.locator('#layout-aux-bar-tab-count')).to_have_value('6.5')
    expect(page.locator('#layout-aux-bar-pin-last-key')).to_be_checked()
    pin = page.locator('#layout-aux-bar-pin-last-key')
    symbols = page.locator('#layout-aux-bar-t9-symbols')
    chips = page.locator('#layout-aux-bar-key-list')
    expect(symbols).to_have_value('。\n……')
    page.locator('#layout-aux-bar-filter').select_option('stroke')
    pin.uncheck()
    expect(symbols).to_be_hidden()
    expect(page.locator('#layout-aux-bar-tab-count')).to_be_hidden()
    expect(chips).to_contain_text('X')
    pin.check()
    expect(page.locator('#layout-aux-bar-tab-count')).to_be_visible()
    page.locator('#layout-aux-bar-filter').select_option('pinyin')
    chips.locator('.aux-bar-chip-add').click()
    page.locator('#layout-key-main').fill('T')
    page.locator('#layout-key-alt').fill('t')
    page.locator('#layout-key-save').click()
    expect(chips).to_contain_text('T')
    page.locator('#layout-aux-bar-cancel').click()
    assert json.loads(page.locator('#layout-json').input_value())['default']['__meta__']['aux_bar']['t9']['keys'] == [aux_key]
    page.locator('#layout-open-aux-bar').click()
    symbols.fill('。\n？！')
    chips.locator('.aux-bar-chip:not(.aux-bar-chip-add)').click()
    page.locator('#layout-key-label').fill('Fn')
    page.locator('#layout-key-save').click()
    expect(chips).to_contain_text('Fn')
    page.locator('#layout-aux-bar-tab-count').focus()
    page.locator('#layout-aux-bar-tab-count').press('Home')
    for _ in range(5):
        page.locator('#layout-aux-bar-tab-count').press('ArrowRight')
    page.locator('#layout-aux-bar-save').click()
    current = json.loads(page.locator('#layout-json').input_value())['default']['__meta__']['aux_bar']
    assert current['tab_visible_count'] == 5.5 and current['pin_last_key'] is True
    assert current['keys'] == [alpha('X')] and current['future'] == 'retained'
    assert current['t9']['keys'][0]['label'] == 'Fn' and current['t9']['extra'] == 1
    assert current['t9']['symbols'] == ['。', '？！']
    page.locator('#top-undo').click()
    previous = json.loads(page.locator('#layout-json').input_value())['default']['__meta__']['aux_bar']
    assert previous['tab_visible_count'] == 6.5 and previous['t9']['keys'] == [aux_key]
    page.locator('#top-redo').click()
    expect(page.locator('.aux-bar-t9-symbols')).to_contain_text('？！')
    idle_aux_box = page.locator('.aux-bar-preview').bounding_box()
    idle_key_box = page.locator('.aux-bar-preview [data-preview-aux-key]').bounding_box()
    assert idle_aux_box and idle_key_box and idle_key_box['width'] > idle_aux_box['width'] / 2, (idle_aux_box, idle_key_box)
    open_state(page)
    page.locator('#pt-composing').check()
    expect(page.locator('.aux-bar-preview [data-preview-aux-key]')).to_have_count(1)
    expect(page.locator('.aux-bar-preview')).to_contain_text('Fn')
    expect(page.locator('.aux-bar-t9-symbols')).to_have_count(0)
    page.locator('#preview-simulation > summary').click()
    shot(page, 'alignment-aux-' + str(width))
    aux = page.locator('.aux-bar-preview')
    pinned = aux.locator('.aux-bar-t9-keys [data-preview-aux-key]')
    aux_box = aux.bounding_box()
    pinned_box = pinned.bounding_box()
    label_box = pinned.locator('.layout-key-main').bounding_box()
    boxes = {'aux': aux_box, 'pinned': pinned_box, 'label': label_box}
    print('AUX bounds', width, json.dumps(boxes), flush=True)
    assert aux_box and pinned_box and label_box, boxes
    assert pinned_box['width'] > 1 and pinned_box['height'] > 1, boxes
    assert pinned_box['height'] <= aux_box['height'] / 2 + 1, boxes
    for box in [pinned_box, label_box]:
        assert box['x'] >= aux_box['x'] - 1 and box['y'] >= aux_box['y'] - 1, boxes
        assert box['x'] + box['width'] <= aux_box['x'] + aux_box['width'] + 1, boxes
        assert box['y'] + box['height'] <= aux_box['y'] + aux_box['height'] + 1, boxes
    expect(pinned).to_be_visible()
    pinned.click()
    expect(page.locator('#layout-key-label')).to_have_value('Fn')
    page.locator('#layout-key-label').fill('F2')
    page.locator('#layout-key-save').click()
    final = json.loads(page.locator('#layout-json').input_value())['default']['__meta__']['aux_bar']
    assert final['keys'] == [alpha('X')] and final['t9']['keys'][0]['label'] == 'F2'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
    assert not errors, errors
    print('PASS symbols search/swipe/round-trip, toolbar config/states, auxiliary edit/undo at', width)
    context.close()

if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), headless=True)
            try:
                for dimensions in [(1440, 1000), (390, 844)]:
                    run(browser, 'http://127.0.0.1:' + str(server.server_port), *dimensions)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
