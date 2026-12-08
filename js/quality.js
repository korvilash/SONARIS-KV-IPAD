(function (root) {
  'use strict';

  // Calidad de reproducción. Safari en iOS no permite saber si la conexión es
  // Wi-Fi o móvil (no existe navigator.connection), así que aquí no se adivina:
  // se elige a mano, o se reconoce la red por su IP pública («redes de confianza»).

  var STORAGE_KEY = 'sonaris-kv.ipad.quality.v1';
  var PROBE_TIMEOUT_MS = 4000;
  var PROBE_MAX_AGE_MS = 20000;
  var STALL_WINDOW_MS = 60000;
  var STALLS_TO_DOWNGRADE = 3;
  var BITRATES = [128, 192, 256];
  var DEFAULTS = { mode: 'max', bitrate: 256, protect: true, opusAac: true, preload: true, lyricsWifi: false, trusted: [], probeUrl: '' };
  var NATIVE = ['mp3', 'm4a', 'm4b', 'mp4', 'aac', 'flac', 'wav', 'aif', 'aiff', 'alac', 'caf'];
  var LOSSLESS_UNSUPPORTED = ['ape', 'wv', 'dsf', 'dff', 'tta', 'tak', 'shn', 'mka'];

  var LOSSY = ['mp3', 'aac', 'ogg', 'oga', 'opus', 'webm'];

  var settings = load();
  var listeners = [];
  var targets = [];
  var network = { state: 'unknown', key: '', checkedAt: 0 };
  var probing = null;
  var stalls = [];
  var degraded = false;
  var warmed = Object.create(null);

  function load() {
    var saved = null;
    try { saved = JSON.parse(root.localStorage.getItem(STORAGE_KEY)); } catch (error) { saved = null; }
    saved = saved || {};
    return {
      mode: ['max', 'aac', 'auto'].indexOf(saved.mode) >= 0 ? saved.mode : DEFAULTS.mode,
      bitrate: BITRATES.indexOf(saved.bitrate) >= 0 ? saved.bitrate : DEFAULTS.bitrate,
      protect: saved.protect === undefined ? DEFAULTS.protect : Boolean(saved.protect),
      opusAac: saved.opusAac === undefined ? DEFAULTS.opusAac : Boolean(saved.opusAac),
      preload: saved.preload === undefined ? DEFAULTS.preload : Boolean(saved.preload),
      lyricsWifi: Boolean(saved.lyricsWifi),
      trusted: Array.isArray(saved.trusted) ? saved.trusted.filter(function (key) {
        return typeof key === 'string' && key;
      }).slice(-12) : [],
      probeUrl: typeof saved.probeUrl === 'string' ? saved.probeUrl : ''
    };
  }

  function save() {
    try { root.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (error) { /* Opcional. */ }
  }

  function emit() {
    var state = getState();
    listeners.slice().forEach(function (listener) { listener(state); });
  }

  // IPv4 completa; en IPv6 solo el prefijo /64, porque el iPad rota el resto.
  function networkKey(ip) {
    ip = String(ip || '').trim().toLowerCase();
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return ip;
    if (!/^[0-9a-f:]+$/.test(ip) || ip.indexOf(':') < 0) return '';
    var halves = ip.split('::');
    var head = halves[0] ? halves[0].split(':') : [];
    var tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
    var groups = head;
    if (halves.length > 1) {
      while (groups.length + tail.length < 8) groups.push('0');
      groups = groups.concat(tail);
    }
    if (groups.length !== 8) return '';
    return groups.slice(0, 4).map(function (group) { return parseInt(group || '0', 16).toString(16); }).join(':') + '::/64';
  }

  function parseProbe(text) {
    var trace = String(text || '').match(/^ip=(.+)$/m);
    return networkKey(trace ? trace[1] : String(text || '').trim());
  }

  // targets: direcciones propias (Navidrome, Listen) que pasen por Cloudflare.
  function setProbeTargets(bases) {
    targets = (bases || []).filter(Boolean).map(function (base) {
      return String(base).replace(/\/+$/, '') + '/cdn-cgi/trace';
    });
    network = { state: 'unknown', key: '', checkedAt: 0 };
  }

  function probeUrls() {
    if (settings.probeUrl) return [settings.probeUrl];
    // La raíz del dominio es donde Cloudflare publica la traza.
    var urls = [];
    targets.forEach(function (url) {
      try {
        var rootUrl = new root.URL('/cdn-cgi/trace', url).toString();
        if (urls.indexOf(rootUrl) < 0) urls.push(rootUrl);
      } catch (error) { /* Dirección no válida. */ }
    });
    return urls;
  }

  function fetchKey(url) {
    var controller = root.AbortController ? new root.AbortController() : null;
    var timer = root.setTimeout(function () { if (controller) controller.abort(); }, PROBE_TIMEOUT_MS);
    return root.fetch(url, { cache: 'no-store', signal: controller ? controller.signal : undefined })
      .then(function (response) { return response.ok ? response.text() : ''; })
      .then(parseProbe)
      .catch(function () { return ''; })
      .then(function (key) {
        root.clearTimeout(timer);
        return key;
      });
  }

  // Comprueba en qué red está. Solo hace peticiones en modo automático (o a petición).
  function refresh(force) {
    if (!force && (settings.mode !== 'auto' || Date.now() - network.checkedAt < PROBE_MAX_AGE_MS)) {
      return Promise.resolve(getState());
    }
    if (probing) return probing;
    var urls = probeUrls();
    function attempt(index) {
      if (index >= urls.length) return Promise.resolve('');
      return fetchKey(urls[index]).then(function (key) { return key || attempt(index + 1); });
    }
    probing = attempt(0).then(function (key) {
      probing = null;
      var changed = key !== network.key;
      network = {
        key: key,
        state: !key ? 'unknown' : settings.trusted.indexOf(key) >= 0 ? 'trusted' : 'other',
        checkedAt: Date.now()
      };
      // Al cambiar de red, la rebaja por cortes deja de tener sentido.
      if (changed) { degraded = false; stalls = []; }
      emit();
      return getState();
    });
    return probing;
  }

  // 'max' (original) o 'aac'. Sin saber la red, el modo automático ahorra datos.
  function effective() {
    var base = settings.mode === 'auto' ? (network.state === 'trusted' ? 'max' : 'aac') : settings.mode;
    return degraded && settings.protect ? 'aac' : base;
  }

  function raw(label) { return { params: { format: 'raw' }, transcoded: false, label: label }; }

  function transcode(format, bitrate, estimate) {
    var params = { format: format };
    if (bitrate) params.maxBitRate = bitrate;
    if (estimate) params.estimateContentLength = 'true';
    return { params: params, transcoded: true,
      label: format.toUpperCase() + (bitrate ? ' ' + bitrate : '') };
  }

  function describeOriginal(track) {
    var suffix = String(track.suffix || '').toUpperCase() || 'Original';
    return suffix + (track.bitDepth && track.samplingRate ?
      ' ' + track.bitDepth + '/' + Math.round(track.samplingRate / 100) / 10 :
      track.bitRate ? ' ' + track.bitRate : '');
  }

  function playable(suffix, canPlayType) {
    if (!suffix || NATIVE.indexOf(suffix) >= 0) return true;
    var types = { ogg: 'audio/ogg; codecs="vorbis"', oga: 'audio/ogg; codecs="vorbis"',
      opus: 'audio/ogg; codecs="opus"', webm: 'audio/webm; codecs="opus"' };
    return Boolean(types[suffix] && canPlayType && canPlayType(types[suffix]));
  }

  // Fuentes a probar, en orden: si Safari rechaza una, se pasa a la siguiente.
  function sources(track, canPlayType, quality) {
    quality = quality || effective();
    var suffix = String((track && track.suffix) || '').toLowerCase();
    var bitrate = settings.bitrate;
    var list = [];
    var native = playable(suffix, canPlayType);
    // Al iPad le cuesta el Opus: se pide ya convertido, también en máxima calidad.
    if (settings.opusAac && (suffix === 'opus' || suffix === 'webm')) {
      if (quality === 'max') bitrate = 256;
      list.push(transcode('aac', bitrate), transcode('aac', bitrate, true), transcode('mp3', bitrate));
      if (native) list.push(raw(describeOriginal(track)));
      return list;
    }
    if (quality === 'max') {
      if (native) list.push(raw(describeOriginal(track || {})));
      if (!native && LOSSLESS_UNSUPPORTED.indexOf(suffix) >= 0) list.push(transcode('flac'));
      if (native) {
        // Pasar a FLAC algo ya comprimido multiplica el peso sin ganar nada.
        if (suffix === 'flac' || !suffix || LOSSY.indexOf(suffix) >= 0) list.push(transcode('aac', 256));
        else list.push(transcode('flac'), transcode('aac', 256));
      } else list.push(transcode('aac', 256));
      list.push(transcode('mp3', 320));
      return list;
    }
    // Un archivo que ya pesa poco no se vuelve a comprimir.
    var light = native && (suffix === 'm4a' || LOSSY.indexOf(suffix) >= 0) &&
      Number(track.bitRate) > 0 && Number(track.bitRate) <= bitrate;
    if (light) list.push(raw(describeOriginal(track)));
    list.push(transcode('aac', bitrate), transcode('aac', bitrate, true), transcode('mp3', bitrate));
    if (!light && native) list.push(raw(describeOriginal(track || {})));
    return list;
  }

  // Varios cortes seguidos en poco tiempo: se baja a AAC hasta cambiar de red.
  function reportStall() {
    var now = Date.now();
    stalls = stalls.filter(function (at) { return now - at < STALL_WINDOW_MS; });
    stalls.push(now);
    if (!settings.protect || degraded || stalls.length < STALLS_TO_DOWNGRADE || effective() === 'aac') return false;
    degraded = true;
    emit();
    return true;
  }

  // Un HEAD hace que Navidrome transcodifique y guarde la siguiente canción en su
  // caché sin enviar audio: llega lista y admite saltar dentro de ella.
  function warm(key, url) {
    if (warmed[key] || !root.fetch) return;
    warmed[key] = true;
    root.fetch(url, { method: 'HEAD' }).catch(function () { delete warmed[key]; });
  }

  function update(changes) {
    changes = changes || {};
    if (changes.mode !== undefined && ['max', 'aac', 'auto'].indexOf(changes.mode) >= 0) {
      settings.mode = changes.mode;
      degraded = false;
      stalls = [];
      network.checkedAt = 0;
    }
    if (changes.bitrate !== undefined && BITRATES.indexOf(Number(changes.bitrate)) >= 0) {
      settings.bitrate = Number(changes.bitrate);
    }
    if (changes.protect !== undefined) {
      settings.protect = Boolean(changes.protect);
      degraded = false;
    }
    if (changes.opusAac !== undefined) settings.opusAac = Boolean(changes.opusAac);
    if (changes.preload !== undefined) settings.preload = Boolean(changes.preload);
    if (changes.lyricsWifi !== undefined) settings.lyricsWifi = Boolean(changes.lyricsWifi);
    if (changes.probeUrl !== undefined) {
      var url = String(changes.probeUrl).trim();
      settings.probeUrl = /^https:\/\//i.test(url) ? url : '';
      network.checkedAt = 0;
    }
    save();
    emit();
    return refresh(false);
  }

  function trustCurrentNetwork() {
    return refresh(true).then(function () {
      if (!network.key) throw new Error('No se puede identificar esta red con tu servidor.');
      if (settings.trusted.indexOf(network.key) < 0) {
        settings.trusted.push(network.key);
        settings.trusted = settings.trusted.slice(-12);
      }
      network.state = 'trusted';
      save();
      emit();
      return getState();
    });
  }

  function forgetNetworks() {
    settings.trusted = [];
    if (network.key) network.state = 'other';
    save();
    emit();
  }

  // Letras de internet: siempre, o solo en una red de confianza (la Wi-Fi propia).
  function lyricsOnline() {
    if (!settings.lyricsWifi) return Promise.resolve(true);
    if (network.checkedAt && Date.now() - network.checkedAt < PROBE_MAX_AGE_MS) {
      return Promise.resolve(network.state === 'trusted');
    }
    return refresh(true).then(function () { return network.state === 'trusted'; });
  }

  function getState() {
    return {
      mode: settings.mode,
      bitrate: settings.bitrate,
      protect: settings.protect,
      opusAac: settings.opusAac,
      preload: settings.preload,
      lyricsWifi: settings.lyricsWifi,
      probeUrl: settings.probeUrl,
      trusted: settings.trusted.slice(),
      network: network.state,
      networkKey: network.key,
      degraded: degraded,
      effective: effective()
    };
  }

  var service = {
    BITRATES: BITRATES,
    getState: getState,
    lyricsOnline: lyricsOnline,
    effective: effective,
    sources: sources,
    update: update,
    refresh: refresh,
    setProbeTargets: setProbeTargets,
    trustCurrentNetwork: trustCurrentNetwork,
    forgetNetworks: forgetNetworks,
    reportStall: reportStall,
    warm: warm,
    networkKey: networkKey,
    parseProbe: parseProbe,
    subscribe: function (listener) {
      listeners.push(listener);
      return function () {
        listeners = listeners.filter(function (candidate) { return candidate !== listener; });
      };
    }
  };

  if (root.addEventListener) {
    root.addEventListener('online', function () { network.checkedAt = 0; refresh(false); });
    if (root.document) {
      root.document.addEventListener('visibilitychange', function () {
        if (!root.document.hidden) { network.checkedAt = 0; refresh(false); }
      });
    }
  }

  root.SonarisQuality = service;
  if (typeof module !== 'undefined' && module.exports) module.exports = service;
})(typeof globalThis !== 'undefined' ? globalThis : this);
