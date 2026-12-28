(function (root) {
  'use strict';

  // Pantalla de bloqueo, Dynamic Island, Centro de control y auriculares.
  var session = root.navigator && root.navigator.mediaSession;
  var handlers = null;
  var lastPosition = 0;
  var mirrorKey = '';
  var localTrack, localArtwork, localPlaying, localPosition;
  var remoteHandlers = null;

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
    var actions = remoteHandlers || handlers;
    if (!session || !actions) return;
    set('play', actions.play);
    set('pause', actions.pause);
    set('previoustrack', actions.previous);
    set('nexttrack', actions.next);
    set('seekto', function (details) { actions.seek(details.seekTime); });
    set('seekbackward', null);
    set('seekforward', null);
  }

  function setHandlers(value) {
    handlers = value;
    apply();
  }

  function setTrack(track, artwork) {
    localTrack = track;
    localArtwork = artwork;
    localPosition = null;
    if (!remoteHandlers) publishTrack(track, artwork);
  }

  function publishTrack(track, artwork) {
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
    localPlaying = playing;
    if (playing && remoteHandlers) mirror(null);
    if (!remoteHandlers && session) session.playbackState = playing ? 'playing' : 'paused';
  }

  function setPosition(position, duration, force) {
    localPosition = [position, duration];
    if (!remoteHandlers) publishPosition(position, duration, force);
  }

  function publishPosition(position, duration, force) {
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

  // WebKit decide si muestra la sesión mientras la PWA está en segundo plano.
  function mirror(device, destination, artwork, send) {
    if (!session) return;
    if (!device) {
      if (!remoteHandlers) return;
      remoteHandlers = null;
      mirrorKey = '';
      apply();
      publishTrack(localTrack, localArtwork);
      if (localTrack) setPlaying(Boolean(localPlaying));
      if (localPosition) publishPosition(localPosition[0], localPosition[1], true);
      else if (session.setPositionState) {
        try { session.setPositionState(); } catch (_) { /* WebKit antiguo. */ }
      }
      return;
    }
    var key = JSON.stringify([device.id, device.event, device.title, device.artist, device.cover, destination]);
    var changed = key !== mirrorKey;
    if (changed) {
      mirrorKey = key;
      remoteHandlers = {};
      ['play', 'pause', 'previous', 'next', 'seek'].forEach(function (action) {
        remoteHandlers[action] = function (value) { send(action, value); };
      });
      apply();
      publishTrack({ title: device.title, artist: device.artist, album: 'Sonaris Connect · ' + destination },
        artwork ? [{ src: artwork, size: 256 }] : []);
    }
    var state = device.playing ? 'playing' : 'paused';
    var force = changed || session.playbackState !== state;
    if (force) session.playbackState = state;
    publishPosition(device.position, device.duration, force || !device.playing);
  }

  root.SonarisMediaSession = {
    mirror: mirror,
    prepare: prepare,
    setHandlers: setHandlers,
    apply: apply,
    setTrack: setTrack,
    setPlaying: setPlaying,
    setPosition: setPosition
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
