const test = require('node:test');
const assert = require('node:assert/strict');
const Stories = require('../js/wrapped-stories.js');

const monthly = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1, listen_count: index === 2 ? 9 : 1, listened_seconds: 60
}));
const artist = (name) => ({ name, listen_count: 3 });

test('stories follow the order of a year recap and skip what has no data', () => {
  const slides = Stories.buildSlides({
    year: 2026, listen_count: 20, listened_seconds: 1200, monthly,
    first_listen: { title: 'Primera', artist: 'A', started_at: '2026-01-01T00:10:00Z' },
    top_artists: [artist('A'), artist('B')],
    top_albums: [{ name: 'Álbum', artist: 'A', listen_count: 2 }],
    top_tracks: []
  }, { listen_count: 10 }, new Date('2026-01-10T12:00:00Z'));
  assert.deepEqual(slides.map((slide) => slide.type), [
    'intro', 'first', 'plays', 'time', 'quiz', 'winner', 'winner', 'top', 'top', 'evolution', 'month', 'summary'
  ]);
  assert.equal(slides[2].average, 2);
  assert.equal(slides[2].change, 100);
  assert.equal(slides[10].month.month, 3);
});

test('songs are revealed as a countdown before the full list', () => {
  const songs = ['Uno', 'Dos', 'Tres', 'Cuatro'].map((title) => ({ title, artist: 'A', listen_count: 1 }));
  const slides = Stories.buildSlides({
    year: 2026, listen_count: 4, listened_seconds: 60, monthly, top_artists: [], top_albums: [], top_tracks: songs
  }, null, new Date('2026-02-01T00:00:00Z'));
  assert.deepEqual(slides.filter((slide) => slide.type === 'countdown').map((slide) => [slide.place, slide.song.title]),
    [[3, 'Tres'], [2, 'Dos'], [1, 'Uno']]);
  assert.equal(slides.find((slide) => slide.type === 'topsongs').items.length, 4);
  assert.ok(!slides.some((slide) => slide.type === 'quiz'));
});

test('a year without listens shows a single story', () => {
  assert.deepEqual(Stories.buildSlides({ year: 2025, listen_count: 0, monthly: [] }, null, new Date()),
    [{ type: 'empty' }]);
});

test('each story gets its own song and the countdown keeps its own', () => {
  const top = ['a', 'b', 'c', 'd'].map((id) => ({ track_id: id }));
  const slides = [
    { type: 'intro' }, { type: 'plays' }, { type: 'countdown', song: top[0] },
    { type: 'winner', subject: { key: 'albums' } }, { type: 'time' }
  ];
  assert.deepEqual(Stories.soundtrack(slides, { top_tracks: top }, ['a', 'x', 'y']), ['d', 'x', 'a', null, 'y']);
});

test('every story can be turned into an image', () => {
  const Card = require('../js/wrapped-card.js');
  const song = { title: 'Uno', artist: 'A', listen_count: 1 };
  const card = Card.describe({ type: 'countdown', place: 1, song }, { year: 2026 }, [], 'Ana');
  assert.deepEqual([card.title, card.big, card.images.length], ['Mi canción número 1', 'Uno', 1]);
  assert.equal(Card.describe({ type: 'intro' }, { year: 2026 }, [], 'Ana').title, 'El año de Ana');
});

test('the summary image lists five artists and five songs, each with a picture', () => {
  const Card = require('../js/wrapped-card.js');
  const items = Array.from({ length: 7 }, (_, i) => ({ name: 'N' + i, title: 'T' + i, artist: 'A', listen_count: 1 }));
  const card = Card.describe({ type: 'summary' },
    { year: 2026, listen_count: 7, listened_seconds: 600, top_artists: items, top_tracks: items }, [], '');
  assert.deepEqual(card.sections.map((section) => section.names.length), [5, 5]);
  assert.deepEqual(card.images.map((image) => image.kind), [...Array(5).fill('artists'), ...Array(5).fill('tracks')]);
});


test('the sleep timer silences the stories and the queue does not come back', () => {
  const element = () => ({
    style: {}, classList: { toggle() {}, add() {}, remove() {} }, children: [], textContent: '',
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, focus() {}, remove() {},
    querySelector: () => null, getBoundingClientRect: () => ({ left: 0, width: 100 })
  });
  const saved = ['document', 'Audio', 'setInterval', 'clearInterval', 'setTimeout', 'addEventListener',
    'removeEventListener'].map((name) => [name, global[name]]);
  const realNow = Date.now;
  let now = 1000;
  let resumed = 0;
  const audio = { paused: false, pause() { this.paused = true; }, play() { this.paused = false; },
    removeAttribute() {} };
  Object.assign(global, {
    document: { createElement: element, getElementById: () => null, body: element(), activeElement: null },
    Audio: function () { return audio; }, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1,
    addEventListener() {}, removeEventListener() {}
  });
  Date.now = () => now;
  try {
    const stories = require('../js/wrapped-stories.js').open({
      data: { year: 2027 }, streamUrl: () => 'stream', createAudio: () => audio,
      sleepDeadline: () => 5000, pausePlayer: () => () => { resumed += 1; }
    });
    now = 6000;
    audio.paused = false;
    audio.ontimeupdate();
    assert.equal(audio.paused, true);
    stories.close();
    assert.equal(resumed, 0);
  } finally {
    Date.now = realNow;
    saved.forEach(([name, value]) => { global[name] = value; });
  }
});
