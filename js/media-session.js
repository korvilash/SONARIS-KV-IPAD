(function (root) {
  'use strict';

  // Pantalla de bloqueo, Dynamic Island, Centro de control y auriculares.
  var session = root.navigator && root.navigator.mediaSession;
  var handlers = null;
  var lastPosition = 0;

  // iOS 16.4+: declara que la página es un reproductor (suena con el interruptor
  // de silencio y no se mezcla como un efecto de sonido).
  function prepare() {
    try {
      if (root.navigator.audioSession) root.navigator.audioSession.type = 'playback';
    } catch (error) { /* Versiones sin la API. */ }
  }

  function set(action, handler) {
    var observed = handler && function () {
      var result;
      function recordAction(failed) {
        try {
          if (root.SonarisDiagnostic && root.SonarisDiagnostic.isEnabled()) {
            root.SonarisDiagnostic.record('mediaSession.' + action, { handlerFailed: Boolean(failed) });
          }
        } catch (error) { /* El registro nunca debe intervenir en la reproducción. */ }
      }
      try { result = handler.apply(this, arguments); }
      catch (error) { recordAction(true); throw error; }
      recordAction(false);
      return result;
    };
    try { session.setActionHandler(action, observed || null); } catch (error) { /* Acción no admitida. */ }
  }

  // iOS vuelve a sus botones de ±10 s si no se registran de nuevo al empezar a sonar.
  function apply() {
    if (!session || !handlers) return;
    set('play', handlers.play);
    set('pause', handlers.pause);
    set('previoustrack', handlers.previous);
    set('nexttrack', handlers.next);
    set('seekto', function (details) { handlers.seek(details.seekTime); });
    set('seekbackward', null);
    set('seekforward', null);
  }

  function setHandlers(value) {
    handlers = value;
    apply();
  }

  function setTrack(track, artwork) {
    if (!session || !root.MediaMetadata) return;
    lastPosition = 0;
    if (!track) {
      session.metadata = null;
      session.playbackState = 'none';
      return;
    }
    session.metadata = new root.MediaMetadata({
      title: track.title || 'Canción sin título',
      artist: track.artist || 'Artista desconocido',
      album: track.album || '',
      artwork: (artwork || []).map(function (item) {
        return { src: item.src, sizes: item.size + 'x' + item.size };
      })
    });
  }

  function setPlaying(playing) {
    if (session) session.playbackState = playing ? 'playing' : 'paused';
  }

  function setPosition(position, duration, force) {
    if (!session || typeof session.setPositionState !== 'function') return;
    var now = Date.now();
    if (!force && now - lastPosition < 4000) return;
    if (!(duration > 0) || !isFinite(duration)) return;
    lastPosition = now;
    try {
      session.setPositionState({ duration: duration, playbackRate: 1,
        position: Math.max(0, Math.min(position, duration)) });
    } catch (error) { /* Valores que Safari rechaza. */ }
  }

  root.SonarisMediaSession = {
    prepare: prepare,
    setHandlers: setHandlers,
    apply: apply,
    setTrack: setTrack,
    setPlaying: setPlaying,
    setPosition: setPosition
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
