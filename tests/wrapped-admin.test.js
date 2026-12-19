const test = require('node:test');
const assert = require('node:assert/strict');
const Admin = require('../js/wrapped-admin.js');

test('only the latest wrapped can be closed, followed or undone', () => {
  const editions = [
    { year: 2026, from: '2026-01-01T00:00:00Z', to: '2026-11-29T00:00:00Z', closed: true, unlocked: true },
    { year: 2027, from: '2026-11-29T00:00:00Z', to: '2027-11-29T00:00:00Z', closed: false, unlocked: false }
  ];
  assert.deepEqual(Admin.actions(editions, editions[0]).map((a) => a.payload), [
    { year: 2026, unlocked: false }, { action: 'finish', year: 2026 }
  ]);
  const announced = [editions[0], Object.assign({}, editions[1], { announced: true })];
  assert.deepEqual(Admin.actions(announced, announced[0]).map((a) => a.payload), [{ year: 2026, unlocked: false }]);
  assert.deepEqual(Admin.actions(editions, editions[1]).map((a) => a.payload), [
    { year: 2027, unlocked: true }, { action: 'close', year: 2027 },
    { action: 'create', year: 2028 }, { action: 'delete', year: 2027 }
  ]);
});

test('years can be created ahead one by one, up to 9998', () => {
  const labels = (year) => {
    const editions = [{ year, closed: false, unlocked: false }];
    return Admin.actions(editions, editions[0]).map((a) => a.label);
  };
  assert.ok(labels(2027).includes('Crear Wrapped 2028'));
  assert.ok(labels(2999).includes('Crear Wrapped 3000'));
  assert.ok(labels(3000).includes('Crear Wrapped 3001'));
  assert.ok(labels(9997).includes('Crear Wrapped 9998'));
  assert.ok(!labels(9998).includes('Crear Wrapped 9999'));
  const last = { year: 9998, unlocked: true };
  assert.ok(!Admin.actions([last], last).some(a => a.payload.action === 'finish'));
});
