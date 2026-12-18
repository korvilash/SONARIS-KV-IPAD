(function (root) {
  'use strict';

  var API_VERSION = '1.16.1';

  function md5(input) {
    function add(x, y) { return (x + y) | 0; }
    function rotate(x, c) { return (x << c) | (x >>> (32 - c)); }
    function wordHex(value) {
      var hex = '';
      for (var i = 0; i < 4; i++) {
        hex += ('0' + ((value >>> (i * 8)) & 255).toString(16)).slice(-2);
      }
      return hex;
    }

    var bytes = unescape(encodeURIComponent(input));
    var length = bytes.length;
    var words = [];
    for (var i = 0; i < length; i++) {
      words[i >> 2] = (words[i >> 2] || 0) | (bytes.charCodeAt(i) << ((i % 4) * 8));
    }
    words[length >> 2] = (words[length >> 2] || 0) | (0x80 << ((length % 4) * 8));
    words[(((length + 8) >>> 6) << 4) + 14] = length * 8;

    var shifts = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];
    var constants = [];
    for (var k = 0; k < 64; k++) constants[k] = Math.floor(Math.abs(Math.sin(k + 1)) * 4294967296) | 0;
    var a0 = 0x67452301 | 0;
    var b0 = 0xefcdab89 | 0;
    var c0 = 0x98badcfe | 0;
    var d0 = 0x10325476 | 0;

    for (var offset = 0; offset < words.length; offset += 16) {
      var a = a0, b = b0, c = c0, d = d0;
      for (var j = 0; j < 64; j++) {
        var f, g;
        if (j < 16) { f = (b & c) | (~b & d); g = j; }
        else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; }
        else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * j) % 16; }
        var next = add(a, add(add(f, constants[j]), words[offset + g] || 0));
        var previousD = d;
        d = c;
        c = b;
        b = add(b, rotate(next, shifts[j]));
        a = previousD;
      }
      a0 = add(a0, a);
      b0 = add(b0, b);
      c0 = add(c0, c);
      d0 = add(d0, d);
    }
    return wordHex(a0) + wordHex(b0) + wordHex(c0) + wordHex(d0);
  }

  function asArray(value) {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : [value];
  }

  function albumReleaseCategory(album) {
    var releaseTypes = album.releaseTypes;
    if (!releaseTypes || (Array.isArray(releaseTypes) && !releaseTypes.length)) {
      releaseTypes = album.releaseType || [];
    }
    var types = asArray(releaseTypes).map(function (type) {
      return String(type && (type.value || type.name) || type || '').toLowerCase().trim();
    });
    if (types.indexOf('single') !== -1) return 'singles';
    if (types.indexOf('ep') !== -1 || types.indexOf('extended play') !== -1) return 'eps';
    return 'albums';
  }

  function albumReleaseDate(album) {
    var date = album.releaseDate;
    if (!date || (typeof date === 'object' && !Number(date.year)) ||
        (typeof date === 'string' && !date.trim())) {
      date = album.originalReleaseDate;
    }
    if (date && typeof date === 'object') {
      var year = Number(date.year);
      var month = Number(date.month);
      var day = Number(date.day);
      if (year) {
        if (month && day) return ('0' + day).slice(-2) + '/' + ('0' + month).slice(-2) + '/' + year;
        if (month) return ('0' + month).slice(-2) + '/' + year;
        return String(year);
      }
    } else if (typeof date === 'string' && date) {
      return date;
    }
    return album.year ? String(album.year) : '';
  }

  function groupArtistReleases(albums) {
    var groups = { albums: [], eps: [], singles: [] };
    asArray(albums).forEach(function (album) {
      groups[albumReleaseCategory(album)].push(album);
    });
    return groups;
  }

  function SubsonicApi(options) {
    this.serverUrl = options.serverUrl.replace(/\/+$/, '');
    this.username = options.username;
    this.password = options.password;
    // Sesión recordada en el iPad: par sal/token de Subsonic, sin contraseña.
    this.session = options.password ? null : options.session || null;
    this.fetch = options.fetch || root.fetch.bind(root);
    this.coverUrlCache = Object.create(null);
    this.imageAuth = null;
    this.pending = Object.create(null);
    this.makeSalt = options.makeSalt || function () {
      var values = new Uint8Array(12);
      root.crypto.getRandomValues(values);
      return Array.prototype.map.call(values, function (value) {
        return ('0' + value.toString(16)).slice(-2);
      }).join('');
    };
  }

  SubsonicApi.prototype.auth = function () {
    if (this.session) return { salt: this.session.salt, token: this.session.token };
    var salt = this.makeSalt();
    return { salt: salt, token: md5(this.password + salt) };
  };

  // Las lecturas idénticas que coinciden en el tiempo comparten una sola petición.
  SubsonicApi.prototype.request = function (method, params) {
    var api = this;
    if (!/^get/.test(method) || /random/i.test(method + JSON.stringify(params || {}))) {
      // Tras una escritura no se reutiliza ninguna lectura anterior.
      if (!/^(get|ping|search)/.test(method)) this.pending = Object.create(null);
      return this.send(method, params);
    }
    var key = method + JSON.stringify(params || {});
    var pending = this.pending;
    if (pending[key]) return pending[key];
    pending[key] = this.send(method, params).then(function (result) {
      delete api.pending[key];
      return result;
    }, function (error) {
      delete api.pending[key];
      throw error;
    });
    return pending[key];
  };

  // post: los datos van en el cuerpo, porque una lista larga no cabe en la dirección.
  SubsonicApi.prototype.send = function (method, params, post) {
    var auth = this.auth();
    var query = new URLSearchParams({
      u: this.username,
      t: auth.token,
      s: auth.salt,
      v: API_VERSION,
      c: 'Sonaris-KV',
      f: 'json'
    });
    Object.keys(params || {}).forEach(function (key) {
      if (params[key] === undefined || params[key] === null) return;
      if (Array.isArray(params[key])) {
        params[key].forEach(function (value) { query.append(key, value); });
      } else {
        query.set(key, params[key]);
      }
    });

    // Sin límite, una petición colgada dejaría parada la cola de Social y de Ritmo.
    var limit = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ?
      { signal: AbortSignal.timeout(30000) } : undefined;
    var url = this.serverUrl + '/rest/' + method + '.view';
    if (post) {
      limit = limit || {};
      limit.method = 'POST';
      limit.body = query;
    } else url += '?' + query.toString();
    return this.fetch(url, limit)
      .then(function (response) {
        if (!response.ok) {
          var httpError = new Error('El servidor respondió con HTTP ' + response.status);
          httpError.status = response.status;
          throw httpError;
        }
        return response.json();
      })
      .then(function (payload) {
        var result = payload && payload['subsonic-response'];
        if (!result) throw new Error('Respuesta no válida de la API Subsonic');
        if (result.status !== 'ok') {
          var apiError = result.error || {};
          var error = new Error(apiError.message || 'Navidrome rechazó la solicitud');
          error.subsonicCode = apiError.code;
          throw error;
        }
        return result;
      });
  };

  // Prueba de sesión para Sonaris Listen: nunca la contraseña.
  SubsonicApi.prototype.sessionProof = function () {
    return this.auth();
  };

  SubsonicApi.prototype.ping = function () { return this.request('ping'); };
  SubsonicApi.prototype.getArtists = function () {
    return this.request('getArtists').then(function (r) {
      return asArray((r.artists || {}).index).map(function (group) {
        return { name: group.name, artist: asArray(group.artist) };
      });
    });
  };
  SubsonicApi.prototype.getAlbums = function () {
    var api = this;
    var pageSize = 500;
    var albums = [];
    var seenIds = Object.create(null);

    function loadPage(offset) {
      return api.request('getAlbumList2', {
        type: 'alphabeticalByName',
        size: pageSize,
        offset: offset
      }).then(function (response) {
        var page = asArray((response.albumList2 || {}).album);
        var newAlbums = 0;
        page.forEach(function (album) {
          if (album.id === undefined || album.id === null) return;
          var id = String(album.id);
          if (seenIds[id]) return;
          seenIds[id] = true;
          newAlbums += 1;
        });
        albums = albums.concat(page);
        if (page.length < pageSize) return albums;
        if (!newAlbums) {
          throw new Error('Navidrome no avanzó al cargar las páginas de álbumes.');
        }
        return loadPage(offset + page.length);
      });
    }

    return loadPage(0);
  };
  SubsonicApi.prototype.getGenres = function () {
    return this.request('getGenres').then(function (r) { return asArray((r.genres || {}).genre); });
  };
  SubsonicApi.prototype.getSongsByGenre = function (genre) {
    if (typeof genre !== 'string' || !genre.trim()) {
      return Promise.reject(new Error('Se requiere un género válido para consultar sus canciones.'));
    }
    return this.request('getSongsByGenre', {
      genre: genre.trim(),
      count: 500
    }).then(function (r) {
      return asArray((r.songsByGenre || {}).song);
    });
  };
  SubsonicApi.prototype.getPlaylists = function () {
    return this.request('getPlaylists').then(function (r) {
      return asArray((r.playlists || {}).playlist);
    });
  };
  SubsonicApi.prototype.getUser = function (username) {
    username = username || this.username;
    if (typeof username !== 'string' || !username.trim()) {
      return Promise.reject(new Error('Se requiere un usuario válido para consultar el rol.'));
    }
    return this.request('getUser', { username: username }).then(function (r) {
      return r.user || null;
    });
  };
  SubsonicApi.prototype.getPlaylistsForUser = function (username) {
    var owner = String(username || '').toLowerCase();
    return this.getPlaylists().then(function (playlists) {
      return playlists.filter(function (playlist) {
        return playlist && typeof playlist.owner === 'string' &&
          playlist.owner.toLowerCase() === owner;
      });
    });
  };
  SubsonicApi.prototype.getAlbumList = function (type, size) {
    return this.request('getAlbumList2', { type: type, size: size || 48 }).then(function (r) {
      return asArray((r.albumList2 || {}).album);
    });
  };
  SubsonicApi.prototype.getRandomSongs = function () {
    return this.request('getRandomSongs', { size: 24 }).then(function (r) {
      return asArray((r.randomSongs || {}).song);
    });
  };
  SubsonicApi.prototype.getStarred = function () {
    return this.request('getStarred').then(function (r) {
      var starred = r.starred || {};
      return {
        song: asArray(starred.song),
        album: asArray(starred.album),
        artist: asArray(starred.artist)
      };
    });
  };
  SubsonicApi.prototype.getAlbum = function (id) {
    return this.request('getAlbum', { id: id }).then(function (r) {
      var album = r.album || {};
      album.song = asArray(album.song);
      return album;
    });
  };
  SubsonicApi.prototype.getArtist = function (id) {
    return this.request('getArtist', { id: id }).then(function (r) {
      var artist = r.artist || {};
      artist.album = asArray(artist.album);
      return artist;
    });
  };
  SubsonicApi.prototype.getArtistInfo = function (id) {
    return this.request('getArtistInfo2', { id: id }).then(function (r) { return r.artistInfo2 || {}; });
  };
  SubsonicApi.prototype.getPlaylist = function (id) {
    return this.request('getPlaylist', { id: id }).then(function (r) {
      var playlist = r.playlist || { entry: [] };
      playlist.entry = asArray(playlist.entry);
      return playlist;
    });
  };
  SubsonicApi.prototype.getSong = function (id) {
    return this.request('getSong', { id: id }).then(function (r) { return r.song || null; });
  };
  // Un único formulario, también al sustituir: se mantienen el nombre y la descripción.
  SubsonicApi.prototype.saveWrappedPlaylist = function (name, ids, playlistId) {
    if (!ids || !ids.length) return Promise.reject(new Error('No hay canciones disponibles.'));
    if (playlistId) return this.replacePlaylistTracks(playlistId, ids);
    this.pending = Object.create(null);
    return this.send('createPlaylist', {
      name: name, comment: 'Creada desde Sonaris Wrapped', songId: ids
    }, true);
  };
  SubsonicApi.prototype.createPlaylist = function (name, songIds, comment) {
    return this.request('createPlaylist', { name: name, comment: comment, songId: songIds || [] });
  };
  // Sustituye las canciones en ese orden; Navidrome conserva nombre, descripción y visibilidad.
  SubsonicApi.prototype.replacePlaylistTracks = function (id, songIds) {
    if (!id || !songIds || !songIds.length) {
      return Promise.reject(new Error('Se requiere la playlist y sus canciones.'));
    }
    this.pending = Object.create(null);
    return this.send('createPlaylist', { playlistId: id, songId: songIds }, true);
  };
  SubsonicApi.prototype.updatePlaylist = function (id, changes) {
    changes = changes || {};
    return this.request('updatePlaylist', {
      playlistId: id,
      name: changes.name,
      comment: changes.comment,
      public: changes.isPublic,
      songIdToAdd: changes.songIdsToAdd || [],
      songIndexToRemove: changes.songIndexesToRemove || []
    });
  };
  SubsonicApi.prototype.deletePlaylist = function (id) {
    if (typeof id !== 'string' || !id.trim()) {
      return Promise.reject(new Error('Se requiere un identificador de playlist válido para eliminarla.'));
    }
    return this.request('deletePlaylist', { id: id });
  };
  SubsonicApi.prototype.getLyricsData = function (id) {
    return this.request('getLyricsBySongId', { id: id }).then(function (r) {
      var lyricsList = r.lyricsList || {};
      var entries = asArray(lyricsList.structuredLyrics);
      var syncedLyrics = '';
      var plainStructured = [];
      entries.forEach(function (entry) {
        var lines = asArray(entry.line);
        var timedLines = [];
        lines.forEach(function (line) {
          var value = line.value || '';
          plainStructured.push(value);
          if (line.start === undefined || line.start === null || !value) return;
          var seconds = Math.max(0, Number(line.start) / 1000);
          var minutes = Math.floor(seconds / 60);
          var remainder = seconds - minutes * 60;
          var timestamp = ('0' + minutes).slice(-2) + ':' +
            ('0' + Math.floor(remainder)).slice(-2) + '.' +
            ('0' + Math.floor((remainder % 1) * 100)).slice(-2);
          timedLines.push('[' + timestamp + ']' + value);
        });
        if (timedLines.length) syncedLyrics += (syncedLyrics ? '\n' : '') + timedLines.join('\n');
      });
      var lyrics = lyricsList.lyrics || r.lyrics;
      if (Array.isArray(lyrics)) lyrics = lyrics[0];
      var plainLyrics = typeof lyrics === 'string' ? lyrics :
        lyrics && lyrics.value ? lyrics.value : plainStructured.filter(Boolean).join('\n');
      return { syncedLyrics: syncedLyrics, plainLyrics: plainLyrics || '' };
    });
  };
  SubsonicApi.prototype.getLyrics = function (id) {
    return this.getLyricsData(id).then(function (lyrics) {
      return lyrics.plainLyrics || lyrics.syncedLyrics.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '');
    });
  };
  SubsonicApi.prototype.setAlbumStarred = function (albumId, starred) {
    return this.request(starred ? 'star' : 'unstar', { albumId: albumId });
  };
  SubsonicApi.prototype.setStarred = function (id, starred) {
    return this.request(starred ? 'star' : 'unstar', { id: id });
  };
  SubsonicApi.prototype.search = function (query) {
    return this.request('search3', { query: query, songCount: 40, albumCount: 24, artistCount: 24 })
      .then(function (r) {
        var result = r.searchResult3 || {};
        return {
          song: asArray(result.song),
          album: asArray(result.album),
          artist: asArray(result.artist)
        };
      });
  };
  SubsonicApi.prototype.scrobble = function (id, timestamp, submission) {
    return this.request('scrobble', {
      id: id,
      submission: submission === false ? 'false' : 'true',
      time: timestamp || Date.now()
    });
  };
  SubsonicApi.prototype.streamUrl = function (id, options) {
    var auth = this.auth();
    var params = new URLSearchParams({
      u: this.username,
      t: auth.token,
      s: auth.salt,
      v: API_VERSION,
      c: 'Sonaris-KV',
      id: id
    });
    Object.keys(options || {}).forEach(function (key) {
      if (options[key] !== undefined && options[key] !== null) params.set(key, options[key]);
    });
    return this.serverUrl + '/rest/stream.view?' + params.toString();
  };
  // Las imágenes usan la misma sal toda la sesión: así su dirección no cambia y
  // el navegador las toma de la caché en vez de volver a descargarlas.
  SubsonicApi.prototype.imageUrl = function (endpoint, params) {
    if (!this.imageAuth) this.imageAuth = this.auth();
    var query = new URLSearchParams({
      u: this.username,
      t: this.imageAuth.token,
      s: this.imageAuth.salt,
      v: API_VERSION,
      c: 'Sonaris-KV'
    });
    Object.keys(params).forEach(function (key) { query.set(key, params[key]); });
    return this.serverUrl + '/rest/' + endpoint + '.view?' + query.toString();
  };
  SubsonicApi.prototype.coverUrl = function (id, size, forceRefresh) {
    var actualSize = size || 500;
    var cacheKey = String(id) + ':' + String(actualSize);
    // Si una carátula falló, solo esa cambia de sal para saltarse la copia rota.
    if (forceRefresh) {
      var auth = this.auth();
      this.coverUrlCache[cacheKey] = this.imageUrl('getCoverArt', { id: id, size: actualSize })
        .replace(/([?&]t=)[^&]*/, '$1' + auth.token)
        .replace(/([?&]s=)[^&]*/, '$1' + auth.salt) + (this.session ? '&_=' + Date.now() : '');
    } else if (!this.coverUrlCache[cacheKey]) {
      this.coverUrlCache[cacheKey] = this.imageUrl('getCoverArt', { id: id, size: actualSize });
    }
    return this.coverUrlCache[cacheKey];
  };
  SubsonicApi.prototype.avatarUrl = function (username) {
    return this.imageUrl('getAvatar', { username: username || this.username });
  };

  SubsonicApi.shouldScrobble = function (positionSeconds, durationSeconds) {
    if (!Number.isFinite(positionSeconds) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return false;
    return positionSeconds >= Math.min(durationSeconds / 2, 240);
  };
  SubsonicApi.albumReleaseDate = albumReleaseDate;
  SubsonicApi.groupArtistReleases = groupArtistReleases;
  SubsonicApi.md5 = md5;

  root.SubsonicApi = SubsonicApi;
  if (typeof module !== 'undefined' && module.exports) module.exports = SubsonicApi;
})(typeof globalThis !== 'undefined' ? globalThis : this);
