(function (root) {
  'use strict';

  var audio = document.createElement('audio');
  audio.preload = 'none';
  var mix = root.SonarisMix;
  var bindings = [];
  function onAudio(event, listener) {
    bindings.push([event, listener]);
    audio.addEventListener(event, listener);
  }
  function swapAudio(nextAudio) {
    var old = audio;
    audio = nextAudio;
    audio.muted = old.muted;
    bindings.forEach(function (pair) {
      old.removeEventListener(pair[0], pair[1]);
      audio.addEventListener(pair[0], pair[1]);
    });
    if (old.parentNode) old.parentNode.replaceChild(audio, old);
    if (root.SonarisDiagnostic) root.SonarisDiagnostic.attachAudio(audio);
  }
  if (mix) {
    mix.bind(function () {
      return loaded && currentTrack && !wireless() && !playbackLocked && !synchronizedPlayback;
    });
    onAudio('seeking', mix.cancel);
    onAudio('pause', function () { if (!audio.ended) mix.hold(); });
  }
  function diagnostic(name, details, level) {
    try {
      if (root.SonarisDiagnostic && root.SonarisDiagnostic.isEnabled()) {
        root.SonarisDiagnostic.record(name, details || {}, level || 'info');
      }
    } catch (error) { /* El registro nunca debe intervenir en la reproducción. */ }
  }
  function diagnosticSource(value) {
    try { return root.SonarisDiagnostic ? root.SonarisDiagnostic.describeSource(value) : ''; }
    catch (error) { return ''; }
  }
  function observePlayPromise(promise, label) {
    try {
      if (root.SonarisDiagnostic) root.SonarisDiagnostic.observePlayPromise(promise, label);
    } catch (error) { /* El registro nunca debe intervenir en la reproducción. */ }
  }
  var bar = document.getElementById('player-bar');
  var title = document.getElementById('player-title');
  var artist = document.getElementById('player-artist');
  var album = document.getElementById('player-album');
  var fullArtist = document.getElementById('full-player-artist');
  var fullAlbum = document.getElementById('full-player-album');
  var message = document.getElementById('playback-message');
  var playButton = document.getElementById('play-toggle');
  var previousButton = document.getElementById('previous-track');
  var nextButton = document.getElementById('next-track');
  var shuffleButton = document.getElementById('shuffle-toggle');
  var repeatButton = document.getElementById('repeat-toggle');
  var cover = document.getElementById('player-cover');
  var seekBar = document.getElementById('seek-bar');
  var timeLabel = document.getElementById('playback-time');
  var elapsedLabel = document.getElementById('elapsed-time');
  var fullCover = document.getElementById('full-player-cover');
  var fullPlayButton = document.getElementById('full-toggle');
  var fullSeekBar = document.getElementById('full-seek');
  var repeatOneMark = document.getElementById('repeat-one-mark');
  var lyricsContent = document.getElementById('lyrics-content');
  var qualityLabel = document.getElementById('quality-label');
  var Quality = root.SonarisQuality;
  var Media = root.SonarisMediaSession || null;
  var lyricsService = root.SonarisKVLyrics ? root.SonarisKVLyrics.create({
    online: function () { return root.SonarisQuality ? root.SonarisQuality.lyricsOnline() : true; }
  }) : null;
  // La letra actual se quedó sin buscar en internet por no haber Wi-Fi.
  var lyricsSkipped = false;
  var playbackMessageTimer = null;
  var PLAYBACK_MESSAGE_DURATION_MS = 4500;
  var currentTrack = null;
  var queue = [];
  var queueIndex = -1;
  var originalQueue = [];
  var currentQueueEntry = null;
  var pendingQueue = [];
  var previousQueueEntries = [];
  var playedQueueEntries = [];
  var removedQueueEntries = [];
  var queueEntryId = 0;
  var shuffle = false;
  var repeat = 'off';
  var activeSeekBar = null;
  var playbackLocked = false;
  var synchronizedPlayback = null;
  var positionSeconds = 0;
  var queueListener = null;
  var playbackListener = null;
  var playStateListener = null;
  var lyricsListener = null;
  var contextHandler = null;
  var recentTracks = [];
  var currentApi = null;
  var loaded = false;
  var sourceList = [];
  var sourceIndex = 0;
  var streamOffset = 0;
  var lastClockLog = 0;
  var pendingSeek = 0;
  var reloading = false;
  var clockStarted = false;
  var loadToken = 0;
  var wantsPlaying = false;
  // Parado hasta que alguien pida música: temporizador o, en un invitado de Ritmo, una interrupción.
  var held = false;
  var prepared = false;
  var handedOff = false;
  var resumeAttempts = 0;
  var resumedFrom = 0;
  var resumeWatchdog = null;
  var RESUME_TIMEOUT_MS = 10000;
  var loadStartAt = 0;
  var loadStartedAt = 0;
  var retryCount = 0;
  var failedInARow = 0;
  var retryTimer = null;
  var stateListener = null;
  var lastStateAt = 0;
  var nowPlayingSent = false;
  var trackFinished = false;
  var scrobbled = false;
  var scrobblePending = false;
  var nextScrobbleAttempt = 0;
  var trackStartedAt = 0;
  var playbackGeneration = 0;
  var listenedSeconds = 0;
  var lastObservedPosition = null;
  var pausedPosition = null;
  var lastObservedAt = 0;
  var trackHadSeek = false;
  var listenEventId = null;
  var connectStartedAt = 0;
  var connectPlaying = false;
  var connectWaiting = false;
  onAudio('playing', function () { connectPlaying = true; });
  onAudio('pause', function () { connectPlaying = false; });
  // Listen guarda totales acumulados. Navidrome mantiene su reloj y umbral propios.
  var activeSeconds = 0;
  var activePosition = null;
  var activeAt = 0;
  var savedSeconds = 0;
  var listenRetryAfter = 0;
  var currentLyrics = null;
  var lyricsStatus = 'empty';
  var plainLyrics = '';
  var lyricNodes = [];
  var activeLyricIndex = -1;
  var sleepTimer = root.SonarisSleepTimer ? root.SonarisSleepTimer.create({
    player: {
      // Reconectando, el <audio> está en pausa pero volverá a sonar solo. Un invitado de Ritmo
      // también: arranca en cuanto el anfitrión reanuda.
      isPlaying: function () { return playbackLocked || (loaded && !audio.paused) || ((loaded || needsRecovery) && wantsPlaying); },
      pause: function () { setHeld(true); pause(); }
    }
  }) : null;

  function setMessage(text) {
    if (playbackMessageTimer !== null) {
      root.clearTimeout(playbackMessageTimer);
      playbackMessageTimer = null;
    }
    message.textContent = text || '';
    message.hidden = !text;
    if (!text) return;
    playbackMessageTimer = root.setTimeout(function () {
      playbackMessageTimer = null;
      message.textContent = '';
      message.hidden = true;
    }, PLAYBACK_MESSAGE_DURATION_MS);
  }
  function setPlayButton(isPlaying) {
    [playButton, fullPlayButton].forEach(function (button) {
      button.setAttribute('data-playing', String(Boolean(isPlaying)));
      button.setAttribute('aria-label', isPlaying ? 'Pausar' : 'Reproducir');
      button.setAttribute('title', isPlaying ? 'Pausar' : 'Reproducir');
    });
    if (playStateListener) playStateListener(Boolean(isPlaying));
  }

  function currentSource() { return sourceList[sourceIndex] || null; }

  function trackDuration() {
    return Math.max(0, Number(currentTrack && currentTrack.duration) || 0);
  }

  // En una transcodificación Safari no conoce la duración real: vale la de Navidrome.
  function getDuration() {
    var source = currentSource();
    var known = loaded && isFinite(audio.duration) && audio.duration > 0;
    if (source && source.transcoded && trackDuration()) return trackDuration();
    // Safari puede calcular mal la duración de un Ogg/Opus (WebKit 293310).
    if (/^(opus|ogg|oga)$/i.test(currentTrack && currentTrack.suffix) && trackDuration() &&
        (!known || Math.abs(audio.duration + streamOffset - trackDuration()) > 5)) return trackDuration();
    return known ? audio.duration + streamOffset : trackDuration();
  }

  function currentPosition() {
    return streamOffset + Math.max(0, Number(audio.currentTime) || 0);
  }

  function emitState(force) {
    if (!stateListener) return;
    var now = Date.now();
    if (!force && now - lastStateAt < 5000) return;
    lastStateAt = now;
    stateListener(snapshot());
  }

  function showSeekPreview(value) {
    var fraction = Math.max(0, Math.min(1000, Number(value) || 0)) / 1000;
    var duration = getDuration();
    var previewPosition = duration * fraction;
    seekBar.value = String(Math.round(fraction * 1000));
    fullSeekBar.value = seekBar.value;
    seekBar.style.setProperty('--seek-progress', fraction * 100 + '%');
    fullSeekBar.style.setProperty('--seek-progress', fraction * 100 + '%');
    elapsedLabel.textContent = clock(previewPosition);
    document.getElementById('full-elapsed').textContent = clock(previewPosition);
    timeLabel.textContent = clock(duration);
  }

  function bindSeekBar(control) {
    ['pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach(function (eventName) {
      control.addEventListener(eventName, function () {
        activeSeekBar = control;
        control._seekStartValue = control.value;
      });
    });
    control.addEventListener('input', function () {
      activeSeekBar = control;
      showSeekPreview(control.value);
    });
    control.addEventListener('change', function () {
      if (activeSeekBar !== control) return;
      seek(control.value);
      activeSeekBar = null;
      showSeekPreview(control.value);
    });
    ['pointerup', 'mouseup', 'touchend', 'touchcancel'].forEach(function (eventName) {
      control.addEventListener(eventName, function () {
        if (activeSeekBar !== control) return;
        if (String(control.value) !== String(control._seekStartValue)) {
          seek(control.value);
          showSeekPreview(control.value);
        } else {
          updateProgress(positionSeconds, getDuration());
        }
        activeSeekBar = null;
      });
    });
  }

  function paintBarArt(source) {
    if (!bar || !bar.style || typeof bar.style.setProperty !== 'function') return;
    bar.style.setProperty('--player-art',
      source ? 'url("' + String(source).replace(/"/g, '%22') + '")' : 'none');
  }

  function setCoverImage(image, id, size) {
    image._coverGeneration = (image._coverGeneration || 0) + 1;
    var generation = image._coverGeneration;
    var refreshed = false;
    image.hidden = false;
    image.classList.remove('cover-fallback');
    if (image === cover) paintBarArt('');
    image.onload = function () {
      if (generation !== image._coverGeneration) return;
      image.classList.remove('cover-fallback');
      if (image === cover) paintBarArt(image.src);
    };
    image.onerror = function () {
      if (generation !== image._coverGeneration) return;
      if (id && currentApi && typeof currentApi.coverUrl === 'function' && !refreshed) {
        refreshed = true;
        image.src = currentApi.coverUrl(id, size, true);
        return;
      }
      image.onerror = null;
      image.removeAttribute('src');
      image.classList.add('cover-fallback');
    };
    if (id && currentApi) {
      image.src = currentApi.coverUrl(id, size);
    } else {
      image.removeAttribute('src');
      image.classList.add('cover-fallback');
    }
  }

  function clock(seconds) {
    seconds = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }

  function updateProgress(position, duration) {
    position = Math.max(0, Number(position) || 0);
    duration = Math.max(0, Number(duration) || 0);
    positionSeconds = position;
    accumulatePlayedSeconds(position);
    if (!activeSeekBar) {
      seekBar.value = duration ? Math.round((position / duration) * 1000) : 0;
      fullSeekBar.value = seekBar.value;
      seekBar.style.setProperty('--seek-progress', (duration ? position / duration * 100 : 0) + '%');
      fullSeekBar.style.setProperty('--seek-progress', (duration ? position / duration * 100 : 0) + '%');
      elapsedLabel.textContent = clock(position);
      document.getElementById('full-elapsed').textContent = clock(position);
      document.getElementById('full-duration').textContent = clock(duration);
      timeLabel.textContent = clock(duration);
    }
    updateActiveLyric(position);
    maybeScrobble(position, duration, false);
  }

  function updateActiveLyric(position) {
    if (!currentLyrics || !currentLyrics.lines.length) return;
    var index = root.SonarisKVLyrics.activeLine(currentLyrics.lines, position);
    if (index === activeLyricIndex) return;
    if (activeLyricIndex >= 0 && lyricNodes[activeLyricIndex]) {
      lyricNodes[activeLyricIndex].className = 'lyrics-line';
    }
    activeLyricIndex = index;
    notifyLyrics();
    if (index < 0 || !lyricNodes[index]) return;
    var active = lyricNodes[index];
    active.className = 'lyrics-line is-current';
    lyricsContent.scrollTop = Math.max(0, active.offsetTop - lyricsContent.offsetTop -
      lyricsContent.clientHeight / 3);
  }

  if (root.SonarisQuality && root.SonarisQuality.subscribe) {
    root.SonarisQuality.subscribe(function () {
      if (!lyricsSkipped || !currentTrack) return;
      root.SonarisQuality.lyricsOnline().then(function (online) {
        if (online && lyricsSkipped) loadLyrics(currentTrack, playbackGeneration);
      });
    });
  }

  function loadLyrics(track, generation) {
    currentLyrics = null;
    plainLyrics = '';
    lyricNodes = [];
    activeLyricIndex = -1;
    lyricsStatus = track ? 'loading' : 'empty';
    lyricsSkipped = false;
    lyricsContent.textContent = track ? 'Buscando letras automáticamente…' : '';
    notifyLyrics();
    if (!track) return;
    if (!lyricsService) {
      lyricsStatus = 'unavailable';
      lyricsContent.textContent = 'Las letras no están disponibles en esta versión.';
      notifyLyrics();
      return;
    }
    lyricsService.get(track, currentApi).then(function (result) {
      if (generation !== playbackGeneration || currentTrack !== track) return;
      lyricsContent.textContent = '';
      lyricsSkipped = Boolean(result.onlineSkipped);
      if (result.instrumental) {
        lyricsStatus = 'instrumental';
        lyricsContent.textContent = 'Canción instrumental.';
        notifyLyrics();
        return;
      }
      var lines = root.SonarisKVLyrics.parseLrc(result.syncedLyrics);
      if (lines.length) {
        currentLyrics = { lines: lines };
        lyricsStatus = 'synced';
        lines.forEach(function (line) {
          var element = document.createElement('span');
          element.className = 'lyrics-line';
          element.textContent = line.text || '\u00a0';
          if (element.addEventListener) {
            element.addEventListener('click', function () { seekToPosition(line.time); });
          }
          lyricsContent.appendChild(element);
          lyricNodes.push(element);
        });
        notifyLyrics();
        updateActiveLyric(positionSeconds);
      } else if (result.plainLyrics) {
        lyricsStatus = 'plain';
        plainLyrics = result.plainLyrics;
        lyricsContent.textContent = result.plainLyrics;
        notifyLyrics();
      } else if (result.unavailableSources && result.unavailableSources.length) {
        lyricsStatus = 'unavailable';
        lyricsContent.textContent = 'No se pudieron consultar todas las fuentes de letras.';
        notifyLyrics();
      } else {
        lyricsStatus = 'unavailable';
        lyricsContent.textContent = result.onlineSkipped ?
          'Tu servidor no tiene esta letra. Sin tu Wi-Fi no se busca en internet.' :
          'No hay letras disponibles para esta canción.';
        notifyLyrics();
      }
    }).catch(function () {
      if (generation === playbackGeneration && currentTrack === track) {
        lyricsStatus = 'unavailable';
        lyricsContent.textContent = 'No se pudieron obtener las letras en este momento.';
        notifyLyrics();
      }
    });
  }

  function maybeScrobble(position, duration, completed) {
    if (!currentTrack) return;
    duration = duration > 0 ? duration : getDuration();
    if (completed && trackStartedAt) countListenTime(position);
    submitListenScrobble(duration, completed);
    if (duration <= 0 || activeSeconds < duration / 2) return;

    if (connectWaiting || scrobbled || scrobblePending || Date.now() < nextScrobbleAttempt) return;

    var trackId = currentTrack.id;
    var generation = playbackGeneration;
    scrobblePending = true;
    nextScrobbleAttempt = Date.now() + 30000;
    currentApi.scrobble(trackId, trackStartedAt || Date.now(), true).then(function () {
      if (generation !== playbackGeneration) return;
      scrobbled = true;
      setMessage('Escucha registrada en Navidrome');
    }).catch(function (error) {
      if (generation !== playbackGeneration) return;
      setMessage('No se pudo registrar la escucha: ' + error.message);
    }).then(function () {
      if (generation === playbackGeneration) scrobblePending = false;
    });
  }

  function startPlaybackClock(position) {
    trackStartedAt = connectStartedAt || Date.now();
    connectStartedAt = 0;
    lastObservedPosition = Math.max(0, Number(position) || 0);
    lastObservedAt = Date.now();
    activePosition = lastObservedPosition;
    activeAt = lastObservedAt;
    // Entrar a mitad de canción (Ritmo) no permite acreditarla entera al terminar.
    if (lastObservedPosition > 1) trackHadSeek = true;
  }

  function countListenTime(position) {
    var now = Date.now();
    if (activePosition !== null && trackStartedAt && isFinite(position)) {
      var delta = position - activePosition;
      // No contar saltos, el tiempo en pausa ni los cortes de red.
      if (delta > 0 && delta <= Math.max(1.25, (now - activeAt) / 1000 * 1.1 + 0.25)) {
        activeSeconds += delta;
      }
    }
    activePosition = position;
    activeAt = now;
  }

  function saveListenTime() {
    if (!currentTrack || !trackStartedAt) return;
    if (loaded && !audio.seeking && (!audio.paused || audio.ended)) countListenTime(currentPosition());
    submitListenScrobble(getDuration(), true);
  }

  function accumulatePlayedSeconds(position) {
    var now = Date.now();
    var playing = loaded && !audio.paused;
    if ((playing || audio.ended) && trackStartedAt) countListenTime(position);
    else activePosition = null;
    if (!playing || !trackStartedAt) {
      var previous = lastObservedPosition !== null ? lastObservedPosition : pausedPosition;
      if (previous !== null) {
        if (Math.abs(position - previous) > 3) trackHadSeek = true;
        pausedPosition = position;
      }
      lastObservedPosition = null;
      lastObservedAt = now;
      return;
    }

    pausedPosition = null;
    if (lastObservedPosition !== null) {
      var positionDelta = position - lastObservedPosition;
      var elapsed = Math.max(0, (now - lastObservedAt) / 1000);
      if (positionDelta > 0 && positionDelta <= Math.max(3, elapsed * 2.5)) {
        listenedSeconds += positionDelta;
      } else if (positionDelta < 0 || positionDelta > Math.max(3, elapsed * 2.5)) {
        trackHadSeek = true;
      }
    }
    lastObservedPosition = position;
    lastObservedAt = now;
  }

  function createEventId() {
    var bytes = new Uint8Array(16);
    var secureRandomAvailable = false;
    if (root.crypto && root.crypto.getRandomValues) {
      try {
        root.crypto.getRandomValues(bytes);
        secureRandomAvailable = true;
      } catch (error) {
        secureRandomAvailable = false;
      }
    }
    if (!secureRandomAvailable) {
      for (var index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.prototype.map.call(bytes, function (value) {
      return ('0' + value.toString(16)).slice(-2);
    }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) +
      '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function submitListenScrobble(duration, flush) {
    // Más de 20 minutos no es una canción: Listen no la guarda.
    // Comprobar el tiempo real antes de redondear a segundos para Listen.
    var seconds = Math.max(Math.ceil(Math.round(duration) / 2), Math.min(86400, flush ?
      Math.round(activeSeconds) : Math.floor(activeSeconds + 0.000001)));
    if (!(duration > 0) || Math.round(duration) > 1200 || activeSeconds < duration / 2 ||
        seconds <= savedSeconds || (!flush && savedSeconds && seconds < savedSeconds + 15) ||
        !root.SonarisListen || typeof root.SonarisListen.submit !== 'function') return;
    if (!flush && Date.now() < listenRetryAfter) return;
    var previous = savedSeconds;
    savedSeconds = seconds;
    var track = currentTrack;
    var generation = playbackGeneration;
    root.SonarisListen.submit({
      event_id: listenEventId,
      progress: true,
      track_id: String(track.id),
      title: track.title || 'Canción sin título',
      artist: track.artist || 'Artista desconocido',
      main_artist: track.artists && track.artists[0] && track.artists[0].name || null,
      album: track.album || '',
      artist_id: track.artistId ? String(track.artistId) : null,
      album_id: track.albumId ? String(track.albumId) : null,
      version: track.version || null,
      duration_seconds: Math.max(1, Math.round(duration)),
      listened_seconds: seconds,
      started_at: new Date(trackStartedAt || Date.now()).toISOString(),
      scrobbled_at: new Date(Math.max(Date.now(), trackStartedAt || 0)).toISOString()
    }).then(function (status) {
      if (generation !== playbackGeneration) return;
      if (status && status.error && root.console && typeof root.console.warn === 'function') {
        root.console.warn('La escucha quedó pendiente de sincronización con Sonaris Listen.', status.error);
      }
    }).catch(function (error) {
      if (generation !== playbackGeneration || savedSeconds !== seconds) return;
      savedSeconds = previous;
      listenRetryAfter = Date.now() + 5000;
      setMessage('No se pudo guardar la escucha: ' + error.message);
    });
  }

  function reportNowPlaying() {
    if (!currentTrack || !currentApi || nowPlayingSent) return;
    nowPlayingSent = true;
    var generation = playbackGeneration;
    currentApi.scrobble(currentTrack.id, trackStartedAt || Date.now(), false).catch(function (error) {
      if (generation !== playbackGeneration) return;
      setMessage('Navidrome no pudo actualizar la reproducción: ' + error.message);
    });
  }

  function showPlaybackError(error) {
    var detail = error && error.message ? error.message : String(error || 'Error desconocido');
    setPlayButton(false);
    setMessage('No se pudo reproducir: ' + detail);
  }

  var Preload = root.SonarisPreload || null;
  var PRELOAD_AHEAD = 3;
  var localKey = ''; // Copia precargada que está sonando.
  var preloadAt = 0;

  // Safari calcula a ojo la duración del AAC que convierte Navidrome (5:25 en una canción
  // de 3:34) y al saltar con currentTime cae en otro punto: el contador se pasaba del final.
  function clockOff() {
    var source = currentSource();
    return Boolean(source && source.transcoded && trackDuration() && isFinite(audio.duration) &&
      audio.duration > 0 && Math.abs(audio.duration + streamOffset - trackDuration()) > 3);
  }

  // La copia local no se puede pedir desde un segundo concreto: se suelta si hay red.
  function dropUnseekableLocal() {
    if (!localKey || !clockOff() || (root.navigator && root.navigator.onLine === false)) return false;
    dropLocal();
    return true;
  }

  function preloadKey(track, source) {
    return track.id + '|' + JSON.stringify(source.params);
  }

  // Por AirPlay la tele pide el audio por su cuenta: una copia local no le llega.
  function wireless() { return Boolean(audio.webkitCurrentPlaybackTargetIsWireless); }

  function estimatedBytes(track, source) {
    var kbps = source.transcoded ? Number(source.params.maxBitRate) || 1000 : Number(track.bitRate) || 1000;
    return kbps * 125 * (Number(track.duration) || 300);
  }

  function dropLocal() {
    Preload.drop(localKey);
    localKey = '';
  }

  // Las próximas de la cola, con la calidad que se usaría al reproducirlas.
  function syncPreload() {
    if (!Preload || !currentApi || queueIndex < 0) return;
    preloadAt = Date.now();
    var items = [];
    var api = currentApi;
    var seen = Object.create(null);
    var ahead = Quality.getState().preload && !wireless() ? PRELOAD_AHEAD : 0;
    for (var step = 1; step <= ahead; step += 1) {
      var index = queueIndex + step;
      if (index >= queue.length) {
        if (repeat !== 'all') break;
        index %= queue.length;
      }
      (function (track) {
        if (!track || !track.id || track === currentTrack) return;
        var source = Quality.sources(track, canPlayType)[0];
        var key = preloadKey(track, source);
        if (seen[key]) return;
        seen[key] = true;
        items.push({ key: key, bytes: estimatedBytes(track, source), url: function () {
          var params = {};
          Object.keys(source.params).forEach(function (name) { params[name] = source.params[name]; });
          return api.streamUrl(track.id, params);
        } });
      })(queue[index]);
    }
    Preload.sync(items);
  }

  function showSourceLabel() {
    if (!qualityLabel) return;
    var source = currentSource();
    qualityLabel.textContent = source ? source.label : '';
  }

  function streamAddress(trackId, source, offset) {
    var params = {};
    Object.keys(source.params).forEach(function (key) { params[key] = source.params[key]; });
    if (offset > 0) params.timeOffset = offset;
    return currentApi.streamUrl(trackId, params);
  }

  // Mientras Navidrome convierte una canción dice que no admite saltos y la manda
  // siempre desde el principio. Safari vuelve a pedir datos a media canción y pegaba
  // ese principio donde iba: la música se reiniciaba mientras la barra y la letra
  // seguían. Si al cargar aún se está convirtiendo, se descarga entera y se sigue
  // con esa copia.
  var settling = null;
  var settled = '';
  var standby = null;
  var checkingSeek = null;
  var needsRecovery = false;

  function clearSeekCheck() {
    if (checkingSeek) {
      root.clearTimeout(checkingSeek.timer);
      root.clearTimeout(checkingSeek.poll);
    }
    checkingSeek = null;
  }

  function rejectSeek(reason) {
    diagnostic('recovery.failed', { reason: reason, requested: positionSeconds,
      actual: audio.currentTime, duration: audio.duration }, 'warning');
    clearSeekCheck();
    pendingSeek = 0;
    loaded = false;
    needsRecovery = true;
    wantsPlaying = false;
    if (localKey) dropLocal();
    audio.pause();
    setPlayButton(false);
    setMessage('No se pudo recuperar el punto de la canción. Pulsa reproducir para reintentar.');
  }

  function containsTime(ranges, target) {
    for (var i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= target && target <= ranges.end(i)) return true;
    }
    return false;
  }

  function verifyPosition(target) {
    var token = loadToken;
    diagnostic('recovery.seek', { requested: target, source: currentSource().label });
    checkingSeek = { target: target, timer: root.setTimeout(function () {
      if (token === loadToken && checkingSeek) rejectSeek('salto agotado');
    }, 10000) };
  }

  function seekCopy() {
    if (!checkingSeek) return;
    root.clearTimeout(checkingSeek.poll);
    // WebKit puede emitir loadedmetadata y canplay con duración 0 y sin rangos.
    // En ese estado incluso seeked puede confirmar un salto que se quedó en cero.
    if (audio.seekable && (!audio.duration || !isFinite(audio.duration) ||
        !containsTime(audio.seekable, checkingSeek.target))) {
      checkingSeek.started = false;
      checkingSeek.poll = root.setTimeout(seekCopy, 100);
      return;
    }
    if (clockOff() || (isFinite(audio.duration) && audio.duration > 0 && audio.duration < checkingSeek.target)) {
      return rejectSeek('duración incompatible');
    }
    checkingSeek.started = true;
    pendingSeek = 0;
    try { audio.currentTime = checkingSeek.target; }
    catch (error) { return rejectSeek('salto rechazado'); }
    confirmSeek();
  }

  function confirmSeek() {
    if (!checkingSeek || !checkingSeek.started || audio.seeking) return;
    if (!isFinite(audio.currentTime) || Math.abs(audio.currentTime - checkingSeek.target) > 1) {
      rejectSeek('posición incorrecta');
      return;
    }
    diagnostic('recovery.confirmed', { requested: checkingSeek.target, actual: audio.currentTime });
    clearSeekCheck();
    if (wantsPlaying && !(sleepTimer && sleepTimer.check())) requestPlay(positionSeconds);
  }

  // Una reconexión no garantiza que el servidor haya aplicado timeOffset. Recuperar
  // desde una copia completa permite comprobar el salto en el propio elemento de audio.
  function recoverAudio(reason, pausedSeek) {
    var source = currentSource();
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    if ((!wantsPlaying && !pausedSeek) || !positionSeconds || !source.transcoded || !Preload || !root.fetch ||
        wireless() || playbackLocked || localKey) {
      loadAudio(positionSeconds, wantsPlaying);
      return;
    }
    var key = preloadKey(currentTrack, source);
    diagnostic('recovery.start', { reason: reason, requested: positionSeconds,
      standby: Boolean(standby && standby.key === key) });
    // Si la petición de rango ya devuelve el archivo entero, aprovechar esa descarga.
    var pending = settling && settling.key === key && settling.whole ? settling : null;
    if (pending) settling = null;
    else stopSettling();
    clearSeekCheck();
    clearResumeWatchdog();
    loadToken += 1;
    loaded = false;
    needsRecovery = true;
    audio.pause();
    if (standby && standby.key === key) {
      Preload.adopt(key, standby.blob);
      standby = null;
      loadAudio(positionSeconds, wantsPlaying);
      return;
    }
    var task = { key: key, recovery: true, controller: pending ? pending.controller :
      root.AbortController ? new root.AbortController() : null };
    settling = task;
    setMessage('Recuperando la canción…');
    function failed(message) {
      if (settling !== task) return;
      stopSettling();
      diagnostic('recovery.failed', { reason: message, requested: positionSeconds }, 'warning');
      if (wantsPlaying) scheduleRetry();
      else setMessage('No se pudo recuperar el punto. Pulsa reproducir para reintentar.');
    }
    task.timer = root.setTimeout(function () { failed('tiempo agotado'); }, 30000);
    var download = pending ? pending.whole : root.fetch(streamAddress(currentTrack.id, source, 0), {
      signal: task.controller ? task.controller.signal : undefined
    }).then(wholeSong);
    download.then(function (blob) {
      if (settling !== task) return;
      if (!validCopy(blob, currentTrack, source)) return failed('copia incompleta');
      if (sleepTimer && sleepTimer.check()) return;
      if (settling !== task) return;
      Preload.adopt(key, blob);
      stopSettling();
      loadAudio(positionSeconds, wantsPlaying);
    }).catch(function (error) { failed(error.name || 'descarga fallida'); });
  }

  function stopSettling() {
    if (settling && settling.recovery) root.clearTimeout(settling.timer);
    if (settling && settling.controller) settling.controller.abort();
    settling = null;
  }

  function wholeSong(response) {
    diagnostic('stream.http', { status: response.status, completeRequest: true,
      bytes: Number(response.headers && response.headers.get('content-length')) || 0 });
    var type = (response.headers && response.headers.get('content-type')) || '';
    if (!response.ok || /json|xml|text/i.test(type)) throw new Error('Respuesta sin audio');
    if (response.status !== 200) throw new Error('Respuesta parcial');
    var bytes = response.headers && Number(response.headers.get('content-length'));
    return response.blob().then(function (blob) {
      if (bytes > 0 && blob.size !== bytes) throw new Error('Descarga incompleta');
      return blob;
    });
  }

  function validCopy(blob, track, source) {
    return blob && blob.size > 0 && blob.size >= estimatedBytes(track, source) * 0.4;
  }

  function settleStream(keepSource) {
    var track = currentTrack;
    var source = currentSource();
    var key = preloadKey(track, source);
    diagnostic('settleStream() ejecutado', { trackId: track && track.id, source: source && source.label,
      transcoded: Boolean(source && source.transcoded), positionSeconds: positionSeconds,
      currentSrc: diagnosticSource(audio.currentSrc || audio.src) });
    if (settling && settling.key !== key) stopSettling();
    if (!Preload || !root.fetch || !source.transcoded || localKey || wireless() || settling || settled === key) return;
    var task = { key: key, controller: root.AbortController ? new root.AbortController() : null };
    var signal = task.controller ? task.controller.signal : undefined;
    var url = streamAddress(track.id, source, 0);
    settling = task;
    root.fetch(url, { headers: { Range: 'bytes=0-1' }, signal: signal }).then(function (response) {
      diagnostic('settleStream respuesta', { status: response.status, trackId: track && track.id,
        rangeOffset: streamOffset });
      // Sin 206 la respuesta es la canción entera, según se va convirtiendo.
      var contentRange = response.headers && response.headers.get('content-range');
      if (response.status !== 206) {
        task.whole = wholeSong(response);
        return task.whole;
      }
      if (contentRange && !/^bytes 0-1\/\d+$/i.test(contentRange)) {
        return root.fetch(url, { signal: signal }).then(wholeSong);
      }
      // Ya convertida: solo molesta si suena una conversión empezada a media canción.
      return streamOffset ? root.fetch(url, { signal: signal }).then(wholeSong) : null;
    }).then(function (blob) {
      if (settling !== task) return;
      settling = null;
      // Una copia mucho más corta de lo esperado está cortada.
      if (!validCopy(blob, track, source)) {
        if (blob) diagnostic('settleStream copia incompleta', { bytes: blob.size }, 'warning');
        return;
      }
      if (currentTrack !== track || !loaded || audio.ended || localKey || wireless() ||
          preloadKey(track, currentSource()) !== key) return;
      settled = key;
      // Si la descarga termina tarde, conservarla para un corte sin interrumpir
      // una reproducción que ya avanza con normalidad desde el principio.
      if (keepSource || (!streamOffset && !audio.paused && !audio.error && !reloading && positionSeconds > 10 &&
          audio.readyState >= 3)) {
        standby = { key: key, blob: blob };
        diagnostic('settleStream copia en reserva', { positionSeconds: positionSeconds, bytes: blob.size });
        return;
      }
      diagnostic('settleStream reemplaza fuente', { trackId: track.id, currentTime: currentPosition(),
        duration: getDuration(), midTrack: currentPosition() > 5 && currentPosition() < getDuration() - 5,
        from: diagnosticSource(audio.currentSrc || audio.src), to: 'blob:' });
      Preload.adopt(key, blob);
      // Solo si suena ahora: una llamada o quitar el Bluetooth pausan sin tocar wantsPlaying.
      loadAudio(positionSeconds, !audio.paused);
    }).catch(function (error) {
      diagnostic('settleStream error', { trackId: track && track.id, positionSeconds: positionSeconds,
        error: error && error.name || 'Error', message: error && error.message || '' }, 'warning');
      if (settling === task) settling = null;
    });
  }

  // startAt en segundos. Solo AirPlay y la reproducción sincronizada conservan timeOffset.
  function loadAudio(startAt, autoplay, earlyHandoff) {
    var source = currentSource();
    clearSeekCheck();
    if (settling && settling.recovery) stopSettling();
    needsRecovery = false;
    loadToken += 1;
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    loaded = true;
    startAt = Math.max(0, Number(startAt) || 0);
    var key = preloadKey(currentTrack, source);
    var local = Preload && !wireless() ? Preload.take(key) : null;
    if (standby && standby.key !== key) standby = null;
    localKey = local ? key : '';
    // En reproducción directa nunca sumar una posición que el servidor podría ignorar.
    var direct = !wireless() && !playbackLocked && !synchronizedPlayback;
    if (direct && startAt > 0 && !local && source.transcoded && Preload && root.fetch) {
      positionSeconds = startAt;
      wantsPlaying = autoplay;
      return recoverAudio('salto sin rango', !autoplay);
    }
    var whole = direct || Boolean(local) || !source.transcoded;
    streamOffset = whole ? 0 : Math.floor(startAt);
    pendingSeek = whole ? startAt : 0;
    reloading = startAt > 0;
    lastObservedPosition = null;
    wantsPlaying = autoplay;
    // Mientras carga, la posición es la pedida: Ritmo no debe ver un 0 y volver a saltar.
    positionSeconds = startAt;
    loadStartAt = startAt;
    loadStartedAt = Date.now();
    clearResumeWatchdog();
    audio.preload = 'auto';
    var previousSource = diagnosticSource(audio.currentSrc || audio.src);
    var overlap = mix && mix.prepare(audio, currentTrack, swapAudio, direct, earlyHandoff);
    var nextSource = overlap ? audio.src : local || streamAddress(currentTrack.id, source, streamOffset);
    if (!overlap) audio.src = nextSource;
    else {
      activeSeconds = overlap;
      listenedSeconds = overlap;
      connectPlaying = true;
      connectStartedAt = Date.now() - Math.round(overlap * 1000);
      startAt = overlap;
      positionSeconds = overlap;
    }
    diagnostic('audio.src cambio', { trackId: currentTrack && currentTrack.id, from: previousSource,
      to: diagnosticSource(nextSource), positionSeconds: startAt, offset: streamOffset, source: source.label,
      autoplay: Boolean(autoplay) });
    settleStream(Boolean(overlap));
    showSourceLabel();
    if (direct && startAt > 0 && !overlap) {
      verifyPosition(startAt);
      audio.load();
      if (!autoplay) setPlayButton(false);
      return;
    }
    if (!autoplay) {
      audio.load();
      setPlayButton(false);
      setMessage('');
      return;
    }
    requestPlay(startAt, Boolean(overlap));
  }

  function clearResumeWatchdog() {
    if (resumeWatchdog !== null) root.clearTimeout(resumeWatchdog);
    resumeWatchdog = null;
  }

  function requestPlay(startAt, overlapActive) {
    var token = loadToken;
    if (Media) Media.prepare();
    diagnostic('play() llamada', { label: 'reproducción', positionSeconds: startAt,
      srcKind: diagnosticSource(audio.currentSrc || audio.src) });
    var playPromise;
    try {
      // El audio del fundido ya está en marcha salvo que iOS lo haya pausado.
      playPromise = overlapActive && !audio.paused ? Promise.resolve() : audio.play();
    } catch (error) {
      diagnostic('play() rechazada', { label: 'reproducción', error: error && error.name || 'Error',
        message: error && error.message || '' }, 'warning');
      throw error;
    }
    playPromise.then(function () {
      if (token !== loadToken) {
        diagnostic('play() resuelta', { label: 'reproducción', stale: true, currentTime: currentPosition() });
        return;
      }
      clearResumeWatchdog();
      var sync = synchronizedPlayback;
      synchronizedPlayback = null;
      if (sync) {
        // El audio arranca donde se pidió; si la carga tardó más de 2 s, se recupera ese retraso.
        var wanted = syncPosition(sync);
        if (sync.isPlaying && wanted - sync.startedAt > 2) seekMedia(wanted);
        if (!sync.isPlaying) {
          wantsPlaying = false;
          audio.pause();
        }
      }
      if (!clockStarted) {
        clockStarted = true;
        startPlaybackClock(startAt);
        if (overlapActive) trackHadSeek = false;
        reportNowPlaying();
      }
      setPlayButton(!sync || sync.isPlaying);
      setMessage('');
      diagnostic('play() resuelta', { label: 'reproducción', currentTime: currentPosition() });
    }).catch(function (error) {
      if (token !== loadToken) {
        diagnostic('play() rechazada', { label: 'reproducción', stale: true,
          error: error && error.name || 'Error', message: error && error.message || '' }, 'warning');
        return;
      }
      clearResumeWatchdog();
      // AbortError: una pausa u otra carga interrumpió el arranque. No es un fallo.
      if (error && error.name === 'AbortError') {
        if (audio.paused) setPlayButton(false);
        diagnostic('play() rechazada', { label: 'reproducción', error: error.name, message: error.message || '' }, 'warning');
        return;
      }
      if (error && error.name === 'NotAllowedError') {
        // Un invitado de Ritmo necesita su botón para dar el toque que exige Safari.
        if (playbackLocked) {
          wantsPlaying = false;
          setHeld(true);
        }
        setPlayButton(false);
        setMessage('Toca reproducir para continuar');
        diagnostic('play() rechazada', { label: 'reproducción', error: error.name,
          message: error.message || '' }, 'warning');
        return;
      }
      // Un formato rechazado llega también como evento «error», que prueba el siguiente.
      if (!error || error.name !== 'NotSupportedError') showPlaybackError(error);
      diagnostic('play() rechazada', { label: 'reproducción', error: error && error.name || 'Error',
        message: error && error.message || '' }, 'warning');
    });
  }

  // Tras una pausa larga iPadOS puede soltar la conexión y dejar play() sin responder:
  // se vuelve a pedir la canción desde el mismo punto.
  function playElement() {
    var token = loadToken;
    clearResumeWatchdog();
    resumeWatchdog = root.setTimeout(function () {
      resumeWatchdog = null;
      // En pausa = la interrumpió alguien (llamada, auriculares): no se insiste.
      if (token === loadToken && loaded && wantsPlaying && !audio.paused) recoverAudio('reanudación bloqueada');
    }, RESUME_TIMEOUT_MS);
    requestPlay(positionSeconds);
  }

  // Salta dentro de lo descargado o vuelve a pedir la canción desde ese segundo.
  function seekMedia(target) {
    var source = currentSource();
    dropUnseekableLocal();
    // Un rango anunciado no garantiza que el salto se complete. Esperar a seeked.
    if (source && audio.seekable && !wireless() && !playbackLocked && !streamOffset &&
        (!source.transcoded || localKey || (!clockOff() && containsTime(audio.seekable, target)))) {
      positionSeconds = target;
      clearResumeWatchdog();
      verifyPosition(target);
      audio.pause();
      seekCopy();
      return;
    }
    if (!source || !source.transcoded || localKey) {
      if (audio.duration) audio.currentTime = Math.max(0, target);
      else pendingSeek = Math.max(0, target);
      return;
    }
    var relative = target - streamOffset;
    var ranges = clockOff() ? null : audio.seekable;
    for (var index = 0; ranges && index < ranges.length; index += 1) {
      if (relative >= ranges.start(index) && relative <= ranges.end(index) &&
          isFinite(ranges.end(index))) {
        audio.currentTime = relative;
        return;
      }
    }
    loadAudio(target, !audio.paused || wantsPlaying);
  }

  function canPlayType(type) {
    return typeof audio.canPlayType === 'function' ? audio.canPlayType(type) : '';
  }

  // Cambia de calidad sin perder el punto de la canción.
  function applyQuality() {
    if (!currentTrack || !currentApi) return false;
    var next = Quality.sources(currentTrack, canPlayType);
    var source = currentSource();
    if (source && JSON.stringify(source.params) === JSON.stringify(next[0].params)) return false;
    diagnostic('quality.change', { previous: source && source.label, next: next[0].label,
      deferred: Boolean(loaded && localKey && !audio.error), positionSeconds: positionSeconds });
    // Conservar la copia que está sonando. La siguiente canción leerá la nueva calidad.
    if (loaded && localKey && !audio.error) return false;
    var playing = loaded && (!audio.paused || wantsPlaying);
    var position = positionSeconds;
    sourceList = next;
    sourceIndex = 0;
    if (settling && settling.recovery && !wantsPlaying) {
      stopSettling();
      needsRecovery = true;
      showSourceLabel();
      return true;
    }
    if ((needsRecovery && wantsPlaying) || (loaded && playing && !localKey && position > 0)) {
      wantsPlaying = true;
      recoverAudio('cambio de calidad');
    } else if (loaded) loadAudio(position, playing);
    else showSourceLabel();
    return true;
  }

  // true si lo que suena no es lo que pide el ajuste actual.
  function qualityPending() {
    if (!loaded || !currentTrack) return false;
    var wanted = Quality.sources(currentTrack, canPlayType)[0];
    return JSON.stringify(currentSource().params) !== JSON.stringify(wanted.params);
  }

  function scheduleRetry() {
    if (retryTimer !== null) return;
    stopSettling();
    var delays = [1000, 3000, 8000, 15000];
    if (retryCount >= delays.length) {
      setPlayButton(false);
      setMessage('Sin conexión con el servidor. Toca reproducir para reintentar.');
      loaded = false;
      retryCount = 0;
      emitState(true);
      return;
    }
    setMessage('Reconectando…');
    diagnostic('network.retry programado', { retry: retryCount + 1, delayMs: delays[retryCount],
      positionSeconds: positionSeconds, online: root.navigator ? root.navigator.onLine : null });
    retryTimer = root.setTimeout(retryNow, delays[retryCount]);
    retryCount += 1;
  }

  function retryNow() {
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    diagnostic('network.retry ejecutado', { positionSeconds: positionSeconds,
      online: root.navigator ? root.navigator.onLine : null });
    if (sleepTimer) sleepTimer.check();
    if (currentTrack && wantsPlaying) recoverAudio('reconexión');
  }

  // Pasa a la siguiente; tras tres fallos seguidos se para, que no es cosa de una canción.
  function skipBroken() {
    var hasNext = pendingQueue.length > 0 || repeat === 'all';
    if (playbackLocked || !wantsPlaying || !hasNext || failedInARow >= 3) return false;
    failedInARow += 1;
    var broken = currentTrack.title || 'Canción sin título';
    next(false);
    if (root.SonarisShell) root.SonarisShell.toast('No se pudo reproducir «' + broken + '»: se pasa a la siguiente');
    return true;
  }

  function handleAudioError() {
    if (loaded && currentTrack && mix && mix.fallback()) {
      loadAudio(currentPosition() || 0, wantsPlaying);
      return;
    }
    if (!currentTrack || !loaded) return;
    if (checkingSeek && localKey) return rejectSeek('error en la copia');
    clearSeekCheck();
    var code = audio.error ? audio.error.code : 0;
    var source = currentSource();
    var offline = root.navigator && root.navigator.onLine === false;
    diagnostic('stream.error', { trackId: currentTrack.id, code: code,
      message: audio.error && audio.error.message || '', source: source && source.label,
      transcoded: Boolean(source && source.transcoded), offline: Boolean(offline),
      currentTime: currentPosition() }, 'warning');
    if (source && source.transcoded && trackDuration() && positionSeconds > trackDuration() - 3) {
      completeTrack();
      return;
    }
    // La copia precargada no se deja reproducir: se pide al servidor como siempre.
    if (localKey) {
      dropLocal();
      recoverAudio('error local');
    } else if (code === 2 || offline) {
      if (Quality.reportStall()) {
        diagnostic('quality.automatic', { source: currentSource().label, positionSeconds: positionSeconds });
        sourceList = Quality.sources(currentTrack, canPlayType);
        sourceIndex = 0;
      }
      scheduleRetry();
    } else if ((code === 3 || code === 4) && sourceIndex + 1 < sourceList.length) {
      sourceIndex += 1;
      setMessage('Probando otro formato (' + currentSource().label + ')…');
      recoverAudio('cambio de formato');
    } else if (!skipBroken()) {
      showPlaybackError(new Error('Error de audio ' + code));
    }
  }

  // Antes de terminar: se comprueba la red y se prepara la siguiente canción.
  function prepareNext() {
    if (prepared) return;
    prepared = true;
    var upcoming = queue[queueIndex + 1];
    var api = currentApi;
    Quality.refresh(false).then(function () {
      if (!upcoming || api !== currentApi) return;
      var source = Quality.sources(upcoming, canPlayType)[0];
      if (source.transcoded) {
        Quality.warm(upcoming.id + JSON.stringify(source.params), streamAddress(upcoming.id, source, 0));
      }
    });
  }

  function updateTrackDisplay(track) {
    var trackTitle = track.title || 'Canción sin título';
    title.textContent = trackTitle;
    title.setAttribute('aria-label', 'Abrir Canción actual: ' + trackTitle);
    cover.setAttribute('aria-label', 'Abrir Canción actual: ' + trackTitle);
    artist.textContent = track.artist || '';
    artist.hidden = !track.artist;
    artist.disabled = !track.artistId;
    album.textContent = track.album || '';
    album.hidden = !track.album;
    album.disabled = !track.albumId;
    fullArtist.textContent = track.artist || '';
    fullArtist.hidden = !track.artist;
    fullArtist.disabled = !track.artistId;
    fullAlbum.textContent = track.album || '';
    fullAlbum.hidden = !track.album;
    fullAlbum.disabled = !track.albumId;
    var coverArt = track.coverArt || track.albumId;
    setCoverImage(cover, coverArt, 160);
    setCoverImage(fullCover, coverArt, 700);
    if (Media) {
      Media.setTrack(track.id ? track : null, coverArt && currentApi ? [96, 256, 512].map(function (size) {
        return { src: currentApi.coverUrl(coverArt, size), size: size };
      }) : []);
    }
    document.getElementById('full-player-title').textContent = track.title || 'Canción sin título';
    lyricsContent.textContent = '';
  }

  function refreshQueueState() {
    queue = currentQueueEntry ? [currentQueueEntry.track] : [];
    pendingQueue.forEach(function (entry) { queue.push(entry.track); });
    queueIndex = currentQueueEntry ? 0 : -1;
  }

  function makeQueueEntries(tracks) {
    return (tracks || []).map(function (track, index) {
      return { id: ++queueEntryId, track: track, sourceIndex: index };
    });
  }

  function shuffleEntries(entries) {
    var shuffled = entries.slice();
    for (var index = shuffled.length - 1; index > 0; index -= 1) {
      var randomIndex = Math.floor(Math.random() * (index + 1));
      var value = shuffled[index];
      shuffled[index] = shuffled[randomIndex];
      shuffled[randomIndex] = value;
    }
    return shuffled;
  }

  function orderEntriesByTemplate(template, entries) {
    var remaining = entries.slice();
    var ordered = [];
    (template || []).forEach(function (entry) {
      for (var index = 0; index < remaining.length; index += 1) {
        if (remaining[index].id !== entry.id) continue;
        ordered.push(remaining.splice(index, 1)[0]);
        break;
      }
    });
    return ordered.concat(remaining);
  }

  function queueEntryIds(entries) {
    var ids = Object.create(null);
    (entries || []).forEach(function (entry) { ids[entry.id] = true; });
    return ids;
  }

  function rememberPlayed(entry) {
    if (!entry || playedQueueEntries.some(function (played) { return played.id === entry.id; })) return;
    playedQueueEntries.push(entry);
  }

  function collectPendingFromOriginal() {
    var candidates = pendingQueue.slice();
    var queuedIds = queueEntryIds(candidates);
    var playedIds = queueEntryIds(playedQueueEntries);
    var removedIds = queueEntryIds(removedQueueEntries);
    originalQueue.forEach(function (entry) {
      if (currentQueueEntry && entry.id === currentQueueEntry.id) return;
      if (queuedIds[entry.id] || playedIds[entry.id] || removedIds[entry.id]) return;
      candidates.push(entry);
      queuedIds[entry.id] = true;
    });
    return candidates;
  }

  function pendingInCollectionOrder() {
    var pending = collectPendingFromOriginal();
    var currentSourceIndex = currentQueueEntry ? currentQueueEntry.sourceIndex : null;
    if (currentSourceIndex === null || currentSourceIndex < 0) {
      return orderEntriesByTemplate(originalQueue, pending);
    }

    var wrapsPlaylist = repeat === 'all';
    pending = pending.filter(function (entry) {
      if (entry.sourceIndex === null) return true;
      return entry.sourceIndex > currentSourceIndex ||
        (wrapsPlaylist && entry.sourceIndex < currentSourceIndex);
    });
    var template = originalQueue.slice(currentSourceIndex + 1);
    if (wrapsPlaylist) template = template.concat(originalQueue.slice(0, currentSourceIndex));
    return orderEntriesByTemplate(template, pending);
  }

  function repeatCycleEntries() {
    var removedIds = queueEntryIds(removedQueueEntries);
    var entries;
    if (shuffle) {
      entries = previousQueueEntries.concat(currentQueueEntry ? [currentQueueEntry] : []);
    } else {
      entries = originalQueue.slice();
      var knownIds = queueEntryIds(entries);
      previousQueueEntries.concat(currentQueueEntry ? [currentQueueEntry] : []).forEach(function (entry) {
        if (entry.sourceIndex !== null || knownIds[entry.id]) return;
        entries.push(entry);
        knownIds[entry.id] = true;
      });
    }
    return entries.filter(function (entry) { return !removedIds[entry.id]; });
  }
  var queueRevision = 0;
  function notifyQueue(earlyHandoff) {
    if (mix && !earlyHandoff && !audio.ended) mix.cancel();
    queueRevision += 1;
    refreshQueueState();
    if (queueListener) queueListener(pendingQueue.map(function (entry) { return entry.track; }), -1);
    emitState(true);
  }

  function notifyPlayback() {
    if (playbackListener) playbackListener(currentTrack, recentTracks.slice());
  }

  function notifyLyrics() {
    if (!lyricsListener) return;
    lyricsListener({
      track: currentTrack,
      lines: currentLyrics ? currentLyrics.lines : [],
      activeIndex: activeLyricIndex,
      plainLyrics: plainLyrics,
      status: lyricsStatus
    });
  }

  // Deja una canción lista en pantalla sin descargar nada todavía.
  function prepareTrack(track, syncState) {
    saveListenTime();
    playbackGeneration += 1;
    currentTrack = track;
    synchronizedPlayback = syncState || null;
    nowPlayingSent = false;
    trackFinished = false;
    scrobbled = false;
    scrobblePending = false;
    nextScrobbleAttempt = 0;
    trackStartedAt = 0;
    clockStarted = false;
    listenedSeconds = 0;
    lastObservedPosition = null;
    pausedPosition = null;
    lastObservedAt = 0;
    trackHadSeek = false;
    connectPlaying = false;
    connectWaiting = Boolean(syncState && syncState.waitForSource);
    var relay = syncState && syncState.connect;
    connectStartedAt = relay && Number(relay.started) || 0;
    listenEventId = relay ? relay.event : createEventId();
    activeSeconds = 0;
    activePosition = null;
    savedSeconds = 0;
    if (relay) {
      activeSeconds = Number(relay.active) || 0;
      savedSeconds = Number(relay.saved) || 0;
      listenedSeconds = Number(relay.listened) || 0;
      scrobbled = Boolean(relay.scrobbled);
    }
    listenRetryAfter = 0;
    activeSeekBar = null;
    prepared = false;
    handedOff = false;
    resumeAttempts = 0;
    resumedFrom = 0;
    retryCount = 0;
    streamOffset = 0;
    settled = '';
    standby = null;
    needsRecovery = false;
    clearSeekCheck();
    stopSettling();
    sourceList = Quality.sources(track, canPlayType);
    sourceIndex = 0;
    var diagnosticTrackSource = currentSource();
    diagnostic('track.change', { id: track && track.id, title: track && track.title,
      source: diagnosticTrackSource && diagnosticTrackSource.transcoded ? 'transcodificada' : 'original',
      format: diagnosticTrackSource && (diagnosticTrackSource.params.format || diagnosticTrackSource.label),
      queuePosition: { index: queueIndex >= 0 ? queueIndex + 1 : null, total: queue.length } });
    if (track.id && (!recentTracks.length || recentTracks[0].id !== track.id)) {
      recentTracks.unshift(track);
      if (recentTracks.length > 12) recentTracks.length = 12;
    }
    notifyPlayback();
    positionSeconds = 0;
    bar.hidden = false;
    updateTrackDisplay(track);
    loadLyrics(track, playbackGeneration);
    paintProgress(0, track.duration);
  }

  function paintProgress(position, duration) {
    duration = Math.max(0, Number(duration) || 0);
    var percent = duration ? Math.min(100, position / duration * 100) : 0;
    seekBar.value = String(Math.round(percent * 10));
    fullSeekBar.value = seekBar.value;
    seekBar.style.setProperty('--seek-progress', percent + '%');
    fullSeekBar.style.setProperty('--seek-progress', percent + '%');
    timeLabel.textContent = clock(duration);
    elapsedLabel.textContent = clock(position);
    document.getElementById('full-elapsed').textContent = clock(position);
    document.getElementById('full-duration').textContent = clock(duration);
  }

  // Posición actual del anfitrión según el estado recibido, sumando lo que ha tardado en usarse.
  function syncPosition(sync) {
    var waited = sync.isPlaying ? Math.max(0, Date.now() - sync.createdAt) / 1000 : 0;
    return sync.positionSeconds + waited;
  }
  function syncStartPosition(sync) {
    if (!sync) return 0;
    sync.startedAt = syncPosition(sync);
    return sync.startedAt;
  }

  function startTrack(track, syncState, earlyHandoff) {
    // Sin sesión (aún no se ha reproducido nada o ya se desconectó) no hay de dónde pedir el audio.
    if (!track || !currentApi) return;
    prepareTrack(track, syncState);
    syncRef = syncState ? { position: syncState.positionSeconds, at: syncState.createdAt || Date.now(), playing: syncState.isPlaying } : null;
    setSyncRate(1);
    // Un invitado parado no descarga nada: se pedirá cuando toque reproducir.
    if (held && syncState) {
      loadToken += 1;
      loaded = false;
      pause();
      positionSeconds = syncStartPosition(syncState);
      paintProgress(positionSeconds, trackDuration());
      setMessage('');
      emitState(true);
      return;
    }
    setMessage('Preparando reproducción…');
    // Con el temporizador cumplido se carga la canción, pero no suena sola.
    // En Ritmo se pide el audio ya desde el punto del anfitrión: pedirlo desde 0 y saltar después
    // reconecta el audio (AAC) y deja un hueco sin sonido.
    loadAudio(syncStartPosition(syncState), !held, earlyHandoff);
    emitState(true);
  }

  // Quien pide música a mano anula un temporizador ya cumplido.
  function userIntent() {
    failedInARow = 0;
    setHeld(false);
    if (sleepTimer) sleepTimer.userPlay();
  }

  function play(track, api) {
    playQueue([track], api, 0);
  }

  function playQueue(tracks, api, startIndex, shuffleFromBeginning) {
    if (playbackLocked || !api) return;
    userIntent();
    currentApi = api;
    originalQueue = makeQueueEntries(tracks);
    if (!originalQueue.length) {
      currentQueueEntry = null;
      pendingQueue = [];
      previousQueueEntries = [];
      playedQueueEntries = [];
      removedQueueEntries = [];
      notifyQueue();
      return;
    }

    var requestedIndex = Math.max(0,
      Math.min(Math.floor(Number(startIndex) || 0), originalQueue.length - 1));
    var randomizedStart = Boolean(shuffleFromBeginning && shuffle);
    if (randomizedStart) {
      var firstRun = shuffleEntries(originalQueue);
      currentQueueEntry = firstRun[0];
      pendingQueue = firstRun.slice(1);
      previousQueueEntries = [];
    } else {
      currentQueueEntry = originalQueue[requestedIndex];
      previousQueueEntries = (shuffle || repeat === 'all') ? [] : originalQueue.slice(0, requestedIndex);
      pendingQueue = [];
    }
    playedQueueEntries = [currentQueueEntry];
    removedQueueEntries = [];
    if (!randomizedStart) {
      pendingQueue = shuffle ? shuffleEntries(originalQueue.filter(function (entry) {
        return entry.id !== currentQueueEntry.id;
      })) : pendingInCollectionOrder();
    }
    notifyQueue();
    startTrack(currentQueueEntry.track);
  }

  function playShuffledQueue(tracks, api) {
    if (playbackLocked || !api) return;
    shuffle = true;
    setShuffleButton(true);
    playQueue(tracks, api, 0, true);
  }

  function next(manual) {
    if (playbackLocked) return;
    if (manual) userIntent();
    if (repeat === 'one' && !manual && currentQueueEntry) {
      startTrack(currentQueueEntry.track);
      return;
    }
    if (pendingQueue.length) {
      if (currentQueueEntry) previousQueueEntries.push(currentQueueEntry);
      currentQueueEntry = pendingQueue.shift();
      rememberPlayed(currentQueueEntry);
      // En la PWA oculta el relevo automático precede a ended. Mantener el
      // segundo elemento hasta comprobar que corresponde a esta entrada.
      var earlyHandoff = !manual && handedOff;
      notifyQueue(earlyHandoff);
      startTrack(currentQueueEntry.track, null, earlyHandoff);
      return;
    }
    if (repeat === 'all') {
      var cycle = repeatCycleEntries();
      if (cycle.length) {
        currentQueueEntry = cycle[0];
        pendingQueue = cycle.slice(1);
        previousQueueEntries = [];
        playedQueueEntries = [currentQueueEntry];
        notifyQueue();
        startTrack(currentQueueEntry.track);
        return;
      }
    }
    pause();
    setMessage('Reproducción finalizada');
  }

  function previous() {
    if (playbackLocked || (!currentQueueEntry && !pendingQueue.length)) return;
    userIntent();
    if (positionSeconds > 3) {
      seek(0);
      return;
    }
    if (previousQueueEntries.length) {
      var previousEntry = previousQueueEntries.pop();
      if (currentQueueEntry) pendingQueue.unshift(currentQueueEntry);
      currentQueueEntry = previousEntry;
      rememberPlayed(currentQueueEntry);
      notifyQueue();
      startTrack(currentQueueEntry.track);
      return;
    }
    if (repeat === 'all' && currentQueueEntry) {
      var cycle = repeatCycleEntries();
      if (cycle.length > 1) {
        currentQueueEntry = cycle[cycle.length - 1];
        pendingQueue = cycle.slice(0, -1);
        previousQueueEntries = [];
        playedQueueEntries = [currentQueueEntry];
        notifyQueue();
        startTrack(currentQueueEntry.track);
        return;
      }
    }
    if (!currentQueueEntry) {
      if (pendingQueue.length) {
        pendingQueue.unshift(pendingQueue.pop());
        notifyQueue();
      }
      return;
    }
    seek(0);
  }

  function finishTrack() {
    var hasNext = pendingQueue.length > 0 || repeat === 'all';
    var timerState = sleepTimer && sleepTimer.getState();
    if (sleepTimer && sleepTimer.trackEnded()) {
      setHeld(true);
      wantsPlaying = false;
      setPlayButton(false);
      setMessage('Temporizador: reproducción detenida');
      if (timerState && timerState.endOfTrack && hasNext && repeat !== 'one' && !playbackLocked) cue(pendingQueue.length ? 1 : 0);
      return;
    }
    if (repeat === 'one' && currentQueueEntry) {
      startTrack(currentQueueEntry.track);
      return;
    }
    if (pendingQueue.length || repeat === 'all') {
      next(false);
      return;
    }
    trackFinished = true;
    setPlayButton(false);
    setMessage('Reproducción finalizada');
    emitState(true);
  }

  function completeTrack() {
    maybeScrobble(positionSeconds, getDuration(), true);
    finishTrack();
  }

  function cue(index) {
    if (index > 0 && index <= pendingQueue.length) {
      if (currentQueueEntry) previousQueueEntries.push(currentQueueEntry);
      currentQueueEntry = pendingQueue.splice(index - 1, 1)[0];
      rememberPlayed(currentQueueEntry);
    } else if (index === 0 && repeat === 'all') {
      var cycle = repeatCycleEntries();
      if (cycle.length) {
        currentQueueEntry = cycle[0];
        pendingQueue = cycle.slice(1);
        previousQueueEntries = [];
        playedQueueEntries = [currentQueueEntry];
      }
    }
    if (!currentQueueEntry) return;
    notifyQueue();
    prepareTrack(currentQueueEntry.track);
    loaded = false;
    wantsPlaying = false;
    audio.pause();
    setPlayButton(false);
    emitState(true);
  }

  function jumpTo(index) {
    if (playbackLocked || index < 0 || index >= pendingQueue.length) return;
    userIntent();
    if (currentQueueEntry) previousQueueEntries.push(currentQueueEntry);
    currentQueueEntry = pendingQueue.splice(index, 1)[0];
    rememberPlayed(currentQueueEntry);
    notifyQueue();
    startTrack(currentQueueEntry.track);
  }

  function addToQueue(track) {
    if (playbackLocked) return;
    pendingQueue.push({ id: ++queueEntryId, track: track, sourceIndex: null });
    notifyQueue();
  }

  function insertNext(track) {
    if (playbackLocked || !track) return;
    pendingQueue.unshift({ id: ++queueEntryId, track: track, sourceIndex: null });
    notifyQueue();
  }

  function removeFromQueue(index) {
    if (playbackLocked || index < 0 || index >= pendingQueue.length) return;
    var removedEntry = pendingQueue.splice(index, 1)[0];
    if (removedEntry.sourceIndex !== null) removedQueueEntries.push(removedEntry);
    notifyQueue();
  }

  function moveInQueue(from, to) {
    if (playbackLocked || from < 0 || from >= pendingQueue.length ||
        to < 0 || to >= pendingQueue.length || from === to) return;
    var moved = pendingQueue.splice(from, 1)[0];
    pendingQueue.splice(to, 0, moved);
    notifyQueue();
  }

  function setShuffle(enabled) {
    if (playbackLocked) return;
    var nextShuffle = Boolean(enabled);
    if (nextShuffle !== shuffle) {
      shuffle = nextShuffle;
      if (shuffle) {
        var playedIds = queueEntryIds(playedQueueEntries);
        previousQueueEntries = previousQueueEntries.filter(function (entry) { return playedIds[entry.id]; });
        pendingQueue = shuffleEntries(collectPendingFromOriginal());
      } else {
        pendingQueue = pendingInCollectionOrder();
        var played = queueEntryIds(playedQueueEntries);
        previousQueueEntries = previousQueueEntries.filter(function (entry) { return played[entry.id]; });
      }
      notifyQueue();
    }
    setShuffleButton(shuffle);
  }

  function setShuffleButton(enabled) {
    shuffleButton.classList[enabled ? 'add' : 'remove']('is-active');
    shuffleButton.setAttribute('aria-pressed', String(enabled));
    shuffleButton.setAttribute('aria-label', enabled ? 'Desactivar aleatorio' : 'Activar aleatorio');
    shuffleButton.setAttribute('title', enabled ? 'Desactivar aleatorio' : 'Activar aleatorio');
  }

  function cycleRepeat() {
    if (playbackLocked) return;
    repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
    if (!shuffle) {
      pendingQueue = pendingInCollectionOrder();
      notifyQueue();
    }
    paintRepeat();
  }

  function paintRepeat() {
    repeatOneMark.hidden = repeat !== 'one';
    repeatButton.classList[repeat !== 'off' ? 'add' : 'remove']('is-active');
    repeatButton.setAttribute('aria-pressed', String(repeat !== 'off'));
    repeatButton.setAttribute('aria-label', repeat === 'one' ? 'Repetir canción' :
      repeat === 'all' ? 'Repetir playlist' : 'Repetición desactivada');
    repeatButton.setAttribute('title', repeat === 'one' ? 'Repetir canción' :
      repeat === 'all' ? 'Repetir playlist' : 'Repetición desactivada');
  }

  function resume() {
    // Un invitado de Ritmo solo puede reanudar tras su propio temporizador.
    if ((playbackLocked && !held) || !currentTrack || !currentApi) return;
    userIntent();
    wantsPlaying = true;
    if (trackFinished) {
      // Tras acabar la última canción hay que empezar una escucha nueva, no reanudar la vieja.
      startTrack(currentTrack);
      return;
    }
    if (checkingSeek || (settling && settling.recovery)) return;
    if (needsRecovery || (loaded && audio.error && positionSeconds > 0)) {
      retryCount = 0;
      return recoverAudio('reintento manual');
    }
    if (!loaded || audio.error) {
      // La calidad puede haber cambiado desde que la canción quedó preparada.
      if (!loaded) {
        sourceList = Quality.sources(currentTrack, canPlayType);
        sourceIndex = 0;
      }
      retryCount = 0;
      loadAudio(positionSeconds, true);
      return;
    }
    playElement();
  }

  function pause() {
    wantsPlaying = false;
    if (settling && settling.recovery) stopSettling();
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    clearResumeWatchdog();
    audio.pause();
    setPlayButton(false);
  }

  function toggle() {
    if (!currentTrack) return;
    if ((loaded && !audio.paused) || (wantsPlaying && (checkingSeek || (settling && settling.recovery)))) {
      if (!playbackLocked) pause();
    } else resume();
  }

  function seek(value) {
    var fraction = Math.max(0, Math.min(1000, Number(value) || 0)) / 1000;
    seekToPosition(getDuration() * fraction);
  }

  function seekToPosition(targetSeconds) {
    if (playbackLocked || !currentTrack) return;
    trackHadSeek = true;
    activePosition = null;
    targetSeconds = Math.max(0, Number(targetSeconds) || 0);
    var duration = getDuration();
    if (duration) targetSeconds = Math.min(targetSeconds, Math.max(0, duration - 1));
    if (checkingSeek) {
      checkingSeek.target = targetSeconds;
      positionSeconds = targetSeconds;
      if (!checkingSeek.started) pendingSeek = targetSeconds;
      else seekCopy();
    } else if (loaded) seekMedia(targetSeconds);
    // El punto pedido vale desde ya. El audio puede tardar en llegar, y un corte, una pausa o
    // un cambio de calidad en ese hueco volvían al punto de antes.
    positionSeconds = targetSeconds;
    paintProgress(targetSeconds, duration);
    updateActiveLyric(targetSeconds);
    if (Media) Media.setPosition(targetSeconds, duration, true);
  }

  // Un invitado parado conserva el botón de reproducir.
  function paintLocks() {
    [playButton, fullPlayButton].forEach(function (control) {
      control.disabled = playbackLocked && !held;
    });
    [
      previousButton, nextButton, shuffleButton, repeatButton,
      document.getElementById('full-previous'), document.getElementById('full-next'),
      seekBar, fullSeekBar
    ].forEach(function (control) {
      control.disabled = playbackLocked;
    });
  }

  function setHeld(value) {
    held = value;
    paintLocks();
  }

  function setPlaybackLocked(locked) {
    // Entrar en una sala es pedir música: no hereda una parada anterior.
    if (locked && !playbackLocked) held = false;
    playbackLocked = Boolean(locked);
    if (!playbackLocked) endSync();
    paintLocks();
  }

  function setPlayingState(shouldPlay) {
    if (!currentTrack || held) return;
    wantsPlaying = Boolean(shouldPlay);
    setPlayButton(wantsPlaying);
    if (!shouldPlay) {
      clearResumeWatchdog();
      if (loaded && !audio.paused) audio.pause();
      return;
    }
    if (retryTimer !== null) return;
    // Reintentos agotados o error de red: el invitado no tiene botón para reintentar.
    if (!loaded || (audio.error && audio.error.code === 2)) loadAudio(positionSeconds, true);
    else if (audio.paused && !audio.error) playElement();
  }

  // true si ya se está cargando aproximadamente ese punto: volver a pedirlo reiniciaría la carga.
  function loadingNear(target) {
    if (!loaded || !reloading || !wantsPlaying) return false;
    var elapsed = (Date.now() - loadStartedAt) / 1000;
    return elapsed < 20 && Math.abs(target - loadStartAt - elapsed) <= 10;
  }

  // Seguimiento del anfitrión (Ritmo). En vez de saltar cada vez que hay diferencia, el invitado
  // acelera o frena un poco (como mucho un 8 %, sin cambiar el tono) hasta alcanzarlo, y solo
  // salta si la diferencia es grande. La posición del anfitrión se extrapola con el reloj local,
  // así se sigue corrigiendo entre una actualización de Listen y la siguiente.
  // La medición de la latencia tiene ruido (cientos de ms en datos móviles). Para no cambiar de
  // velocidad por cada vibración: zona muerta amplia, velocidades fijas, un tiempo mínimo entre
  // cambios y una referencia que filtra el ruido en vez de seguir cada muestra.
  var SYNC_START = 0.3;
  var SYNC_SETTLED = 0.08;
  var SYNC_RATE_SMALL = 0.04;
  var SYNC_RATE_BIG = 0.07;
  var SYNC_RATE_MIN_MS = 2000;
  var SYNC_SMOOTH = 0.5;
  var SYNC_ADOPT = 0.6;
  var lastRateChangeAt = 0;
  var SYNC_PAUSED_TOLERANCE = 0.3;

  // Un salto en una conversión reconecta el audio (AAC) y deja unos segundos sin sonido: ahí solo
  // se salta con mucha diferencia y se deja tiempo entre un salto y otro.
  function syncExpensive() {
    var source = currentSource();
    return Boolean(source && source.transcoded && !(typeof localKey !== 'undefined' && localKey));
  }
  // iOS estira el audio al cambiar la velocidad y se oye como cortes y temblor: aquí solo se
  // corrige con saltos, y se tolera media diferencia pequeña antes que ensuciar el sonido.
  var SYNC_USE_RATE = false;
  function syncHard() { return syncExpensive() ? 3 : 1.5; }
  function syncCooldown() { return syncExpensive() ? 8000 : 3000; }
  var syncRef = null;
  var lastHardSeekAt = 0;

  function hostPosition() {
    return syncRef.position + (syncRef.playing ? (Date.now() - syncRef.at) / 1000 : 0);
  }

  function setSyncRate(rate) {
    if ((audio.playbackRate || 1) === rate) return;
    lastRateChangeAt = Date.now();
    try { audio.playbackRate = rate; } catch (error) { /* Sin cambio de velocidad en este navegador. */ }
  }

  // Nueva medida de la posición del anfitrión. Si solo difiere un poco de lo esperado es ruido de la
  // red: la referencia se acerca poco a poco. Si difiere mucho es un cambio real y se adopta entera.
  function updateSyncRef(position, playing) {
    if (syncRef && syncRef.playing && playing) {
      var gap = position - hostPosition();
      if (Math.abs(gap) <= SYNC_ADOPT) position = hostPosition() + gap * SYNC_SMOOTH;
    }
    syncRef = { position: position, at: Date.now(), playing: playing };
  }

  function endSync() {
    syncRef = null;
    setSyncRate(1);
  }

  function followHost() {
    if (!syncRef || !loaded || !currentTrack || retryTimer !== null || held) return;
    if (!syncRef.playing || audio.paused) {
      setSyncRate(1);
      return;
    }
    var drift = hostPosition() - currentPosition();
    var size = Math.abs(drift);
    if (size > syncHard()) {
      setSyncRate(1);
      if (Date.now() - lastHardSeekAt > syncCooldown() && !loadingNear(hostPosition())) {
        lastHardSeekAt = Date.now();
        trackHadSeek = true;
        seekMedia(clampToTrack(hostPosition()));
      }
      return;
    }
    if (!SYNC_USE_RATE) {
      setSyncRate(1);
      return;
    }
    var rate = audio.playbackRate || 1;
    var wanted = 1;
    if (rate === 1) {
      if (size >= SYNC_START) wanted = 1 + (drift > 0 ? 1 : -1) * (size > 1 ? SYNC_RATE_BIG : SYNC_RATE_SMALL);
    } else if (size > SYNC_SETTLED && (drift > 0) === (rate > 1)) {
      // Sigue corrigiendo hasta quedar casi igualado.
      wanted = 1 + (drift > 0 ? 1 : -1) * (size > 1 ? SYNC_RATE_BIG : SYNC_RATE_SMALL);
    }
    // Volver a la velocidad normal es inmediato; empezar o cambiar de ritmo espera un poco.
    if (wanted !== 1 && wanted !== rate && Date.now() - lastRateChangeAt < SYNC_RATE_MIN_MS) return;
    setSyncRate(wanted);
  }

  function clampToTrack(target) {
    var length = getDuration();
    return length ? Math.min(target, Math.max(0, length - 1)) : target;
  }

  function setSynchronizedQueue(tracks) {
    originalQueue = makeQueueEntries(tracks);
    pendingQueue = originalQueue.slice();
    currentQueueEntry = null;
    previousQueueEntries = [];
    playedQueueEntries = [];
    removedQueueEntries = [];
    notifyQueue();
  }

  function setSynchronizedPlayback(track, api, targetPositionSeconds, shouldPlay, upcomingTracks) {
    if (!track || !track.id) return;
    targetPositionSeconds = Math.max(0, Number(targetPositionSeconds) || 0);
    currentApi = api;
    var syncState = {
      positionSeconds: targetPositionSeconds,
      isPlaying: Boolean(shouldPlay),
      createdAt: Date.now()
    };
    var synchronizedQueue = [track].concat(upcomingTracks || []);
    function resetSynchronizedQueue() {
      originalQueue = makeQueueEntries(synchronizedQueue);
      currentQueueEntry = originalQueue[0];
      pendingQueue = originalQueue.slice(1);
      previousQueueEntries = [];
      playedQueueEntries = [currentQueueEntry];
      removedQueueEntries = [];
    }
    if (!currentTrack || currentTrack.id !== track.id) {
      // «Al terminar la canción»: el anfitrión puede cambiar antes de que acabe aquí.
      if (currentTrack && sleepTimer && sleepTimer.getState().endOfTrack) sleepTimer.trackEnded();
      resetSynchronizedQueue();
      notifyQueue();
      startTrack(track, syncState);
      return;
    }
    if (upcomingTracks) {
      resetSynchronizedQueue();
      notifyQueue();
    }
    if (held) {
      if (!loaded) positionSeconds = targetPositionSeconds;
      return;
    }
    var duration = getDuration();
    // Aquí la canción acabó un poco antes: play() la empezaría de nuevo. Se espera al anfitrión.
    if (loaded && audio.ended && shouldPlay && duration && targetPositionSeconds >= duration - 5) return;
    // Reconectando: el reintento ya pedirá el punto nuevo.
    updateSyncRef(targetPositionSeconds, Boolean(shouldPlay));
    if (retryTimer !== null) {
      positionSeconds = targetPositionSeconds;
      setPlayingState(Boolean(shouldPlay));
      return;
    }
    var wasPlaying = loaded && !audio.paused;
    if (!shouldPlay) {
      setSyncRate(1);
      setPlayingState(false);
    }
    // Parado, o a punto de reanudar, el salto no se oye: se coloca en el punto exacto antes de sonar.
    if ((!shouldPlay || !wasPlaying) &&
        Math.abs(positionSeconds - targetPositionSeconds) > SYNC_PAUSED_TOLERANCE &&
        !loadingNear(targetPositionSeconds)) {
      trackHadSeek = true;
      var target = clampToTrack(targetPositionSeconds);
      if (!loaded || reloading) positionSeconds = target;
      if (loaded) seekMedia(target);
      positionSeconds = target;
    }
    if (shouldPlay) setPlayingState(true);
    followHost();
  }

  function stop() {
    if (mix) mix.cancel();
    saveListenTime();
    playbackGeneration += 1;
    syncRef = null;
    setSyncRate(1);
    loadToken += 1;
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    wantsPlaying = false;
    loaded = false;
    clearResumeWatchdog();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    currentTrack = null;
    currentApi = null;
    synchronizedPlayback = null;
    recentTracks = [];
    stopSettling();
    clearSeekCheck();
    standby = null;
    needsRecovery = false;
    if (Preload) Preload.clear();
    localKey = '';
    sourceList = [];
    streamOffset = 0;
    scrobblePending = false;
    bar.hidden = true;
    setPlayButton(false);
    activeSeekBar = null;
    positionSeconds = 0;
    originalQueue = [];
    currentQueueEntry = null;
    pendingQueue = [];
    previousQueueEntries = [];
    playedQueueEntries = [];
    removedQueueEntries = [];
    queue = [];
    queueIndex = -1;
    updateTrackDisplay({});
    showSourceLabel();
    currentLyrics = null;
    lyricsStatus = 'empty';
    plainLyrics = '';
    lyricNodes = [];
    activeLyricIndex = -1;
    notifyPlayback();
    notifyLyrics();
    notifyQueue();
  }

  function snapshot() {
    refreshQueueState();
    function snapshotEntry(entry) {
      return entry ? { sourceIndex: entry.sourceIndex, track: entry.sourceIndex === null ? entry.track : null } : null;
    }
    return {
      queue: queue.slice(),
      index: queueIndex,
      position: positionSeconds,
      shuffle: shuffle,
      repeat: repeat,
      collection: originalQueue.map(function (entry) { return entry.track; }),
      currentEntry: snapshotEntry(currentQueueEntry),
      pendingEntries: pendingQueue.map(snapshotEntry),
      previousEntries: previousQueueEntries.map(snapshotEntry),
      playedEntries: playedQueueEntries.map(snapshotEntry),
      removedEntries: removedQueueEntries.map(snapshotEntry),
      listen: { eventId: listenEventId, seconds: listenedSeconds, startedAt: trackStartedAt,
        scrobbled: scrobbled, active: activeSeconds, saved: savedSeconds, seeked: trackHadSeek }
    };
  }

  // Recupera la cola guardada; la colección viva vuelve a quedar separada de las pendientes.
  function restore(saved, api) {
    if (!saved || !api || currentTrack || playbackLocked || !saved.queue || !saved.queue.length) return false;
    var savedQueue = saved.queue.slice();
    var savedIndex = Math.max(0, Math.min(Math.floor(Number(saved.index) || 0), savedQueue.length - 1));
    var position = Math.max(0, Number(saved.position) || 0);

    var listen = saved.listen || {};
    var sourceTracks = Array.isArray(saved.collection) ? saved.collection : savedQueue;
    if (!Array.isArray(saved.collection) && Array.isArray(saved.base)) {
      sourceTracks = saved.base.map(function (index) { return savedQueue[index]; }).filter(Boolean);
    }
    originalQueue = makeQueueEntries(sourceTracks);
    var usedEntries = Object.create(null);
    function restoredEntry(track) {
      for (var index = 0; index < originalQueue.length; index += 1) {
        var entry = originalQueue[index];
        if (usedEntries[entry.id] || entry.track !== track) continue;
        usedEntries[entry.id] = true;
        return entry;
      }
      return { id: ++queueEntryId, track: track, sourceIndex: null };
    }
    function restoredStateEntry(value) {
      if (!value) return null;
      var sourceIndex = Number(value.sourceIndex);
      if (value.sourceIndex !== null && isFinite(sourceIndex) && sourceIndex >= 0 &&
          sourceIndex < originalQueue.length) return originalQueue[sourceIndex];
      return { id: ++queueEntryId, track: value.track, sourceIndex: null };
    }
    if (Array.isArray(saved.collection) && saved.currentEntry) {
      currentQueueEntry = restoredStateEntry(saved.currentEntry);
      pendingQueue = (saved.pendingEntries || []).map(restoredStateEntry).filter(Boolean);
      previousQueueEntries = (saved.previousEntries || []).map(restoredStateEntry).filter(Boolean);
      playedQueueEntries = (saved.playedEntries || []).map(restoredStateEntry).filter(Boolean);
      removedQueueEntries = (saved.removedEntries || []).map(restoredStateEntry).filter(Boolean);
      if (!playedQueueEntries.length && currentQueueEntry) playedQueueEntries = [currentQueueEntry];
    } else {
      previousQueueEntries = savedQueue.slice(0, savedIndex).map(restoredEntry);
      currentQueueEntry = restoredEntry(savedQueue[savedIndex]);
      pendingQueue = savedQueue.slice(savedIndex + 1).map(restoredEntry);
      playedQueueEntries = previousQueueEntries.concat([currentQueueEntry]);
      removedQueueEntries = [];
    }
    currentApi = api;
    shuffle = Boolean(saved.shuffle);
    setShuffleButton(shuffle);
    repeat = saved.repeat === 'all' || saved.repeat === 'one' ? saved.repeat : 'off';
    paintRepeat();
    prepareTrack(currentQueueEntry.track);
    loaded = false;
    positionSeconds = position;
    if (listen.eventId) {
      listenEventId = listen.eventId;
      listenedSeconds = Number(listen.seconds) || 0;
      scrobbled = Boolean(listen.scrobbled);
      activeSeconds = Number(listen.active) || 0;
      // Una sesión antigua ya enviada conserva su registro original.
      savedSeconds = listen.sent ? 86400 : Number(listen.saved) || 0;
      activePosition = position;
      activeAt = Date.now();
      trackHadSeek = Boolean(listen.seeked);
      trackStartedAt = Number(listen.startedAt) || 0;
      clockStarted = trackStartedAt > 0;
    }
    paintProgress(positionSeconds, trackDuration());
    showSourceLabel();
    setPlayButton(false);
    setMessage('');
    notifyQueue();
    return true;
  }

  function unlock() {
    if (loaded) return;
    var previousSource = diagnosticSource(audio.currentSrc || audio.src);
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    diagnostic('audio.src cambio', { from: previousSource, to: 'data:', reason: 'desbloqueo de audio' });
    diagnostic('play() llamada', { label: 'desbloqueo', srcKind: 'data:' });
    var started = audio.play();
    if (started && started.catch) started.catch(function () {});
    observePlayPromise(started, 'desbloqueo');
  }

  onAudio('loadedmetadata', function () {
    if (!loaded || (!pendingSeek && !checkingSeek)) return;
    if (checkingSeek) return seekCopy();
    if (dropUnseekableLocal()) {
      loadAudio(pendingSeek, wantsPlaying);
      return;
    }
    audio.currentTime = pendingSeek;
    pendingSeek = 0;
  });
  onAudio('seeked', confirmSeek);
  onAudio('timeupdate', function () {
    if (mix && loaded && currentTrack) {
      var ready = !playbackLocked && !synchronizedPlayback && repeat !== 'one' && pendingQueue.length && !wireless() && !held && !(sleepTimer && sleepTimer.getState().endOfTrack);
      mix.tick(audio, currentTrack, ready ? pendingQueue[0].track : null, function (track) {
        return streamAddress(track.id, Quality.sources(track, canPlayType)[0], 0);
      }, getDuration());
    }
    if (!loaded || checkingSeek) return;
    if (sleepTimer) sleepTimer.check();
    if (reloading) {
      if (pendingSeek || audio.paused) return;
      reloading = false;
    }
    var position = currentPosition();
    var duration = getDuration();
    if (Date.now() - lastClockLog >= 5000 && currentSource()) {
      lastClockLog = Date.now();
      diagnostic('stream.clock', { currentTime: audio.currentTime, positionSeconds: position,
        offset: streamOffset, source: currentSource().label, local: Boolean(localKey) });
    }
    updateProgress(position, duration);
    followHost();
    // El límite de reanudaciones es por cortes seguidos, no por canción.
    if (resumeAttempts && position - resumedFrom > 30) resumeAttempts = 0;
    if (Media) Media.setPosition(position, duration);
    emitState();
    if (audio.paused || !duration) return;
    var source = currentSource();
    // Ya pasada la duración de Navidrome y Safari no avisa del final: se sigue con la cola.
    if (!playbackLocked && source && source.transcoded && trackDuration() &&
        position > trackDuration() + 3) {
      completeTrack();
      return;
    }
    // Cuando la actual ya suena con soltura se van bajando las siguientes.
    if (position - streamOffset > 5 && Date.now() - preloadAt > 3000) syncPreload();
    if (duration - position < 30) prepareNext();
    // En la app instalada y con la pantalla apagada se encadena justo antes del
    // final: iOS puede cerrar la sesión de audio si la pista llega a terminar.
    // En una transcodificación la duración es la de Navidrome, en segundos enteros:
    // con un margen corto el audio puede acabarse antes de llegar al relevo.
    var margin = source && source.transcoded ? 1.5 : 0.6;
    if (!handedOff && duration - position < margin && document.hidden && root.navigator &&
        root.navigator.standalone === true && !playbackLocked &&
        (repeat !== 'off' || queueIndex + 1 < queue.length)) {
      handedOff = true;
      completeTrack();
    }
  });
  onAudio('ended', function () {
    if (!loaded || checkingSeek) return;
    var source = currentSource();
    // Una transcodificación cortada por la red «termina» antes de tiempo.
    if (source && source.transcoded && trackDuration() && currentPosition() < trackDuration() - 5 &&
        resumeAttempts < 3) {
      resumeAttempts += 1;
      resumedFrom = positionSeconds;
      if (sleepTimer) sleepTimer.check();
      if (localKey) dropLocal();
      recoverAudio('final anticipado');
      return;
    }
    positionSeconds = currentPosition();
    completeTrack();
  });
  onAudio('error', handleAudioError);
  onAudio('playing', function () {
    if (!loaded) return;
    clearResumeWatchdog();
    retryCount = 0;
    failedInARow = 0;
    if (sleepTimer && sleepTimer.check()) return;
    setPlayButton(true);
    if (Media) {
      Media.apply();
      Media.setPlaying(true);
      Media.setPosition(currentPosition(), getDuration(), true);
    }
  });
  // Llamadas, alarmas o quitarse los auriculares pausan sin pasar por la interfaz.
  if (root.addEventListener) root.addEventListener('pagehide', saveListenTime);
  onAudio('pause', function () {
    saveListenTime();
    if (!loaded || audio.ended) return;
    // Un invitado de Ritmo al que se le quitan los auriculares no debe volver a sonar solo
    // por el altavoz en la siguiente sincronización.
    if (playbackLocked && wantsPlaying && audio.paused && !audio.error) {
      wantsPlaying = false;
      clearResumeWatchdog();
      setHeld(true);
      setMessage('Toca reproducir para volver a la sala');
    }
    setPlayButton(false);
    if (Media) Media.setPlaying(false);
    emitState(true);
  });
  onAudio('waiting', function () {
    if (!loaded || checkingSeek || reloading || audio.seeking || currentPosition() - streamOffset < 3) return;
    if ((standby || (settling && settling.whole)) && wantsPlaying && !audio.paused && !wireless() && !playbackLocked) {
      return recoverAudio('espera con copia disponible');
    }
    if (Preload && !localKey) Preload.hold(15000);
    if (Quality.reportStall()) {
      diagnostic('quality.automatic', { source: currentSource().label, positionSeconds: positionSeconds });
      setMessage('Conexión inestable: se cambia a AAC');
      applyQuality();
    }
  });

  if (root.addEventListener) {
    root.addEventListener('online', function () { if (retryTimer !== null) retryNow(); });
    root.addEventListener('pagehide', function () { emitState(true); });
  }
  if (document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (sleepTimer) sleepTimer.check();
      // En segundo plano el reintento puede haber quedado congelado.
      if (!document.hidden && retryTimer !== null) retryNow();
      emitState(true);
    });
  }

  if (Media) {
    Media.setHandlers({
      play: resume,
      pause: function () { if (!playbackLocked) pause(); },
      previous: previous,
      next: function () { next(true); },
      seek: seekToPosition
    });
  }

  playButton.addEventListener('click', toggle);
  fullPlayButton.addEventListener('click', toggle);
  document.getElementById('full-previous').addEventListener('click', previous);
  nextButton.addEventListener('click', function () { next(true); });
  document.getElementById('full-next').addEventListener('click', function () { next(true); });
  shuffleButton.addEventListener('click', function () { setShuffle(!shuffle); });
  repeatButton.addEventListener('click', cycleRepeat);
  bindSeekBar(seekBar);
  bindSeekBar(fullSeekBar);
  [artist, fullArtist].forEach(function (button) {
    button.addEventListener('click', function () {
      if (contextHandler && currentTrack && currentTrack.artistId) {
        contextHandler('artist', currentTrack.artistId, currentTrack.artist);
      }
    });
  });
  [album, fullAlbum].forEach(function (button) {
    button.addEventListener('click', function () {
      if (contextHandler && currentTrack && currentTrack.albumId) {
        contextHandler('album', currentTrack.albumId, currentTrack.album);
      }
    });
  });

  // AirPlay: solo el audio va al altavoz o la tele; Safari muestra su propio selector.
  var airplayButton = document.getElementById('airplay-open');
  var airplayWasPlaying = false;
  var airplayTimer = null;
  var AIRPLAY_SETTLE_MS = 1500;
  if (typeof audio.webkitShowPlaybackTargetPicker === 'function') {
    if (document.body) document.body.appendChild(audio);
    airplayButton.hidden = false;
    airplayButton.addEventListener('click', function () {
      airplayWasPlaying = loaded && !audio.paused;
      audio.webkitShowPlaybackTargetPicker();
    });
    onAudio('webkitcurrentplaybacktargetiswirelesschanged', function () {
      root.clearTimeout(airplayTimer);
      if (!audio.webkitCurrentPlaybackTargetIsWireless) {
        airplayWasPlaying = false;
        airplayButton.classList.remove('is-active');
        return;
      }
      airplayButton.classList.add('is-active');
      if (!loaded || !wantsPlaying || !(airplayWasPlaying || !audio.paused)) return;
      airplayWasPlaying = true;
      // La tele no recoge lo que ya sonaba: se pide otra vez desde el mismo punto.
      var track = currentTrack;
      var position = positionSeconds;
      airplayTimer = root.setTimeout(function () {
        airplayWasPlaying = false;
        if (loaded && wantsPlaying && currentTrack === track) loadAudio(position, true);
      }, AIRPLAY_SETTLE_MS);
    });
  }

  try {
    if (root.SonarisDiagnostic) root.SonarisDiagnostic.attachAudio(audio);
  } catch (error) { /* El registro nunca debe intervenir en la reproducción. */ }

  // Una revisión evita editar otra entrada si la cola cambió entre dos pulsaciones.
  function queuePreview(offset) {
    return pendingQueue.slice(offset, offset + 25).map(function (entry) {
      return {
        cover: String(entry.track.coverArt || entry.track.albumId || '').slice(0, 256),
        title: Array.from(String(entry.track.title || 'Sin título')).slice(0, 180).join(''),
        artist: Array.from(String(entry.track.artist || '')).slice(0, 120).join('')
      };
    });
  }

  function editQueue(edit, client) {
    if (playbackLocked || !client) return false;
    if (edit.kind === 'append' || edit.kind === 'prepend') {
      if (!edit.track || typeof edit.track.id !== 'string' || !edit.track.id) return false;
      if (!currentTrack) currentApi = client;
      if (edit.kind === 'append') addToQueue(publicTrack(edit.track));
      else insertNext(publicTrack(edit.track));
      return true;
    }
    var index = edit.index;
    if (edit.revision !== queueRevision || !Number.isInteger(index) || index < 0 || index >= pendingQueue.length) return false;
    if (edit.kind === 'remove') removeFromQueue(index);
    else if (edit.kind === 'jump') {
      if (!currentTrack) currentApi = client;
      jumpTo(index);
    } else if (edit.kind === 'move' && Number.isInteger(edit.to) && edit.to >= 0 && edit.to < pendingQueue.length) {
      moveInQueue(index, edit.to);
    } else return false;
    return true;
  }

  var connectRoute = null;

  function publicTrack(source) {
    var track = {};
    ['id', 'title', 'artist', 'artistId', 'album', 'albumId', 'coverArt', 'duration',
      'suffix', 'contentType', 'bitRate', 'year', 'genre', 'track', 'version'].forEach(function (field) {
      var value = source[field];
      if (typeof value === 'string' || typeof value === 'number') track[field] = value;
    });
    var artist = source.artists && source.artists[0];
    if (artist && typeof artist.name === 'string') track.artists = [{ name: artist.name }];
    return track;
  }

  // Índices compartidos para conservar duplicados, historial y orden al desactivar el aleatorio.
  function connectSnapshot() {
    if (!currentTrack || playbackLocked || !currentQueueEntry) return null;
    var entries = originalQueue.slice();
    var ids = new Map();
    entries.forEach(function (entry, i) { ids.set(entry.id, i); });
    function index(entry) {
      if (!ids.has(entry.id)) {
        ids.set(entry.id, entries.length);
        entries.push(entry);
      }
      return ids.get(entry.id);
    }
    var state = {
      original: originalQueue.length, current: index(currentQueueEntry),
      pending: pendingQueue.map(index), previous: previousQueueEntries.map(index),
      played: playedQueueEntries.map(index), removed: removedQueueEntries.map(index),
      shuffle: shuffle, repeat: repeat, event: listenEventId, active: activeSeconds,
      saved: savedSeconds, listened: listenedSeconds, scrobbled: scrobbled, started: trackStartedAt
    };
    state.tracks = entries.map(function (entry) { return publicTrack(entry.track); });
    return state;
  }

  function connectStart(state, api, position, waitForSource) {
    if (playbackLocked || !api || !state || !Array.isArray(state.tracks) || !state.event ||
        !Number.isInteger(state.original) || state.original < 0 || state.original > state.tracks.length ||
        state.tracks.some(function (track) { return !track || typeof track.id !== 'string' || !track.id; })) return false;
    var entries = makeQueueEntries(state.tracks);
    entries.slice(state.original).forEach(function (entry) { entry.sourceIndex = null; });
    function entryAt(i) {
      if (!Number.isInteger(i) || !entries[i]) throw new Error('Cola incompleta');
      return entries[i];
    }
    var current = entryAt(state.current);
    var lists = [state.pending, state.previous, state.played, state.removed].map(function (list) {
      return list.map(entryAt);
    });
    currentApi = api;
    currentQueueEntry = current;
    originalQueue = entries.slice(0, state.original);
    pendingQueue = lists[0];
    previousQueueEntries = lists[1];
    playedQueueEntries = lists[2];
    removedQueueEntries = lists[3];
    shuffle = Boolean(state.shuffle);
    repeat = state.repeat === 'all' || state.repeat === 'one' ? state.repeat : 'off';
    setShuffleButton(shuffle);
    paintRepeat();
    notifyQueue();
    var sync = { positionSeconds: position, isPlaying: true, createdAt: Date.now(), connect: state, waitForSource: waitForSource };
    userIntent();
    startTrack(current.track, sync);
    syncRef = null;
    return true;
  }

  root.SonarisKVPlayer = {
    // Hasta recibir el último estado del origen, solo él envía el scrobble.
    connectFinish: function (event, source) {
      if (!connectWaiting || event !== listenEventId) return;
      connectWaiting = false;
      if (!source || source.event !== event || !currentTrack) return;
      activeSeconds = Math.max(activeSeconds, source.active);
      listenedSeconds = Math.max(listenedSeconds, source.listened);
      scrobbled = scrobbled || source.scrobbled;
      if (trackStartedAt) maybeScrobble(positionSeconds, getDuration(), false);
    },
    connectSnapshot: connectSnapshot,
    connectProgress: function () {
      return { active: activeSeconds, listened: listenedSeconds, scrobbled: scrobbled, pending: scrobblePending, audible: connectPlaying };
    },
    connectStart: connectStart,
    connectEvent: function () { return currentTrack ? listenEventId : null; },
    connectVolume: function () { return null; },
    connectMute: function (mute) { audio.muted = mute; },
    connectModes: function () { return { shuffle: shuffle, repeat: repeat, muted: Boolean(audio.muted) }; },
    setConnectRoute: function (handler) { connectRoute = handler; },
    connectTrack: publicTrack,
    queueState: function () { return { revision: queueRevision, count: pendingQueue.length }; },
    queuePreview: queuePreview,
    editQueue: editQueue,
    playHere: function (tracks, client, index, random) {
      if (random) playShuffledQueue(tracks, client, index);
      else playQueue(tracks, client, index);
    },
    play: function (track, client, compatibility) {
      if (!connectRoute || !connectRoute([track], 0, false)) play(track, client, compatibility);
    },
    playQueue: function (tracks, client, index, random) {
      if (!connectRoute || !connectRoute(tracks, index, random)) playQueue(tracks, client, index, random);
    },
    playShuffledQueue: function (tracks, client, index) {
      if (!connectRoute || !connectRoute(tracks, index, true)) playShuffledQueue(tracks, client, index);
    },
    addToQueue: addToQueue,
    insertNext: insertNext,
    removeFromQueue: removeFromQueue,
    moveInQueue: moveInQueue,
    setShuffle: setShuffle,
    cycleRepeat: cycleRepeat,
    setQueueListener: function (listener) { queueListener = listener; notifyQueue(); },
    // Avisa al pausar o reanudar, para que la lista muestre si la canción marcada suena o está en pausa.
    setPlayStateListener: function (listener) { playStateListener = listener; },
    setPlaybackListener: function (listener) { playbackListener = listener; notifyPlayback(); },
    setLyricsListener: function (listener) { lyricsListener = listener; notifyLyrics(); },
    getLyricsState: function () {
      return {
        track: currentTrack,
        lines: currentLyrics ? currentLyrics.lines : [],
        activeIndex: activeLyricIndex,
        plainLyrics: plainLyrics,
        status: lyricsStatus
      };
    },
    setContextHandler: function (handler) { contextHandler = handler; },
    getQueue: function () { return { tracks: queue.slice(), index: queueIndex }; },
    getPlaybackState: function () {
      var isPlaying = loaded && !audio.paused && !audio.ended;
      return {
        isPlaying: isPlaying,
        positionSeconds: positionSeconds,
        durationSeconds: getDuration()
      };
    },
    setPlaybackLocked: setPlaybackLocked,
    // Suena o va a volver a sonar solo (reconectando).
    isPlaybackActive: function () {
      return (loaded && !audio.paused) || Boolean(wantsPlaying && (retryTimer !== null || checkingSeek || (settling && settling.recovery)));
    },
    sleepTimer: sleepTimer,
    applyQuality: applyQuality,
    qualityPending: qualityPending,
    restore: restore,
    jumpTo: jumpTo,
    unlock: unlock,
    pause: pause,
    resume: resume,
    setStateListener: function (listener) { stateListener = listener; },
    getSourceLabel: function () { return currentSource() ? currentSource().label : ''; },
    getDiagnosticSnapshot: function () {
      var source = currentSource();
      return {
        track: currentTrack ? { id: currentTrack.id || '', title: currentTrack.title || '' } : null,
        source: source ? source.label : 'sin reproducción',
        format: source ? (source.params.format || (source.transcoded ? 'transcodificada' : 'original')) : '—',
        transcoded: Boolean(source && source.transcoded),
        queue: { index: queueIndex >= 0 ? queueIndex + 1 : null, total: queue.length }
      };
    },
    setSynchronizedQueue: setSynchronizedQueue,
    setSynchronizedPlayback: setSynchronizedPlayback,
    isPlaybackLocked: function () { return playbackLocked; },
    getCurrentTrack: function () { return currentTrack; },
    next: function () { next(true); },
    previous: previous,
    toggle: toggle,
    seek: seek,
    seekToPosition: seekToPosition,
    stop: stop
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
