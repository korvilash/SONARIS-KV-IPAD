const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../js/app.js'), 'utf8');
function section(first, last) {
  const start = source.indexOf(first);
  const end = source.indexOf(last, start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
}

function fixture() {
  const elements = {};
  const memory = new Map();
  const timers = new Map();
  const writes = [];
  const results = [];
  const get = id => elements[id] ||= {
    options: [], value: '', focus() {},
    set textContent(value) { this.text = value; this.options = []; this.value = ''; },
    appendChild(option) {
      if (!this.options.length || option.selected) this.value = option.value;
      this.options.push(option);
    },
    addEventListener(type, handler) { this[type] = handler; }
  };
  const ctx = {
    document: { getElementById: get, createElement: () => ({}) },
    window: {
      localStorage: { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) },
      setTimeout(run, delay) { assert.equal(delay, 250); timers.set(run, run); return run; },
      clearTimeout(run) { timers.delete(run); }
    },
    api: {
      serverUrl: 'server', username: 'Admin', isAdmin: true,
      getPlaylistsForUser: async () => [
        { id: 'public', owner: 'Other', name: 'Community', public: true },
        { id: 'a', owner: 'admin', name: 'A' }, { id: 'b', owner: 'ADMIN', name: 'B & C' }
      ],
      updatePlaylist: async (id, data) => writes.push([id, data.songIdsToAdd[0]])
    },
    SonarisKVSocial: { isInternalPlaylist: () => false },
    SonarisPlaylistTools: { remember() {} },
    SonarisScrollMemory: { enter() {}, leave() {} },
    currentRoute: { type: 'section', section: 'search' }, navigationGeneration: 0, routeHistory: [],
    enterRoute(route, push) {
      if (push) ctx.routeHistory.push(ctx.currentRoute);
      return ctx.currentRoute = route;
    },
    setMessage() {}, showToast(text) { ctx.toast = text; },
    renderSearch(value) { results.push(value); },
    loadSection(section) { ctx.navigationGeneration++; ctx.currentRoute = { type: 'section', section }; }
  };
  vm.runInNewContext([
    section('  function getOwnedPlaylists()', '  function getCommunityPlaylists()'),
    section('  var pickerSession =', '  function addPickedSong()'),
    section('  function addPickedSong()', '\n  }') + '\n  }',
    section('  function search(query, pushHistory)', '  function openGenre('),
    section('  var libraryQuery =', '  createPlaylistButton.addEventListener')
  ].join('\n'), ctx);
  return { ctx, get, writes, results, flush() { for (const run of timers.keys()) { timers.delete(run); run(); } } };
}

test('the picker only writes owned destinations and remembers successful choices per account', async () => {
  const { ctx, get, writes } = fixture();
  const select = get('playlist-picker-select');
  await ctx.openPlaylistPicker({ id: 1 });
  assert.deepEqual(select.options.map(o => o.value), ['a', 'b']);
  select.value = 'public';
  await ctx.addPickedSong();
  assert.equal(writes.length, 0);
  select.value = 'b';
  await Promise.all([ctx.addPickedSong(), ctx.addPickedSong()]);
  assert.deepEqual(writes, [['b', 1]]);
  assert.ok(get('playlist-picker').hidden);
  assert.match(ctx.toast, /B & C/);
  await ctx.openPlaylistPicker({ id: 2 });
  assert.equal(select.value, 'b');
  ctx.api.serverUrl = 'other';
  await ctx.openPlaylistPicker({ id: 3 });
  assert.equal(select.value, 'a');
  ctx.api.username = 'Other';
  await ctx.openPlaylistPicker({ id: 4 });
  assert.equal(select.value, 'public');
});

test('failed saves keep the picker open and an empty collection disables confirmation', async () => {
  const { ctx, get } = fixture();
  ctx.api.updatePlaylist = async () => { throw Error('Sin conexión'); };
  await ctx.openPlaylistPicker({ id: 1 });
  await ctx.addPickedSong();
  assert.equal(get('playlist-picker').hidden, false);
  assert.equal(get('playlist-picker-message').text, 'Sin conexión');
  assert.equal(get('playlist-picker-confirm').disabled, false);
  ctx.api.getPlaylistsForUser = async () => [];
  await ctx.openPlaylistPicker({ id: 2 });
  assert.equal(get('playlist-picker-confirm').disabled, true);
});

test('live search debounces, ignores late results and cancels on navigation', async () => {
  const { ctx, get, results, flush } = fixture();
  const pending = new Map();
  ctx.api.search = q => new Promise(resolve => pending.set(q, resolve));
  const field = get('search-query');
  function type(q) { field.value = q; field.input({}); }
  type('c'); flush();
  type('ca'); type('cañ '); flush();
  assert.deepEqual([...pending.keys()], ['c', 'cañ']);
  assert.equal(field.value, 'cañ ');
  pending.get('cañ')('new');
  pending.get('c')('old');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, ['new']);
  assert.equal(ctx.routeHistory.length, 1);
  type('');
  assert.equal(ctx.currentRoute.section, 'search');
  type('abc'); ctx.navigationGeneration++; flush();
  assert.equal(pending.size, 2);
});
