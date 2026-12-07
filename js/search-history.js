(function (root) {
  'use strict';

  // Lo que se toca en los resultados de Buscar (artista, álbum o canción) queda
  // guardado en el iPad, por servidor y usuario. No se guarda el texto escrito.
  var PREFIX = 'sonaris-kv.ipad.searches.v1.';
  var MAX_ENTRIES = 20;
  var FIELDS = {
    artist: ['id', 'name', 'coverArt', 'artistImageUrl', 'albumCount'],
    album: ['id', 'name', 'artist', 'artistId', 'coverArt'],
    song: ['id', 'title', 'artist', 'artists', 'album', 'artistId', 'albumId', 'coverArt',
      'duration', 'suffix', 'bitRate', 'bitDepth', 'samplingRate', 'version', 'starred', 'genre', 'year']
  };

  function key(server, username) {
    return PREFIX + encodeURIComponent(String(server).replace(/\/+$/, '')) + '.' + encodeURIComponent(username);
  }

  function valid(entry) {
    return Boolean(entry && FIELDS.hasOwnProperty(entry.type) && entry.item && entry.item.id);
  }

  function read(server, username) {
    try {
      var saved = JSON.parse(root.localStorage.getItem(key(server, username)));
      return Array.isArray(saved) ? saved.filter(valid) : [];
    } catch (error) {
      return [];
    }
  }

  function write(server, username, entries) {
    try {
      if (entries.length) root.localStorage.setItem(key(server, username), JSON.stringify(entries));
      else root.localStorage.removeItem(key(server, username));
    } catch (error) { /* El historial es opcional. */ }
    return entries;
  }

  function others(server, username, type, id) {
    return read(server, username).filter(function (entry) {
      return entry.type !== type || String(entry.item.id) !== String(id);
    });
  }

  // La más reciente va primero y no se repite.
  function add(server, username, type, item) {
    if (!valid({ type: type, item: item })) return read(server, username);
    var copy = {};
    FIELDS[type].forEach(function (name) {
      if (item[name] !== undefined && item[name] !== null) copy[name] = item[name];
    });
    var entries = [{ type: type, item: copy }].concat(others(server, username, type, item.id));
    return write(server, username, entries.slice(0, MAX_ENTRIES));
  }

  function remove(server, username, type, id) {
    return write(server, username, others(server, username, type, id));
  }

  function clear(server, username) {
    return write(server, username, []);
  }

  var api = { read: read, add: add, remove: remove, clear: clear };
  root.SonarisSearchHistory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
