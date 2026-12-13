import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagnosticError } from '../src/core/diagnostics.ts';
import { en } from '../src/i18n/en.ts';
import { pl } from '../src/i18n/pl.ts';
import { detectLanguage, isLanguage } from '../src/i18n/language.ts';
import { translators, type MessageKey } from '../src/i18n/translate.ts';

test('desktop locale detection picks the first supported language and falls back to English', () => {
  assert.equal(detectLanguage(['pl-PL', 'en-US']), 'pl');
  assert.equal(detectLanguage(['en-GB', 'pl-PL']), 'en');
  assert.equal(detectLanguage(['fr-CA', 'PL-pl']), 'pl');
  assert.equal(detectLanguage(['fr-CA', 'de-DE']), 'en');
  assert.equal(detectLanguage([]), 'en');
  assert.equal(isLanguage('toString'), false);
});

test('both catalogs provide the same message keys and interpolation parameters', () => {
  assert.deepEqual(Object.keys(pl).sort(), Object.keys(en).sort());
  const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
  for (const key of Object.keys(en) as MessageKey[]) {
    assert.deepEqual(placeholders(pl[key]), placeholders(en[key]), key);
  }
});

test('Polish formats numbers and diagnostics while shared errors retain their English text', () => {
  const { t, plural, decimalSeparator, diagnostic, list } = translators.pl;
  assert.equal(plural(1), 'one');
  assert.equal(plural(2), 'few');
  assert.equal(plural(5), 'many');
  assert.equal(t('selection.count.few', { count: 2 }), '2 woksele');
  assert.equal(t('reference.size', { width: 3.25, height: 2 }), '3,25 × 2 pól siatki');
  assert.equal(decimalSeparator, ',');
  assert.equal(list(['1', '2']), '1 i 2');

  const error = new DiagnosticError('diagnostic.printMagnetDepth', { index: 2 });
  assert.equal(error.message, 'Magnet 2 must be shallower than the base thickness.');
  assert.equal(diagnostic(structuredClone(error.diagnostic)), 'Głębokość gniazda na magnes 2 musi być mniejsza niż grubość podstawy.');
});
