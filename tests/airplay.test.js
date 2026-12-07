const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function load(audio) {
  const listeners = {};
  const classes = new Set();
  const button = {
    hidden: true,
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    addEventListener(name, callback) { listeners[name] = callback; }
  };
  const source = read('js/player.js');
  const block = source.slice(source.indexOf("  var airplayButton"), source.indexOf('  root.SonarisKVPlayer = {'));
  new Function('audio', 'document', block)(audio, { getElementById: () => button, body: { appendChild() {} } });
  return { button, classes, listeners };
}

test('the AirPlay button stays hidden where the browser has no picker', () => {
  assert.equal(load({ addEventListener() {} }).button.hidden, true);
});

test('the AirPlay button opens the picker and lights up while the audio is elsewhere', () => {
  const events = {};
  let opened = 0;
  const audio = {
    webkitShowPlaybackTargetPicker() { opened += 1; },
    addEventListener(name, callback) { events[name] = callback; }
  };
  const view = load(audio);
  assert.equal(view.button.hidden, false);
  view.listeners.click();
  assert.equal(opened, 1);
  audio.webkitCurrentPlaybackTargetIsWireless = true;
  events.webkitcurrentplaybacktargetiswirelesschanged();
  assert.equal(view.classes.has('is-active'), true);
  audio.webkitCurrentPlaybackTargetIsWireless = false;
  events.webkitcurrentplaybacktargetiswirelesschanged();
  assert.equal(view.classes.has('is-active'), false);
});
