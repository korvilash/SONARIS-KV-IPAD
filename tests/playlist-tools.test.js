const test = require('node:test');
const assert = require('node:assert/strict');
const tools = require('../js/playlist-tools.js');
const SubsonicApi = require('../js/subsonic-api.js');

function fakeApi(current) {
  const calls = [];
  return {
    calls,
    getPlaylist: () => Promise.resolve({ entry: current.map((id) => ({ id })) }),
    replacePlaylistTracks: (id, songs) => { calls.push([id, songs]); return Promise.resolve(); }
  };
}

test('the new order is saved only if the playlist did not change meanwhile', async () => {
  const same = fakeApi(['a', 'b']);
  await tools.saveOrder(same, 'p', ['a', 'b'], ['b', 'a']);
  assert.deepEqual(same.calls, [['p', ['b', 'a']]]);

  const changed = fakeApi(['a', 'b', 'c']);
  await assert.rejects(tools.saveOrder(changed, 'p', ['a', 'b'], ['b', 'a']), /ha cambiado/);
  assert.equal(changed.calls.length, 0);
});

test('songs are added one at a time and a failure does not block the next one', async () => {
  let running = 0;
  let overlapped = false;
  const adder = tools.createAdder({
    updatePlaylist: (id, changes) => {
      overlapped = overlapped || running > 0;
      running += 1;
      return new Promise((resolve, reject) => setImmediate(() => {
        running -= 1;
        if (changes.songIdsToAdd[0] === 'bad') reject(new Error('no'));
        else resolve();
      }));
    }
  }, 'p');
  const first = adder.add('a');
  const bad = adder.add('bad');
  const last = adder.add('b');
  await assert.rejects(bad);
  await Promise.all([first, last]);
  assert.equal(overlapped, false);
  assert.equal(await adder.finish(), 2);
});

test('a long playlist is rewritten in the request body, keeping the order', async () => {
  const requests = [];
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test', username: 'ana', password: 'x', makeSalt: () => 'salt',
    fetch: (url, options) => {
      requests.push({ url, options });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ 'subsonic-response': { status: 'ok' } }) });
    }
  });
  const songs = Array.from({ length: 800 }, (value, index) => 'song-' + index);
  await api.replacePlaylistTracks('p', songs);
  assert.equal(requests[0].url, 'https://music.example.test/rest/createPlaylist.view');
  assert.equal(requests[0].options.method, 'POST');
  const body = new URLSearchParams(requests[0].options.body);
  assert.equal(body.get('playlistId'), 'p');
  assert.equal(body.get('name'), null);
  assert.deepEqual(body.getAll('songId'), songs);
  // Sin canciones se vaciaría la lista: se rechaza.
  await assert.rejects(api.replacePlaylistTracks('p', []));
  assert.equal(requests.length, 1);
});
