const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(suspended = false, off = false) {
  let context;
  const sources = [];
  let timer;
  const state = { seconds: 4, enabled: true, album: true, bands: Array(10).fill(3) };
  if (off) { state.seconds = 0; state.enabled = false; }
  function audio() {
    return { currentTime: 57, duration: 60, readyState: 4, volume: .5,
      play() { this.paused = false; return Promise.resolve(); },
      pause() { this.paused = true; }, removeAttribute() {}, load() {} };
  }
  function node() {
    return { connect() {}, disconnect() {}, gain: { setTargetAtTime() {} }, frequency: {}, Q: {} };
  }
  const created = [];
  const document = { addEventListener() {}, createElement() { const a = audio(); created.push(a); return a; } };
  const window = { SonarisSound: { get: () => state }, AudioContext: function () {
    return context = { state: suspended ? 'suspended' : 'running', resume: () => Promise.resolve(), sampleRate: 44100, createGain: node, createBiquadFilter: node,
      createMediaElementSource(a) { sources.push(a); return node(); } };
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/audio-mix.js'), 'utf8'), {
    window, document, setInterval(fn) { timer = fn; }, clearInterval() { timer = null; }
  });
  const a = audio();
  const mix = window.SonarisMix;
  mix.prepare(a, { id: 1 }, () => {}, true);
  function tick(albumId) { mix.tick(a, { id: 1, albumId: 'A' }, { id: 2, albumId }, () => 'url'); }
  return { a, mix, tick, created, state, sources, context, run: () => timer() };
}

test('crossfade skips albums and promotes only the matching playing source', () => {
  const f = setup();
  f.tick('A');
  assert.equal(f.created.length, 0);
  f.tick('B');
  f.created[0].currentTime = 2.5;
  f.run();
  f.a.ended = true;
  let next;
  assert.equal(f.mix.prepare(f.a, { id: 2 }, a => { next = a; }, true), 2.5);
  assert.equal(next, f.created[0]);
  assert.equal(f.a.paused, true);
});

test('crossfade cancels on seek and can fall back to ordinary playback once', () => {
  const f = setup();
  f.tick('B');
  f.a.seeking = true;
  f.run();
  assert.equal(f.created[0].paused, true);
  assert.equal(f.mix.fallback(), true);
  assert.equal(f.mix.fallback(), false);
  assert.equal(f.mix.prepare(f.a, { id: 2 }, () => {}, true), 0);
});

test('connects after asynchronous AudioContext resume without duplicating sources', () => {
  const f = setup(true);
  assert.equal(f.sources.length, 0);
  f.context.state = 'running';
  f.context.onstatechange();
  f.context.onstatechange();
  assert.deepEqual(f.sources, [f.a]);
});

test('enabling EQ during playback connects the current element without reloading', () => {
  const f = setup(false, true);
  f.state.enabled = true;
  f.mix.update();
  assert.deepEqual(f.sources, [f.a]);
  assert.equal(f.a.currentTime, 57);
});

test('uses library duration and retains the incoming audio until ended is delivered', () => {
  const f = setup();
  f.a.duration = Infinity;
  f.mix.tick(f.a, {id: 1}, {id: 2}, () => 'url', 60);
  f.created[0].currentTime = 3;
  f.run();
  f.a.ended = true;
  f.run();
  assert.equal(f.mix.prepare(f.a, {id: 2}, () => {}, true), 3);
  assert.equal(f.created[0].paused, false);
});

for (const interruption of ['paused', 'interrupted', 'buffering', 'outgoing pause']) {
  test('preserves the incoming position across ' + interruption, () => {
    const f = setup();
    f.tick('B');
    const b = f.created[0];
    b.currentTime = 2.25;
    f.run();
    if (interruption === 'paused') b.pause();
    if (interruption === 'interrupted') f.context.state = 'interrupted';
    if (interruption === 'buffering') f.a.readyState = 2;
    if (interruption === 'outgoing pause') f.a.pause();
    f.tick('B');
    f.run();
    f.a.ended = true;
    let adopted;
    assert.equal(f.mix.prepare(f.a, { id: 2 }, a => { adopted = a; }, true), 2.25);
    assert.equal(adopted, b);
    assert.equal(f.created.length, 1);
  });
}

test('never promotes an ended or mismatched incoming track', () => {
  for (const id of [2, 3]) {
    const f = setup();
    f.tick('B');
    f.run();
    f.created[0].ended = id === 2;
    f.a.ended = true;
    assert.equal(f.mix.prepare(f.a, { id }, () => assert.fail(), true), 0);
  }
});

test('only an automatic early handoff may promote before ended', () => {
  for (const early of [false, true]) {
    const f = setup();
    f.tick('B');
    f.created[0].currentTime = 2.4;
    f.run();
    let adopted;
    assert.equal(f.mix.prepare(f.a, {id: 2}, a => { adopted = a; }, true, early), early ? 2.4 : 0);
    assert.equal(adopted, early ? f.created[0] : undefined);
  }
});
