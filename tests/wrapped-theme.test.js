const test = require('node:test');
const assert = require('node:assert/strict');
const theme = require('../js/wrapped-theme.js');

test('each edition keeps its palette, including after 2031', () => {
  const seen = new Set();
  for (let year = 2000; year <= 9998; year++) {
    const colors = theme(year);
    assert.deepEqual(theme(String(year)), colors);
    assert.ok(colors.accent.split(',').every(n => Number(n) >= 90));
    const key = [colors.top, colors.middle, colors.bottom, colors.primary, colors.secondary].join('/');
    assert.ok(!seen.has(key), String(year));
    seen.add(key);
  }
  assert.deepEqual([2026, 2027, 2028, 2029, 2030, 2031].map(y => theme(y).top),
    ['#391078', '#ad3912', '#003d83', '#035c42', '#843c71', '#450c10']);
});
