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
  const clock = { value: 0 };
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
    clearInterval() {},
    now: () => clock.value
  });
  return { service, calls, deleted, player, clock };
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

test('an open queue gives up on a song Navidrome cannot provide', async () => {
  let pending = [{ requestId: 'r1', trackId: 'gone', addedBy: 'bob' }];
  const resolved = [];
  const player = createPlayer();
  const service = Ritmo.create({
    username: 'me', player, setInterval: () => 1, clearInterval() {},
    api: { serverUrl: 'https://music.example.test', getSong: () => Promise.reject(new Error('no')) },
    listen: {
      isConfigured: () => true,
      ritmo(change) {
        if (!change) return Promise.resolve({ invites: [] });
        if (change.action === 'resolve') { resolved.push(change.accepted); pending = []; }
        return Promise.resolve(view('host', { queueMode: 'open', requests: pending }));
      }
    }
  });
  await service.createSession('Sala');
  for (let turn = 0; turn < 10; turn += 1) await service.poll();
  assert.deepEqual(resolved, [false]);
  await service.close();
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

test('a guest adds half the round trip to the host position', async () => {
  const { service, player, clock } = create(() => {
    clock.value += 600;
    return Promise.resolve(view('guest', {
      currentTrack: { trackId: 't1' }, isPlaying: true, positionMs: 10000, positionAgeMs: 2000
    }));
  });
  await service.joinSession('a3f01c7d');
  await service.poll();
  assert.equal(player.position, 12.3);
});

function createTimed(reply, player = createPlayer()) {
  const calls = [];
  const intervals = [];
  const timeouts = [];
  const clock = { value: 1000000 };
  const service = Ritmo.create({
    username: 'me',
    player,
    now: () => clock.value,
    api: { serverUrl: 'https://music.example.test', getSong: (id) => Promise.resolve({ id }), getPlaylists: () => Promise.resolve([]) },
    listen: {
      isConfigured: () => true,
      ritmo(change) {
        calls.push(change || null);
        if (!change) return Promise.resolve({ invites: [] });
        return reply(change, clock);
      }
    },
    setInterval: (callback) => { intervals.push(callback); return intervals.length; },
    clearInterval() {},
    setTimeout: (callback) => { timeouts.push(callback); return timeouts.length; },
    clearTimeout() {}
  });
  return { service, calls, intervals, timeouts, player, clock };
}

test('a guest asks Listen to hold the request, chains the next one and discounts the held time', async () => {
  const { service, calls, timeouts, player, clock } = createTimed((change, time) => {
    time.value += change.hold ? 5400 : 200;
    return Promise.resolve(view('guest', {
      rev: 7, heldMs: change.hold ? 5000 : 0,
      currentTrack: { trackId: 't1' }, isPlaying: true, positionMs: 10000, positionAgeMs: 100
    }));
  });
  await service.joinSession('a3f01c7d');
  await service.poll();
  const syncs = calls.filter((call) => call && call.action === 'sync');
  assert.equal(syncs[0].since, undefined);
  assert.deepEqual([syncs.at(-1).since, syncs.at(-1).hold], [7, 8]);
  // 5400 ms de espera menos 5000 en el servidor: 400 ms de red, 200 de ida. Primera medida: 100 ms.
  assert.ok(player.position > 10.1 + 0.1 && player.position < 10.5, String(player.position));
  assert.ok(timeouts.length >= 1, 'the next wait is scheduled right away');
});

test('a guest whose wait Listen refuses (all taken) falls back to the beat instead of retrying at once', async () => {
  const { service, calls, timeouts } = createTimed(() => Promise.resolve(view('guest', {
    rev: 7, heldMs: 0, currentTrack: { trackId: 't1' }, isPlaying: true, positionMs: 10000, positionAgeMs: 100
  })));
  await service.joinSession('a3f01c7d');
  await service.poll();
  // La primera respuesta (sin esperar) encadena la siguiente petición: es lo normal.
  assert.equal(timeouts.length, 1);
  timeouts[0]();
  await service.poll();
  // Pidió esperar (since/hold) y Listen respondió al momento con la misma versión.
  const last = calls.filter((call) => call && call.action === 'sync').at(-1);
  assert.deepEqual([last.since, last.hold], [7, 8]);
  assert.equal(timeouts.length, 1, 'no immediate retry is chained');
});
test('the host publishes at once when it pauses, instead of waiting for the next beat', async () => {
  const player = createPlayer();
  player.current = { id: 'now' };
  player.queue = [player.current];
  player.playing = true;
  const { service, calls, intervals } = createTimed(() => Promise.resolve(view('host')), player);
  await service.createSession('Sala');
  await service.poll();
  const before = calls.filter((call) => call && call.playback).length;
  const watch = intervals.at(-1);
  watch();
  assert.equal(calls.filter((call) => call && call.playback).length, before, 'nothing changed: no new publish');
  player.playing = false;
  watch();
  await new Promise((resolve) => setImmediate(resolve));
  const published = calls.filter((call) => call && call.playback);
  assert.equal(published.length, before + 1);
  assert.equal(published.at(-1).playback.isPlaying, false);
});
