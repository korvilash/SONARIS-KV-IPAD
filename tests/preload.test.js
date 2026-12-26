const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const requests = [];
  const timers = [];
  const revoked = [];
  let urls = 0;
  const context = {
    AbortController,
    URL: { createObjectURL: () => 'blob:' + (++urls), revokeObjectURL: (url) => revoked.push(url) },
    setTimeout: (run, delay) => { timers.push({ run, delay }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].run = null; },
    fetch(url, options) {
      return new Promise((resolve, reject) => {
        requests.push({
          url,
          signal: options.signal,
          ok(size = 10, type = 'audio/aac', status = 200, bytes = size) {
            resolve({ ok: true, status, headers: { get: key => key === 'content-type' ? type : String(bytes) }, blob: () => Promise.resolve({ size }) });
          },
          fail: () => reject(new TypeError('offline'))
        });
      });
    }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../js/preload.js'), 'utf8'), context);
  return { preload: context.SonarisPreload, requests, timers, revoked };
}

const item = (key, bytes) => ({ key, bytes: bytes || 10, url: () => '/stream/' + key });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the next songs are downloaded one at a time, in order, and played locally', async () => {
  const { preload, requests } = load();
  preload.sync([item('a'), item('b'), item('c')]);
  assert.equal(requests.length, 1);
  assert.equal(preload.take('a'), null);
  requests[0].ok();
  await settle();
  assert.equal(preload.take('a'), 'blob:1');
  assert.deepEqual(requests.map((request) => request.url), ['/stream/a', '/stream/b']);
});

test('a song leaving the queue is freed, but never the one that is playing', async () => {
  const { preload, requests, revoked } = load();
  preload.sync([item('a'), item('b')]);
  requests[0].ok();
  await settle();
  requests[1].ok();
  await settle();
  preload.take('a');
  preload.sync([item('c')]);
  assert.deepEqual(revoked, ['blob:2']);
  assert.equal(preload.take('a'), 'blob:1');
  preload.clear();
  assert.deepEqual(revoked, ['blob:2', 'blob:1']);
});

test('an error page is not a song, and a failure is retried with a growing delay', async () => {
  const { preload, requests, timers } = load();
  preload.sync([item('a')]);
  requests[0].ok(10, 'application/json');
  await settle();
  assert.equal(preload.count(), 0);
  timers.at(-1).run();
  requests[1].fail();
  await settle();
  assert.deepEqual(timers.map((timer) => timer.delay), [5000, 15000]);
});

test('a stalled song takes the connection back from the downloads', async () => {
  const { preload, requests, timers } = load();
  preload.sync([item('a')]);
  preload.hold(15000);
  assert.equal(requests[0].signal.aborted, true);
  preload.sync([item('a')]);
  assert.equal(requests.length, 1);
  assert.ok(timers.at(-1).delay > 0);
});

test('a file too big for the memory budget is left out and the rest still load', () => {
  const { preload, requests } = load();
  preload.sync([item('huge', 900 * 1024 * 1024), item('b')]);
  assert.deepEqual(requests.map((request) => request.url), ['/stream/b']);
});

test('diagnostic stats report only the currently retained blobs', async () => {
  const { preload, requests } = load();
  preload.sync([item('a', 8192), item('b', 4096)]);
  assert.deepEqual(JSON.parse(JSON.stringify(preload.getStats())), { songs: 0, bytes: 0 });
  requests[0].ok(8192);
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(preload.getStats())), { songs: 1, bytes: 8192 });
  preload.clear();
  assert.deepEqual(JSON.parse(JSON.stringify(preload.getStats())), { songs: 0, bytes: 0 });
});

test('partial and truncated preloads are never offered as complete local songs', async () => {
  for (const [status, bytes] of [[206, 10], [200, 15]]) {
    const { preload, requests } = load();
    preload.sync([item('a')]);
    requests[0].ok(10, 'audio/aac', status, bytes);
    await settle();
    assert.equal(preload.take('a'), null);
  }
});
