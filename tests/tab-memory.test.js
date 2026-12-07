const test = require('node:test');
const assert = require('node:assert/strict');
const tabs = require('../js/tab-memory.js');

test('lists, albums and artists belong to the same Library tab', () => {
  const memory = tabs.create();
  const route = { type: 'album', album: { id: '7' } };
  memory.keep('albums', route, [{ type: 'section', section: 'albums' }]);
  assert.equal(memory.get('playlists').section, 'albums');
  assert.deepEqual(memory.get('playlists').route, route);
  assert.equal(memory.get('home'), null);
});

test('the saved back path does not change with the live one, and clearing forgets it', () => {
  const memory = tabs.create();
  const history = [{ type: 'section', section: 'home' }];
  memory.keep('home', { type: 'playlist', id: '1' }, history);
  history.length = 0;
  memory.get('home').history.pop();
  assert.equal(memory.get('home').history.length, 1);
  memory.clear();
  assert.equal(memory.get('home'), null);
});
