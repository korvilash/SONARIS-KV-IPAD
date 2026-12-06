const test = require('node:test');
const assert = require('node:assert/strict');
const Insights = require('../js/wrapped-insights.js');

test('hours are grouped into local parts of the day', () => {
  const hours = Array(24).fill(0);
  hours[23] = 3;
  const parts = Insights.dayParts(hours, 2);
  assert.deepEqual(parts.map((part) => part.count), [3, 0, 0, 0]);
});

test('genres and music age are weighted by listens', () => {
  const details = [
    { genre: 'Rock', year: 2000, listen_count: 3 },
    { genre: 'Pop', year: 2020, listen_count: 1 },
    { genre: '', year: 0, listen_count: 9 }
  ];
  assert.deepEqual(Insights.genres(details).map((genre) => [genre.name, genre.share]), [['Rock', 0.75], ['Pop', 0.25]]);
  assert.deepEqual(Insights.musicAge(details, 2026), { year: 2005, age: 21, decade: 2000 });
  assert.equal(Insights.musicAge([], 2026), null);
});

test('two truths and a lie contains exactly one lie', () => {
  const statements = Insights.twoTruths({
    year: 2026, listen_count: 10, unique: { artists: 4 },
    top_artists: [{ name: 'A' }, { name: 'B' }], monthly: [{ month: 3, listen_count: 10 }]
  }, Array(12).fill('Mes'));
  assert.equal(statements.length, 3);
  assert.equal(statements.filter((statement) => statement.lie).length, 1);
});
