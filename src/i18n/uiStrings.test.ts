import assert from 'node:assert/strict';
import test from 'node:test';
import {
  UI_LANGUAGE_OPTIONS,
  UI_STRINGS,
  getUiDirection,
  getUiStrings,
  isValidUiLanguage,
} from './uiStrings.ts';

test('every supported navigation language defines all non-empty string keys', () => {
  const expectedKeys = Object.keys(UI_STRINGS.en) as Array<keyof typeof UI_STRINGS.en>;
  assert.ok(UI_LANGUAGE_OPTIONS.length >= 9);

  for (const opt of UI_LANGUAGE_OPTIONS) {
    const bundle = UI_STRINGS[opt.code];
    assert.ok(bundle, `Missing bundle for ${opt.code}`);
    for (const key of expectedKeys) {
      assert.equal(typeof bundle[key], 'string', `Missing ${key} in ${opt.code}`);
      assert.ok(bundle[key].trim().length > 0, `Empty ${key} in ${opt.code}`);
    }
  }
});

test('getUiStrings returns requested language and safely falls back to English', () => {
  assert.equal(getUiStrings('hi').navNewAnalysis, 'नया विश्लेषण');
  assert.equal(getUiStrings('es').navAiChat, 'Chat IA');
  assert.equal(getUiStrings('unknown').navNewAnalysis, 'New Analysis');
});

test('getUiDirection returns rtl for Arabic and ltr for others', () => {
  assert.equal(getUiDirection('ar'), 'rtl');
  assert.equal(getUiDirection('en'), 'ltr');
  assert.equal(getUiDirection('hi'), 'ltr');
});

test('isValidUiLanguage validates known language codes', () => {
  assert.equal(isValidUiLanguage('ja'), true);
  assert.equal(isValidUiLanguage('xx'), false);
});
