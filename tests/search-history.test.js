const test = require('node:test');
const assert = require('node:assert/strict');

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: (key) => { store.delete(key); }
};
const history = require('../js/search-history.js');

const server = 'https://music.example.test';
const names = () => history.read(server, 'ana').map((entry) => entry.item.name || entry.item.title);

test('the latest pick goes first, without repeats, with only the known fields', () => {
  store.clear();
  history.add(server, 'ana', 'artist', { id: '1', name: 'Artista', extra: 'x' });
  history.add(server, 'ana', 'album', { id: '1', name: 'Álbum' });
  history.add(server, 'ana', 'artist', { id: '1', name: 'Artista' });
  assert.deepEqual(names(), ['Artista', 'Álbum']);
  assert.deepEqual(history.read(server, 'ana')[0].item, { id: '1', name: 'Artista' });
});

test('the history is limited, per user, and uses an iPad storage key', () => {
  store.clear();
  for (let id = 1; id <= 25; id += 1) history.add(server, 'ana', 'song', { id: String(id), title: 'C' + id });
  assert.equal(names().length, 20);
  assert.equal(names()[0], 'C25');
  assert.deepEqual(history.read(server, 'luis'), []);
  assert.ok(Array.from(store.keys()).every((key) => key.startsWith('sonaris-kv.ipad.')));
});

test('entries can be removed one by one or all at once', () => {
  store.clear();
  history.add(server, 'ana', 'album', { id: '1', name: 'Uno' });
  history.add(server, 'ana', 'album', { id: '2', name: 'Dos' });
  history.remove(server, 'ana', 'album', '2');
  assert.deepEqual(names(), ['Uno']);
  history.clear(server, 'ana');
  assert.deepEqual(names(), []);
  assert.equal(store.size, 0);
});

test('broken or unknown data is ignored', () => {
  store.clear();
  history.add(server, 'ana', 'playlist', { id: '1' });
  history.add(server, 'ana', 'song', { title: 'sin id' });
  assert.equal(store.size, 0);
  history.add(server, 'ana', 'song', { id: '1', title: 'C' });
  store.set(Array.from(store.keys())[0], '{roto');
  assert.deepEqual(history.read(server, 'ana'), []);
});
