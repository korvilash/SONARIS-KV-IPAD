(function (root) {
  'use strict';

  // iOS cierra las apps web en segundo plano cuando necesita memoria: la cola y la
  // posición se guardan por servidor y usuario para recuperarlas al volver.
  var PREFIX = 'sonaris-kv.ipad.playback.v1.';
  var MAX_TRACKS = 500;
  var FIELDS = ['id', 'title', 'artist', 'artists', 'album', 'artistId', 'albumId', 'coverArt',
    'duration', 'suffix', 'bitRate', 'bitDepth', 'samplingRate', 'version', 'starred', 'genre', 'year'];

  function key(server, username) {
    return PREFIX + encodeURIComponent(String(server).replace(/\/+$/, '')) + '.' + encodeURIComponent(username);
  }

  function compact(track) {
    var copy = {};
    FIELDS.forEach(function (name) {
      if (track[name] !== undefined && track[name] !== null) copy[name] = track[name];
    });
    return copy;
  }

  // Recorta alrededor de la canción actual si la cola es enorme.
  function trim(snapshot) {
    var start = Math.max(0, Math.min(snapshot.index - 20, snapshot.queue.length - MAX_TRACKS));
    var queue = snapshot.queue.slice(start, start + MAX_TRACKS).map(compact);
    var copy = {};
    Object.keys(snapshot).forEach(function (name) { copy[name] = snapshot[name]; });
    copy.queue = queue;
    copy.index = snapshot.index - start;
    return copy;
  }

  function save(server, username, snapshot) {
    try {
      if (!snapshot || !snapshot.queue.length || snapshot.index < 0) {
        root.localStorage.removeItem(key(server, username));
      } else {
        root.localStorage.setItem(key(server, username), JSON.stringify(trim(snapshot)));
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  function read(server, username) {
    try {
      var saved = JSON.parse(root.localStorage.getItem(key(server, username)));
      if (!saved || !Array.isArray(saved.queue) || !saved.queue[saved.index] || !saved.queue[saved.index].id) return null;
      return saved;
    } catch (error) {
      return null;
    }
  }

  function clear(server, username) {
    try { root.localStorage.removeItem(key(server, username)); } catch (error) { /* Opcional. */ }
  }

  var api = { save: save, read: read, clear: clear };
  root.SonarisPlaybackStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
