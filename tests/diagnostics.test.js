const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../js/diagnostics.js'), 'utf8');
const mediaSource = fs.readFileSync(require.resolve('../js/media-session.js'), 'utf8');
const SETTINGS_KEY = 'sonaris-kv.ipad.diagnostics.enabled.v1';
const DATA_KEY = 'sonaris-kv.ipad.diagnostics.data.v1';

function target(extra) {
  const listeners = Object.create(null);
  return Object.assign({
    addEventListener(type, listener) {
      (listeners[type] || (listeners[type] = [])).push(listener);
    },
    removeEventListener(type, listener) {
      listeners[type] = (listeners[type] || []).filter((item) => item !== listener);
    },
    dispatch(type, event = {}) {
      (listeners[type] || []).slice().forEach((listener) => listener(event));
    },
    listenerCount(type) { return (listeners[type] || []).length; }
  }, extra || {});
}

function createHarness(options = {}) {
  let now = 1800000000000;
  let timerId = 0;
  let writes = 0;
  let reads = 0;
  const timers = new Map();
  const values = Object.assign({}, options.values || {});
  if (options.enabled) values[SETTINGS_KEY] = '1';
  const document = target({ hidden: false, visibilityState: 'visible' });
  const context = target({
    document,
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)', platform: 'iPhone' },
    localStorage: {
      getItem(key) { reads += 1; return values[key] || null; },
      setItem(key, value) { values[key] = value; writes += 1; },
      removeItem(key) { delete values[key]; }
    },
    matchMedia: () => ({ matches: true }),
    setTimeout(run, delay) { const id = ++timerId; timers.set(id, { run, delay, interval: false }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(run, delay) { const id = ++timerId; timers.set(id, { run, delay, interval: true }); return id; },
    clearInterval(id) { timers.delete(id); },
    URL,
    Blob,
    Promise,
    Date: class ClockDate extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    Math
  });
  vm.createContext(context);
  vm.runInContext(source, context);
  const audio = target({
    currentTime: 0,
    duration: 180,
    paused: true,
    readyState: 4,
    networkState: 1,
    error: null,
    src: 'https://music.example/rest/stream.view?token=secret',
    currentSrc: 'https://music.example/rest/stream.view?token=secret'
  });
  return {
    diagnostic: context.SonarisDiagnostic,
    audio,
    document,
    context,
    values,
    timers,
    writes: () => writes,
    reads: () => reads,
    advance(milliseconds) { now += milliseconds; },
    tickIntervals() { Array.from(timers.values()).filter((timer) => timer.interval).forEach((timer) => timer.run()); }
  };
}

test('diagnostics are off by default and add no audio listeners or storage writes', () => {
  const fixture = createHarness();
  fixture.diagnostic.attachAudio(fixture.audio);
  assert.equal(fixture.diagnostic.isEnabled(), false);
  assert.equal(fixture.audio.listenerCount('timeupdate'), 0);
  assert.equal(fixture.document.listenerCount('visibilitychange'), 0);
  assert.equal(fixture.writes(), 0);
  assert.equal(fixture.reads(), 1);
});

test('audio records include time, visibility, media state and safe source type', () => {
  const fixture = createHarness({ enabled: true });
  fixture.diagnostic.attachAudio(fixture.audio);
  fixture.audio.paused = false;
  fixture.audio.currentTime = 31.5;
  fixture.audio.buffered = { length: 1, start: () => 30, end: () => 45 };
  fixture.audio.seekable = { length: 1, start: () => 0, end: () => 200 };
  fixture.audio.error = { code: 3, message: 'decoder failure' };
  fixture.document.visibilityState = 'hidden';
  fixture.audio.dispatch('waiting');
  fixture.diagnostic.flush();

  const entry = fixture.diagnostic.getEvents().find((item) => item.name === 'audio.waiting');
  assert.equal(entry.visibilityState, 'hidden');
  assert.equal(entry.details.currentTime, 31.5);
  assert.equal(JSON.stringify(entry.details.buffered), '[[30,45]]');
  assert.equal(JSON.stringify(entry.details.seekable), '[[0,200]]');
  assert.equal(entry.details.paused, false);
  assert.deepEqual(JSON.parse(JSON.stringify(entry.details.error)), { code: 3, message: 'decoder failure' });
  assert.equal(entry.details.srcKind, 'https:');
  assert.equal(JSON.stringify(entry).includes('secret'), false);
});

test('timeupdate logging is limited to once every five seconds', () => {
  const fixture = createHarness({ enabled: true });
  fixture.diagnostic.attachAudio(fixture.audio);
  fixture.audio.dispatch('timeupdate');
  fixture.advance(2000);
  fixture.audio.dispatch('timeupdate');
  fixture.advance(3100);
  fixture.audio.dispatch('timeupdate');
  const updates = fixture.diagnostic.getEvents().filter((item) => item.name === 'audio.timeupdate');
  assert.equal(updates.length, 2);
});

test('watchdog records an alert after currentTime stalls while paused is false', () => {
  const fixture = createHarness({ enabled: true });
  fixture.audio.currentTime = 44;
  fixture.audio.paused = false;
  fixture.diagnostic.attachAudio(fixture.audio);
  fixture.advance(5100);
  fixture.tickIntervals();
  assert.ok(fixture.diagnostic.getEvents().some((item) => item.level === 'alert' && item.name.startsWith('WATCHDOG:')));
});

test('play promise resolutions and rejections are recorded', async () => {
  const fixture = createHarness({ enabled: true });
  fixture.diagnostic.attachAudio(fixture.audio);
  fixture.diagnostic.observePlayPromise(Promise.resolve(), 'normal');
  const denied = new Error('gesture required');
  denied.name = 'NotAllowedError';
  fixture.diagnostic.observePlayPromise(Promise.reject(denied), 'background');
  await new Promise((resolve) => setImmediate(resolve));
  const names = fixture.diagnostic.getEvents().map((item) => item.name);
  assert.ok(names.includes('play() resuelta'));
  assert.ok(names.includes('play() rechazada'));
});

test('an unfinished prior session is reported with its last saved position and event', () => {
  const first = createHarness({ enabled: true });
  first.diagnostic.record('audio.timeupdate', { currentTime: 73 });
  first.diagnostic.flush();
  const saved = Object.assign({}, first.values, { [DATA_KEY]: first.values[DATA_KEY] });
  const reopened = createHarness({ values: saved });
  assert.equal(reopened.diagnostic.isEnabled(), true);
  assert.equal(reopened.diagnostic.getRecoveryNotice().lastPosition, 73);
  assert.equal(reopened.diagnostic.getRecoveryNotice().lastEvent, 'audio.timeupdate @ 73.0 s');
});

test('pagehide flushes and closes the session cleanly', () => {
  const fixture = createHarness({ enabled: true });
  fixture.diagnostic.record('audio.timeupdate', { currentTime: 12 });
  fixture.context.dispatch('pagehide', { persisted: false });
  const saved = Object.assign({}, fixture.values);
  const reopened = createHarness({ values: saved });
  assert.equal(reopened.diagnostic.getRecoveryNotice(), null);
  assert.ok(JSON.parse(saved[DATA_KEY]).lastSession.clean);
});

test('the persistent ring retains at most 1500 events and flushes on visibility changes', () => {
  const fixture = createHarness({ enabled: true });
  const before = fixture.writes();
  for (let index = 0; index < 1510; index += 1) fixture.diagnostic.record('evento.' + index, {});
  assert.equal(fixture.diagnostic.getEvents().length, 1500);
  assert.equal(fixture.writes(), before);
  fixture.document.visibilityState = 'hidden';
  fixture.document.dispatch('visibilitychange');
  assert.ok(fixture.writes() > before);
  assert.equal(JSON.parse(fixture.values[DATA_KEY]).events.length, 1500);
});

test('source diagnostics expose only the source scheme, not credentials or host', () => {
  const fixture = createHarness();
  assert.equal(fixture.diagnostic.describeSource('blob:https://music.example/id'), 'blob:');
  assert.equal(fixture.diagnostic.describeSource('https://private.example/rest/stream.view?token=secret'), 'https:');
});

test('the summary reports device, PWA, quality, in-memory preload and sleep timer state', () => {
  const fixture = createHarness();
  fixture.context.navigator.userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15';
  fixture.context.navigator.platform = 'MacIntel';
  fixture.context.navigator.maxTouchPoints = 5;
  fixture.diagnostic.attachAudio(fixture.audio);
  fixture.context.SonarisQuality = { getState: () => ({ mode: 'max', bitrate: 256, preload: true }), effective: () => 'max' };
  fixture.context.SonarisPreload = { getStats: () => ({ songs: 2, bytes: 1572864 }) };
  fixture.context.SonarisKVPlayer = {
    sleepTimer: { getState: () => ({ active: true, remainingMs: 60000, endOfTrack: false }) },
    getDiagnosticSnapshot: () => ({ track: { id: 'song-1', title: 'Test' }, source: 'FLAC original',
      format: 'raw', queue: { index: 2, total: 8 } })
  };
  const summary = JSON.parse(JSON.stringify(fixture.diagnostic.getSummary()));
  assert.equal(summary.identity.device, 'iPad');
  assert.equal(summary.identity.osVersion, 'Safari no expone la versión de iPadOS');
  assert.equal(summary.identity.standalone, true);
  assert.equal(summary.preload.songs, 2);
  assert.equal(summary.preload.mebibytes, 1.5);
  assert.equal(summary.sleepTimer.active, true);
  assert.equal(summary.track.title, 'Test');
  assert.deepEqual(summary.queue, { index: 2, total: 8 });
});

test('Media Session actions are logged after the original handler runs and preserve its result', () => {
  const fixture = createHarness({ enabled: true });
  const actions = {};
  fixture.context.navigator.mediaSession = { setActionHandler(action, handler) { actions[action] = handler; } };
  vm.runInContext(mediaSource, fixture.context);
  let calls = 0;
  fixture.context.SonarisMediaSession.setHandlers({ play() { calls += 1; return 'played'; } });
  assert.equal(actions.play(), 'played');
  assert.equal(calls, 1);
  const action = fixture.diagnostic.getEvents().find((item) => item.name === 'mediaSession.play');
  assert.ok(action);
  assert.equal(action.details.handlerFailed, false);
});


test('the exported diagnostic version matches the installed shell', () => {
  const worker = fs.readFileSync(require.resolve('../sw.js'), 'utf8');
  const version = worker.match(/shell-v[0-9]+/)[0];
  assert.ok(createHarness().diagnostic.exportText().includes('(' + version + ')'));
});
