const test = require('node:test');
const assert = require('node:assert/strict');
const SleepTimer = require('../js/sleep-timer.js');
const Store = require('../js/playback-store.js');

function fixture(saved) {
  const state = { now: 1000000, playing: true, pauses: 0, values: saved || {} };
  state.storage = {
    getItem: (key) => state.values[key] || null,
    setItem: (key, value) => { state.values[key] = value; },
    removeItem: (key) => { delete state.values[key]; }
  };
  state.timer = SleepTimer.create({
    now: () => state.now,
    storage: state.storage,
    // Como una página suspendida: el temporizador programado nunca se ejecuta.
    setTimeout: () => 1,
    clearTimeout: () => {},
    player: {
      isPlaying: () => state.playing,
      pause: () => { state.playing = false; state.pauses += 1; }
    }
  });
  return state;
}

test('the deadline is an absolute time checked whenever code runs again', () => {
  const state = fixture();
  assert.equal(state.timer.start(15), true);
  state.now += 14 * 60000;
  assert.equal(state.timer.check(), false);
  assert.equal(state.timer.getState().remainingMs, 60000);
  state.now += 60 * 60000;
  assert.equal(state.timer.check(), true);
  assert.equal(state.pauses, 1);
  assert.equal(state.timer.getState().active, false);
});

test('pausing does not stop the clock and an expired timer clears quietly', () => {
  const state = fixture();
  state.timer.start(1);
  state.playing = false;
  state.now += 120000;
  assert.equal(state.timer.check(), true);
  assert.equal(state.pauses, 0);
});

test('it can be changed, cancelled and rejects invalid durations', () => {
  const state = fixture();
  [0, -5, 'abc', 721].forEach((value) => assert.equal(state.timer.start(value), false));
  state.timer.start(30);
  state.timer.start(45);
  assert.equal(state.timer.getState().remainingMs, 45 * 60000);
  state.timer.cancel();
  state.now += 60 * 60000;
  assert.equal(state.timer.check(), false);
  assert.equal(state.pauses, 0);
});

test('a pending deadline survives a reload', () => {
  const state = fixture({ 'sonaris-kv.ipad.sleep.v1': String(1000000 + 60000) });
  assert.equal(state.timer.getState().active, true);
  assert.equal(fixture({ 'sonaris-kv.ipad.sleep.v1': '5' }).timer.getState().active, false);
});

test('a user pressing play after the deadline is not cut off', () => {
  const state = fixture();
  state.timer.start(1);
  state.now += 120000;
  state.timer.userPlay();
  assert.equal(state.timer.check(), false);
  assert.equal(state.pauses, 0);
});

test('remaining time is shown as minutes or hours', () => {
  assert.equal(SleepTimer.format(61000), '1:01');
  assert.equal(SleepTimer.format(3600000 + 5000), '1:00:05');
});

test('the saved queue is separate per server and user and drops unknown fields', () => {
  const values = {};
  global.localStorage = {
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  };
  try {
    const queue = Array.from({ length: 800 }, (_, index) => ({ id: 'song-' + index, secret: 'x' }));
    Store.save('https://music.example.test/', 'ana', { queue, index: 600, position: 12 });
    const saved = Store.read('https://music.example.test', 'ana');
    assert.equal(saved.queue.length, 500);
    assert.equal(saved.queue[saved.index].id, 'song-600');
    assert.equal(saved.queue[0].secret, undefined);
    assert.equal(Store.read('https://music.example.test', 'luis'), null);
    Store.save('https://music.example.test', 'ana', { queue: [], index: -1 });
    assert.equal(Store.read('https://music.example.test', 'ana'), null);
  } finally {
    delete global.localStorage;
  }
});

test('listeners are only told when the visible second changes', () => {
  const state = fixture();
  let updates = 0;
  state.timer.start(1);
  state.timer.subscribe(() => { updates += 1; });
  for (let step = 0; step < 8; step += 1) {
    state.now += 250;
    state.timer.check();
  }
  assert.ok(updates <= 4, String(updates));
});
