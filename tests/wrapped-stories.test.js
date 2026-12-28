const test = require('node:test');
const assert = require('node:assert/strict');
const Stories = require('../js/wrapped-stories.js');
const Card = require('../js/wrapped-card.js');

const songs = (count) => Array.from({ length: count }, (_, i) => ({ track_id: 's' + i, title: 'T' + i, artist: 'A', listen_count: 30 - i }));
const named = (count) => Array.from({ length: count }, (_, i) => ({ name: 'N' + i, artist: 'A', listen_count: 30 - i }));
const full = {
  year: 2026, listen_count: 400, listened_seconds: 90000, first_listen: { track_id: 'primera', title: 'Primera', artist: 'B', started_at: '2026-01-01T10:00:00Z' }, unique: { tracks: 90 },
  music_age: { age: 7, artists: [], coverage: 1 }, genres: { count: 1, coverage: 1, items: [{ name: 'Pop', listen_count: 4 }] },
  status: { key: 'fiel', metrics: { top_artists_share: 0.8 } },
  top_tracks: songs(25), top_albums: named(25), top_artists: named(10)
};

test('the seventeen stories follow the order of the recap', () => {
  const slides = Stories.buildSlides(full);
  assert.deepEqual(slides.map((slide) => slide.type), ['intro', 'first', 'minutes', 'age', 'genres', 'status', 'songs',
    'third', 'second', 'winner', 'topsongs', 'playlist', 'crate', 'topalbums', 'artists', 'farewell', 'summary']);
  assert.deepEqual(slides.filter((slide) => slide.place).map((slide) => slide.song.title), ['T2', 'T1', 'T0']);
  assert.deepEqual([slides[10].items.length, slides[12].items.length, slides[13].items.length, slides[14].items.length],
    [20, 3, 20, 5]);
});

test('with very few listens only what exists is shown', () => {
  const slides = Stories.buildSlides({ year: 2026, listen_count: 1, listened_seconds: 90, top_tracks: songs(1),
    top_albums: named(1), top_artists: named(1), genres: null, music_age: null, status: { key: 'estreno', metrics: {} } });
  assert.deepEqual(slides.map((slide) => slide.type),
    ['intro', 'minutes', 'status', 'winner', 'topsongs', 'playlist', 'crate', 'topalbums', 'artists', 'farewell', 'summary']);
});

test('a year without listens shows a single story', () => {
  assert.deepEqual(Stories.buildSlides({ year: 2025, listen_count: 0 }), [{ type: 'empty' }]);
});

test('the podium keeps its own songs and the other stories do not spoil them', () => {
  const slides = Stories.buildSlides(full);
  const music = Stories.soundtrack(slides, full, ['extra']);
  const podium = ['s0', 's1', 's2'];
  slides.forEach((slide, i) => {
    if (slide.place) assert.equal(music[i], podium[slide.place - 1]);
    else if (!['farewell', 'summary'].includes(slide.type)) assert.ok(!podium.includes(music[i]), slide.type);
  });
});

test('every musical status explains itself with its numbers', () => {
  const metrics = { top_artists_share: 0.8, repeat_share: 0.6, new_artists_share: 0.5, genres: 12, tracks: 340,
    days_share: 0.9, minutes_per_day: 120 };
  Object.keys(Stories.states).forEach((key) => {
    const text = Stories.reason({ key, metrics });
    assert.ok(text && !text.includes('NaN') && !text.includes('undefined'), key);
  });
});

test('the shared summary holds the top five artists and songs, and nothing else', () => {
  const entries = Card.entries({ artists: named(8), songs: songs(2) });
  assert.deepEqual(entries.map((entry) => [entry.kind, entry.rank, entry.name]), [['artists', 1, 'N0'], ['artists', 2, 'N1'],
    ['artists', 3, 'N2'], ['artists', 4, 'N3'], ['artists', 5, 'N4'], ['tracks', 1, 'T0'], ['tracks', 2, 'T1']]);
});

function playlistFixture(n, username = 'alice') {
  const ranking = songs(n);
  const writes = [];
  const options = {
    data: { year: 2026, listen_count: n, top_tracks: ranking.slice(0, 20),
      playlist_tracks: ranking.slice(0, 100), playlist_more: n > 100 },
    playlistCurrent: () => true,
    moreTracks: async offset => ({ playlist_tracks: ranking.slice(offset, offset + 100), playlist_more: n > offset + 100 }),
    playlistApi: {
      username, serverUrl: 'https://music.example.test',
      getPlaylists: async () => [],
      getSong: async id => ({ id }),
      saveWrappedPlaylist: async (name, ids, id) => writes.push({ name, ids, id })
    }
  };
  return { options, writes, ranking, api: options.playlistApi };
}

for (const n of [0, 1, 19, 20, 21, 69, 70, 71, 501]) {
  test('Wrapped keeps the visible lists and saves the ranked songs for ' + n + ' tracks', async () => {
    const { options, writes, ranking } = playlistFixture(n);
    const slides = Stories.buildSlides(options.data);
    assert.deepEqual(slides.filter(s => s.place).map(s => s.song).reverse(), ranking.slice(0, 3));
    const top = slides.find(s => s.type === 'topsongs');
    assert.deepEqual(top ? top.items : [], ranking.slice(0, 20));
    assert.deepEqual(top ? top.items.slice(0, 5) : [], ranking.slice(0, 5));
    const result = await Stories.savePlaylist(options);
    assert.equal(result.count, Math.min(n, 70));
    assert.equal(writes.length, n ? 1 : 0);
    if (n) assert.deepEqual(writes[0].ids, ranking.slice(0, 70).map(t => t.track_id));
  });
}

test('replaces missing and duplicate tracks in order, even beyond position 100', async () => {
  const { options, api, writes } = playlistFixture(501);
  let live = 0, peak = 0;
  api.getSong = async id => {
    peak = Math.max(peak, ++live);
    await new Promise(resolve => setImmediate(resolve));
    live--;
    if (+id.slice(1) < 41) throw Object.assign(new Error(), { subsonicCode: 70 });
    return { id: id === 's50' ? 's49' : id };
  };
  const result = await Stories.savePlaylist(options);
  assert.deepEqual(result, { count: 70, omitted: 42 });
  assert.ok(peak <= 6);
  assert.deepEqual(writes[0].ids, songs(112).slice(41).map(t => t.track_id).filter(id => id !== 's50'));
});

test('external recordings match the album and do not duplicate resolved ids', async () => {
  const { options, api, ranking, writes } = playlistFixture(3);
  ranking[0].track_id = 'externo:0';
  ranking[0].album = 'Live';
  api.search = async () => ({ song: ['Studio', 'Live'].map((album, i) => ({ album, title: 'T0', artist: 'A', id: 's' + i })) });
  assert.equal((await Stories.savePlaylist(options)).omitted, 1);
  assert.deepEqual(writes[0].ids, ['s1', 's2']);
});

test('network failures, timeouts and malformed responses abort before writing, then allow retry', async () => {
  const { options, api, writes } = playlistFixture(71);
  for (const error of [new TypeError('offline'), new Error('timeout'), { status: 404 }, { subsonicCode: 40 }, null]) {
    api.getSong = async id => {
      if (id !== 's61') return { id };
      if (error) throw error;
      return null;
    };
    await assert.rejects(Stories.savePlaylist(options));
  }
  assert.equal(writes.length, 0);
  api.getSong = async id => ({ id });
  await Stories.savePlaylist(options);
  assert.equal(writes.length, 1);
});

test('requires confirmation of the same owned playlist, never clears it or replaces another one', async () => {
  const { options, api, writes } = playlistFixture(75);
  const name = 'Sonaris Wrapped 2026';
  api.getPlaylists = async () => [{ owner: 'bob', name, id: 'other' }, { owner: 'Alice', name, id: 'old' }];
  assert.deepEqual(await Stories.savePlaylist(options), { existing: 'old' });
  assert.deepEqual(await Stories.savePlaylist(options, 'other'), { changed: true });
  assert.equal(writes.length, 0);
  await Stories.savePlaylist(options, 'old');
  assert.deepEqual(writes, [{ name, ids: songs(70).map(t => t.track_id), id: 'old' }]);
  api.getSong = async () => { throw { subsonicCode: 70 }; };
  assert.deepEqual(await Stories.savePlaylist(options, 'old'), { count: 0, omitted: 75 });
  assert.equal(writes.length, 1);
});

test('concurrent presses share a lock per account and changing profile cancels pending writes', async () => {
  const a = playlistFixture(70), b = playlistFixture(1, 'bob');
  b.ranking[0].track_id = 'bob-only';
  const save = Stories.savePlaylist(a.options);
  assert.deepEqual(await Stories.savePlaylist(a.options), { busy: true });
  await Stories.savePlaylist(b.options);
  await save;
  assert.equal(a.writes.length, 1);
  assert.deepEqual(b.writes[0].ids, ['bob-only']);
  a.api.getSong = async id => {
    a.options.playlistCurrent = () => false;
    return { id };
  };
  await assert.rejects(Stories.savePlaylist(a.options), /caducado/);
  assert.equal(a.writes.length, 1);
});

test('a lost POST response is not retried automatically or replaced without confirmation', async () => {
  const { options, api } = playlistFixture(71);
  let attempts = 0;
  api.saveWrappedPlaylist = async name => {
    attempts++;
    api.getPlaylists = async () => [{ id: 'saved', name, owner: api.username }];
    throw new Error('timeout');
  };
  await assert.rejects(Stories.savePlaylist(options), /timeout/);
  assert.deepEqual(await Stories.savePlaylist(options), { existing: 'saved' });
  assert.equal(attempts, 1);
});

test('a failed next page leaves the library untouched', async () => {
  const { options, api, writes } = playlistFixture(501);
  api.getSong = async id => {
    if (+id.slice(1) < 40) throw { subsonicCode: 70 };
    return { id };
  };
  options.moreTracks = async () => { throw new Error('offline'); };
  await assert.rejects(Stories.savePlaylist(options), /offline/);
  assert.equal(writes.length, 0);
});

test('both Wrapped exports keep the five ranked entries per column without cover art', () => {
  const songs = full.top_tracks.slice(0, 5);
  const artists = full.top_artists.slice(0, 5);
  for (const shape of ['vertical', 'square']) {
    const labels = [];
    const context = {
      createRadialGradient: () => ({ addColorStop() {} }),
      fillRect() {}, beginPath() {}, arc() {}, stroke() {}, save() {}, restore() {},
      moveTo() {}, arcTo() {}, closePath() {}, fill() {},
      measureText: text => ({ width: text.length * 10 }),
      fillText: text => labels.push(text)
    };
    const canvas = { getContext: () => context };
    Card.paint(canvas, { year: 2026, minutes: 45, artists, songs }, [], shape);
    assert.deepEqual([canvas.width, canvas.height], [1080, shape === 'square' ? 1080 : 1920]);
    assert.deepEqual(labels.filter(label => /^[NT][0-9]+$/.test(label)),
      artists.map(item => item.name).concat(songs.map(item => item.title)));
  }
});

test('each Listen status keeps its position and has a local animal illustration', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const animals = [
    ['fiel', 'Lobo Fiel'],
    ['superfan', 'Perro Incondicional'],
    ['bucle', 'Loro Repetidor'],
    ['albumero', 'Búho Melómano'],
    ['explorador', 'Zorro Explorador'],
    ['estrenos', 'Guepardo Cazaestrenos'],
    ['nostalgico', 'Elefante Nostálgico'],
    ['eclectico', 'Camaleón Musical'],
    ['coleccionista', 'Ardilla Coleccionista'],
    ['incansable', 'Hormiga Incansable'],
    ['noctambulo', 'Murciélago Nocturno'],
    ['madrugador', 'Gallo Madrugador'],
    ['finde', 'Delfín Festivo'],
    ['equilibrio', 'Panda Equilibrado'],
    ['estreno', 'Pollito Debutante']
  ];
  assert.deepEqual(Object.keys(Stories.states), animals.map(([key]) => key));
  for (const [key, name] of animals) {
    const state = Stories.states[key];
    assert.equal(state.name, name);
    assert.ok(state.motto && /^#[0-9a-f]{6}$/.test(state.accent));
    const file = path.join(__dirname, '../assets/wrapped-animals', key + '.webp');
    assert.equal(fs.readFileSync(file).toString('ascii', 8, 12), 'WEBP');
  }
});

test('fallback draws the opening record and preserves long genre labels', () => {
  const labels = [];
  const rings = new Set();
  const context = {
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() {}, beginPath() {}, stroke() {}, save() {}, restore() {},
    translate() {}, scale() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {},
    arc(x, y, radius) { if (x > 0 && x < 1080 && y > 0 && y < 1920) rings.add(radius); },
    measureText: text => ({ width: text.length * 25 }),
    fillText: text => labels.push(text)
  };
  const paint = spec => Card.paintStory({ getContext: () => context }, { year: 2026, ...spec }, [], null, null);
  paint({ image: {}, vinyl: true });
  assert.ok(rings.size > 10);
  const genre = 'Música electrónica experimental y rock progresivo';
  paint({ chips: [genre] });
  assert.ok(labels.includes(genre));
});

test('shared song and album rankings have a single heading and keep the original order', () => {
  for (const [ranking, heading] of [['tracks', 'Mi TOP 5 Canciones'], ['albums', 'Mi TOP 5 Álbumes'],
    ['tracks', 'Mi TOP 1 Canción'], ['albums', 'Mi TOP 1 Álbum']]) {
    const labels = [];
    const discs = new Set();
    const context = {
      createRadialGradient: () => ({ addColorStop() {} }),
      fillRect() {}, beginPath() {}, stroke() {}, save() {}, restore() {},
      // Los arcos del fondo tienen el centro fuera de la lámina.
      arc(x, y) { if (x > 0 && x < 1080 && y > 0 && y < 1920) discs.add(y); },
      moveTo() {}, arcTo() {}, closePath() {}, fill() {},
      measureText: text => ({ width: text.length * 10 }),
      fillText: text => labels.push(text)
    };
    const rows = named(heading.includes('5') ? 5 : 1).map((item, index) => ({
      item, name: item.name, rank: index + 1, detail: item.artist
    }));
    Card.paintStory({ getContext: () => context }, { year: 2026, ranking, rows }, [], null, null);
    assert.equal(discs.size, ranking === 'albums' ? rows.length : 0);
    assert.deepEqual(labels.filter(label => label.startsWith('Mi TOP ')), [heading]);
    assert.deepEqual(labels.filter(label => /^N\d+$/.test(label)), rows.map(row => row.name));
    if (ranking === 'albums' && rows.length === 1) {
      labels.length = 0;
      const title = 'Una colección de canciones para escuchar en los días de lluvia y en las noches de verano '.repeat(2).trim();
      const longAlbum = { ...rows[0], name: title };
      Card.paintStory({ getContext: () => context }, { year: 2026, ranking, rows: [longAlbum] }, [], null, null);
      assert.equal(labels.slice(labels.indexOf('#1') + 1, labels.indexOf(longAlbum.detail)).join(' '), title);
    }
    assert.ok(!labels.some(label => /banda sonora|mis canciones|mis álbumes|discos que/i.test(label)));
  }
});

test('sharing keeps the canvas export when the viewer cannot be captured', async () => {
  const viewer = { querySelector() { throw new Error('Unsupported viewer'); } };
  for (const shape of ['square', 'vertical']) {
    const expected = { shape };
    let calls = 0;
    const result = await Card.fromViewer(viewer, shape, { year: 2026 }, () => {
      calls += 1;
      return Promise.resolve(expected);
    });
    assert.equal(result, expected);
    assert.equal(calls, 1);
  }
  await assert.rejects(Card.fromViewer(viewer, 'vertical', {}, () => {
    throw new Error('Export failed');
  }), /Export failed/);
});

test('Compartir el animal usa primera persona y conserva el relato del visor', () => {
  const status = full.status;
  const original = Stories.reason(status);
  assert.match(original, /tus escuchas/);
  assert.equal(Stories.reason(status, true), 'El 80 % de mis escuchas fue para mis cinco artistas favoritos.');
  assert.equal(Stories.reason(status), original);
  for (const [key, state] of Object.entries(Stories.states)) {
    const image = Stories.reason({ key, metrics: {} }, true);
    assert.doesNotMatch([state.sharedMotto || state.motto, image].join(' '),
      /\b(tu|tus|te|ti|volviste|seguiste|escuchaste|llegas|repites|encasillarte)\b/i);
  }
});

test('shared artist collection keeps five legible ranks on opaque badges without photos', () => {
  const ranks = [];
  let badge;
  const context = {
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, beginPath() {}, stroke() {}, save() {}, restore() {}, arc() {}, clip() {},
    translate() {}, scale() {}, moveTo() {}, arcTo() {}, closePath() {},
    fill() { badge = this.fillStyle; },
    measureText: text => ({ width: text.length * 20 }),
    fillText(text) {
      if (/^#\d+$/.test(text)) ranks.push([text, badge, this.fillStyle]);
    }
  };
  const cards = named(5).map((item, index) => ({ item, rank: index + 1 }));
  Card.paintStory({ getContext: () => context }, { year: 2027, cards }, [], null, null);
  assert.deepEqual(ranks, cards.map(({ rank }) => ['#' + rank, rank === 1 ? '#ffd666' : '#fff', '#141124']));
});

test('Las portadas decorativas excluyen los rankings y no repiten identificadores', () => {
  const data = { top_tracks: [{album:'Nitrous Deluxe'}], top_albums:[{name:'Otros'}], first_listen:{album:'Primera'} };
  const make = (name, coverArt) => ({name, coverArt});
  const candidates = [make(' Nitrous ', '1'), make('OTROS','2'), make('Primera','3'), make('A','4'),
    make('B','4'), make('C', '5'), make('D','')];
  const before = JSON.stringify([data,candidates]);
  assert.deepEqual(Stories.decorativeCovers(data,candidates).map(x=>x.coverArt).sort(), ['4','5']);
  assert.deepEqual(Stories.decorativeCovers(data,[]), []);
  assert.equal(JSON.stringify([data,candidates]), before);
  const large = Array.from({length:96}, (_,i)=>make('álbum '+i, String(i)));
  assert.equal(new Set(Stories.decorativeCovers(data,large).map(x=>x.coverArt)).size,96);
});
