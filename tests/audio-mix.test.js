const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  let timer;
  const state = { seconds: 4, enabled: true, album: true, bands: Array(10).fill(3) };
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
    return { state: 'running', sampleRate: 44100, createGain: node, createBiquadFilter: node,
      createMediaElementSource: node };
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/audio-mix.js'), 'utf8'), {
    window, document, setInterval(fn) { timer = fn; }, clearInterval() { timer = null; }
  });
  const a = audio();
  const mix = window.SonarisMix;
  mix.prepare(a, { id: 1 }, () => {}, true);
  function tick(albumId) { mix.tick(a, { id: 1, albumId: 'A' }, { id: 2, albumId }, () => 'url'); }
  return { a, mix, tick, created, run: () => timer() };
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
