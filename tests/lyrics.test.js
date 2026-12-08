const test = require('node:test');
const assert = require('node:assert/strict');
const Lyrics = require('../js/lyrics.js');

const track = {
  id: 'song-1',
  title: 'Imagine',
  artist: 'John Lennon',
  album: 'Imagine',
  duration: 183
};

function response(status, data, text) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => text || ''
  };
}

test('LRC parser handles offsets and multiple timestamps and finds the active line', () => {
  const lines = Lyrics.parseLrc('[offset:1000]\n[00:01.00][00:03.5]First\n[00:05.00]Second');
  assert.deepEqual(lines, [
    { time: 2, text: 'First' },
    { time: 4.5, text: 'First' },
    { time: 6, text: 'Second' }
  ]);
  assert.equal(Lyrics.activeLine(lines, 4), 0);
  assert.equal(Lyrics.activeLine(lines, 5), 1);
});

test('Navidrome synchronized lyrics take priority without contacting other providers', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    fetch: async (url) => {
      requests.push(url);
      throw new Error('Should not query external providers');
    },
    wait: async () => {}
  });
  const result = await lyrics.get(track, {
    getLyricsData: async () => ({
      syncedLyrics: '[00:01.00]From Navidrome',
      plainLyrics: 'From Navidrome'
    })
  });
  assert.equal(result.source, 'Navidrome');
  assert.equal(result.syncedLyrics, '[00:01.00]From Navidrome');
  assert.deepEqual(requests, []);
});

test('LRCLIB exact match is used after a Navidrome miss', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      requests.push(url);
      return response(200, {
        trackName: 'Imagine',
        artistName: 'John Lennon',
        duration: 184,
        plainLyrics: 'Imagine all the people',
        syncedLyrics: '[00:12.00]Imagine all the people'
      });
    }
  });
  const result = await lyrics.get(track, {
    getLyricsData: async () => ({ plainLyrics: '' })
  });
  assert.equal(result.source, 'LRCLIB');
  assert.equal(result.syncedLyrics, '[00:12.00]Imagine all the people');
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/api\/get\?/);
});

test('synchronized lyrics outrank plain lyrics returned by Navidrome', async () => {
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      if (url.includes('/api/get?')) {
        return response(200, {
          trackName: 'Imagine',
          artistName: 'John Lennon',
          duration: 183,
          syncedLyrics: '[00:05.00]Timed version'
        });
      }
      throw new Error('Search should not be needed');
    }
  });
  const result = await lyrics.get(track, {
    getLyricsData: async () => ({ plainLyrics: 'Plain server lyrics' })
  });
  assert.equal(result.source, 'LRCLIB');
  assert.equal(result.syncedLyrics, '[00:05.00]Timed version');
});

test('a different album is rejected by the exact lookup', async () => {
  const wrongAlbum = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      if (url.includes('/api/get?')) {
        return response(200, {
          trackName: 'Imagine',
          artistName: 'John Lennon',
          albumName: 'Live Recording',
          duration: 183,
          syncedLyrics: '[00:01.00]Wrong version'
        });
      }
      if (url.includes('/api/search?')) return response(200, []);
      throw new Error('No matching lyrics should be fetched');
    }
  });
  assert.equal((await wrongAlbum.get(track, null)).syncedLyrics, '');
});

test('timed lyrics outside the track duration are rejected', async () => {
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      if (url.includes('/api/get?')) {
        return response(200, {
          trackName: 'Imagine',
          artistName: 'John Lennon',
          albumName: 'Imagine',
          duration: 183,
          syncedLyrics: '[03:20.00]Out-of-range line'
        });
      }
      if (url.includes('/api/search?')) return response(200, []);
      throw new Error('Only LRCLIB is queried');
    }
  });
  const result = await lyrics.get(track, null);
  assert.equal(result.syncedLyrics, '');
  assert.equal(result.plainLyrics, '');
});

test('another recording of the song is rejected', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      requests.push(url);
      if (url.includes('/api/get?')) return response(404, null);
      if (url.includes('/api/search?')) {
        return response(200, [{
          trackName: 'Imagine (Live)',
          artistName: 'John Lennon',
          duration: 183,
          syncedLyrics: '[00:01.00]Wrong version'
        }]);
      }
      throw new Error('Only LRCLIB is queried');
    }
  });
  const result = await lyrics.get(track, null);
  assert.equal(result.syncedLyrics, '');
  assert.equal(result.plainLyrics, '');
  assert.equal(requests.length, 2);
});

test('lyrics cache survives service recreation without repeating external requests', async () => {
  const saved = {};
  const storage = {
    getItem(key) { return saved[key] || null; },
    setItem(key, value) { saved[key] = value; },
    removeItem(key) { delete saved[key]; }
  };
  let requestCount = 0;
  const firstService = Lyrics.create({
    storage,
    fetch: async () => {
      requestCount += 1;
      return response(200, {
        trackName: 'Imagine',
        artistName: 'John Lennon',
        duration: 183,
        plainLyrics: 'Cached words',
        syncedLyrics: '[00:01.00]Cached words'
      });
    }
  });
  const first = await firstService.get(track, null);
  const secondService = Lyrics.create({
    storage,
    fetch: async () => { throw new Error('Persistent cache should be used'); }
  });
  const second = await secondService.get(track, null);
  assert.equal(first.plainLyrics, 'Cached words');
  assert.equal(second.plainLyrics, 'Cached words');
  assert.equal(requestCount, 1);
});

test('instrumental Navidrome metadata stops further lyric searches', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    fetch: async (url) => {
      requests.push(url);
      return response(404, null);
    }
  });
  const result = await lyrics.get(track, {
    getLyricsData: async () => ({ instrumental: true })
  });
  assert.equal(result.instrumental, true);
  assert.deepEqual(requests, []);
});

test('provider failures are reported separately from genuine no-lyrics results', async () => {
  const lyrics = Lyrics.create({
    storage: null,
    fetch: async () => { throw new Error('Network unavailable'); },
    wait: async () => {}
  });
  const result = await lyrics.get(track, {
    getLyricsData: async () => { throw new Error('Navidrome unavailable'); }
  });
  assert.deepEqual(result.unavailableSources, [
    'Navidrome',
    'LRCLIB'
  ]);
});

const searching = (records, asked) => Lyrics.create({
  storage: null,
  wait: async () => {},
  fetch: async (url) => {
    if (asked) asked.push(url);
    return url.includes('/api/get?') ? response(404, null) : response(200, records);
  }
});
const record = (extra) => Object.assign({ trackName: 'Imagine', artistName: 'John Lennon', albumName: 'Otro disco',
  duration: 184, syncedLyrics: '[00:01.00]Good one' }, extra);

test('the search accepts another album, a guest or a remaster note when the duration agrees', async () => {
  const asked = [];
  const guest = { ...track, title: 'Imagine (feat. Alguien) - 2010 Remaster', artist: 'John Lennon feat. Alguien' };
  const result = await searching([record()], asked).get(guest, null);
  assert.equal(result.syncedLyrics, '[00:01.00]Good one');
  assert.match(asked[1], /track_name=imagine&artist_name=john\+lennon$/);
});

test('the search prefers timed lyrics and the closest duration', async () => {
  const result = await searching([
    record({ syncedLyrics: '', plainLyrics: 'Plain', duration: 183 }),
    record({ syncedLyrics: '[00:01.00]Far', duration: 185 }),
    record({ syncedLyrics: '[00:01.00]Near', duration: 183 })
  ]).get(track, null);
  assert.equal(result.syncedLyrics, '[00:01.00]Near');
});

test('the search rejects another song, artist, version or length', async () => {
  const result = await searching([
    record({ trackName: 'Imagine (Live)' }), record({ trackName: 'Imagine (demo)' }), record({ trackName: 'Jealous Guy' }),
    record({ artistName: 'Otra persona' }), record({ duration: 190 })
  ]).get(track, null);
  assert.equal(result.syncedLyrics + result.plainLyrics, '');
});

test('titles are compared without accents or punctuation, keeping other alphabets', () => {
  assert.equal(Lyrics.bareTitle('¿Qué Pasó? (Remastered 2011)'), 'que paso');
  assert.equal(Lyrics.bareTitle('Can’t Stop'), Lyrics.bareTitle("Can't Stop"));
  assert.equal(Lyrics.bareTitle('夜に駆ける'), '夜に駆ける');
});

test('album credits are not shown as lyrics', async () => {
  const credits = 'Credits:\nBig Active (Art Direction, Design)\nElla Eyre (Backing Vocals)';
  assert.equal(Lyrics.isCredits(credits), true);
  assert.equal(Lyrics.isCredits('All about that bass\nPlay the guitar (play it)\nDrums in the night'), false);
  const result = await searching([record({ syncedLyrics: '', plainLyrics: 'Real words' })])
    .get(track, { getLyricsData: async () => ({ plainLyrics: credits }) });
  assert.equal(result.plainLyrics, 'Real words');
});

test('without permission to go online only the server is used and nothing is remembered', async () => {
  let online = false;
  const asked = [];
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    online: () => Promise.resolve(online),
    fetch: async (url) => { asked.push(url); return response(200, record({ albumName: 'Imagine' })); }
  });
  const api = { getLyricsData: async () => ({ plainLyrics: 'Server words' }) };
  const away = await lyrics.get(track, api);
  assert.deepEqual([away.plainLyrics, away.onlineSkipped, asked.length], ['Server words', true, 0]);
  online = true;
  assert.equal((await lyrics.get(track, api)).syncedLyrics, '[00:01.00]Good one');
});
