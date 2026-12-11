(function (root) {
  'use strict';

  var audio = document.createElement('audio');
  audio.preload = 'none';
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
  var shuffleBaseQueue = null;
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
  var listenScrobbled = false;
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
      isPlaying: function () { return playbackLocked || (loaded && (!audio.paused || wantsPlaying)); },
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
    if (completed && !trackHadSeek && duration > 0) listenedSeconds = Math.max(listenedSeconds, duration);
    if (duration <= 0 || listenedSeconds < Math.min(duration / 2, 240)) return;

    // Listen y Navidrome se reintentan por separado.
    submitListenScrobble(duration);
    if (scrobbled || scrobblePending || Date.now() < nextScrobbleAttempt) return;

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
    trackStartedAt = Date.now();
    lastObservedPosition = Math.max(0, Number(position) || 0);
    lastObservedAt = trackStartedAt;
    // Entrar a mitad de canción (Ritmo) no permite acreditarla entera al terminar.
    if (lastObservedPosition > 1) trackHadSeek = true;
  }

  function accumulatePlayedSeconds(position) {
    var now = Date.now();
    var playing = loaded && !audio.paused;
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

  function submitListenScrobble(duration) {
    // Más de 20 minutos no es una canción: Listen no la guarda.
    if (Math.round(duration) > 1200) return;
    if (listenScrobbled || Date.now() < listenRetryAfter ||
        !root.SonarisListen || typeof root.SonarisListen.submit !== 'function') return;
    listenRetryAfter = Date.now() + 30000;
    var track = currentTrack;
    var generation = playbackGeneration;
    root.SonarisListen.submit({
      event_id: listenEventId,
      track_id: String(track.id),
      title: track.title || 'Canción sin título',
      artist: track.artist || 'Artista desconocido',
      main_artist: track.artists && track.artists[0] && track.artists[0].name || null,
      album: track.album || '',
      artist_id: track.artistId ? String(track.artistId) : null,
      album_id: track.albumId ? String(track.albumId) : null,
      version: track.version || null,
      duration_seconds: Math.max(1, Math.round(duration)),
      listened_seconds: Math.max(0, Math.ceil(listenedSeconds)),
      started_at: new Date(trackStartedAt || Date.now()).toISOString(),
      scrobbled_at: new Date().toISOString()
    }).then(function (status) {
      if (generation !== playbackGeneration) return;
      listenScrobbled = true;
      if (status && status.error && root.console && typeof root.console.warn === 'function') {
        root.console.warn('La escucha quedó pendiente de sincronización con Sonaris Listen.', status.error);
      }
    }).catch(function (error) {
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

  function stopSettling() {
    if (settling && settling.controller) settling.controller.abort();
    settling = null;
  }

  function wholeSong(response) {
    var type = (response.headers && response.headers.get('content-type')) || '';
    if (!response.ok || /json|xml|text/i.test(type)) throw new Error('Respuesta sin audio');
    return response.blob();
  }

  function settleStream() {
    var track = currentTrack;
    var source = currentSource();
    var key = preloadKey(track, source);
    if (settling && settling.key !== key) stopSettling();
    if (!Preload || !root.fetch || !source.transcoded || localKey || wireless() || settling || settled === key) return;
    var task = { key: key, controller: root.AbortController ? new root.AbortController() : null };
    var signal = task.controller ? task.controller.signal : undefined;
    var url = streamAddress(track.id, source, 0);
    settling = task;
    root.fetch(url, { headers: { Range: 'bytes=0-1' }, signal: signal }).then(function (response) {
      // Sin 206 la respuesta es la canción entera, según se va convirtiendo.
      if (response.status !== 206) return wholeSong(response);
      // Ya convertida: solo molesta si suena una conversión empezada a media canción.
      return streamOffset ? root.fetch(url, { signal: signal }).then(wholeSong) : null;
    }).then(function (blob) {
      if (settling !== task) return;
      settling = null;
      // Una copia mucho más corta de lo esperado está cortada.
      if (!blob || blob.size < estimatedBytes(track, source) * 0.4) return;
      if (currentTrack !== track || !loaded || audio.ended || localKey || wireless() ||
          preloadKey(track, currentSource()) !== key) return;
      settled = key;
      Preload.adopt(key, blob);
      // Solo si suena ahora: una llamada o quitar el Bluetooth pausan sin tocar wantsPlaying.
      loadAudio(positionSeconds, !audio.paused);
    }).catch(function () {
      if (settling === task) settling = null;
    });
  }

  // startAt en segundos. Una transcodificación nueva no admite saltos por rangos,
  // así que se pide al servidor que empiece en ese punto (timeOffset).
  function loadAudio(startAt, autoplay) {
    var source = currentSource();
    var token = ++loadToken;
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    loaded = true;
    startAt = Math.max(0, Number(startAt) || 0);
    var key = preloadKey(currentTrack, source);
    var local = Preload && !wireless() ? Preload.take(key) : null;
    localKey = local ? key : '';
    var whole = Boolean(local) || !source.transcoded;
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
    audio.src = local || streamAddress(currentTrack.id, source, streamOffset);
    settleStream();
    showSourceLabel();
    if (!autoplay) {
      audio.load();
      setPlayButton(false);
      setMessage('');
      return;
    }
    requestPlay(startAt);
  }

  function clearResumeWatchdog() {
    if (resumeWatchdog !== null) root.clearTimeout(resumeWatchdog);
    resumeWatchdog = null;
  }

  function requestPlay(startAt) {
    var token = loadToken;
    if (Media) Media.prepare();
    audio.play().then(function () {
      if (token !== loadToken) return;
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
        reportNowPlaying();
      }
      setPlayButton(!sync || sync.isPlaying);
      setMessage('');
    }).catch(function (error) {
      if (token !== loadToken) return;
      clearResumeWatchdog();
      // AbortError: una pausa u otra carga interrumpió el arranque. No es un fallo.
      if (error && error.name === 'AbortError') {
        if (audio.paused) setPlayButton(false);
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
        return;
      }
      // Un formato rechazado llega también como evento «error», que prueba el siguiente.
      if (!error || error.name !== 'NotSupportedError') showPlaybackError(error);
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
      if (token === loadToken && loaded && wantsPlaying && !audio.paused) loadAudio(positionSeconds, true);
    }, RESUME_TIMEOUT_MS);
    requestPlay(positionSeconds);
  }

  // Salta dentro de lo descargado o vuelve a pedir la canción desde ese segundo.
  function seekMedia(target) {
    var source = currentSource();
    dropUnseekableLocal();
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
    var playing = loaded && (!audio.paused || wantsPlaying);
    var position = positionSeconds;
    sourceList = next;
    sourceIndex = 0;
    if (loaded) loadAudio(position, playing);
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
    retryTimer = root.setTimeout(retryNow, delays[retryCount]);
    retryCount += 1;
  }

  function retryNow() {
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    if (sleepTimer) sleepTimer.check();
    if (currentTrack && wantsPlaying) loadAudio(positionSeconds, true);
  }

  // Pasa a la siguiente; tras tres fallos seguidos se para, que no es cosa de una canción.
  function skipBroken() {
    var hasNext = queueIndex + 1 < queue.length || (repeat === 'all' && queue.length > 1);
    if (playbackLocked || !wantsPlaying || !hasNext || failedInARow >= 3) return false;
    failedInARow += 1;
    var broken = currentTrack.title || 'Canción sin título';
    queueIndex = (queueIndex + 1) % queue.length;
    notifyQueue();
    startTrack(queue[queueIndex]);
    if (root.SonarisShell) root.SonarisShell.toast('No se pudo reproducir «' + broken + '»: se pasa a la siguiente');
    return true;
  }

  function handleAudioError() {
    if (!currentTrack || !loaded) return;
    var code = audio.error ? audio.error.code : 0;
    var source = currentSource();
    var offline = root.navigator && root.navigator.onLine === false;
    if (source && source.transcoded && trackDuration() && positionSeconds > trackDuration() - 3) {
      completeTrack();
      return;
    }
    // La copia precargada no se deja reproducir: se pide al servidor como siempre.
    if (localKey) {
      dropLocal();
      loadAudio(positionSeconds, wantsPlaying);
    } else if (code === 2 || offline) {
      if (Quality.reportStall()) {
        sourceList = Quality.sources(currentTrack, canPlayType);
        sourceIndex = 0;
      }
      scheduleRetry();
    } else if ((code === 3 || code === 4) && sourceIndex + 1 < sourceList.length) {
      sourceIndex += 1;
      setMessage('Probando otro formato (' + currentSource().label + ')…');
      loadAudio(positionSeconds, wantsPlaying);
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

  function notifyQueue() {
    if (queueListener) queueListener(queue.slice(), queueIndex);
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
    listenEventId = createEventId();
    listenScrobbled = false;
    listenRetryAfter = 0;
    activeSeekBar = null;
    prepared = false;
    handedOff = false;
    resumeAttempts = 0;
    resumedFrom = 0;
    retryCount = 0;
    streamOffset = 0;
    settled = '';
    stopSettling();
    sourceList = Quality.sources(track, canPlayType);
    sourceIndex = 0;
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

  function startTrack(track, syncState) {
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
    loadAudio(syncStartPosition(syncState), !held);
    emitState(true);
  }

  // Quien pide música a mano anula un temporizador ya cumplido.
  function userIntent() {
    failedInARow = 0;
    setHeld(false);
    if (sleepTimer) sleepTimer.userPlay();
  }

  function play(track, api) {
    if (playbackLocked || !api) return;
    userIntent();
    currentApi = api;
    queue = [track];
    queueIndex = 0;
    shuffleBaseQueue = shuffle ? queue.slice() : null;
    notifyQueue();
    startTrack(track);
  }

  function shuffleUpcoming() {
    if (!shuffle || queueIndex < 0) return;
    var upcoming = queue.slice(queueIndex + 1);
    for (var i = upcoming.length - 1; i > 0; i--) {
      var randomIndex = Math.floor(Math.random() * (i + 1));
      var value = upcoming[i];
      upcoming[i] = upcoming[randomIndex];
      upcoming[randomIndex] = value;
    }
    queue = queue.slice(0, queueIndex + 1).concat(upcoming);
  }

  function playQueue(tracks, api, startIndex) {
    if (playbackLocked || !api) return;
    userIntent();
    currentApi = api;
    queue = (tracks || []).slice();
    if (!queue.length) {
      queueIndex = -1;
      shuffleBaseQueue = null;
      notifyQueue();
      return;
    }
    queueIndex = Math.max(0, Math.min(Math.floor(Number(startIndex) || 0), queue.length - 1));
    shuffleBaseQueue = shuffle ? queue.slice() : null;
    shuffleUpcoming();
    notifyQueue();
    startTrack(queue[queueIndex]);
  }

  function next(manual) {
    if (playbackLocked) return;
    if (!queue.length) return;
    if (manual) userIntent();
    if (repeat === 'one' && !manual && currentTrack) {
      startTrack(currentTrack);
      return;
    }
    var nextIndex;
    if (queueIndex + 1 < queue.length) {
      nextIndex = queueIndex + 1;
    } else if (repeat === 'all') {
      nextIndex = 0;
    } else {
      pause();
      setMessage('Reproducción finalizada');
      return;
    }
    queueIndex = nextIndex;
    notifyQueue();
    startTrack(queue[queueIndex]);
  }

  function previous() {
    if (playbackLocked) return;
    if (!queue.length) return;
    userIntent();
    if (positionSeconds > 3) {
      seek(0);
      return;
    }
    if (queueIndex > 0) {
      queueIndex -= 1;
    } else if (repeat === 'all' && queue.length) {
      queueIndex = queue.length - 1;
    } else {
      seek(0);
      return;
    }
    notifyQueue();
    startTrack(queue[queueIndex]);
  }

  function finishTrack() {
    var hasNext = queueIndex + 1 < queue.length || repeat === 'all';
    if (sleepTimer && sleepTimer.trackEnded()) {
      setHeld(true);
      wantsPlaying = false;
      setPlayButton(false);
      setMessage('Temporizador: reproducción detenida');
      // La siguiente queda preparada, en pausa.
      if (hasNext && repeat !== 'one' && !playbackLocked) {
        cue(queueIndex + 1 < queue.length ? queueIndex + 1 : 0);
      }
      return;
    }
    if (repeat === 'one') {
      startTrack(currentTrack);
      return;
    }
    if (hasNext) {
      next(false);
      return;
    }
    wantsPlaying = false;
    trackFinished = true;
    setPlayButton(false);
    setMessage('Reproducción finalizada');
    emitState(true);
  }

  function cue(index) {
    queueIndex = index;
    notifyQueue();
    prepareTrack(queue[index]);
    loaded = false;
    wantsPlaying = false;
    audio.pause();
    setPlayButton(false);
    emitState(true);
  }

  // Se llama dentro del evento «ended»: el cambio de pista es síncrono para que
  // iOS no cierre la sesión de audio con la pantalla bloqueada.
  function completeTrack() {
    maybeScrobble(positionSeconds, getDuration(), true);
    finishTrack();
  }

  // Tocar una canción de la cola salta a ella sin deshacer el resto.
  function jumpTo(index) {
    if (playbackLocked || index < 0 || index >= queue.length || index === queueIndex) return;
    userIntent();
    queueIndex = index;
    notifyQueue();
    startTrack(queue[index]);
  }

  function addToQueue(track) {
    if (playbackLocked) return;
    queue.push(track);
    if (shuffleBaseQueue) shuffleBaseQueue.push(track);
    notifyQueue();
  }

  function insertNext(track) {
    if (playbackLocked || !track) return;
    var index = queueIndex < 0 ? 0 : queueIndex + 1;
    var previous = queue[index - 1];
    queue.splice(index, 0, track);
    if (shuffleBaseQueue) shuffleBaseQueue.splice(shuffleBaseQueue.indexOf(previous) + 1, 0, track);
    notifyQueue();
  }

  function removeFromQueue(index) {
    if (playbackLocked) return;
    if (index < 0 || index >= queue.length) return;
    var removedTrack = queue[index];
    var occurrence = queue.slice(0, index + 1).filter(function (item) {
      return item === removedTrack;
    }).length - 1;
    queue.splice(index, 1);
    if (shuffleBaseQueue) {
      var baseOccurrence = -1;
      for (var baseIndex = 0; baseIndex < shuffleBaseQueue.length; baseIndex += 1) {
        if (shuffleBaseQueue[baseIndex] !== removedTrack) continue;
        baseOccurrence += 1;
        if (baseOccurrence === occurrence) {
          shuffleBaseQueue.splice(baseIndex, 1);
          break;
        }
      }
    }
    if (index < queueIndex) queueIndex -= 1;
    else if (index === queueIndex) {
      if (!queue.length) {
        stop();
        return;
      }
      queueIndex = Math.min(index, queue.length - 1);
      if (loaded && (!audio.paused || wantsPlaying)) {
        startTrack(queue[queueIndex]);
      } else {
        cue(queueIndex);
        return;
      }
    }
    notifyQueue();
  }

  function moveInQueue(from, to) {
    if (playbackLocked) return;
    if (from < 0 || from >= queue.length || to < 0 || to >= queue.length || from === to) return;
    var moved = queue.splice(from, 1)[0];
    queue.splice(to, 0, moved);
    if (from === queueIndex) queueIndex = to;
    else if (from < queueIndex && to >= queueIndex) queueIndex -= 1;
    else if (from > queueIndex && to <= queueIndex) queueIndex += 1;
    if (shuffleBaseQueue) shuffleBaseQueue = queue.slice();
    notifyQueue();
  }

  function setShuffle(enabled) {
    if (playbackLocked) return;
    var nextShuffle = Boolean(enabled);
    if (nextShuffle !== shuffle) {
      shuffle = nextShuffle;
      if (shuffle) {
        shuffleBaseQueue = queue.length ? queue.slice() : null;
        shuffleUpcoming();
      } else if (shuffleBaseQueue && queueIndex >= 0) {
        var current = queue[queueIndex];
        var currentOccurrence = queue.slice(0, queueIndex + 1).filter(function (item) {
          return item === current;
        }).length - 1;
        var remaining = queue.slice();
        var restoredQueue = [];
        shuffleBaseQueue.forEach(function (item) {
          var index = remaining.indexOf(item);
          if (index < 0) return;
          restoredQueue.push(remaining.splice(index, 1)[0]);
        });
        queue = restoredQueue.concat(remaining);
        queueIndex = -1;
        var seenCurrent = -1;
        for (var restoredIndex = 0; restoredIndex < queue.length; restoredIndex += 1) {
          if (queue[restoredIndex] !== current) continue;
          seenCurrent += 1;
          if (seenCurrent === currentOccurrence) {
            queueIndex = restoredIndex;
            break;
          }
        }
        shuffleBaseQueue = null;
      }
      notifyQueue();
    }
    setShuffleButton(shuffle);
  }

  function setShuffleButton(enabled) {
    shuffleButton.classList[enabled ? 'add' : 'remove']('is-active');
    shuffleButton.setAttribute('aria-pressed', String(enabled));
    shuffleButton.setAttribute('aria-label', enabled ? 'Desactivar aleatorio' : 'Activar aleatorio');
  }

  function cycleRepeat() {
    if (playbackLocked) return;
    repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
    paintRepeat();
    emitState(true);
  }

  function paintRepeat() {
    repeatOneMark.hidden = repeat !== 'one';
    repeatButton.classList[repeat !== 'off' ? 'add' : 'remove']('is-active');
    repeatButton.setAttribute('aria-pressed', String(repeat !== 'off'));
    repeatButton.setAttribute('aria-label', repeat === 'one' ? 'Repetir canción' :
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
    if (retryTimer !== null) root.clearTimeout(retryTimer);
    retryTimer = null;
    clearResumeWatchdog();
    audio.pause();
    setPlayButton(false);
  }

  function toggle() {
    if (!currentTrack) return;
    if (loaded && !audio.paused) {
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
    targetSeconds = Math.max(0, Number(targetSeconds) || 0);
    var duration = getDuration();
    if (duration) targetSeconds = Math.min(targetSeconds, Math.max(0, duration - 1));
    if (loaded) seekMedia(targetSeconds);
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
    queue = (tracks || []).slice();
    queueIndex = -1;
    shuffleBaseQueue = null;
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
    if (!currentTrack || currentTrack.id !== track.id) {
      // «Al terminar la canción»: el anfitrión puede cambiar antes de que acabe aquí.
      if (currentTrack && sleepTimer && sleepTimer.getState().endOfTrack) sleepTimer.trackEnded();
      queue = synchronizedQueue;
      queueIndex = 0;
      shuffleBaseQueue = null;
      notifyQueue();
      startTrack(track, syncState);
      return;
    }
    if (upcomingTracks) {
      queue = synchronizedQueue;
      queueIndex = 0;
      shuffleBaseQueue = null;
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
    if (Preload) Preload.clear();
    localKey = '';
    sourceList = [];
    streamOffset = 0;
    scrobblePending = false;
    bar.hidden = true;
    setPlayButton(false);
    activeSeekBar = null;
    positionSeconds = 0;
    queue = [];
    queueIndex = -1;
    shuffleBaseQueue = null;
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
    return {
      queue: queue.slice(),
      index: queueIndex,
      position: positionSeconds,
      shuffle: shuffle,
      repeat: repeat,
      base: shuffleBaseQueue ? shuffleBaseQueue.map(function (track) { return queue.indexOf(track); }) : null,
      listen: { eventId: listenEventId, seconds: listenedSeconds, startedAt: trackStartedAt,
        scrobbled: scrobbled, sent: listenScrobbled, seeked: trackHadSeek }
    };
  }

  // Recupera la cola tras cerrarse la app. No suena sola: iOS exige un toque.
  function restore(saved, api) {
    if (!saved || !api || currentTrack || playbackLocked) return false;
    var position = Math.max(0, Number(saved.position) || 0);
    var listen = saved.listen || {};
    var base = saved.base;
    currentApi = api;
    queue = saved.queue.slice();
    queueIndex = saved.index;
    shuffle = Boolean(saved.shuffle);
    setShuffleButton(shuffle);
    shuffleBaseQueue = shuffle && base ? base.map(function (index) { return queue[index]; })
      .filter(Boolean) : null;
    repeat = saved.repeat === 'all' || saved.repeat === 'one' ? saved.repeat : 'off';
    paintRepeat();
    prepareTrack(queue[queueIndex]);
    loaded = false;
    positionSeconds = position;
    // Se conserva la escucha en curso para no contarla dos veces.
    if (listen.eventId) {
      listenEventId = listen.eventId;
      listenedSeconds = Number(listen.seconds) || 0;
      scrobbled = Boolean(listen.scrobbled);
      listenScrobbled = Boolean(listen.sent);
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

  // Un toque del usuario «desbloquea» el audio para que Ritmo pueda arrancarlo después.
  function unlock() {
    if (loaded) return;
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    var started = audio.play();
    if (started && started.catch) started.catch(function () {});
  }

  audio.addEventListener('loadedmetadata', function () {
    if (!loaded || !pendingSeek) return;
    if (dropUnseekableLocal()) {
      loadAudio(pendingSeek, wantsPlaying);
      return;
    }
    audio.currentTime = pendingSeek;
    pendingSeek = 0;
  });
  audio.addEventListener('timeupdate', function () {
    if (!loaded) return;
    if (sleepTimer) sleepTimer.check();
    if (reloading) {
      if (pendingSeek || audio.paused) return;
      reloading = false;
    }
    var position = currentPosition();
    var duration = getDuration();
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
  audio.addEventListener('ended', function () {
    if (!loaded) return;
    var source = currentSource();
    // Una transcodificación cortada por la red «termina» antes de tiempo.
    if (source && source.transcoded && trackDuration() && currentPosition() < trackDuration() - 5 &&
        resumeAttempts < 3) {
      resumeAttempts += 1;
      resumedFrom = positionSeconds;
      if (sleepTimer) sleepTimer.check();
      if (localKey) dropLocal();
      loadAudio(positionSeconds, wantsPlaying);
      return;
    }
    positionSeconds = currentPosition();
    completeTrack();
  });
  audio.addEventListener('error', handleAudioError);
  audio.addEventListener('playing', function () {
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
  audio.addEventListener('pause', function () {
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
  audio.addEventListener('waiting', function () {
    if (!loaded || reloading || audio.seeking || currentPosition() - streamOffset < 3) return;
    if (Preload && !localKey) Preload.hold(15000);
    if (Quality.reportStall()) {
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
    audio.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', function () {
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

  root.SonarisKVPlayer = {
    play: play,
    playQueue: playQueue,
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
    isPlaybackActive: function () { return loaded && (!audio.paused || retryTimer !== null); },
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
