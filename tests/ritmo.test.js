const test = require('node:test');
const assert = require('node:assert/strict');
const Ritmo = require('../js/ritmo.js');

function createPlayer() {
  return {
    current: null, queue: [], playing: false, position: 0, locked: false,
    getCurrentTrack() { return this.current; },
    getPlaybackState() { return { isPlaying: this.playing, positionSeconds: this.position }; },
    getQueue() { return { tracks: this.queue, index: this.current ? this.queue.indexOf(this.current) : -1 }; },
    setPlaybackLocked(value) { this.locked = value; },
    stop() { this.current = null; this.queue = []; this.playing = false; },
    insertNext(track) { this.queue.splice(this.queue.indexOf(this.current) + 1, 0, track); },
    setSynchronizedPlayback(track, api, position, playing) {
      this.current = track; this.queue = [track]; this.position = position; this.playing = playing;
    },
    setSynchronizedQueue(tracks) { this.queue = tracks; }
  };
}

const view = (role, changes) => Object.assign({
  sessionId: 'a3f01c7d', name: 'Sala', host: 'host', role, queueMode: 'requests',
  participants: [], hadParticipants: false, invited: [], rejected: [], currentTrack: null,
  isPlaying: false, positionMs: 0, positionAgeMs: 0, playQueue: [], requests: []
}, changes);

function create(reply, player = createPlayer(), playlists = []) {
  const calls = [];
  const deleted = [];
  const service = Ritmo.create({
    username: 'me',
    player,
    api: {
      serverUrl: 'https://music.example.test',
      getSong: (id) => Promise.resolve({ id }),
      getPlaylists: () => Promise.resolve(playlists),
      deletePlaylist: (id) => { deleted.push(id); return Promise.resolve(); }
    },
    listen: {
      isConfigured: () => true,
      ritmo(change) {
        calls.push(change || null);
        if (!change) return Promise.resolve({ invites: [] });
        return reply(change);
      }
    },
    setInterval: () => 1,
    clearInterval() {}
  });
  return { service, calls, deleted, player };
}

test('Ritmo invitations use a Sonaris-specific format and reject other protocols', () => {
  const invitation = Ritmo.encodeInvite('https://music.example.test/', 'a3f01c7d');
  assert.match(invitation, /^sonaris-ritmo1-/);
  assert.deepEqual(Ritmo.decodeInvite(invitation, 'https://music.example.test'), { roomId: 'a3f01c7d' });
  assert.throws(() => Ritmo.decodeInvite(invitation, 'https://other.example.test'), /otra dirección/);
  assert.throws(() => Ritmo.decodeInvite('psysonic2-a3f01c7d', 'https://music.example.test'), /invitación de Sonaris/);
});

test('a guest copies the host, counting the age of the position, and leaves when the room closes', async () => {
  let closed = false;
  const { service, player } = create(() => closed
    ? Promise.reject(Object.assign(new Error('El anfitrión ha cerrado la sala.'), { status: 410 }))
    : Promise.resolve(view('guest', {
      currentTrack: { trackId: 't1' }, isPlaying: true, positionMs: 10000, positionAgeMs: 2000
    })));
  await service.joinSession('a3f01c7d');
  await service.poll();
  assert.deepEqual([player.current.id, player.position, player.playing, player.locked], ['t1', 12, true, true]);
  closed = true;
  await service.poll();
  assert.deepEqual([service.getSnapshot().active, player.locked], [false, false]);
});

test('with an open queue the host accepts requests by itself and publishes the new queue', async () => {
  let pending = [{ requestId: 'r1', trackId: 'asked', addedBy: 'bob' }];
  const player = createPlayer();
  player.current = { id: 'now' };
  player.queue = [player.current];
  const { service, calls } = create((change) => {
    if (change.action === 'resolve') pending = [];
    return Promise.resolve(view('host', { queueMode: 'open', requests: pending }));
  }, player);
  await service.createSession('Sala');
  await service.poll();
  assert.deepEqual(player.queue.map((track) => track.id), ['now', 'asked']);
  const published = calls.filter((call) => call && call.playback).at(-1);
  assert.deepEqual(published.playback.playQueue, ['asked']);
  await service.close();
  assert.equal(calls.at(-1).action, 'leave');
});

test('deletes only its own playlists left by older versions', async () => {
  const { deleted } = create(() => Promise.resolve({}), createPlayer(), [
    { id: 'mine', name: '__sonaris_ritmo_v1_a3f01c7d__', owner: 'me' },
    { id: 'theirs', name: '__sonaris_ritmo_v1_a3f01c7d_from_bob__', owner: 'bob' },
    { id: 'music', name: 'Mi lista', owner: 'me' }
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(deleted, ['mine']);
});
