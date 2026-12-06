const test = require('node:test');
const assert = require('node:assert/strict');
const Social = require('../js/social.js');

// Las reglas de amistad se prueban en listen-server; aquí, el cliente.
function fakeListen(options = {}) {
  const state = { calls: [], profile: options.profile || null };
  return {
    state,
    isConfigured: () => options.configured !== false,
    social(change) {
      state.calls.push(change || null);
      if (change && change.action === 'create') {
        if (change.nickname === options.taken) {
          return Promise.reject(Object.assign(new Error('Ese nick ya está en uso.'), { status: 409 }));
        }
        state.profile = { nickname: change.nickname };
      }
      return Promise.resolve({ username: 'alice', profile: state.profile, users: [] });
    }
  };
}

function fakeApi(comment) {
  const playlists = comment ? [{ id: 'old', name: Social.profilePlaylistName('alice'), owner: 'alice', comment }] : [];
  return {
    username: 'alice',
    playlists,
    getPlaylists: () => Promise.resolve(playlists.slice()),
    deletePlaylist: (id) => {
      playlists.splice(playlists.findIndex((item) => item.id === id), 1);
      return Promise.resolve();
    }
  };
}

const oldProfile = JSON.stringify({
  protocol: 'sonaris-social', version: 1, username: 'alice', nickname: 'Luna',
  friends: ['bob', 'eve'], requests: ['carol', 'bob'], removed: ['eve'],
  shareListening: true, listening: null, lastSeen: 0
});

function create(listen, api) {
  return Social.create({ api, listen, setInterval: () => 1, clearInterval() {} });
}

test('moves the old playlist profile and friendships to Listen, then deletes it', async () => {
  const listen = fakeListen();
  const api = fakeApi(oldProfile);
  const snapshot = await create(listen, api).initialize();
  assert.equal(snapshot.profile.nickname, 'Luna');
  assert.deepEqual(listen.state.calls.find((call) => call && call.action === 'import').targets, ['bob', 'carol']);
  assert.equal(api.playlists.length, 0);
});

test('keeps the old playlist until a free nickname is chosen', async () => {
  const listen = fakeListen({ taken: 'Luna' });
  const api = fakeApi(oldProfile);
  const social = create(listen, api);
  const snapshot = await social.initialize();
  assert.deepEqual([snapshot.hasProfile, snapshot.suggestedNickname], [false, 'Luna']);
  assert.equal(api.playlists.length, 1);
  await social.createProfile('Luna2');
  assert.equal(api.playlists.length, 0);
});

test('does not create playlists and reports when Listen is not connected', async () => {
  const api = fakeApi();
  const snapshot = await create(fakeListen({ configured: false }), api).initialize();
  assert.deepEqual([snapshot.ready, snapshot.unavailable], [false, true]);
  assert.equal(api.playlists.length, 0);
});

test('publishes presence and says goodbye on close', async () => {
  const listen = fakeListen({ profile: { nickname: 'Luna' } });
  const social = create(listen, fakeApi());
  await social.initialize();
  await social.publishPresence();
  await social.close();
  const actions = listen.state.calls.filter(Boolean).map((call) => call.action);
  assert.ok(actions.includes('presence'));
  assert.equal(actions.at(-1), 'offline');
});

test('social metadata playlists are hidden from the normal library', () => {
  assert.equal(Social.isInternalPlaylist(Social.profilePlaylistName('alice')), true);
  assert.equal(Social.isInternalPlaylist('__sonaris_ritmo_v1_a3f01c7d__'), true);
  assert.equal(Social.isInternalPlaylist('My playlist'), false);
});
