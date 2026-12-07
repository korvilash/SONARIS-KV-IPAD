(function (root) {
  'use strict';

  // Recuerda por dónde ibas en cada pantalla (lista, álbum, artista o sección),
  // también después de cerrar la app. Se guarda por servidor y usuario.
  var PREFIX = 'sonaris-kv.ipad.scroll.v1.';
  var MAX_ENTRIES = 100;

  var storageKey = null;
  var positions = {};
  var current = null;

  function open(server, username) {
    current = null;
    storageKey = PREFIX + encodeURIComponent(String(server).replace(/\/+$/, '')) + '.' + encodeURIComponent(username);
    positions = {};
    try {
      positions = JSON.parse(root.localStorage.getItem(storageKey)) || {};
    } catch (error) { /* Sin memoria se empieza arriba. */ }
  }

  function save() {
    if (!storageKey || current === null) return;
    // Se reinserta para que al recortar caigan las pantallas más antiguas.
    delete positions[current];
    var top = Math.round(root.scrollY || 0);
    if (top > 0) positions[current] = top;
    var keys = Object.keys(positions);
    keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).forEach(function (key) { delete positions[key]; });
    try {
      root.localStorage.setItem(storageKey, JSON.stringify(positions));
    } catch (error) { /* Opcional. */ }
  }

  // Antes de cambiar de pantalla, con el contenido anterior todavía a la vista.
  function leave() {
    save();
    current = null;
  }

  // Cuando el contenido nuevo ya está pintado.
  function enter(screen) {
    current = screen;
    root.scrollTo(0, positions[screen] || 0);
  }

  // iOS puede cerrar la app en segundo plano sin más avisos.
  if (root.addEventListener) root.addEventListener('pagehide', save);
  if (root.document) {
    root.document.addEventListener('visibilitychange', function () {
      if (root.document.hidden) save();
    });
  }

  var api = { open: open, leave: leave, enter: enter, save: save };
  root.SonarisScrollMemory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
