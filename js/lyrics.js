(function (root) {
  'use strict';

  var CACHE_KEY = 'sonaris-kv-lyrics-v1';
  var CACHE_LIMIT = 100;
  var CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  var NEGATIVE_CACHE_TTL = 24 * 60 * 60 * 1000;
  var FAILURE_CACHE_TTL = 2 * 60 * 1000;
  var LRCLIB = 'https://lrclib.net/api';
  var NETEASE_SEARCH = 'https://r.jina.ai/https://music.163.com/api/search/get';
  var METING = 'https://api.injahow.cn/meting/';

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

  function recordArtistNames(record, artistField, artistArrayField) {
    var listed = namesFromArtistList(record[artistArrayField] || record.artists || record.ar);
    return listed.length ? listed : splitArtistNames(record[artistField]);
  }

  function sameNames(left, right) {
    return left.length > 0 && left.length === right.length &&
      left.every(function (name, index) { return name === right[index]; });
  }

  function recordAlbum(record, field) {
    if (field === 'album.name') {
      return record.album && record.album.name || record.al && record.al.name;
    }
    return record[field];
  }

  function parseLrc(value) {
    var lines = [];
    var offset = 0;
    String(value || '').split(/\r?\n/).forEach(function (line) {
      var offsetMatch = line.match(/^\[offset:\s*(-?\d+)\s*\]$/i);
      if (offsetMatch) {
        offset = Number(offsetMatch[1]) / 1000;
        return;
      }
      var timestamps = [];
      var match;
      var timestampPattern = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
      while ((match = timestampPattern.exec(line))) {
        var fraction = match[3] || '';
        var fractionValue = fraction ? Number(fraction) / Math.pow(10, fraction.length) : 0;
        timestamps.push(Math.max(0,
          Number(match[1]) * 60 + Number(match[2]) + fractionValue + offset));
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

  function matches(record, track, titleField, artistField, durationField, artistArrayField, albumField) {
    if (!record) return false;
    var title = record[titleField] || record.name;
    var artistNames = recordArtistNames(record, artistField, artistArrayField);
    if (normalize(title) !== normalize(track.title) ||
        !sameNames(trackArtistNames(track), artistNames)) return false;

    var matchedAlbum = false;
    var expectedAlbum = normalize(track.album);
    var candidateAlbum = normalize(recordAlbum(record, albumField));
    if (expectedAlbum && candidateAlbum) {
      if (expectedAlbum !== candidateAlbum) return false;
      matchedAlbum = true;
    }
    var duration = Number(record[durationField] || record.duration_ms || record.dt);
    var expected = Number(track.duration);
    if (duration > 10000) duration /= 1000;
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

  function verifiedLyrics(record, track, profile, source) {
    if (!matches(record, track, profile.title, profile.artist, profile.duration,
        profile.artistArray, profile.album)) return null;
    var result = lyricsResult(record, source);
    if (!hasLyrics(result) || !timingsFit(result.syncedLyrics, track.duration)) return null;
    return result;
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
        var saved = JSON.parse(storage.getItem(CACHE_KEY) || '{}');
        Object.keys(saved).forEach(function (key) {
          if (saved[key] && saved[key].expires > Date.now()) memory[key] = saved[key];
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
      var profile = {
        title: 'trackName',
        artist: 'artistName',
        duration: 'duration',
        album: 'albumName'
      };
      return fetchJson(LRCLIB + '/get?' + query.toString(), clientHeader).then(function (record) {
        var result = verifiedLyrics(record, track, profile, 'LRCLIB');
        if (result) return result;
        return wait(250).then(function () {
          var search = new URLSearchParams({ q: track.title + ' ' + trackSearchText(track) });
          return fetchJson(LRCLIB + '/search?' + search.toString(), clientHeader);
        }).then(function (records) {
          if (!Array.isArray(records)) return null;
          for (var i = 0; i < records.length; i++) {
            var result = verifiedLyrics(records[i], track, profile, 'LRCLIB');
            if (result) return result;
          }
          return null;
        });
      });
    }

    function getNeteaseLyrics(track) {
      if (!track.title || !track.artist) return Promise.resolve(null);
      var profile = {
        title: 'name',
        artist: 'artist',
        artistArray: 'artists',
        duration: 'duration',
        album: 'album.name'
      };
      var search = new URLSearchParams({
        s: [track.title, trackSearchText(track), track.album || ''].join(' '),
        type: '1',
        limit: '10'
      });
      return fetcher(NETEASE_SEARCH + '?' + search.toString()).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      }).then(function (body) {
        var jsonStart = body.indexOf('{"result"');
        if (jsonStart < 0) throw new Error('Respuesta inválida de la búsqueda Netease');
        try {
          return JSON.parse(body.slice(jsonStart).trim());
        } catch (error) {
          throw new Error('Respuesta inválida de la búsqueda Netease');
        }
      }).then(function (response) {
        var songs = response && response.result && response.result.songs;
        if (!Array.isArray(songs)) return null;
        var match = null;
        for (var i = 0; i < songs.length; i++) {
          if (matches(songs[i], track, profile.title, profile.artist, profile.duration,
              profile.artistArray, profile.album)) {
            match = songs[i];
            break;
          }
        }
        if (!match || !match.id) return null;
        var url = METING + '?' + new URLSearchParams({
          server: 'netease',
          type: 'lrc',
          id: String(match.id)
        }).toString();
        return fetcher(url).then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.text();
        }).then(function (lrc) {
          if (!lrc || /暂无歌词|no lyrics/i.test(lrc)) return null;
          var result = lyricsResult({ syncedLyrics: lrc }, 'Netease Cloud Music');
          return hasLyrics(result) && timingsFit(result.syncedLyrics, track.duration) ? result : null;
        });
      });
    }

    function resolve(track, api) {
      var plainFallback = null;
      var failedSources = [];
      function attempt(promise, source) {
        return promise.catch(function () {
          failedSources.push(source);
          return null;
        });
      }
      function choose(value) {
        if (!value) return null;
        if (value.syncedLyrics || (value.instrumental && !plainFallback)) return value;
        if (!plainFallback && value.plainLyrics) plainFallback = value;
        return null;
      }
      return attempt(getNavidromeLyrics(track, api), 'Navidrome').then(function (navidrome) {
        var result = choose(navidrome);
        if (result) return result;
        return attempt(getLrclibLyrics(track), 'LRCLIB');
      }).then(function (lrclib) {
        var result = choose(lrclib);
        if (result) return result;
        return attempt(getNeteaseLyrics(track), 'Netease Cloud Music');
      }).then(function (netease) {
        var result = choose(netease) || plainFallback;
        if (result) return result;
        return {
          syncedLyrics: '',
          plainLyrics: '',
          instrumental: false,
          source: '',
          unavailableSources: failedSources
        };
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
          var found = hasLyrics(value);
          var hasFailures = value.unavailableSources && value.unavailableSources.length;
          memory[key] = {
            value: value,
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
    activeLine: activeLine
  };
  root.SonarisKVLyrics = service;
  if (typeof module !== 'undefined' && module.exports) module.exports = service;
})(typeof globalThis !== 'undefined' ? globalThis : this);
