const test = require('node:test');
const assert = require('node:assert/strict');
const Stories = require('../js/wrapped-stories.js');
const Card = require('../js/wrapped-card.js');

const songs = (count) => Array.from({ length: count }, (_, i) => ({ track_id: 's' + i, title: 'T' + i, artist: 'A', listen_count: 30 - i }));
const named = (count) => Array.from({ length: count }, (_, i) => ({ name: 'N' + i, artist: 'A', listen_count: 30 - i }));
const full = {
  year: 2026, listen_count: 400, listened_seconds: 90000, first_listen: { track_id: 'primera', title: 'Primera', artist: 'B', started_at: '2026-01-01T10:00:00Z' }, unique: { tracks: 90 },
  music_age: { age: 7, artists: [], coverage: 1 }, genres: { count: 1, coverage: 1, items: [{ name: 'Pop', listen_count: 4 }] },
  status: { key: 'fiel', metrics: { top_artists_share: 0.8 } },
  top_tracks: songs(25), top_albums: named(25), top_artists: named(10)
};

test('the seventeen stories follow the order of the recap', () => {
  const slides = Stories.buildSlides(full);
  assert.deepEqual(slides.map((slide) => slide.type), ['intro', 'first', 'minutes', 'age', 'genres', 'status', 'songs',
    'third', 'second', 'winner', 'topsongs', 'playlist', 'crate', 'topalbums', 'artists', 'farewell', 'summary']);
  assert.deepEqual(slides.filter((slide) => slide.place).map((slide) => slide.song.title), ['T2', 'T1', 'T0']);
  assert.deepEqual([slides[10].items.length, slides[12].items.length, slides[13].items.length, slides[14].items.length],
    [20, 3, 20, 5]);
});

test('with very few listens only what exists is shown', () => {
  const slides = Stories.buildSlides({ year: 2026, listen_count: 1, listened_seconds: 90, top_tracks: songs(1),
    top_albums: named(1), top_artists: named(1), genres: null, music_age: null, status: { key: 'estreno', metrics: {} } });
  assert.deepEqual(slides.map((slide) => slide.type),
    ['intro', 'minutes', 'status', 'winner', 'topsongs', 'playlist', 'crate', 'topalbums', 'artists', 'farewell', 'summary']);
});

test('a year without listens shows a single story', () => {
  assert.deepEqual(Stories.buildSlides({ year: 2025, listen_count: 0 }), [{ type: 'empty' }]);
});

test('the podium keeps its own songs and the other stories do not spoil them', () => {
  const slides = Stories.buildSlides(full);
  const music = Stories.soundtrack(slides, full, ['extra']);
  const podium = ['s0', 's1', 's2'];
  slides.forEach((slide, i) => {
    if (slide.place) assert.equal(music[i], podium[slide.place - 1]);
    else if (!['farewell', 'summary'].includes(slide.type)) assert.ok(!podium.includes(music[i]), slide.type);
  });
});

test('every musical status explains itself with its numbers', () => {
  const metrics = { top_artists_share: 0.8, repeat_share: 0.6, new_artists_share: 0.5, genres: 12, tracks: 340,
    days_share: 0.9, minutes_per_day: 120 };
  Object.keys(Stories.states).forEach((key) => {
    const text = Stories.reason({ key, metrics });
    assert.ok(text && !text.includes('NaN') && !text.includes('undefined'), key);
  });
});

test('the shared summary holds the top five artists and songs, and nothing else', () => {
  const entries = Card.entries({ artists: named(8), songs: songs(2) });
  assert.deepEqual(entries.map((entry) => [entry.kind, entry.rank, entry.name]), [['artists', 1, 'N0'], ['artists', 2, 'N1'],
    ['artists', 3, 'N2'], ['artists', 4, 'N3'], ['artists', 5, 'N4'], ['tracks', 1, 'T0'], ['tracks', 2, 'T1']]);
});
