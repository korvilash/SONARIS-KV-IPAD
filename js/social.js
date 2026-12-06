(function (root) {
  'use strict';

  var PROFILE_PREFIX = '__sonaris_social_v1_profile__';
  var PROTOCOL = 'sonaris-social';
  var VERSION = 1;
  var PRESENCE_INTERVAL_MS = 10000;
  var MAX_RELATIONS = 100;

  function profilePlaylistName(username) {
    return PROFILE_PREFIX + encodeURIComponent(username) + '__';
  }

  function isInternalPlaylist(name) {
    return typeof name === 'string' &&
      (name.indexOf(PROFILE_PREFIX) === 0 || name.indexOf('__sonaris_ritmo_v1_') === 0);
  }

  function parseProfile(value) {
    var profile = value;
    if (typeof value === 'string') {
      try { profile = JSON.parse(value); } catch (error) { return null; }
    }
    if (!profile || typeof profile !== 'object' ||
        profile.protocol !== PROTOCOL || profile.version !== VERSION ||
        typeof profile.username !== 'string' || !profile.username ||
        typeof profile.nickname !== 'string' || !profile.nickname ||
        profile.nickname.trim().length < 2 || profile.nickname.length > 24 ||
        /[\u0000-\u001f\u007f]/.test(profile.nickname) ||
        !Array.isArray(profile.friends) || !Array.isArray(profile.requests) ||
        !Array.isArray(profile.removed) ||
        (profile.rejected !== undefined && !Array.isArray(profile.rejected)) ||
        (profile.acked !== undefined && !Array.isArray(profile.acked)) ||
        profile.friends.concat(profile.requests, profile.removed).some(function (item) {
          return typeof item !== 'string' || !item || item.length > 255;
        }) ||
        typeof profile.shareListening !== 'boolean' || typeof profile.lastSeen !== 'number') {
      return null;
    }
    if (profile.listening !== null && (typeof profile.listening !== 'object' ||
        typeof profile.listening.title !== 'string' ||
        typeof profile.listening.artist !== 'string' ||
        typeof profile.listening.album !== 'string' ||
        typeof profile.listening.playing !== 'boolean')) return null;
    if (profile.listening !== null) {
      if (profile.listening.id !== undefined && typeof profile.listening.id !== 'string') return null;
      if (profile.listening.coverArt !== undefined && typeof profile.listening.coverArt !== 'string') return null;
      if (profile.listening.positionSeconds !== undefined && typeof profile.listening.positionSeconds !== 'number') return null;
      if (profile.listening.durationSeconds !== undefined && typeof profile.listening.durationSeconds !== 'number') return null;
    }
    return profile;
  }

  function create(options) {
    options = options || {};
    var api = options.api;
    var listen = options.listen;
    var username = options.username || (api && api.username) || '';
    var player = options.player;
    var onChange = options.onChange || function () {};
    var setTimer = options.setInterval || function (callback, delay) {
      return root.setInterval(callback, delay);
    };
    var clearTimer = options.clearInterval || function (id) {
      root.clearInterval(id);
    };
    var data = null;
    var suggestedNickname = '';
    var timer = null;
    var errorMessage = '';
    var disposed = false;
    var queue = Promise.resolve();
    var migrated = false;

    function snapshot() {
      var profile = data && data.profile;
      return {
        ready: Boolean(data),
        hasProfile: Boolean(profile),
        unavailable: !data,
        username: username,
        suggestedNickname: suggestedNickname,
        profile: profile ? { nickname: profile.nickname, online: true } : null,
        users: data ? data.users : [],
        error: errorMessage
      };
    }

    function notify() {
      onChange(snapshot());
    }

    // Las peticiones van en orden: una respuesta antigua no pisa a una nueva.
    function call(change) {
      var operation = queue.then(function () {
        if (disposed) throw new Error('La conexión social se ha cerrado.');
        return listen.social(change);
      }).then(function (result) {
        data = result;
        errorMessage = '';
        notify();
        return snapshot();
      });
      queue = operation.then(function () {}, function () {});
      return operation;
    }

    function report(error) {
      errorMessage = error && error.message ? error.message : String(error);
      notify();
    }

    // El perfil que antes vivía en una playlist pública pasa a Listen y la playlist se borra.
    function migrate() {
      if (migrated || !api) return Promise.resolve();
      var name = profilePlaylistName(username);
      return api.getPlaylists().then(function (playlists) {
        var own = (playlists || []).filter(function (playlist) {
          return playlist && playlist.name === name && playlist.owner === username;
        });
        if (!own.length) {
          migrated = true;
          return null;
        }
        var read = own[0].comment ? Promise.resolve(own[0]) : api.getPlaylist(own[0].id);
        return read.then(function (playlist) {
          var old = parseProfile(playlist.comment);
          var created = Promise.resolve();
          if (old && !data.profile) {
            suggestedNickname = old.nickname;
            created = call({ action: 'create', nickname: old.nickname }).catch(function (error) {
              // Nick ocupado: se elige otro y las amistades se traen después.
              if (error.status !== 409 && error.status !== 422) throw error;
              notify();
            });
          }
          return created.then(function () {
            if (!data.profile) return null;
            var targets = old ? old.friends.concat(old.requests).filter(function (item, index, all) {
              return old.removed.indexOf(item) === -1 && all.indexOf(item) === index;
            }) : [];
            var imported = targets.length ?
              call({ action: 'import', targets: targets.slice(0, MAX_RELATIONS) }) : Promise.resolve();
            return imported.then(function () {
              return own.reduce(function (previous, item) {
                return previous.then(function () { return api.deletePlaylist(item.id); });
              }, Promise.resolve());
            }).then(function () { migrated = true; });
          });
        });
      }).catch(report);
    }

    function refresh() {
      if (!listen || !listen.isConfigured()) {
        data = null;
        errorMessage = '';
        notify();
        startPresence();
        return Promise.resolve(snapshot());
      }
      return call().then(migrate).then(function () {
        startPresence();
        return snapshot();
      });
    }

    function initialize() {
      return refresh().catch(function (error) {
        report(error);
        startPresence();
        return snapshot();
      });
    }

    function publishPresence() {
      if (!data || !data.profile) return Promise.resolve();
      var track = player && player.getCurrentTrack ? player.getCurrentTrack() : null;
      var playback = player && player.getPlaybackState ? player.getPlaybackState() : {};
      return call({
        action: 'presence',
        listening: track ? {
          id: String(track.id || '').slice(0, 200),
          title: String(track.title || 'Canción sin título').slice(0, 200),
          artist: String(track.artist || '').slice(0, 200),
          album: String(track.album || '').slice(0, 200),
          playing: Boolean(playback && playback.isPlaying),
          coverArt: String(track.coverArt || track.albumId || '').slice(0, 200),
          positionSeconds: Math.max(0, Number(playback && playback.positionSeconds) || 0),
          durationSeconds: Math.max(0, Number(playback && playback.durationSeconds) || Number(track.duration) || 0)
        } : null
      });
    }

    function startPresence() {
      if (timer !== null || disposed) return;
      timer = setTimer(function () {
        // La presencia ya devuelve la lista actualizada.
        var step = data && data.profile && migrated ? publishPresence() : refresh();
        step.catch(report);
      }, PRESENCE_INTERVAL_MS);
      publishPresence().catch(report);
    }

    function act(action, target) {
      return call({ action: action, target: target });
    }

    function createProfile(nickname) {
      return call({ action: 'create', nickname: String(nickname || '') }).then(function () {
        return migrate();
      }).then(function () {
        publishPresence().catch(report);
        return snapshot();
      });
    }

    function close() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      var last = data && data.profile ? call({ action: 'offline' }) : Promise.resolve();
      return last.then(function () { disposed = true; }, function (error) {
        disposed = true;
        throw error;
      });
    }

    return {
      initialize: initialize,
      refresh: refresh,
      createProfile: createProfile,
      requestFriend: function (target) { return act('request', target); },
      cancelRequest: function (target) { return act('cancel', target); },
      acceptRequest: function (target) { return act('accept', target); },
      rejectRequest: function (target) { return act('reject', target); },
      removeFriend: function (target) { return act('remove', target); },
      updateNickname: function (nickname) {
        return call({ action: 'nickname', nickname: String(nickname || '') });
      },
      publishPresence: publishPresence,
      close: close,
      getSnapshot: snapshot,
      setListener: function (listener) {
        onChange = listener || function () {};
        notify();
      }
    };
  }

  root.SonarisKVSocial = {
    create: create,
    parseProfile: parseProfile,
    profilePlaylistName: profilePlaylistName,
    isInternalPlaylist: isInternalPlaylist
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisKVSocial;
})(typeof globalThis !== 'undefined' ? globalThis : this);
