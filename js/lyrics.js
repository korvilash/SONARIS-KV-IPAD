(function (root) {
  'use strict';

  // v3: se descartan las respuestas guardadas cuando mandaba la letra del servidor.
  var CACHE_KEY = 'sonaris-kv-lyrics-v3';
  var LRCLIB_TIMEOUT = 5000;
  // Ruta del servidor propio que reenvía las búsquedas a Netease (ver la documentación).
  var NETEASE_SEARCH = '/sonaris-letras/buscar';
  var METING = 'https://api.injahow.cn/meting/';
  // Sube al añadir una fuente: lo marcado como «sin letra» se vuelve a buscar.
  var SOURCES = 2;
  var CACHE_LIMIT = 100;
  var CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  var NEGATIVE_CACHE_TTL = 24 * 60 * 60 * 1000;
  var FAILURE_CACHE_TTL = 2 * 60 * 1000;
  var LRCLIB = 'https://lrclib.net/api';

  function normalize(value) {
    value = String(value || '');
    if (typeof value.normalize === 'function') value = value.normalize('NFKC');
    return value.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function splitArtistNames(value) {
    return String(value || '').split(/\s*(?:,|;|\/|&|\+)\s*|\s+(?:feat(?:uring)?\.?|with)\s+/i)
      .map(normalize).filter(Boolean).sort();
  }

  function namesFromArtistList(value) {
    if (!Array.isArray(value)) return [];
    return value.map(function (artist) {
      return normalize(typeof artist === 'string' ? artist : artist && artist.name);
    }).filter(Boolean).sort();
  }

  function trackArtistNames(track) {
    var listed = namesFromArtistList(track.artists);
    if (!listed.length && track.openSubsonic) {
      listed = namesFromArtistList(track.openSubsonic.artists);
    }
    return listed.length ? listed : splitArtistNames(track.artist || track.displayArtist);
  }

  function trackSearchText(track) {
    return trackArtistNames(track).join(' ');
  }

  function recordArtistNames(record) {
    var listed = namesFromArtistList(record.artists);
    return listed.length ? listed : splitArtistNames(record.artistName);
  }

  function sameNames(left, right) {
    return left.length > 0 && left.length === right.length &&
      left.every(function (name, index) { return name === right[index]; });
  }

  // Para comparar títulos y artistas: sin tildes, mayúsculas ni signos.
  function fold(value) {
    value = String(value || '').toLowerCase();
    if (typeof value.normalize === 'function') {
      value = value.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
    }
    return value.replace(/[’‘´`]/g, "'").replace(/[\s!-&(-\/:-@\[-^_{-~¡¿«»“”‚„…–—·•]+/g, ' ').trim();
  }

  // El título sin añadidos que no cambian la letra (invitados, remasterización…).
  // «Live», «remix» o «demo» se conservan: son otra grabación.
  function bareTitle(value) {
    return fold(String(value || '')
      .replace(/[(\[](feat|ft|featuring|with|con)\b[^)\]]*[)\]]/gi, '')
      .replace(/\s*[(\[\-]\s*(\d{4}\s*)?(remaster(ed|izado|izada)?|mono|stereo|album version|single version|radio edit|bonus track)\b[^)\]]*[)\]]?/gi, '')
      .replace(/\s+feat\.? .*/i, '')
      // «ft» tras un número son pies: «10 ft. Tall».
      .replace(/([^\d\s])\s+ft\.? .*/i, '$1'));
  }

  function mainArtist(value) {
    return fold(String(value || '').split(/\s*(?:,|;|\/|&|\+|•)\s*|\s+(?:feat\.?|ft\.?|featuring|with|w\/|x)\s+/i)[0]);
  }

  function trackMainArtist(track) {
    var listed = track.artists || (track.openSubsonic && track.openSubsonic.artists);
    var first = Array.isArray(listed) && listed[0];
    return mainArtist(first ? first.name || first : track.artist || track.displayArtist);
  }

  // Algunos archivos traen los créditos del disco donde debería ir la letra.
  function isCredits(value) {
    var lines = String(value || '').split(/\r?\n/).filter(function (line) { return line.trim(); });
    if (!lines.length) return false;
    if (/^\s*(credits|créditos|personnel)\s*:?\s*$/i.test(lines[0])) return true;
    var role = /\([^)]*\b(art direction|design|backing vocals|bass|drums|producer|mixing|mastering|engineer|guitar|keyboards|programming|photography)\b[^)]*\)/i;
    var roles = lines.filter(function (line) { return role.test(line); }).length;
    return roles >= 3 && roles >= lines.length * 0.3;
  }

  // Las palabras de una letra, para saber si dos textos son la misma.
  function wordSet(value) {
    var found = Object.create(null);
    fold(String(value || '').replace(/\[[^\]]*\]/g, ' ')).split(' ').forEach(function (word) {
      if (word.length > 2) found[word] = true;
    });
    return found;
  }

  function sameSet(a, b) {
    var shared = Object.keys(a).filter(function (word) { return b[word]; }).length;
    var smaller = Math.min(Object.keys(a).length, Object.keys(b).length);
    return smaller > 0 && shared / smaller >= 0.6;
  }

  function parseLrc(value) {
    var lines = [];
    var offset = 0;
    var rows = String(value || '').split(/\r?\n/);
    // Vale para toda la letra, esté donde esté; en positivo, las líneas salen antes.
    rows.forEach(function (line) {
      var offsetMatch = line.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]\s*$/i);
      if (offsetMatch) offset = Number(offsetMatch[1]) / 1000;
    });
    rows.forEach(function (line) {
      var timestamps = [];
      var match;
      var timestampPattern = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
      while ((match = timestampPattern.exec(line))) {
        var fraction = match[3] || '';
        var fractionValue = fraction ? Number(fraction) / Math.pow(10, fraction.length) : 0;
        timestamps.push(Math.max(0,
          Number(match[1]) * 60 + Number(match[2]) + fractionValue - offset));
      }
      if (!timestamps.length) return;
      var text = line.replace(timestampPattern, '').trim();
      timestamps.forEach(function (time) { lines.push({ time: time, text: text }); });
    });
    lines.sort(function (a, b) { return a.time - b.time; });
    return lines;
  }

  function textWithoutTimestamps(value) {
    return String(value || '').split(/\r?\n/).map(function (line) {
      return line.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').trim();
    }).filter(Boolean).join('\n');
  }

  function lyricsResult(value, source) {
    value = value || {};
    var syncedLyrics = String(value.syncedLyrics || '');
    var plainLyrics = String(value.plainLyrics || '');
    if (syncedLyrics && !parseLrc(syncedLyrics).some(function (line) { return line.text; })) {
      plainLyrics = plainLyrics || textWithoutTimestamps(syncedLyrics);
      syncedLyrics = '';
    }
    return {
      syncedLyrics: syncedLyrics,
      plainLyrics: plainLyrics,
      instrumental: Boolean(value.instrumental),
      source: source
    };
  }

  function hasLyrics(value) {
    return Boolean(value && (value.syncedLyrics || value.plainLyrics || value.instrumental));
  }

  function matches(record, track) {
    if (!record) return false;
    if (normalize(record.trackName || record.name) !== normalize(track.title) ||
        !sameNames(trackArtistNames(track), recordArtistNames(record))) return false;

    var matchedAlbum = false;
    var expectedAlbum = normalize(track.album);
    var candidateAlbum = normalize(record.albumName);
    if (expectedAlbum && candidateAlbum) {
      if (expectedAlbum !== candidateAlbum) return false;
      matchedAlbum = true;
    }
    var duration = Number(record.duration);
    var expected = Number(track.duration);
    var matchedDuration = duration > 0 && expected > 0;
    if ((expectedAlbum || expected > 0) && !matchedAlbum && !matchedDuration) return false;
    var tolerance = matchedAlbum ? 3 : 1.5;
    return !matchedDuration || Math.abs(duration - expected) <= tolerance;
  }

  function timingsFit(syncedLyrics, duration) {
    var seconds = Number(duration);
    if (!(seconds > 0)) return true;
    var lines = parseLrc(syncedLyrics);
    return lines.every(function (line) { return line.time <= seconds + 5; });
  }

  function usable(record, track) {
    var result = lyricsResult(record, 'LRCLIB');
    return hasLyrics(result) && timingsFit(result.syncedLyrics, track.duration) ? result : null;
  }

  // Entradas admisibles: las que coinciden en todo, o con el mismo título y artista
  // principal y casi la misma duración aunque cambien el álbum o los invitados.
  function candidatesFor(records, track) {
    var expected = Number(track.duration);
    var title = bareTitle(track.title);
    var artist = trackMainArtist(track);
    var seen = Object.create(null);
    var found = [];
    records.forEach(function (record) {
      if (!record || (record.id !== undefined && seen[record.id])) return;
      if (record.id !== undefined) seen[record.id] = true;
      var exact = matches(record, track);
      var difference = expected > 0 ? Math.abs(Number(record.duration) - expected) : 0;
      if (!exact) {
        if (bareTitle(record.trackName || record.name) !== title || mainArtist(record.artistName) !== artist) return;
        if (expected > 0 ? !(difference <= 2) : !track.album || fold(record.albumName) !== fold(track.album)) return;
      }
      var result = usable(record, track);
      if (!result) return;
      found.push({ result: result, exact: exact, difference: difference || 0,
        words: wordSet(result.syncedLyrics || result.plainLyrics) });
    });
    return found;
  }

  // LRCLIB lo rellena cualquiera y a veces hay entradas con otra letra: gana la
  // que repiten más entradas y, dentro de ella, la sincronizada que mejor encaje.
  function bestLyrics(records, track) {
    var candidates = candidatesFor(records, track);
    function agree(a, b) {
      return a === b || (a.result.instrumental && b.result.instrumental) || sameSet(a.words, b.words);
    }
    function score(c) {
      return (c.result.syncedLyrics ? 0 : 1000) + (c.exact ? 0 : 100) + c.difference;
    }
    var winner = null;
    candidates.forEach(function (candidate) {
      candidate.votes = candidates.filter(function (other) { return agree(candidate, other); }).length;
      if (!winner || candidate.votes > winner.votes ||
          (candidate.votes === winner.votes && score(candidate) < score(winner))) winner = candidate;
    });
    if (!winner) return null;
    var chosen = winner;
    candidates.forEach(function (candidate) {
      if (agree(winner, candidate) && score(candidate) < score(chosen)) chosen = candidate;
    });
    // Una sola entrada que no encaja del todo no basta para corregir tu archivo.
    if (winner.votes < 2 && !chosen.exact) chosen.result.unconfirmed = true;
    return chosen.result;
  }

  // Netease, de último recurso: mismo título y artista principal y casi la misma
  // duración. Primero las del mismo álbum.
  function neteaseMatches(songs, track) {
    var expected = Number(track.duration);
    var title = bareTitle(track.title);
    var artist = trackMainArtist(track);
    return (Array.isArray(songs) ? songs : []).map(function (song) {
      if (!song || !song.id || bareTitle(song.name) !== title) return null;
      var first = (song.artists || song.ar || [])[0];
      if (!first || mainArtist(first.name) !== artist) return null;
      var album = (song.album || song.al || {}).name;
      var sameAlbum = Boolean(track.album) && fold(album) === fold(track.album);
      var difference = Math.abs(Number(song.duration || song.dt) / 1000 - expected);
      if (expected > 0 ? !(difference <= 2) : !sameAlbum) return null;
      return { id: String(song.id), score: (sameAlbum ? 0 : 10) + (difference || 0) };
    }).filter(Boolean).sort(function (a, b) { return a.score - b.score; });
  }

  // Netease mete los autores como si fueran versos, y avisos cuando no hay letra.
  function neteaseLrc(value) {
    var text = String(value || '').split(/\r?\n/).filter(function (line) {
      return !/^(\[[^\]]*\])*\s*(作词|作曲|编曲|制作人|混音|母带|录音|和声|监制|出品|发行)[^:：]*[:：]/.test(line);
    }).join('\n');
    return /纯音乐|暂无歌词/.test(text) ? '' : text;
  }

  function createLyricsService(options) {
    options = options || {};
    var fetcher = options.fetch || root.fetch.bind(root);
    var wait = options.wait || function (milliseconds) {
      return new Promise(function (resolve) { root.setTimeout(resolve, milliseconds); });
    };
    var memory = Object.create(null);
    var pending = Object.create(null);
    var storage = options.storage;
    if (storage === undefined) {
      try { storage = root.localStorage; } catch (error) { storage = null; }
    }

    function readPersistentCache() {
      if (!storage) return;
      try {
        storage.removeItem('sonaris-kv-lyrics-v1');
        storage.removeItem('sonaris-kv-lyrics-v2');
      } catch (error) { /* Opcional. */ }
      try {
        var saved = JSON.parse(storage.getItem(CACHE_KEY) || '{}');
        Object.keys(saved).forEach(function (key) {
          if (saved[key] && saved[key].expires > Date.now() &&
              (hasLyrics(saved[key].value) || saved[key].sources === SOURCES)) memory[key] = saved[key];
        });
      } catch (error) {
        memory = Object.create(null);
      }
    }

    function savePersistentCache() {
      var now = Date.now();
      var allKeys = Object.keys(memory);
      allKeys.forEach(function (key) {
        if (memory[key].expires <= now) delete memory[key];
      });
      allKeys = Object.keys(memory);
      allKeys.slice(0, Math.max(0, allKeys.length - CACHE_LIMIT)).forEach(function (key) {
        delete memory[key];
      });
      if (!storage) return;
      try {
        var keys = Object.keys(memory);
        var saved = {};
        keys.forEach(function (key) { saved[key] = memory[key]; });
        storage.setItem(CACHE_KEY, JSON.stringify(saved));
      } catch (error) {
        // Storage is optional; the in-memory cache remains available.
      }
    }

    function fetchJson(url, headers) {
      return fetcher(url, { headers: headers || {} }).then(function (response) {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      });
    }

    function getNavidromeLyrics(track, api) {
      var get = api && (api.getLyricsData || api.getLyrics);
      if (!track.id || typeof get !== 'function') return Promise.resolve(null);
      return get.call(api, track.id).then(function (data) {
        if (typeof data === 'string') {
          var parsed = parseLrc(data);
          data = parsed.length ? { syncedLyrics: data } : { plainLyrics: data };
        }
        var result = lyricsResult(data, 'Navidrome');
        if (!result.syncedLyrics && isCredits(result.plainLyrics)) result.plainLyrics = '';
        if (result.syncedLyrics && !timingsFit(result.syncedLyrics, track.duration)) {
          result.plainLyrics = result.plainLyrics || textWithoutTimestamps(result.syncedLyrics);
          result.syncedLyrics = '';
        }
        return hasLyrics(result) ? result : null;
      });
    }

    function getLrclibLyrics(track) {
      if (!track.title || !track.artist) return Promise.resolve(null);
      var query = new URLSearchParams({
        track_name: track.title,
        artist_name: trackSearchText(track)
      });
      if (track.album) query.set('album_name', track.album);
      var duration = Number(track.duration);
      if (duration > 0 && duration <= 3600) query.set('duration', String(Math.round(duration)));
      var clientHeader = { 'Lrclib-Client': 'Sonaris-KV/0.1.0 (https://github.com/korvilash/SONARIS-KV)' };
      var search = new URLSearchParams({ track_name: bareTitle(track.title), artist_name: trackMainArtist(track) });
      var failure = null;
      function ask(url) {
        return fetchJson(url, clientHeader).catch(function (error) {
          failure = error;
          return null;
        });
      }
      return Promise.all([
        ask(LRCLIB + '/get?' + query.toString()),
        ask(LRCLIB + '/search?' + search.toString())
      ]).then(function (answers) {
        var best = bestLyrics([].concat(answers[0] || [], answers[1] || []), track);
        // Sin letra y con una consulta fallida no se puede decir que no exista.
        if (!best && failure) throw failure;
        // Elegida sin poder compararlo todo: se volverá a consultar pronto.
        if (best && failure) best.partial = true;
        return best;
      });
    }

    // El navegador no puede preguntar a Netease directamente: la búsqueda pasa por
    // una ruta del servidor propio. Si ese servidor no la tiene, no hay Netease.
    function getNeteaseLyrics(track, api) {
      var origin = String((api && api.serverUrl) || '').match(/^https?:\/\/[^\/]+/i);
      if (!origin || !track.title || !track.artist) return Promise.resolve(null);
      var search = new URLSearchParams({ s: bareTitle(track.title) + ' ' + trackMainArtist(track), type: '1', limit: '10' });
      return fetcher(origin[0] + NETEASE_SEARCH + '?' + search.toString()).then(function (response) {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text().then(function (body) {
          try { return JSON.parse(body); } catch (error) { return null; }
        });
      }).then(function (data) {
        var matches = neteaseMatches(data && data.result && data.result.songs, track).slice(0, 3);
        // La primera coincidencia no siempre tiene letra.
        function next(index) {
          if (index >= matches.length) return null;
          var url = METING + '?' + new URLSearchParams({ server: 'netease', type: 'lrc', id: matches[index].id }).toString();
          return fetcher(url).then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.text();
          }).then(function (body) {
            var lrc = neteaseLrc(body);
            var timed = parseLrc(lrc).filter(function (line) { return line.text; });
            if (timed.length < 2 || !timingsFit(lrc, track.duration)) return next(index + 1);
            return lyricsResult({ syncedLyrics: lrc }, 'Netease Cloud Music');
          });
        }
        return next(0);
      });
    }

    // La letra del servidor viene dentro de los archivos y a veces es de otra canción,
    // así que manda LRCLIB. La del servidor se usa cuando LRCLIB no la tiene.
    function sameText(first, second) {
      return sameSet(wordSet(first.syncedLyrics || first.plainLyrics), wordSet(second.syncedLyrics || second.plainLyrics));
    }

    function pick(own, online) {
      if (online && online.unconfirmed && own && (own.syncedLyrics || own.plainLyrics) && !sameText(own, online)) {
        return own;
      }
      if (online && online.syncedLyrics) return online;
      if (online && online.plainLyrics) {
        // Si el texto es el mismo, la del servidor aporta los tiempos.
        return own && own.syncedLyrics && sameText(own, online) ? own : online;
      }
      if (own && (own.syncedLyrics || own.plainLyrics)) return own;
      return online || own;
    }

    // Habiendo letra de respaldo, no se espera indefinidamente a LRCLIB.
    function inTime(promise) {
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { reject(new Error('LRCLIB tarda demasiado')); },
          options.timeout || LRCLIB_TIMEOUT);
        promise.then(function (value) { clearTimeout(timer); resolve(value); },
          function (error) { clearTimeout(timer); reject(error); });
      });
    }

    function resolve(track, api) {
      var failedSources = [];
      function attempt(promise, source) {
        return promise.catch(function () {
          failedSources.push(source);
          return null;
        });
      }
      function finish(result, skipped) {
        if (result && !skipped && !failedSources.length) return result;
        var value = result || { syncedLyrics: '', plainLyrics: '', instrumental: false, source: '' };
        if (skipped) value.onlineSkipped = true;
        value.unavailableSources = failedSources;
        return value;
      }
      var server = attempt(getNavidromeLyrics(track, api), 'Navidrome');
      // Con «solo con Wi-Fi», fuera de ella no se sale a internet.
      return Promise.resolve(options.online ? options.online() : true).then(function (allowed) {
        if (!allowed) return server.then(function (own) { return finish(own, true); });
        var search = getLrclibLyrics(track);
        search.catch(function () { /* Se anota más abajo. */ });
        return server.then(function (own) {
          return attempt(own ? inTime(search) : search, 'LRCLIB').then(function (online) {
            if (online && online.partial) failedSources.push('LRCLIB');
            var result = pick(own, online);
            if (hasLyrics(result)) return finish(result);
            return attempt(getNeteaseLyrics(track, api), 'Netease Cloud Music').then(finish);
          });
        });
      });
    }

    readPersistentCache();

    return {
      get: function (track, api) {
        if (!track || !track.title || !track.artist) {
          return Promise.resolve({ syncedLyrics: '', plainLyrics: '', instrumental: false, source: '' });
        }
        var key = normalize(track.artist) + '\n' + normalize(track.title) + '\n' +
          Math.round(Number(track.duration) || 0);
        var cached = memory[key];
        if (cached && cached.expires > Date.now()) {
          return Promise.resolve(cached.value);
        }
        if (pending[key]) return pending[key];
        pending[key] = resolve(track, api).then(function (value) {
          // Sin haber mirado en internet no se guarda: al volver a la Wi-Fi se busca.
          if (value.onlineSkipped) {
            delete pending[key];
            return value;
          }
          var found = hasLyrics(value);
          var hasFailures = value.unavailableSources && value.unavailableSources.length;
          memory[key] = {
            value: value,
            sources: SOURCES,
            expires: Date.now() + (hasFailures ? FAILURE_CACHE_TTL :
              found ? CACHE_TTL : NEGATIVE_CACHE_TTL)
          };
          savePersistentCache();
          delete pending[key];
          return value;
        }, function (error) {
          delete pending[key];
          throw error;
        });
        return pending[key];
      },
      clear: function () {
        memory = Object.create(null);
        pending = Object.create(null);
        if (storage) {
          try { storage.removeItem(CACHE_KEY); } catch (error) { /* Optional storage. */ }
        }
      }
    };
  }

  function activeLine(lines, position) {
    var active = -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].time > position) break;
      active = i;
    }
    return active;
  }

  var service = {
    create: createLyricsService,
    parseLrc: parseLrc,
    isCredits: isCredits,
    bareTitle: bareTitle,
    activeLine: activeLine
  };
  root.SonarisKVLyrics = service;
  if (typeof module !== 'undefined' && module.exports) module.exports = service;
})(typeof globalThis !== 'undefined' ? globalThis : this);
