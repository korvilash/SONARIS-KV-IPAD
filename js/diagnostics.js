(function (root) {
  'use strict';

  var SETTINGS_KEY = 'sonaris-kv.ipad.diagnostics.enabled.v1';
  var DATA_KEY = 'sonaris-kv.ipad.diagnostics.data.v1';
  var APP_VERSION = 'diag.3 (shell-v71)';
  var MAX_EVENTS = 1500;
  var MAX_TEXT = 240;
  var FLUSH_MS = 15000;
  var AUDIO_EVENTS = ['play', 'playing', 'pause', 'waiting', 'stalled', 'error', 'ended',
    'emptied', 'suspend', 'abort', 'seeking', 'seeked', 'timeupdate'];

  var enabled = loadEnabled();
  var saved = { events: [], activeSession: null, lastSession: null };
  var events = [];
  var dataLoaded = false;
  var activeSession = null;
  var recoveryNotice = null;
  var recoveryNoticeLogged = false;
  var audio = null;
  var audioListeners = [];
  var lifecycleListeners = [];
  var subscribers = [];
  var notifyTimer = null;
  var flushTimer = null;
  var watchdogTimer = null;
  var lastTimeUpdateAt = 0;
  var lastProgressAt = 0;
  var lastProgressPosition = null;
  var watchdogAlerted = false;
  var dirty = false;
  var storageFailed = false;

  function safe(callback, fallback) {
    try { return callback(); } catch (error) { return fallback; }
  }

  function loadEnabled() {
    return safe(function () { return root.localStorage.getItem(SETTINGS_KEY) === '1'; }, false);
  }

  function loadData() {
    var value = safe(function () { return JSON.parse(root.localStorage.getItem(DATA_KEY) || '{}'); }, {});
    if (!value || typeof value !== 'object') value = {};
    return {
      events: Array.isArray(value.events) ? value.events.slice(-MAX_EVENTS) : [],
      activeSession: value.activeSession || null,
      lastSession: value.lastSession || null
    };
  }

  function ensureDataLoaded() {
    if (dataLoaded) return;
    saved = loadData();
    events = saved.events;
    dataLoaded = true;
  }

  function timestamp() { return new Date().toISOString(); }

  function visibility() {
    return safe(function () { return document.visibilityState || (document.hidden ? 'hidden' : 'visible'); }, 'unknown');
  }

  function shortText(value, max) {
    var text = String(value === undefined || value === null ? '' : value);
    return text.length > (max || MAX_TEXT) ? text.slice(0, max || MAX_TEXT) + '…' : text;
  }

  function copyDetails(value) {
    if (!value || typeof value !== 'object') return value;
    var result = {};
    Object.keys(value).forEach(function (key) {
      var item = value[key];
      if (typeof item === 'string') result[key] = shortText(item);
      else if (item === null || typeof item === 'number' || typeof item === 'boolean') result[key] = item;
      else if (Array.isArray(item)) result[key] = item.slice(0, 20);
      else if (typeof item === 'object') {
        result[key] = {};
        Object.keys(item).slice(0, 12).forEach(function (nestedKey) {
          var nested = item[nestedKey];
          if (typeof nested === 'string') result[key][nestedKey] = shortText(nested, 120);
          else if (nested === null || typeof nested === 'number' || typeof nested === 'boolean') result[key][nestedKey] = nested;
        });
      }
    });
    return result;
  }

  function notify() {
    if (notifyTimer !== null) return;
    notifyTimer = safe(function () {
      return root.setTimeout(function () {
        notifyTimer = null;
        subscribers.slice().forEach(function (listener) {
          safe(function () { listener(); });
        });
      }, 250);
    }, null);
  }

  function queueFlush() {
    if (!enabled || flushTimer !== null) return;
    flushTimer = root.setTimeout(function () {
      flushTimer = null;
      flush();
    }, FLUSH_MS);
  }

  function snapshot() {
    return {
      events: events.slice(-MAX_EVENTS),
      activeSession: activeSession,
      lastSession: saved.lastSession || null
    };
  }

  function flush() {
    if (!dirty) return !storageFailed;
    if (flushTimer !== null) {
      root.clearTimeout(flushTimer);
      flushTimer = null;
    }
    var ok = safe(function () {
      root.localStorage.setItem(DATA_KEY, JSON.stringify(snapshot()));
      return true;
    }, false);
    storageFailed = !ok;
    if (ok) dirty = false;
    notify();
    return ok;
  }

  function scheduleFlush() {
    dirty = true;
    queueFlush();
  }

  function summarize(entry) {
    var detail = entry.details || {};
    var position = typeof detail.currentTime === 'number' ? ' @ ' + detail.currentTime.toFixed(1) + ' s' : '';
    return shortText(entry.name + position, 100);
  }

  function record(name, details, level) {
    if (!enabled || !activeSession) return false;
    var entry = {
      sessionId: activeSession.id,
      timestamp: timestamp(),
      visibilityState: visibility(),
      name: shortText(name, 80),
      level: level || 'info',
      details: copyDetails(details)
    };
    events.push(entry);
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    activeSession.lastEvent = summarize(entry);
    activeSession.lastEventAt = entry.timestamp;
    if (entry.details && typeof entry.details.currentTime === 'number') {
      activeSession.lastPosition = entry.details.currentTime;
    } else if (entry.details && typeof entry.details.positionSeconds === 'number') {
      activeSession.lastPosition = entry.details.positionSeconds;
    }
    scheduleFlush();
    notify();
    return true;
  }

  function audioError(error) {
    if (!error) return { code: 0, message: '' };
    return { code: Number(error.code) || 0, message: shortText(error.message || '') };
  }

  function sourceKind(value) {
    var source = String(value || '');
    if (/^blob:/i.test(source)) return 'blob:';
    if (/^data:/i.test(source)) return 'data:';
    if (/^https:/i.test(source)) return 'https:';
    if (/^http:/i.test(source)) return 'http:';
    return source ? 'otro' : 'vacío';
  }

  function ranges(value) {
    return safe(function () {
      var result = [];
      for (var i = 0; value && i < Math.min(value.length, 4); i++) {
        result.push([value.start(i), value.end(i)]);
      }
      return result;
    }, []);
  }

  function audioState() {
    if (!audio) return {};
    return {
      currentTime: Number(audio.currentTime) || 0,
      duration: isFinite(audio.duration) ? Number(audio.duration) : null,
      paused: Boolean(audio.paused),
      readyState: Number(audio.readyState) || 0,
      buffered: ranges(audio.buffered), seekable: ranges(audio.seekable),
      networkState: Number(audio.networkState) || 0,
      error: audioError(audio.error),
      srcKind: sourceKind(audio.currentSrc || audio.src)
    };
  }

  function onAudioEvent(type) {
    var now = Date.now();
    if (type === 'timeupdate') {
      if (now - lastTimeUpdateAt < 5000) return;
      lastTimeUpdateAt = now;
    }
    record('audio.' + type, audioState(), type === 'error' ? 'warning' : 'info');
    observeProgress(now);
  }

  function bindAudio() {
    if (!enabled || !audio || audioListeners.length) return;
    AUDIO_EVENTS.forEach(function (type) {
      var listener = function () { safe(function () { onAudioEvent(type); }); };
      if (safe(function () { audio.addEventListener(type, listener); return true; }, false)) {
        audioListeners.push({ type: type, listener: listener });
      }
    });
  }

  function unbindAudio() {
    if (!audio) { audioListeners = []; return; }
    audioListeners.forEach(function (entry) {
      safe(function () { audio.removeEventListener(entry.type, entry.listener); });
    });
    audioListeners = [];
  }

  function observeProgress(now) {
    if (!audio || audio.paused) {
      lastProgressPosition = audio ? Number(audio.currentTime) || 0 : null;
      lastProgressAt = now;
      watchdogAlerted = false;
      return;
    }
    var position = Number(audio.currentTime) || 0;
    if (lastProgressPosition === null || position > lastProgressPosition + 0.05 || position < lastProgressPosition - 0.05) {
      lastProgressPosition = position;
      lastProgressAt = now;
      watchdogAlerted = false;
      return;
    }
    if (!watchdogAlerted && now - lastProgressAt > 5000 && audio.paused === false) {
      watchdogAlerted = true;
      record('WATCHDOG: currentTime sin avanzar > 5 s con paused=false', audioState(), 'alert');
      flush();
    }
  }

  function startWatchdog() {
    if (!enabled || watchdogTimer !== null) return;
    watchdogTimer = root.setInterval(function () {
      safe(function () { observeProgress(Date.now()); });
    }, 1000);
  }

  function stopWatchdog() {
    if (watchdogTimer !== null) root.clearInterval(watchdogTimer);
    watchdogTimer = null;
    lastProgressAt = Date.now();
    lastProgressPosition = audio ? Number(audio.currentTime) || 0 : null;
    watchdogAlerted = false;
  }

  function addLifecycle(target, type, listener) {
    if (safe(function () { target.addEventListener(type, listener); return true; }, false)) {
      lifecycleListeners.push({ target: target, type: type, listener: listener });
    }
  }

  function bindLifecycle() {
    if (!enabled || lifecycleListeners.length) return;
    addLifecycle(document, 'visibilitychange', function () {
      record('lifecycle.visibilitychange', { state: visibility() });
      flush();
    });
    addLifecycle(root, 'pagehide', function (event) {
      var persisted = Boolean(event && event.persisted);
      record('lifecycle.pagehide', { persisted: persisted });
      if (!persisted && activeSession) {
        saved.lastSession = {
          id: activeSession.id,
          endedAt: timestamp(),
          clean: true,
          lastPosition: activeSession.lastPosition,
          lastEvent: activeSession.lastEvent
        };
        activeSession = null;
      }
      flush();
    });
    addLifecycle(root, 'pageshow', function (event) {
      record('lifecycle.pageshow', { persisted: Boolean(event && event.persisted) });
    });
    addLifecycle(document, 'freeze', function () { record('lifecycle.freeze', {}); flush(); });
    addLifecycle(document, 'resume', function () { record('lifecycle.resume', {}); });
  }

  function unbindLifecycle() {
    lifecycleListeners.forEach(function (entry) {
      safe(function () { entry.target.removeEventListener(entry.type, entry.listener); });
    });
    lifecycleListeners = [];
  }

  function newSessionId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function startSession() {
    if (!enabled || activeSession) return;
    ensureDataLoaded();
    var previous = saved.activeSession;
    if (previous && previous.id) {
      recoveryNotice = {
        sessionId: previous.id,
        lastPosition: previous.lastPosition,
        lastEvent: previous.lastEvent || 'sin evento guardado'
      };
    }
    activeSession = { id: newSessionId(), startedAt: timestamp(), lastPosition: null, lastEvent: 'inicio de sesión' };
    saved.activeSession = null;
    bindAudio();
    bindLifecycle();
    startWatchdog();
    if (recoveryNotice && !recoveryNoticeLogged) {
      record('SESIÓN ANTERIOR SIN CIERRE LIMPIO', recoveryNotice, 'alert');
      recoveryNoticeLogged = true;
    }
    record('session.start', { appVersion: APP_VERSION });
    flush();
  }

  function endSession(reason) {
    if (enabled && activeSession) {
      record('session.end', { reason: reason || 'desactivado' });
      saved.lastSession = {
        id: activeSession.id,
        endedAt: timestamp(),
        clean: true,
        lastPosition: activeSession.lastPosition,
        lastEvent: activeSession.lastEvent
      };
    }
    activeSession = null;
    stopWatchdog();
    unbindAudio();
    unbindLifecycle();
    flush();
  }

  function setEnabled(value) {
    value = Boolean(value);
    if (value === enabled) return enabled;
    if (!value) {
      record('diagnostics.disabled', {});
      endSession('registro desactivado');
      enabled = false;
      safe(function () { root.localStorage.setItem(SETTINGS_KEY, '0'); });
      notify();
      return enabled;
    }
    enabled = true;
    safe(function () { root.localStorage.setItem(SETTINGS_KEY, '1'); });
    startSession();
    notify();
    return enabled;
  }

  function observePlayPromise(promise, label) {
    if (!enabled || !promise || typeof promise.then !== 'function') return;
    safe(function () {
      promise.then(function () {
        safe(function () { record('play() resuelta', { llamada: label || '', currentTime: audio ? Number(audio.currentTime) || 0 : 0 }); });
      }, function (error) {
        safe(function () { record('play() rechazada', { llamada: label || '', error: shortText(error && error.name || 'Error'),
          message: shortText(error && error.message || '') }, 'warning'); });
      });
    });
  }

  function attachAudio(element) {
    audio = element || null;
    if (enabled) bindAudio();
    stopWatchdog();
    if (enabled) startWatchdog();
  }

  function appIdentity() {
    var ua = safe(function () { return root.navigator.userAgent || ''; }, '');
    var platform = safe(function () { return root.navigator.platform || ''; }, '');
    var touch = Number(safe(function () { return root.navigator.maxTouchPoints; }, 0)) || 0;
    var device = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1) ? 'iPad' : 'Apple (modelo no disponible)';
    var os = '';
    var match = ua.match(/CPU OS\s+([0-9_]+)/i);
    if (match) os = match[1].replace(/_/g, '.');
    else if (device === 'iPad') os = 'Safari no expone la versión de iPadOS';
    else os = 'Safari no expone la versión';
    var standalone = safe(function () {
      return root.navigator.standalone === true || root.matchMedia('(display-mode: standalone)').matches;
    }, false);
    return { device: device, model: 'Safari no expone el modelo exacto', osVersion: os,
      platform: shortText(platform, 80), standalone: Boolean(standalone), appVersion: APP_VERSION };
  }

  function getSummary() {
    var quality = safe(function () { return root.SonarisQuality.getState(); }, {}) || {};
    var player = root.SonarisKVPlayer;
    var timerState = safe(function () { return player && player.sleepTimer.getState(); }, {}) || {};
    var preload = safe(function () { return root.SonarisPreload && root.SonarisPreload.getStats(); }, {}) || {};
    var playback = safe(function () { return player && player.getDiagnosticSnapshot(); }, {}) || {};
    return {
      identity: appIdentity(),
      quality: { selected: quality.mode || 'desconocida', effective: safe(function () { return root.SonarisQuality.effective(); }, 'desconocida'),
        bitrate: quality.bitrate || null, source: playback.source || 'sin reproducción', format: playback.format || '—' },
      preload: { enabled: Boolean(quality.preload), songs: Number(preload.songs) || 0,
        bytes: Number(preload.bytes) || 0, mebibytes: (Number(preload.bytes) || 0) / (1024 * 1024) },
      sleepTimer: { active: Boolean(timerState.active), remainingMs: Number(timerState.remainingMs) || 0,
        endOfTrack: Boolean(timerState.endOfTrack) },
      track: playback.track || null,
      queue: playback.queue || null,
      audio: audioState()
    };
  }

  function exportText() {
    ensureDataLoaded();
    var summary = getSummary();
    var timer = summary.sleepTimer.active ? (summary.sleepTimer.endOfTrack ? 'hasta el final de canción' :
      Math.ceil(summary.sleepTimer.remainingMs / 1000) + ' s restantes') : 'inactivo';
    var preload = summary.preload;
    var header = ['Sonaris KV · Diagnóstico', 'Versión: ' + APP_VERSION,
      'Exportado: ' + timestamp(), 'Eventos guardados: ' + events.length,
      'Dispositivo / modelo: ' + summary.identity.device + ' · ' + summary.identity.model,
      'iOS / iPadOS: ' + summary.identity.osVersion,
      'PWA instalada: ' + (summary.identity.standalone ? 'sí' : 'no'),
      'Calidad: ' + summary.quality.selected + ' · efectiva: ' + summary.quality.effective +
        (summary.quality.bitrate ? ' · ' + summary.quality.bitrate + ' kbps' : ''),
      'Formato / fuente: ' + summary.quality.format + ' · ' + summary.quality.source,
      'Precarga: ' + (preload.enabled ? 'activada' : 'desactivada') + ' · ' + preload.songs +
        ' canciones · ' + preload.mebibytes.toFixed(1) + ' MiB',
      'Temporizador: ' + timer,
      'Canción: ' + (summary.track ? summary.track.id + ' · ' + summary.track.title : 'ninguna'),
      'Posición: ' + ((summary.audio.currentTime || 0).toFixed(1)) + ' s', '', 'Registro de eventos:'].join('\n');
    var body = events.map(function (entry) {
      return [entry.timestamp, '[' + entry.visibilityState + ']', '[' + entry.sessionId + ']',
        '[' + entry.level.toUpperCase() + ']', entry.name,
        entry.details ? JSON.stringify(entry.details) : ''].filter(Boolean).join(' ');
    }).join('\n');
    return header + body;
  }

  function clearEvents() {
    ensureDataLoaded();
    events = [];
    recoveryNotice = null;
    if (activeSession) {
      activeSession.lastPosition = null;
      activeSession.lastEvent = 'registro borrado';
    }
    scheduleFlush();
    flush();
    notify();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    subscribers.push(listener);
    return function () {
      var index = subscribers.indexOf(listener);
      if (index >= 0) subscribers.splice(index, 1);
    };
  }

  var service = {
    APP_VERSION: APP_VERSION,
    MAX_EVENTS: MAX_EVENTS,
    isEnabled: function () { return enabled; },
    setEnabled: setEnabled,
    record: record,
    attachAudio: attachAudio,
    observePlayPromise: observePlayPromise,
    describeSource: sourceKind,
    getSummary: getSummary,
    getEvents: function () { ensureDataLoaded(); return events.slice().reverse(); },
    getRecoveryNotice: function () { ensureDataLoaded(); return recoveryNotice; },
    clearRecoveryNotice: function () { recoveryNotice = null; notify(); },
    getStorageStatus: function () { return storageFailed ? 'No se pudo guardar en el almacenamiento local.' : ''; },
    subscribe: subscribe,
    flush: flush,
    clear: clearEvents,
    exportText: exportText
  };

  root.SonarisDiagnostic = service;
  if (enabled) startSession();
  if (recoveryNotice && root.addEventListener) {
    root.addEventListener('load', function () {
      var position = recoveryNotice.lastPosition;
      var seconds = typeof position === 'number' ? Math.floor(position % 60) : 0;
      var at = typeof position === 'number' ? Math.floor(position / 60) + ':' + (seconds < 10 ? '0' : '') + seconds : 'posición no guardada';
      var message = 'Diagnóstico: sesión anterior interrumpida en ' + at + '. Último evento: ' + recoveryNotice.lastEvent;
      safe(function () { if (root.SonarisShell) root.SonarisShell.toast(message); });
    }, { once: true });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
