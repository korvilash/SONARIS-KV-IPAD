(function (root) {
  'use strict';

  // Descarga por adelantado las próximas canciones de la cola para que un bache de
  // la conexión no pare la música. Quedan solo en memoria mientras la app está
  // abierta: no pasan por el service worker ni se guardan en el iPad.
  var MAX_BYTES = 200 * 1024 * 1024;
  var RETRY_MS = [5000, 15000, 30000, 60000];

  var wanted = [];
  var ready = Object.create(null);
  var failures = Object.create(null);
  var held = '';
  var active = null;
  var timer = null;
  var pausedUntil = 0;

  function find(key) {
    for (var index = 0; index < wanted.length; index += 1) {
      if (wanted[index].key === key) return wanted[index];
    }
    return null;
  }

  function release(key) {
    root.URL.revokeObjectURL(ready[key].url);
    delete ready[key];
  }

  function abort() {
    if (!active) return;
    var controller = active.controller;
    active = null;
    if (controller) controller.abort();
  }

  function later(delay) {
    if (timer !== null) root.clearTimeout(timer);
    timer = root.setTimeout(function () {
      timer = null;
      pump();
    }, delay);
  }

  function used() {
    return Object.keys(ready).reduce(function (total, key) { return total + ready[key].size; }, 0);
  }

  function download(item) {
    var task = { key: item.key, controller: root.AbortController ? new root.AbortController() : null };
    active = task;
    root.fetch(item.url(), task.controller ? { signal: task.controller.signal } : undefined).then(function (response) {
      var type = (response.headers && response.headers.get('content-type')) || '';
      // Navidrome responde a un error con 200 y un texto: eso no es una canción.
      task.bytes = Number(response.headers && response.headers.get('content-length')) || 0;
      if (!response.ok || response.status !== 200 || /json|xml|text/i.test(type)) throw new Error('Respuesta sin audio');
      return response.blob();
    }).then(function (blob) {
      if (active !== task) return;
      if (!blob.size || (task.bytes && blob.size !== task.bytes)) throw new Error('Canción incompleta');
      active = null;
      delete failures[item.key];
      ready[item.key] = { url: root.URL.createObjectURL(blob), size: blob.size };
      pump();
    }).catch(function () {
      if (active !== task) return;
      active = null;
      var count = failures[item.key] || 0;
      failures[item.key] = count + 1;
      later(RETRY_MS[Math.min(count, RETRY_MS.length - 1)]);
    });
  }

  // De una en una y por orden: la siguiente es la que más importa.
  function pump() {
    if (active || timer !== null || !root.fetch) return;
    var wait = pausedUntil - Date.now();
    if (wait > 0) {
      later(wait);
      return;
    }
    var total = used();
    for (var index = 0; index < wanted.length; index += 1) {
      var item = wanted[index];
      if (!ready[item.key] && total + (item.bytes || 0) <= MAX_BYTES) {
        download(item);
        return;
      }
    }
  }

  var service = {
    // items: [{ key, url(), bytes }] en el orden en que van a sonar.
    sync: function (items) {
      wanted = items || [];
      Object.keys(ready).forEach(function (key) {
        if (key !== held && !find(key)) release(key);
      });
      if (active && !find(active.key)) abort();
      pump();
    },
    // Dirección local de una canción ya descargada (o null). Mientras suena no se borra.
    take: function (key) {
      held = ready[key] ? key : '';
      return held ? ready[key].url : null;
    },
    // Copia completa de la que suena, descargada por el reproductor.
    adopt: function (key, blob) {
      if (active && active.key === key) abort();
      if (!ready[key]) ready[key] = { url: root.URL.createObjectURL(blob), size: blob.size };
    },
    // La copia local no sirvió.
    drop: function (key) {
      if (held === key) held = '';
      if (ready[key]) release(key);
    },
    // La canción que suena se está atascando: toda la conexión para ella.
    hold: function (milliseconds) {
      pausedUntil = Date.now() + milliseconds;
      abort();
      if (wanted.length) later(milliseconds);
    },
    clear: function () {
      wanted = [];
      held = '';
      failures = Object.create(null);
      pausedUntil = 0;
      if (timer !== null) root.clearTimeout(timer);
      timer = null;
      abort();
      Object.keys(ready).forEach(release);
    },
    count: function () { return Object.keys(ready).length; },
    // Solo lectura para el panel de diagnóstico.
    getStats: function () { return { songs: Object.keys(ready).length, bytes: used() }; }
  };

  if (root.addEventListener) {
    root.addEventListener('online', function () {
      if (timer !== null) root.clearTimeout(timer);
      timer = null;
      pump();
    });
  }

  root.SonarisPreload = service;
  if (typeof module !== 'undefined' && module.exports) module.exports = service;
})(typeof globalThis !== 'undefined' ? globalThis : this);
