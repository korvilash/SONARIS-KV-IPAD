// Sonaris Codes v1. El enlace identifica un recurso, nunca autoriza su lectura.
(function (root) {
  'use strict';
  var methods = { s: 'getSong', a: 'getAlbum', p: 'getPlaylist', r: 'getArtist' };
  var labels = { s: 'Canción', a: 'Álbum', p: 'Playlist', r: 'Artista' };
  var missing = 'Este contenido ya no está disponible.';
  var login = 'Inicia sesión para abrir este contenido.';
  var network = 'No se pudo consultar la biblioteca. Comprueba la conexión e inténtalo de nuevo.';

  function valid(kind, item) {
    return !!(item && /^[sapr]$/.test(kind) && !item.missing && item.id != null &&
      /^[A-Za-z0-9_-]{1,128}$/.test(String(item.id)) &&
      (kind !== 'p' || (item.public === true && !root.SonarisKVSocial.isInternalPlaylist(item.name))));
  }

  function library(api) {
    if (!api) return Promise.reject(new Error(login));
    var url = new URL(api.serverUrl);
    var base = url.origin + url.pathname.replace(/\/+$/, '');
    if (root.sha256) return Promise.resolve(root.sha256(base).slice(0, 32));
    if (!root.crypto || !root.crypto.subtle) {
      return Promise.reject(new Error('Abre Sonaris mediante HTTPS para utilizar los códigos.'));
    }
    return root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(base)).then(function (bytes) {
      return Array.prototype.map.call(new Uint8Array(bytes, 0, 16), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  function link(api, kind, item) {
    if (!valid(kind, item)) return Promise.reject(new Error(missing));
    return library(api).then(function (key) {
      return 'sonaris://v1/' + key + '/' + kind + '/' + item.id;
    });
  }

  function load(api, kind, id) {
    var unavailable = kind === 'p' ? 'Esta playlist es privada o ya no está disponible.' : missing;
    var timer;
    return new Promise(function (resolve, reject) {
      timer = setTimeout(function () { reject(new Error(network)); }, 20000);
      api[methods[kind]](id).then(resolve, function (e) {
        var code = Number(e && e.subsonicCode);
        var status = Number(e && e.status);
        if (code === 50 || code === 70 || status === 403 || status === 404) reject(new Error(unavailable));
        else if ((code >= 40 && code < 50) || status === 401) reject(new Error(login));
        else reject(new Error(network));
      });
    }).finally(function () { clearTimeout(timer); }).then(function (item) {
      if (!valid(kind, item) || String(item.id) !== id) throw new Error(unavailable);
      return item;
    });
  }

  function read(api, value) {
    return library(api).then(function (key) {
      var m = /^sonaris:\/\/v(\d{1,4})\/([a-f0-9]{32})\/([sapr])\/([A-Za-z0-9_-]{1,128})$/.exec(value.trim());
      if (!m) throw new Error('Este código no es de Sonaris o está incompleto.');
      if (m[1] !== '1') throw new Error('Actualiza Sonaris para abrir este código.');
      if (m[2] !== key) throw new Error('Este código pertenece a otra biblioteca de Sonaris.');
      return load(api, m[3], m[4]).then(function (item) { return { kind: m[3], item: item }; });
    });
  }

  var codes = { link: link, read: read, load: load, valid: valid, labels: labels };
  root.SonarisCode = codes;
  if (typeof module !== 'undefined') module.exports = codes;
})(typeof window !== 'undefined' ? window : globalThis);
