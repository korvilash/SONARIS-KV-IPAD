const test = require('node:test');
const assert = require('node:assert/strict');

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => stored.set(key, String(value))
};
globalThis.scrollTo = (x, y) => { globalThis.scrollY = y; };
const memory = require('../js/scroll-memory.js');

function visit(screen, scrollTo) {
  memory.leave();
  memory.enter(screen);
  const restored = globalThis.scrollY;
  if (scrollTo !== undefined) globalThis.scrollY = scrollTo;
  return restored;
}

test('each screen reopens where it was left, also after restarting the app', () => {
  memory.open('https://music.example.test/', 'ana');
  assert.equal(visit('playlist:1', 900), 0);
  assert.equal(visit('playlist:2'), 0);
  assert.equal(visit('playlist:1'), 900);
  memory.leave();
  memory.open('https://music.example.test', 'ana');
  assert.equal(visit('playlist:1'), 900);
});

test('another account does not inherit positions', () => {
  memory.open('https://music.example.test', 'luis');
  assert.equal(visit('playlist:1'), 0);
});

test('a screen that is still loading does not overwrite what was saved', () => {
  memory.open('https://music.example.test', 'ana');
  visit('album:7', 400);
  memory.leave();
  globalThis.scrollY = 0;
  memory.leave();
  memory.save();
  assert.equal(visit('album:7'), 400);
});

test('only the most recent screens are kept', () => {
  memory.open('https://music.example.test', 'eva');
  for (let i = 0; i <= 101; i += 1) visit('album:' + i, 50);
  memory.leave();
  assert.equal(visit('album:0'), 0);
  assert.equal(visit('album:101'), 50);
});
