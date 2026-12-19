(function (root) {
  'use strict';

  // Todo lo propio del iPad: reproductor a pantalla completa, hojas, barra lateral,
  // gestos, temporizador y actualizaciones.
  if (root.SonarisDevice && root.SonarisDevice.blocked) return;
  var player = root.SonarisKVPlayer;
  var timer = player.sleepTimer;
  function byId(id) { return document.getElementById(id); }

  var appShell = byId('app-shell');
  var libraryView = byId('library-view');
  var bottomNav = byId('bottom-nav');
  var fullPlayer = byId('full-player');
  var backButton = byId('back-button');
  var toastElement = byId('app-toast');
  var toastTimer = null;
  var countdown = null;
  var storiesElement = null;
  var registration = null;
  var lastQuality = root.SonarisQuality.effective();
  var SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function toast(text) {
    if (toastTimer !== null) root.clearTimeout(toastTimer);
    toastElement.textContent = text;
    toastElement.hidden = false;
    toastElement.classList.add('is-visible');
    toastTimer = root.setTimeout(function () {
      toastElement.classList.remove('is-visible');
      toastElement.hidden = true;
    }, 3500);
  }

  // ---- Hojas inferiores
  function closeSheets() {
    Array.prototype.forEach.call(document.querySelectorAll('.sheet'), function (sheet) { sheet.hidden = true; });
  }
  function openSheet(id) {
    closeSheets();
    byId(id).hidden = false;
  }
  function actions(title, list) {
    var items = byId('action-sheet-items');
    byId('action-sheet-title').textContent = title;
    items.textContent = '';
    list.forEach(function (action) {
      var button = node('button', 'sheet-item' + (action.active ? ' is-active' : ''), action.label);
      button.type = 'button';
      button.disabled = Boolean(action.disabled);
      button.addEventListener('click', function () {
        closeSheets();
        action.run();
      });
      items.appendChild(button);
    });
    openSheet('action-sheet');
  }

  // El menú de una canción pulsa los botones (ocultos) de su fila.
  function trackActions(row, track) {
    var list = [];
    function proxy(selector, label) {
      var target = row.querySelector(selector);
      if (!target || target.hidden) return;
      list.push({ label: label || target.getAttribute('aria-label').split(':')[0], disabled: target.disabled,
        run: function () { target.click(); } });
    }
    proxy('.track-play', 'Reproducir');
    proxy('.track-play-next', 'Reproducir a continuación');
    proxy('.track-queue:not(.track-play-next):not(.track-add-playlist):not(.track-remove)', 'Añadir a la cola');
    proxy('.track-add-playlist', 'Añadir a una playlist');
    var favorite = row.querySelector('.track-favorite');
    if (favorite) {
      list.push({ label: favorite.getAttribute('aria-pressed') === 'true' ? 'Quitar de favoritos' :
        'Añadir a favoritos', run: function () { favorite.click(); } });
    }
    if (root.SonarisCode && root.SonarisCode.valid('s', track)) {
      list.push({ label: 'Código Sonaris', run: function () { root.SonarisCode.show('s', track); } });
    }
    proxy('.track-remove', 'Quitar de la playlist');
    proxy('button.track-artist', 'Ir al artista: ' + (track.artist || ''));
    proxy('button.track-album', 'Ir al álbum: ' + (track.album || ''));
    actions(track.title || 'Canción', list);
  }

  // ---- Reproductor a pantalla completa
  function setPane(pane) {
    fullPlayer.setAttribute('data-pane', pane);
    byId('queue-panel').hidden = false;
    Array.prototype.forEach.call(document.querySelectorAll('[data-pane-button]'), function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-pane-button') === pane));
    });
    if (pane === 'lyrics') {
      var current = fullPlayer.querySelector('.lyrics-line.is-current');
      if (current) current.scrollIntoView({ block: 'center' });
    }
  }
  function openPlayer() {
    if (!player.getCurrentTrack()) return;
    fullPlayer.hidden = false;
    fullPlayer.style.transform = '';
    document.body.classList.add('player-open');
    // Siempre se abre con la letra a la vista.
    setPane('lyrics');
  }
  function closePlayer() {
    fullPlayer.hidden = true;
    document.body.classList.remove('player-open');
  }

  // ---- Compartir un fragmento de la letra
  function shareLyrics() {
    var state = player.getLyricsState();
    var track = state.track;
    var verses = root.SonarisLyricShare.linesFrom(state);
    if (!track || !verses.lines.length) {
      toast(state.status === 'loading' ? 'La letra aún se está cargando' : 'Esta canción no tiene letra para compartir');
      return;
    }
    // Un parámetro propio evita reutilizar una copia de la portada pedida sin CORS.
    var cover = byId('full-player-cover').getAttribute('src') || '';
    if (/^https?:.*?/.test(cover)) cover += '&card=1';
    root.SonarisLyricShare.open({
      lines: verses.lines, active: verses.active, title: track.title, artist: track.artist,
      coverUrl: cover, logoUrl: 'icons/icon-192.png'
    });
  }

  // ---- Temporizador
  function paintTimer() {
    if (!timer) return;
    var state = timer.getState();
    var text = state.endOfTrack ? 'fin' : state.deadline ? root.SonarisSleepTimer.format(state.remainingMs) : '';
    Array.prototype.forEach.call(document.querySelectorAll('.timer-left'), function (label) {
      label.textContent = text;
      label.hidden = !text;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-timer-open]'), function (button) {
      button.classList.toggle('is-active', state.active);
    });
    byId('timer-status').textContent = state.endOfTrack ? 'Se detendrá al terminar esta canción.' :
      state.deadline ? 'Quedan ' + text + '.' : 'Elige cuánto tiempo quieres seguir escuchando.';
    byId('timer-cancel').hidden = !state.active;
  }
  // El reloj visible solo corre con la app delante: así no gasta batería.
  function runCountdown() {
    if (countdown !== null) root.clearInterval(countdown);
    countdown = null;
    if (!timer || !timer.getState().deadline || document.hidden) return;
    countdown = root.setInterval(function () {
      timer.check();
      paintTimer();
    }, 1000);
  }
  function openTimer() {
    paintTimer();
    openSheet('timer-sheet');
  }
  function startTimer(minutes) {
    if (!timer.start(minutes)) {
      toast('Escribe entre 1 y ' + timer.MAX_MINUTES + ' minutos');
      return;
    }
    closeSheets();
    toast('La música se detendrá en ' + Math.round(minutes) + ' min');
  }

  // ---- Wrapped: <audio> desbloqueado con el propio toque que abre las historias
  function storiesAudio() {
    if (!storiesElement) storiesElement = new root.Audio();
    return storiesElement;
  }
  function unlockStories() {
    var audio = storiesAudio();
    if (!audio.paused) return;
    audio.src = SILENCE;
    var started = audio.play();
    if (started && started.catch) started.catch(function () {});
  }

  // ---- Actualizaciones
  function registerWorker() {
    if (!root.navigator.serviceWorker || !root.isSecureContext) return;
    var hadController = Boolean(root.navigator.serviceWorker.controller);
    root.navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (value) {
      registration = value;
    }).catch(function (error) { root.console.warn('No se pudo activar la caché de la app.', error); });
    root.navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) { hadController = true; return; }
      actions('Hay una versión nueva de Sonaris KV', [
        { label: 'Recargar ahora (se conserva la cola)', run: function () { root.location.reload(); } }
      ]);
    });
  }
  function checkUpdate() {
    if (!registration) {
      toast('La actualización automática necesita HTTPS');
      return;
    }
    registration.update().then(function () { toast('Comprobado'); })
      .catch(function () { toast('No se pudo comprobar'); });
  }

  // ---- Estado general
  function connected() {
    bottomNav.hidden = false;
    document.body.classList.add('is-connected');
  }
  function disconnected() {
    bottomNav.hidden = true;
    document.body.classList.remove('is-connected');
    closeSheets();
    root.SonarisLyricShare.close();
    closePlayer();
  }

  function updateBadge() {
    var pending = ['social', 'ritmo'].some(function (section) {
      return document.querySelector('.tab[data-section="' + section + '"]').hasAttribute('data-badge');
    });
    byId('more-open').classList.toggle('has-badge', pending);
  }
  if (root.MutationObserver) {
    new root.MutationObserver(updateBadge).observe(byId('more-sheet'),
      { subtree: true, attributes: true, attributeFilter: ['data-badge'] });
  }

  // ---- Gestos
  var touch = null;
  document.addEventListener('touchstart', function (event) {
    var point = event.touches[0];
    touch = event.touches.length === 1 ? { x: point.clientX, y: point.clientY, target: event.target } : null;
  }, { passive: true });
  document.addEventListener('touchend', function (event) {
    if (!touch) return;
    var point = event.changedTouches[0];
    var dx = point.clientX - touch.x;
    var dy = point.clientY - touch.y;
    var target = touch.target;
    var start = touch;
    touch = null;
    if (!target.closest || target.closest('input, select, textarea, .sheet, .overlay-panel, .wx, .lyric-share')) return;
    var horizontal = Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6;
    if (!fullPlayer.hidden) {
      // Deslizar hacia abajo cierra, salvo dentro de la letra o la cola.
      if (dy > 90 && dy > Math.abs(dx) * 1.5 && !target.closest('.full-pane-lyrics, .full-pane-queue')) closePlayer();
      return;
    }
    if (horizontal && target.closest('#player-bar')) {
      if (dx < 0) player.next();
      else player.previous();
      return;
    }
    // Deslizar desde el borde izquierdo vuelve atrás.
    if (horizontal && dx > 0 && start.x < 28 && !libraryView.hidden && !backButton.hidden) backButton.click();
  }, { passive: true });

  // ---- Toques delegados
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target.closest) return;
    if (target.closest('.wrapped-play')) unlockStories();
    if (target.closest('.is-ritmo button')) player.unlock();
    if (target.classList.contains('sheet') || target.closest('[data-sheet-close]')) closeSheets();
    if (target.closest('[data-timer-open]')) openTimer();
    if (target.closest('#more-sheet .tab')) closeSheets();
    var row = target.closest('.track-row');
    if (row && !target.closest('button, a, input')) {
      var title = row.querySelector('.track-title-link');
      if (title) title.click();
    }
    var bar = target.closest('#player-bar');
    if (bar && !target.closest('button, input, #player-cover, #player-title')) openPlayer();
    if (target.closest('.queue-row .queue-track-cover, .queue-row .queue-track-info')) jumpTo(target.closest('.queue-row'));
  }, true);

  function jumpTo(row) {
    var rows = Array.prototype.slice.call(row.parentNode.querySelectorAll('.queue-row'));
    player.jumpTo(Math.max(0, player.getQueue().index) + rows.indexOf(row));
  }

  byId('more-open').addEventListener('click', function () { openSheet('more-sheet'); });
  byId('full-player-close').addEventListener('click', closePlayer);
  byId('full-more').addEventListener('click', function () {
    var track = player.getCurrentTrack();
    if (!track) return;
    var list = [];
    if (track.artistId) list.push({ label: 'Ir al artista', run: function () { byId('full-player-artist').click(); } });
    if (track.albumId) list.push({ label: 'Ir al álbum', run: function () { byId('full-player-album').click(); } });
    list.push({ label: 'Temporizador de apagado', run: openTimer });
    list.push({ label: 'Compartir fragmento de letra', run: shareLyrics });
    actions(track.title || 'Canción', list);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-pane-button]'), function (button) {
    button.addEventListener('click', function () {
      var pane = button.getAttribute('data-pane-button');
      setPane(fullPlayer.getAttribute('data-pane') === pane ? 'art' : pane);
    });
  });
  byId('quality-open').addEventListener('click', function () {
    var state = root.SonarisQuality.getState();
    function option(mode, label) {
      return { label: label, active: state.mode === mode, run: function () {
        root.SonarisQuality.update({ mode: mode }).then(function () { player.applyQuality(); });
        player.applyQuality();
      } };
    }
    actions('Calidad de audio', [
      option('max', state.degraded && state.mode === 'max' ?
        'Máxima (ahora en AAC por cortes: toca para volver)' : 'Máxima (original)'),
      option('aac', 'AAC ' + state.bitrate + ' kbps (ahorro de datos)'),
      option('auto', 'Automática por redes de confianza')
    ]);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-minutes]'), function (button) {
    button.addEventListener('click', function () { startTimer(Number(button.getAttribute('data-minutes'))); });
  });
  byId('timer-form').addEventListener('submit', function (event) {
    event.preventDefault();
    startTimer(Number(byId('timer-minutes').value));
  });
  byId('timer-end-track').addEventListener('click', function () {
    timer.startEndOfTrack();
    closeSheets();
    toast('La música se detendrá al terminar la canción');
  });
  byId('timer-cancel').addEventListener('click', function () {
    timer.cancel();
    closeSheets();
    toast('Temporizador cancelado');
  });
  byId('search-form').addEventListener('submit', function () { byId('search-query').blur(); });

  if (timer) {
    var firedAt = 0;
    timer.subscribe(function (state) {
      paintTimer();
      runCountdown();
      if (state.firedAt > firedAt) {
        firedAt = state.firedAt;
        toast('Temporizador: reproducción detenida');
      }
    });
    ['pageshow', 'focus'].forEach(function (name) {
      root.addEventListener(name, function () { timer.check(); });
    });
    document.addEventListener('visibilitychange', function () {
      timer.check();
      paintTimer();
      runCountdown();
    });
  }

  // Aquí solo se avisa. El aviso espera a que el reproductor haya reaccionado:
  // a mano se cambia al momento; la red detectada sola, en la próxima canción.
  root.SonarisQuality.subscribe(function (state) {
    if (state.effective === lastQuality) return;
    lastQuality = state.effective;
    if (player.getCurrentTrack() && !document.hidden) {
      root.setTimeout(function () {
        toast((state.effective === 'max' ? 'Máxima calidad' : 'AAC') +
          (player.qualityPending() ? ' desde la próxima canción' : ' activada'));
      }, 0);
    }
  });

  // Con el teclado abierto la barra inferior estorba.
  document.addEventListener('focusin', function (event) {
    if (event.target.matches('input:not([type="range"]), textarea')) document.body.classList.add('keyboard');
  });
  document.addEventListener('focusout', function () { document.body.classList.remove('keyboard'); });

  if (!root.navigator.standalone && root.SonarisDevice && root.SonarisDevice.ipad) {
    byId('install-hint').hidden = false;
  }

  appShell.classList.add('is-ready');
  registerWorker();

  root.SonarisShell = {
    toast: toast,
    trackActions: trackActions,
    openPlayer: openPlayer,
    closePlayer: closePlayer,
    openTimer: openTimer,
    storiesAudio: storiesAudio,
    checkUpdate: checkUpdate,
    connected: connected,
    disconnected: disconnected
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
