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

test('collaborators must match and album metadata rejects a different release', async () => {
  const requests = [];
  const collaboratedTrack = {
    ...track,
    title: 'Duet',
    artist: 'Main Artist',
    artists: [{ id: 'artist-1', name: 'Main Artist' }, { id: 'artist-2', name: 'Guest Artist' }],
    album: 'Studio Album',
    duration: 180
  };
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      requests.push(url);
      if (url.includes('/api/get?')) {
        return response(200, {
          trackName: 'Duet',
          artistName: 'Main Artist',
          albumName: 'Studio Album',
          duration: 180,
          syncedLyrics: '[00:01.00]Missing collaborator'
        });
      }
      if (url.includes('/api/search?')) return response(200, []);
      if (url.includes('r.jina.ai')) {
        return response(200, null,
          'Markdown Content:\n{"result":{"songs":[{"id":42,"name":"Duet","ar":[{"name":"Main Artist"},{"name":"Guest Artist"}],"al":{"name":"Studio Album"},"dt":180000}]}}');
      }
      return response(200, null, '[00:01.00]Verified duet');
    }
  });
  const result = await lyrics.get(collaboratedTrack, null);
  assert.equal(result.source, 'Netease Cloud Music');
  assert.equal(result.syncedLyrics, '[00:01.00]Verified duet');
  assert.ok(requests.some((url) => url.includes('r.jina.ai')));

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
      if (url.includes('r.jina.ai')) {
        return response(200, null, 'Markdown Content:\n{"result":{"songs":[]}}');
      }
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
      return response(200, null, 'Markdown Content:\n{"result":{"songs":[]}}');
    }
  });
  const result = await lyrics.get(track, null);
  assert.equal(result.syncedLyrics, '');
  assert.equal(result.plainLyrics, '');
});

test('partial LRCLIB and Netease matches are rejected', async () => {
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
      if (url.includes('r.jina.ai')) {
        return response(200, null, 'Markdown Content:\n{"result":{"songs":[{"id":42,"name":"Imagine (Live)","artists":[{"name":"John Lennon"}],"duration":183000}]}}');
      }
      return response(200, null, '[00:01.00]Wrong version');
    }
  });
  const result = await lyrics.get(track, null);
  assert.equal(result.syncedLyrics, '');
  assert.equal(result.plainLyrics, '');
  assert.equal(requests.some((url) => url.includes('api.injahow.cn')), false);
});

test('Netease is the last fallback and its timed lyrics are cached', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    wait: async () => {},
    fetch: async (url) => {
      requests.push(url);
      if (url.includes('/api/get?')) return response(404, null);
      if (url.includes('/api/search?')) return response(200, []);
      if (url.includes('r.jina.ai')) {
        return response(200, null,
          'Markdown Content:\n{"result":{"songs":[{"id":167827,"name":"Imagine","artists":[{"name":"John Lennon"}],"duration":183000}]}}');
      }
      return response(200, null, '[00:01.00]First line\n[00:03.00]Second line');
    }
  });
  const result = await lyrics.get(track, null);
  assert.equal(result.source, 'Netease Cloud Music');
  assert.equal(result.syncedLyrics, '[00:01.00]First line\n[00:03.00]Second line');
  assert.equal((await lyrics.get(track, null)).source, 'Netease Cloud Music');
  assert.equal(requests.length, 4);
  assert.match(requests[2], /r\.jina\.ai/);
  assert.match(requests[3], /type=lrc/);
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
    'LRCLIB',
    'Netease Cloud Music'
  ]);
});
