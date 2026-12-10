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
    { time: 0, text: 'First' },
    { time: 2.5, text: 'First' },
    { time: 4, text: 'Second' }
  ]);
  assert.equal(Lyrics.activeLine(lines, 2), 0);
  assert.equal(Lyrics.activeLine(lines, 4), 2);
});

test('titles that only look decorated keep all their words', () => {
  assert.equal(Lyrics.bareTitle('10 ft. Tall'), '10 ft tall');
  assert.equal(Lyrics.bareTitle('Love - Monotony'), 'love monotony');
  assert.equal(Lyrics.bareTitle('Song ft. Someone'), 'song');
  assert.equal(Lyrics.parseLrc('[00:10.00]x\n[offset:+1000]')[0].time, 9);
});

test('server lyrics are the fallback when LRCLIB does not have the song', async () => {
  const requests = [];
  const lyrics = Lyrics.create({
    storage: null,
    fetch: async (url) => {
      requests.push(url);
      return url.includes('/api/get?') ? response(404, null) : response(200, []);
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
  assert.equal(requests.length, 2);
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
  assert.equal(requests.length, 2);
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

test('a lone entry from another album does not replace the lyrics of the file', async () => {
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
  const own = { getLyricsData: async () => ({ syncedLyrics: '[00:01.00]Words kept inside the file' }) };
  assert.equal((await wrongAlbum.get(track, own)).source, 'Navidrome');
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
  assert.equal(requestCount, 2);
});

test('instrumental metadata from the server is kept when LRCLIB has nothing', async () => {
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

const wrongFile = { getLyricsData: async () => ({ syncedLyrics: '[00:01.00]Words from some other song entirely' }) };
const lrclibSays = (extra) => Lyrics.create({
  storage: null,
  wait: async () => {},
  fetch: async (url) => url.includes('/api/get?') ? response(200, record(Object.assign({ albumName: 'Imagine' }, extra))) :
    response(200, [])
});

test('LRCLIB wins over the lyrics stored in the file', async () => {
  const result = await lrclibSays().get(track, wrongFile);
  assert.equal(result.source, 'LRCLIB');
  assert.equal(result.syncedLyrics, '[00:01.00]Good one');
});

test('untimed LRCLIB text replaces a different file but keeps the timing of a matching one', async () => {
  const online = { syncedLyrics: '', plainLyrics: 'Imagine there is no heaven\nIt is easy if you try' };
  assert.equal((await lrclibSays(online).get(track, wrongFile)).source, 'LRCLIB');
  const same = { getLyricsData: async () => ({ syncedLyrics: '[00:01.00]Imagine there is no heaven\n[00:05.00]It is easy if you try' }) };
  assert.equal((await lrclibSays(online).get(track, same)).source, 'Navidrome');
});

test('an instrumental mark does not hide the lyrics of the file', async () => {
  const result = await lrclibSays({ syncedLyrics: '', instrumental: true }).get(track, wrongFile);
  assert.equal(result.source, 'Navidrome');
});

test('a silent LRCLIB gives way to the server lyrics', async () => {
  const lyrics = Lyrics.create({ storage: null, wait: async () => {}, timeout: 20, fetch: () => new Promise(() => {}) });
  const result = await lyrics.get(track, wrongFile);
  assert.equal(result.source, 'Navidrome');
  assert.deepEqual(result.unavailableSources, ['LRCLIB']);
});

const several = (records) => Lyrics.create({
  storage: null,
  fetch: async (url) => url.includes('/api/get?') ? response(200, records[0]) : response(200, records)
});
const wordsA = '[00:01.00]Imagine there is no heaven above us\n[00:05.00]Nothing to kill or die for';
const wordsB = '[00:01.00]Completely unrelated verses about driving\n[00:05.00]Highway lights until the morning';

test('when LRCLIB entries disagree the text repeated by most of them wins', async () => {
  // La consulta exacta devuelve la minoritaria.
  const result = await several([
    record({ id: 1, albumName: 'Imagine', duration: 183, syncedLyrics: wordsB }),
    record({ id: 2, syncedLyrics: wordsA }), record({ id: 3, syncedLyrics: wordsA }),
    record({ id: 4, syncedLyrics: '', plainLyrics: 'Imagine there is no heaven above us\nNothing to kill or die for' })
  ]).get(track, null);
  assert.equal(result.syncedLyrics, wordsA);
});

test('a single loose entry does not replace the file, but two or an exact one do', async () => {
  const own = { getLyricsData: async () => ({ syncedLyrics: wordsA }) };
  const loose = record({ id: 1, syncedLyrics: wordsB });
  assert.equal((await several([loose]).get(track, own)).source, 'Navidrome');
  assert.equal((await several([loose]).get(track, null)).syncedLyrics, wordsB);
  assert.equal((await several([loose, record({ id: 2, syncedLyrics: wordsB })]).get(track, own)).source, 'LRCLIB');
  assert.equal((await several([record({ id: 3, albumName: 'Imagine', duration: 183, syncedLyrics: wordsB })])
    .get(track, own)).source, 'LRCLIB');
});

test('an entry more than two seconds away is not accepted from another album', async () => {
  const result = await several([record({ id: 1, duration: 185.4, albumName: 'Otro disco' })]).get(track, null);
  assert.equal(result.syncedLyrics, '');
});

test('a choice made without both answers is only remembered for a short while', async () => {
  const result = await Lyrics.create({
    storage: null,
    fetch: async (url) => url.includes('/api/get?') ? response(200, record({ albumName: 'Imagine' })) : response(429, null)
  }).get(track, null);
  assert.equal(result.syncedLyrics, '[00:01.00]Good one');
  assert.deepEqual(result.unavailableSources, ['LRCLIB']);
});

const nowhere = { serverUrl: 'https://music.example.test/navidrome', getLyricsData: async () => ({}) };
const song = (extra) => Object.assign({ id: 7, name: 'Imagine', artists: [{ name: 'John Lennon' }], album: { name: 'Imagine' }, duration: 183000 }, extra);
const timed = '[00:00.00] 作词 : Alguien\n[00:01.00]First line\n[00:03.00]Second line';

function withNetease(songs, lrc, asked, search) {
  return Lyrics.create({
    storage: null,
    fetch: async (url) => {
      asked.push(url);
      if (url.includes('lrclib.net/api/get?')) return response(404, null);
      if (url.includes('lrclib.net')) return response(200, []);
      if (url.includes('/sonaris-letras/')) return search || response(200, null, JSON.stringify({ result: { songs } }));
      return response(200, null, lrc);
    }
  });
}

test('Netease is the last resort, searched through the own server and cleaned of credits', async () => {
  const asked = [];
  const result = await withNetease([song()], timed, asked).get(track, nowhere);
  assert.equal(result.source, 'Netease Cloud Music');
  assert.equal(result.syncedLyrics, '[00:01.00]First line\n[00:03.00]Second line');
  assert.match(asked[2], /^https:\/\/music\.example\.test\/sonaris-letras\/buscar\?s=imagine\+john\+lennon&type=1&limit=10$/);
  assert.match(asked[3], /type=lrc&id=7$/);
});

test('Netease is not asked when the file already has lyrics', async () => {
  const asked = [];
  const result = await withNetease([song()], timed, asked).get(track,
    { serverUrl: nowhere.serverUrl, getLyricsData: async () => ({ plainLyrics: 'Own words' }) });
  assert.equal(result.source, 'Navidrome');
  assert.equal(asked.length, 2);
});

test('Netease rejects another song, artist, version or length', async () => {
  const asked = [];
  const result = await withNetease([song({ name: 'Imagine (Live)' }), song({ artists: [{ name: 'Otra persona' }] }),
    song({ duration: 200000 }), song({ name: 'Jealous Guy' })], timed, asked).get(track, nowhere);
  assert.equal(result.syncedLyrics, '');
  assert.equal(asked.length, 3);
});

test('a server without the Netease route is simply a song without lyrics', async () => {
  const result = await withNetease([], '', [], response(404, null)).get(track, nowhere);
  assert.deepEqual(result.unavailableSources || [], []);
});

test('an instrumental notice from Netease is not shown as lyrics', async () => {
  const result = await withNetease([song()], '[00:00.00] 纯音乐，请欣赏\n[00:02.00] x', [], null).get(track, nowhere);
  assert.equal(result.syncedLyrics, '');
});

test('saved lyrics survive but old «not found» answers are searched again', async () => {
  const key = 'john lennon\nimagine\n183';
  const empty = { syncedLyrics: '', plainLyrics: '', instrumental: false, source: '' };
  let saved = JSON.stringify({ [key]: { value: empty, expires: Date.now() + 100000 } });
  const storage = { getItem: () => saved, setItem: (name, value) => { saved = value; }, removeItem() {} };
  let asked = 0;
  await Lyrics.create({ storage, fetch: async () => { asked += 1; return response(404, null); } }).get(track, null);
  assert.equal(asked, 2);
});
