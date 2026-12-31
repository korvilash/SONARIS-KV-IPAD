const test = require('node:test');
const assert = require('node:assert/strict');
const SubsonicApi = require('../js/subsonic-api.js');

function fakeApi(response) {
  const calls = [];
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test/base/',
    username: 'listener',
    password: 'secret',
    makeSalt: () => 'fixed-salt',
    fetch: async (url) => {
      calls.push(url);
      return { ok: true, json: async () => response };
    }
  });
  return { api, calls };
}

test('Subsonic authentication token uses md5(password + salt)', () => {
  assert.equal(SubsonicApi.md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(SubsonicApi.md5('secretfixed-salt'), '9fe6f34cac87f84c765c85e8263b63bb');
});

test('cover art URLs are reused for browser caching and can be refreshed after a failure', () => {
  let salt = 0;
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test/base',
    username: 'listener',
    password: 'secret',
    makeSalt: () => 'salt-' + (++salt),
    fetch: async () => ({ ok: true, json: async () => ({}) })
  });
  const initialUrl = api.coverUrl('album-7', 300);
  assert.equal(api.coverUrl('album-7', 300), initialUrl);
  assert.notEqual(api.coverUrl('album-7', 500), initialUrl);
  const refreshedUrl = api.coverUrl('album-7', 300, true);
  assert.notEqual(refreshedUrl, initialUrl);
  assert.equal(new URL(refreshedUrl).searchParams.get('id'), 'album-7');
  assert.equal(new URL(refreshedUrl).searchParams.get('size'), '300');
});

test('getUser returns the authenticated user role and avatar URLs are authenticated', async () => {
  const { api, calls } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      user: { username: 'listener', adminRole: true }
    }
  });
  assert.deepEqual(await api.getUser(), { username: 'listener', adminRole: true });
  const userUrl = new URL(calls[0]);
  assert.equal(userUrl.pathname, '/base/rest/getUser.view');
  assert.equal(userUrl.searchParams.get('username'), 'listener');
  const avatarUrl = new URL(api.avatarUrl());
  assert.equal(avatarUrl.pathname, '/base/rest/getAvatar.view');
  assert.equal(avatarUrl.searchParams.get('username'), 'listener');
  assert.equal(avatarUrl.searchParams.get('u'), 'listener');
  assert.equal(avatarUrl.searchParams.get('t'), SubsonicApi.md5('secretfixed-salt'));
});

test('scrobble submits an audibly played track and checks the server response', async () => {
  const { api, calls } = fakeApi({ 'subsonic-response': { status: 'ok', version: '1.16.1' } });
  await api.scrobble('track-7', 1700000000000.901);
  await api.scrobble('track-8', 1700000000001, false);
  const url = new URL(calls[0]);
  assert.equal(url.pathname, '/base/rest/scrobble.view');
  assert.equal(url.searchParams.get('id'), 'track-7');
  assert.equal(url.searchParams.get('submission'), 'true');
  assert.equal(url.searchParams.get('time'), '1700000000000');
  const nowPlayingUrl = new URL(calls[1]);
  assert.equal(nowPlayingUrl.searchParams.get('id'), 'track-8');
  assert.equal(nowPlayingUrl.searchParams.get('submission'), 'false');
  assert.equal(nowPlayingUrl.searchParams.get('time'), '1700000000001');
});

test('scrobble reports Navidrome API errors instead of treating them as success', async () => {
  const { api } = fakeApi({
    'subsonic-response': {
      status: 'failed',
      error: { code: 10, message: 'Invalid credentials' }
    }
  });
  await assert.rejects(api.scrobble('track-7'), /Invalid credentials/);
});

test('favorites use Subsonic star and unstar endpoints', async () => {
  const { api, calls } = fakeApi({ 'subsonic-response': { status: 'ok' } });
  await api.setStarred('track-7', true);
  await api.setStarred('track-7', false);
  assert.equal(new URL(calls[0]).pathname, '/base/rest/star.view');
  assert.equal(new URL(calls[1]).pathname, '/base/rest/unstar.view');
  assert.equal(new URL(calls[0]).searchParams.get('id'), 'track-7');
  assert.equal(new URL(calls[1]).searchParams.get('id'), 'track-7');
});

test('getStarred returns the server favorite collections', async () => {
  const starred = { song: [{ id: 'track-7' }], album: [], artist: [] };
  const { api, calls } = fakeApi({
    'subsonic-response': { status: 'ok', starred }
  });
  assert.deepEqual(await api.getStarred(), starred);
  assert.equal(new URL(calls[0]).pathname, '/base/rest/getStarred.view');
});

test('getSongsByGenre requests the selected genre and normalizes its songs', async () => {
  const songs = [{ id: 'track-7', title: 'Genre track' }, { id: 'track-8' }];
  const { api, calls } = fakeApi({
    'subsonic-response': { status: 'ok', songsByGenre: { song: songs } }
  });
  assert.deepEqual(await api.getSongsByGenre(' Rock '), songs);
  const request = new URL(calls[0]);
  assert.equal(request.pathname, '/base/rest/getSongsByGenre.view');
  assert.equal(request.searchParams.get('genre'), 'Rock');
  assert.equal(request.searchParams.get('count'), '500');
  await assert.rejects(api.getSongsByGenre('  '), /género válido/);
  assert.equal(calls.length, 1);
});

test('library collection methods normalize single-item Navidrome results', async () => {
  const { api } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      artists: { index: { name: 'A', artist: { id: 'artist-1', name: 'Artist' } } },
      albumList2: { album: { id: 'album-1', name: 'Album' } },
      genres: { genre: { value: 'Rock' } },
      topSongs: { song: { id: 'song-1' } },
      starred: { song: { id: 'song-1' }, album: { id: 'album-1' } },
      album: { id: 'album-1', song: { id: 'song-1' } },
      artist: { id: 'artist-1', album: { id: 'album-1' } },
      searchResult3: {
        song: { id: 'song-1' },
        album: { id: 'album-1' },
        artist: { id: 'artist-1' }
      }
    }
  });
  assert.deepEqual(await api.getArtists(), [{ name: 'A', artist: [{ id: 'artist-1', name: 'Artist' }] }]);
  assert.deepEqual(await api.getAlbums(), [{ id: 'album-1', name: 'Album' }]);
  assert.deepEqual(await api.getGenres(), [{ value: 'Rock' }]);
  assert.deepEqual(await api.getStarred(), {
    song: [{ id: 'song-1' }],
    album: [{ id: 'album-1' }],
    artist: []
  });
  assert.deepEqual((await api.getAlbum('album-1')).song, [{ id: 'song-1' }]);
  assert.deepEqual((await api.getArtist('artist-1')).album, [{ id: 'album-1' }]);
  assert.deepEqual(await api.search('single'), {
    song: [{ id: 'song-1' }],
    album: [{ id: 'album-1' }],
    artist: [{ id: 'artist-1' }]
  });
});

test('getAlbums loads the complete alphabetical library in pages', async () => {
  const calls = [];
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test',
    username: 'listener',
    password: 'secret',
    makeSalt: () => 'fixed-salt',
    fetch: async (url) => {
      const requestUrl = new URL(url);
      calls.push(requestUrl);
      const offset = Number(requestUrl.searchParams.get('offset'));
      const albums = Array.from(
        { length: offset === 0 ? 500 : 1 },
        (_, index) => ({ id: 'album-' + (offset + index) })
      );
      return {
        ok: true,
        json: async () => ({
          'subsonic-response': { status: 'ok', albumList2: { album: albums } }
        })
      };
    }
  });

  const albums = await api.getAlbums();
  assert.equal(albums.length, 501);
  assert.equal(albums[0].id, 'album-0');
  assert.equal(albums[500].id, 'album-500');
  assert.equal(calls.length, 2);
  calls.forEach((url) => {
    assert.equal(url.searchParams.get('type'), 'alphabeticalByName');
    assert.equal(url.searchParams.get('size'), '500');
  });
  assert.deepEqual(calls.map((url) => url.searchParams.get('offset')), ['0', '500']);
});

test('stream URL supports an explicit server-side compatibility transcode', () => {
  const { api } = fakeApi({ 'subsonic-response': { status: 'ok' } });
  const url = new URL(api.streamUrl('track-8', { format: 'mp3', maxBitRate: 320 }));
  assert.equal(url.pathname, '/base/rest/stream.view');
  assert.equal(url.searchParams.get('id'), 'track-8');
  assert.equal(url.searchParams.get('format'), 'mp3');
  assert.equal(url.searchParams.get('maxBitRate'), '320');
});

test('scrobble threshold is half the track even beyond four minutes', () => {
  assert.equal(SubsonicApi.shouldScrobble(149, 300), false);
  assert.equal(SubsonicApi.shouldScrobble(150, 300), true);
  assert.equal(SubsonicApi.shouldScrobble(239, 900), false);
  assert.equal(SubsonicApi.shouldScrobble(240, 900), false);
  assert.equal(SubsonicApi.shouldScrobble(450, 900), true);
  assert.equal(SubsonicApi.shouldScrobble(20, 0), false);
});

test('playlist creation and updates preserve repeated song and removal parameters', async () => {
  const { api, calls } = fakeApi({ 'subsonic-response': { status: 'ok' } });
  await api.createPlaylist('Road trip', ['song-1', 'song-2'], 'Driving music');
  await api.updatePlaylist('playlist-1', {
    name: 'Road trip 2',
    comment: 'Updated description',
    isPublic: true,
    songIdsToAdd: ['song-3', 'song-4'],
    songIndexesToRemove: [1, 3]
  });
  const create = new URL(calls[0]);
  const update = new URL(calls[1]);
  assert.equal(create.pathname, '/base/rest/createPlaylist.view');
  assert.deepEqual(create.searchParams.getAll('songId'), ['song-1', 'song-2']);
  assert.equal(create.searchParams.get('comment'), 'Driving music');
  assert.equal(update.pathname, '/base/rest/updatePlaylist.view');
  assert.deepEqual(update.searchParams.getAll('songIdToAdd'), ['song-3', 'song-4']);
  assert.deepEqual(update.searchParams.getAll('songIndexToRemove'), ['1', '3']);
  assert.equal(update.searchParams.get('name'), 'Road trip 2');
  assert.equal(update.searchParams.get('comment'), 'Updated description');
  assert.equal(update.searchParams.get('public'), 'true');
});

test('deletePlaylist sends the required id parameter and surfaces Navidrome errors', async () => {
  const { api, calls } = fakeApi({ 'subsonic-response': { status: 'ok' } });
  await api.deletePlaylist('playlist-uuid-1');
  const url = new URL(calls[0]);
  assert.equal(url.pathname, '/base/rest/deletePlaylist.view');
  assert.equal(url.searchParams.get('id'), 'playlist-uuid-1');
  assert.equal(url.searchParams.has('playlistId'), false);
  await assert.rejects(api.deletePlaylist(undefined), /identificador de playlist válido/);
  assert.equal(calls.length, 1);

  const failed = fakeApi({
    'subsonic-response': {
      status: 'failed',
      error: { code: 10, message: "missing parameter: 'id'" }
    }
  });
  await assert.rejects(failed.api.deletePlaylist('playlist-uuid-1'), /missing parameter: 'id'/);
});

test('getSong returns a track by its Navidrome id', async () => {
  const song = { id: 'song-8', title: 'Shared track' };
  const { api, calls } = fakeApi({
    'subsonic-response': { status: 'ok', song }
  });
  assert.deepEqual(await api.getSong('song-8'), song);
  assert.equal(new URL(calls[0]).pathname, '/base/rest/getSong.view');
  assert.equal(new URL(calls[0]).searchParams.get('id'), 'song-8');
});

test('recent, random, and popular library methods use Navidrome Subsonic endpoints', async () => {
  const { api, calls } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      albumList2: { album: [{ id: 'album-1' }] },
      randomSongs: { song: [{ id: 'song-random' }] },
      topSongs: { song: [{ id: 'song-1' }] }
    }
  });
  assert.deepEqual(await api.getAlbumList('recent'), [{ id: 'album-1' }]);
  assert.deepEqual(await api.getAlbumList('newest'), [{ id: 'album-1' }]);
  assert.deepEqual(await api.getAlbumList('random'), [{ id: 'album-1' }]);
  assert.deepEqual(await api.getRandomSongs(), [{ id: 'song-random' }]);
  assert.equal(calls.length, 4);
  assert.equal(new URL(calls[0]).searchParams.get('type'), 'recent');
  assert.equal(new URL(calls[1]).searchParams.get('type'), 'newest');
  assert.equal(new URL(calls[2]).searchParams.get('type'), 'random');
  assert.equal(new URL(calls[3]).pathname, '/base/rest/getRandomSongs.view');
  assert.equal(new URL(calls[3]).searchParams.get('size'), '24');
});

test('getArtist preserves every album returned by Navidrome without client-side pagination', async () => {
  const albums = Array.from({ length: 72 }, (_, index) => ({
    id: 'album-' + index,
    name: 'Release ' + index,
    artistId: 'artist-1',
    year: 2000 + index
  }));
  const { api, calls } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      artist: { id: 'artist-1', albumCount: albums.length, album: albums }
    }
  });
  const artist = await api.getArtist('artist-1');
  assert.equal(new URL(calls[0]).searchParams.get('id'), 'artist-1');
  assert.equal(artist.album.length, albums.length);
  assert.deepEqual(artist.album, albums);
});

test('artist releases use Navidrome release types without duplication and preserve release dates', () => {
  const releases = [
    { id: 'album', releaseTypes: ['album', 'live'], releaseDate: { year: 2022, month: 3, day: 9 } },
    { id: 'ep', releaseTypes: ['ep'], releaseDate: {}, originalReleaseDate: { year: 2020, month: 7 } },
    { id: 'single', releaseTypes: ['single'], year: 2018 },
    { id: 'ep-alias', releaseTypes: [], releaseType: 'EP' },
    { id: 'untyped' },
    { id: 'single-priority', releaseTypes: ['album', 'single'] }
  ];
  const groups = SubsonicApi.groupArtistReleases(releases);
  assert.deepEqual(groups.albums.map((album) => album.id), ['album', 'untyped']);
  assert.deepEqual(groups.eps.map((album) => album.id), ['ep', 'ep-alias']);
  assert.deepEqual(groups.singles.map((album) => album.id), ['single', 'single-priority']);
  assert.equal(Object.values(groups).flat().length, releases.length);
  assert.equal(SubsonicApi.albumReleaseDate(releases[0]), '09/03/2022');
  assert.equal(SubsonicApi.albumReleaseDate(releases[1]), '07/2020');
  assert.equal(SubsonicApi.albumReleaseDate(releases[2]), '2018');
});

test('lyrics wrapper returns text from plain and structured Subsonic responses', async () => {
  const structured = {
    'subsonic-response': {
      status: 'ok',
      lyricsList: {
        structuredLyrics: [{ line: [{ value: 'First line' }, { value: 'Second line' }] }]
      }
    }
  };
  const { api } = fakeApi(structured);
  assert.equal(await api.getLyrics('song-1'), 'First line\nSecond line');

  const plain = fakeApi({
    'subsonic-response': { status: 'ok', lyricsList: { lyrics: { value: 'Plain lyrics' } } }
  });
  assert.equal(await plain.api.getLyrics('song-2'), 'Plain lyrics');
});

test('structured Navidrome lyrics preserve timestamps for synchronization', async () => {
  const { api } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      lyricsList: {
        structuredLyrics: [{
          line: [
            { start: 1250, value: 'First line' },
            { start: 24500, value: 'Second line' }
          ]
        }]
      }
    }
  });
  assert.deepEqual(await api.getLyricsData('song-3'), {
    syncedLyrics: '[00:01.25]First line\n[00:24.50]Second line',
    plainLyrics: 'First line\nSecond line'
  });
});

test('getPlaylists normalizes empty, single-object, and multi-playlist responses', async () => {
  const empty = fakeApi({
    'subsonic-response': { status: 'ok', playlists: { playlist: [] } }
  });
  assert.deepEqual(await empty.api.getPlaylists(), []);

  const singlePlaylist = { id: 'list-1', name: 'Only list' };
  const single = fakeApi({
    'subsonic-response': { status: 'ok', playlists: { playlist: singlePlaylist } }
  });
  assert.deepEqual(await single.api.getPlaylists(), [singlePlaylist]);

  const multiplePlaylists = [
    { id: 'list-1', name: 'First list' },
    { id: 'list-2', name: 'Second list' }
  ];
  const multiple = fakeApi({
    'subsonic-response': { status: 'ok', playlists: { playlist: multiplePlaylists } }
  });
  assert.deepEqual(await multiple.api.getPlaylists(), multiplePlaylists);
});

test('getPlaylistsForUser excludes playlists owned by other users, including for admins', async () => {
  const { api } = fakeApi({
    'subsonic-response': {
      status: 'ok',
      playlists: {
        playlist: [
          { id: 'mine', owner: 'listener' },
          { id: 'theirs', owner: 'other' },
          { id: 'unknown-owner' },
          { id: 'mine-case', owner: 'LISTENER' }
        ]
      }
    }
  });
  assert.deepEqual((await api.getPlaylistsForUser('listener')).map((playlist) => playlist.id),
    ['mine', 'mine-case']);
});

test('getPlaylist normalizes zero, one-object, and multiple song entries', async () => {
  const zero = fakeApi({
    'subsonic-response': { status: 'ok', playlist: { id: 'list-1' } }
  });
  assert.deepEqual((await zero.api.getPlaylist('list-1')).entry, []);

  const oneSong = { id: 'song-1', title: 'Only song', duration: 123 };
  const one = fakeApi({
    'subsonic-response': { status: 'ok', playlist: { id: 'list-1', entry: oneSong } }
  });
  assert.deepEqual((await one.api.getPlaylist('list-1')).entry, [oneSong]);

  const songs = [
    { id: 'song-1', title: 'First song', duration: 123 },
    { id: 'song-2', title: 'Second song', duration: 240 }
  ];
  const many = fakeApi({
    'subsonic-response': { status: 'ok', playlist: { id: 'list-1', entry: songs } }
  });
  assert.deepEqual((await many.api.getPlaylist('list-1')).entry, songs);
});

test('stars whole albums with the albumId parameter', async () => {
  const urls = [];
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test',
    username: 'u',
    password: 'p',
    fetch: (url) => {
      urls.push(new URL(url));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ 'subsonic-response': { status: 'ok' } }) });
    }
  });
  await api.setAlbumStarred('album-1', true);
  await api.setAlbumStarred('album-1', false);
  assert.deepEqual(urls.map((url) => [url.pathname, url.searchParams.get('albumId'), url.searchParams.get('id')]), [
    ['/rest/star.view', 'album-1', null],
    ['/rest/unstar.view', 'album-1', null]
  ]);
});


test('identical reads in flight share one request, writes and random lists do not', async () => {
  const calls = [];
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test',
    username: 'listener',
    password: 'secret',
    makeSalt: () => 'salt',
    fetch: async (url) => {
      calls.push(new URL(url).pathname);
      return { ok: true, json: async () => ({ 'subsonic-response': { status: 'ok' } }) };
    }
  });
  await Promise.all([api.getPlaylists(), api.getPlaylists()]);
  assert.equal(calls.length, 1);
  await api.getPlaylists();
  assert.equal(calls.length, 2);
  await Promise.all([api.getRandomSongs(), api.getRandomSongs(), api.setStarred('a', true), api.setStarred('a', true)]);
  assert.equal(calls.length, 6);
  const before = api.getPlaylists();
  api.createPlaylist('Nueva', []);
  await Promise.all([before, api.getPlaylists()]);
  assert.equal(calls.length, 9);
});

test('cover and avatar addresses stay the same for the whole session', () => {
  let salt = 0;
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test',
    username: 'listener',
    password: 'secret',
    makeSalt: () => 'salt-' + (++salt),
    fetch: async () => ({})
  });
  const salts = [api.coverUrl('a', 300), api.coverUrl('b', 300), api.avatarUrl('x')]
    .map((url) => new URL(url).searchParams.get('s'));
  assert.deepEqual(salts, ['salt-1', 'salt-1', 'salt-1']);
});

test('a remembered session signs requests without knowing the password', () => {
  const api = new SubsonicApi({
    serverUrl: 'https://music.example.test', username: 'listener',
    session: { salt: 'stored-salt', token: 'stored-token' }, fetch: () => Promise.resolve()
  });
  const url = new URL(api.streamUrl('track-1', { format: 'raw' }));
  assert.equal(url.searchParams.get('s'), 'stored-salt');
  assert.equal(url.searchParams.get('t'), 'stored-token');
  assert.deepEqual(api.sessionProof(), { salt: 'stored-salt', token: 'stored-token' });
});

test('Wrapped creates and replaces in one POST without changing other playlists', async () => {
  const { api } = fakeApi({});
  const calls = [];
  api.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => ({ 'subsonic-response': { status: 'ok' } }) };
  };
  const ids = Array.from({ length: 70 }, (_, i) => 'song + &' + i);
  await assert.rejects(api.saveWrappedPlaylist('Sonaris Wrapped 2026', [], 'existing'));
  await api.saveWrappedPlaylist('Sonaris Wrapped 2026', ids);
  await api.saveWrappedPlaylist('Sonaris Wrapped 2026', ids, 'existing');
  for (const { url, init } of calls) {
    assert.ok(url.endsWith('/rest/createPlaylist.view'));
    assert.equal(init.method, 'POST');
    assert.deepEqual(init.body.getAll('songId'), ids);
    assert.ok(init.signal);
  }
  assert.equal(calls[0].init.body.get('name'), 'Sonaris Wrapped 2026');
  assert.equal(calls[0].init.body.get('comment'), 'Creada desde Sonaris Wrapped');
  assert.equal(calls[1].init.body.get('playlistId'), 'existing');
  assert.equal(calls[1].init.body.has('name'), false);
  await api.createPlaylist('Normal', ['s1']);
  assert.ok(calls[2].url.includes('createPlaylist.view?'));
});
