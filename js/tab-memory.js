(function (root) {
  'use strict';

  // Cada pestaña conserva lo que tenía abierto (lista, álbum, artista…) y su
  // camino de «Atrás». Listas, Álbumes y Artistas son la misma pestaña: Biblioteca.
  var LIBRARY = ['playlists', 'albums', 'artists'];

  function group(section) {
    return LIBRARY.indexOf(section) >= 0 ? 'library' : section;
  }

  function create() {
    var saved = {};
    return {
      keep: function (section, route, history) {
        saved[group(section)] = { section: section, route: route, history: history.slice() };
      },
      // null si esa pestaña no se ha visitado.
      get: function (section) {
        var entry = saved[group(section)];
        return entry ? { section: entry.section, route: entry.route, history: entry.history.slice() } : null;
      },
      clear: function () { saved = {}; }
    };
  }

  var api = { create: create, group: group };
  root.SonarisTabMemory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
