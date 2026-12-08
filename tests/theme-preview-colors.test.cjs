const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./dom-app-harness.cjs');

function custom() {
  const { api } = loadApp();
  const theme = { id: 'color-test', name: 'Colors', builtin: false, colors: {
    keyTextColor: '#FF010203', altKeyTextColor: '#FF112233', accentKeyTextColor: '#FF223344',
    keyAltTextColor: null, keyIconColor: null, spaceKeyIconColor: null
  } };
  api.state.themeCatalog.unshift(theme); api.state.selectedThemeId = theme.id;
  return { api, theme };
}

test('nullable theme colors resolve through the current theme without losing transparent zero', () => {
  const { api, theme } = custom();
  assert.equal(api.resolveThemeTokenColor('keyAltTextColor'), api.resolveThemeTokenColor('altKeyTextColor'));
  assert.equal(api.resolveThemeTokenColor('spaceKeyIconColor'), api.resolveThemeTokenColor('keyTextColor'));
  theme.colors.keyIconColor = '#FF556677';
  assert.equal(api.resolveThemeTokenColor('spaceKeyIconColor'), api.resolveThemeTokenColor('keyIconColor'));
  theme.colors.spaceKeyIconColor = 0;
  assert.equal(api.resolveThemeTokenColor('spaceKeyIconColor'), 0);
});

test('legacy alt theme references use letter hint colors only when a normal skin loads', () => {
  const { api, theme } = custom();
  theme.colors.keyAltTextColor = '#FF556677';
  const key = { type: 'AlphabetKey', main: 'a', textColorMonet: 'theme:altKeyTextColor' };
  const plain = api.resolvePreviewColorsForKey(key);
  const skinned = api.resolvePreviewColorsForKey({ ...key, __previewHasLetterSurface: true });
  assert.notEqual(plain.textCss, skinned.textCss);
  assert.equal(skinned.textCss, skinned.altTextCss);
  assert.equal(Object.hasOwn(key, '__previewHasLetterSurface'), false);
});

test('main, hint, icon, space and backspace colors follow independent theme roles', () => {
  const { api, theme } = custom();
  Object.assign(theme.colors, { keyIconColor: '#FF445566', keyAltTextColor: '#FF778899',
    spaceKeyTextColor: '#FF99AABB', backspaceKeyTextColor: '#FFCCDDEE' });
  const letter = api.resolvePreviewColorsForKey({type:'AlphabetKey',main:'a',alt:'1'});
  assert.notEqual(letter.textCss, letter.iconCss);
  assert.notEqual(letter.textCss, letter.altTextCss);
  const space = api.resolvePreviewColorsForKey({type:'SpaceKey'});
  assert.equal(space.textCss, space.altTextCss);
  const back = api.resolvePreviewColorsForKey({type:'BackspaceKey',textColorMonet:'theme:altKeyTextColor'});
  assert.equal(back.textCss, back.altTextCss);
  assert.notEqual(back.textCss, letter.textCss);
  const explicit = api.resolvePreviewColorsForKey({type:'AlphabetKey',main:'a',textColor:0});
  assert.equal(explicit.textCss, 'rgba(0, 0, 0, 0)');
  assert.equal(explicit.iconCss, explicit.textCss);
});
