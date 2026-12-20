const test = require('node:test');
const assert = require('node:assert/strict');
const Admin = require('../js/wrapped-admin.js');

test('the calendar has no controls to change dates or create future years', () => {
  for (const year of [2026, 2027, 2028, 9998]) {
    const row = { year, closed: false, fixed_calendar: true, unlocked: false };
    assert.deepEqual(Admin.actions([row], row), []);
    const period = Admin.period(row);
    assert.ok(period.includes('20 de diciembre de ' + (year - 1)));
    assert.ok(period.includes('28 de noviembre de ' + year));
    assert.ok(period.includes('UTC'));
  }
});

test('only closed editions can be published, including the previous year', () => {
  const prior = { year: 2026, fixed_calendar: true, unlocked: false, closed: true };
  const latest = { year: 2027, fixed_calendar: true, unlocked: false, closed: false };
  for (const unlocked of [false, true]) {
    prior.unlocked = unlocked;
    assert.deepEqual(Admin.actions([prior, latest], prior).map(a => a.payload),
      [{ year: 2026, unlocked: !unlocked }]);
  }
  assert.deepEqual(Admin.actions([prior, latest], latest), []);
});

test('an older server cannot expose early unlock or scheduling controls', () => {
  const row = { year: 2027, closed: true, next_start: { days: 0 } };
  assert.deepEqual(Admin.actions([row], row), []);
  assert.match(Admin.period(row), /Actualiza Sonaris Listen/);
});
