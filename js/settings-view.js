(function (root) {
  'use strict';

  var host = null;
  var context = null;
  var unsubscribe = null;
  var notice = '';
  var diagnosticUnsubscribe = null;
  var diagnosticMessage = '';
  var diagnosticPanel = null;
  var diagnosticSummary = null;
  var diagnosticEvents = null;
  var diagnosticStatus = null;
  var diagnosticFallback = null;

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function card(title) {
    var section = node('section', 'settings-card');
    section.appendChild(node('h2', '', title));
    host.appendChild(section);
    return section;
  }

  function button(parent, label, run, className) {
    var element = node('button', className || 'settings-button', label);
    element.type = 'button';
    element.addEventListener('click', run);
    parent.appendChild(element);
    return element;
  }

  function choice(parent, label, detail, selected, run) {
    var element = button(parent, '', run, 'settings-choice' + (selected ? ' is-active' : ''));
    element.setAttribute('aria-pressed', String(selected));
    element.appendChild(node('strong', '', label));
    element.appendChild(node('small', '', detail));
  }

  // Cambiar la calidad a mano se aplica también a la canción que suena.
  function change(changes) {
    notice = '';
    root.SonarisQuality.update(changes).then(function () { root.SonarisKVPlayer.applyQuality(); });
    root.SonarisKVPlayer.applyQuality();
  }

  function networkText(state) {
    if (state.network === 'trusted') return 'Red de confianza (' + state.networkKey + '): máxima calidad.';
    if (state.network === 'other') return 'Otra red (' + state.networkKey + '): AAC.';
    return 'No se puede identificar la red: se usa AAC.';
  }

  function renderQuality() {
    var state = root.SonarisQuality.getState();
    var section = card('Calidad de audio');
    choice(section, 'Máxima (original)', 'El archivo tal cual: FLAC, ALAC, MP3… sin recomprimir.',
      state.mode === 'max', function () { change({ mode: 'max' }); });
    choice(section, 'AAC (ahorro de datos)', 'Para datos móviles o mala cobertura. Lo convierte Navidrome al vuelo.',
      state.mode === 'aac', function () { change({ mode: 'aac' }); });
    choice(section, 'Automática por redes de confianza',
      'Original en las redes que marques (tu Wi-Fi) y AAC en el resto.',
      state.mode === 'auto', function () { change({ mode: 'auto' }); });

    var label = node('label', 'settings-row', 'Calidad AAC');
    var select = node('select');
    root.SonarisQuality.BITRATES.forEach(function (value) {
      var option = node('option', '', value + ' kbps');
      option.value = String(value);
      option.selected = value === state.bitrate;
      select.appendChild(option);
    });
    select.addEventListener('change', function () { change({ bitrate: Number(select.value) }); });
    label.appendChild(select);
    section.appendChild(label);

    var protect = button(section, '', function () { change({ protect: !state.protect }); },
      'settings-choice' + (state.protect ? ' is-active' : ''));
    protect.setAttribute('aria-pressed', String(state.protect));
    protect.appendChild(node('strong', '', 'Bajar a AAC si hay cortes: ' + (state.protect ? 'sí' : 'no')));
    protect.appendChild(node('small', '', 'Tres cortes en un minuto bajan la calidad hasta cambiar de red.'));

    var opus = button(section, '', function () { change({ opusAac: !state.opusAac }); },
      'settings-choice' + (state.opusAac ? ' is-active' : ''));
    opus.setAttribute('aria-pressed', String(state.opusAac));
    opus.appendChild(node('strong', '', 'Convertir Opus a AAC: ' + (state.opusAac ? 'sí' : 'no')));
    opus.appendChild(node('small', '', 'Al iPad le cuesta el Opus. Navidrome lo convierte al vuelo, también en máxima.'));

    var ahead = button(section, '', function () { change({ preload: !state.preload }); },
      'settings-choice' + (state.preload ? ' is-active' : ''));
    ahead.setAttribute('aria-pressed', String(state.preload));
    ahead.appendChild(node('strong', '', 'Precargar las 3 siguientes: ' + (state.preload ? 'sí' : 'no')));
    ahead.appendChild(node('small', '',
      'Sigue sonando si la conexión falla un rato. Gasta datos aunque luego saltes canciones.'));

    section.appendChild(node('p', 'settings-note',
      'Safari en iPad no permite saber si estás en Wi-Fi o con datos móviles. Por eso el modo automático ' +
      'reconoce tu red por su dirección IP pública, no por el tipo de conexión.'));

    if (state.mode !== 'auto') return;
    section.appendChild(node('p', 'settings-status', networkText(state)));
    button(section, 'Esta red es mi Wi-Fi (usar máxima)', function () {
      root.SonarisQuality.trustCurrentNetwork().then(function () {
        notice = 'Red guardada. Hazlo solo conectado a Wi-Fi, nunca con datos móviles.';
        root.SonarisKVPlayer.applyQuality();
        paint();
      }).catch(function (error) { notice = error.message; paint(); });
    });
    button(section, 'Comprobar la red ahora', function () {
      root.SonarisQuality.refresh(true).then(function () { root.SonarisKVPlayer.applyQuality(); });
    });
    if (state.trusted.length) {
      button(section, 'Olvidar redes guardadas (' + state.trusted.length + ')', function () {
        root.SonarisQuality.forgetNetworks();
        root.SonarisKVPlayer.applyQuality();
      });
    }
    var url = node('input', 'settings-input');
    url.type = 'url';
    url.placeholder = 'URL de comprobación (opcional, https)';
    url.value = state.probeUrl;
    url.setAttribute('aria-label', 'URL de comprobación de IP');
    url.addEventListener('change', function () { change({ probeUrl: url.value }); });
    section.appendChild(url);
    section.appendChild(node('p', 'settings-note',
      'Por defecto se consulta /cdn-cgi/trace de tu propio servidor (solo existe si pasa por Cloudflare). ' +
      'También sirve cualquier URL https que devuelva tu IP en texto y permita CORS.'));
  }

  function renderLyrics() {
    var state = root.SonarisQuality.getState();
    var section = card('Letras de internet');
    choice(section, 'Siempre', 'La letra se busca primero en LRCLIB; la de tu servidor se usa si allí no está. ' +
      'Gasta muy pocos datos y no frena la música.',
      !state.lyricsWifi, function () { root.SonarisQuality.update({ lyricsWifi: false }); });
    choice(section, 'Solo con Wi-Fi', 'Fuera de tu Wi-Fi se muestran solo las letras de tu servidor.',
      state.lyricsWifi, function () { root.SonarisQuality.update({ lyricsWifi: true }); });
    if (!state.lyricsWifi) return;
    section.appendChild(node('p', 'settings-note',
      'Safari no permite saber si estás en Wi-Fi: hay que marcar tu red una vez, estando conectado a ella.'));
    section.appendChild(node('p', 'settings-status', state.network === 'trusted' ?
      'Ahora estás en tu Wi-Fi: se busca en LRCLIB.' :
      'Esta red no está marcada como tu Wi-Fi: solo tu servidor.'));
    if (state.network === 'trusted') return;
    button(section, 'Esta red es mi Wi-Fi', function () {
      root.SonarisQuality.trustCurrentNetwork().then(function () {
        root.SonarisShell.toast('Red guardada como tu Wi-Fi');
      }).catch(function (error) { root.SonarisShell.toast(error.message); });
    });
  }

  function diagnosticTime(milliseconds) {
    var seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    return Math.floor(seconds / 60) + ':' + (seconds % 60 < 10 ? '0' : '') + (seconds % 60);
  }

  function summaryLine(parent, label, value) {
    var line = node('p', 'settings-note diagnostic-summary-line');
    line.appendChild(node('strong', '', label + ': '));
    line.appendChild(node('span', '', value));
    parent.appendChild(line);
  }

  function refreshDiagnostics() {
    if (!diagnosticPanel || !root.SonarisDiagnostic) return;
    var service = root.SonarisDiagnostic;
    var enabled = service.isEnabled();
    var summary = service.getSummary();
    var identity = summary.identity;
    var quality = summary.quality;
    var preload = summary.preload;
    var timer = summary.sleepTimer;
    var recovery = service.getRecoveryNotice();

    var toggle = diagnosticPanel.querySelector('[data-diagnostic-toggle]');
    if (toggle) toggle.checked = enabled;
    diagnosticSummary.textContent = '';
    summaryLine(diagnosticSummary, 'Dispositivo', identity.device);
    summaryLine(diagnosticSummary, 'Modelo', identity.model);
    summaryLine(diagnosticSummary, 'iOS / iPadOS', identity.osVersion);
    summaryLine(diagnosticSummary, 'PWA instalada', identity.standalone ? 'sí' : 'no');
    summaryLine(diagnosticSummary, 'Versión de la app', identity.appVersion);
    summaryLine(diagnosticSummary, 'Calidad', quality.selected + ' · efectiva: ' + quality.effective +
      (quality.bitrate ? ' · ' + quality.bitrate + ' kbps' : ''));
    summaryLine(diagnosticSummary, 'Formato / fuente', quality.format + ' · ' + quality.source);
    summaryLine(diagnosticSummary, 'Precarga', (preload.enabled ? 'activada' : 'desactivada') + ' · ' +
      preload.songs + ' canciones · ' + preload.mebibytes.toFixed(1) + ' MiB en memoria');
    summaryLine(diagnosticSummary, 'Temporizador', timer.active ?
      (timer.endOfTrack ? 'activo hasta el final de la canción' : 'activo · ' + diagnosticTime(timer.remainingMs)) : 'inactivo');
    if (summary.track) summaryLine(diagnosticSummary, 'Reproduciendo', summary.track.title + ' · cola ' +
      (summary.queue && summary.queue.index ? summary.queue.index : '—') + '/' +
      (summary.queue ? summary.queue.total : '—'));
    var audio = summary.audio || {};
    if (audio.paused !== undefined) summaryLine(diagnosticSummary, 'Audio', (audio.paused ? 'pausado' : 'sonando') +
      ' · ' + (Number(audio.currentTime) || 0).toFixed(1) + ' s · readyState ' + audio.readyState +
      ' · networkState ' + audio.networkState);

    diagnosticEvents.textContent = '';
    var entries = service.getEvents().slice(0, 100);
    if (!entries.length) diagnosticEvents.appendChild(node('li', 'settings-note', 'Todavía no hay eventos registrados.'));
    entries.forEach(function (entry) {
      var line = node('li', 'diagnostic-entry' + (entry.level === 'alert' ? ' is-alert' : entry.level === 'warning' ? ' is-warning' : ''));
      var details = entry.details ? JSON.stringify(entry.details) : '';
      line.textContent = entry.timestamp + ' · ' + entry.visibilityState + ' · ' + entry.name +
        (details ? ' · ' + details : '') + ' · sesión ' + entry.sessionId;
      diagnosticEvents.appendChild(line);
    });
    if (diagnosticFallback) diagnosticFallback.hidden = true;
    diagnosticStatus.textContent = diagnosticMessage || service.getStorageStatus() ||
      (enabled ? 'Registro activado. Se guardan hasta 1500 eventos; más reciente arriba.' :
        'Registro desactivado; no se recopilan eventos.');
    if (recovery) {
      var warning = diagnosticPanel.querySelector('.diagnostic-recovery');
      if (!warning) {
        warning = node('p', 'diagnostic-recovery', '');
        diagnosticPanel.insertBefore(warning, diagnosticSummary);
      }
      var position = typeof recovery.lastPosition === 'number' ? diagnosticTime(recovery.lastPosition * 1000) : 'posición no guardada';
      warning.textContent = 'La sesión anterior terminó sin cierre limpio. Última posición guardada: ' +
        position + '. Último evento: ' + recovery.lastEvent + '.';
    } else {
      var previousWarning = diagnosticPanel.querySelector('.diagnostic-recovery');
      if (previousWarning) previousWarning.parentNode.removeChild(previousWarning);
    }
  }

  function copyDiagnosticText(text) {
    function fallbackCopy() {
      if (!diagnosticFallback) return false;
      diagnosticFallback.value = text;
      diagnosticFallback.hidden = false;
      diagnosticFallback.focus();
      diagnosticFallback.select();
      var copied = false;
      try { copied = Boolean(document.execCommand && document.execCommand('copy')); } catch (error) { copied = false; }
      if (copied) {
        diagnosticFallback.hidden = true;
        diagnosticMessage = 'Registro copiado.';
      } else diagnosticMessage = 'Mantén pulsado el texto seleccionado para copiarlo.';
      refreshDiagnostics();
      return copied;
    }
    try {
      if (root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(text).then(function () {
          diagnosticMessage = 'Registro copiado.';
          refreshDiagnostics();
        }).catch(fallbackCopy);
        return;
      }
    } catch (error) { /* Se usa el método compatible con Safari. */ }
    fallbackCopy();
  }

  function exportDiagnosticText(text) {
    function download() {
      try {
        var url = root.URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        var link = node('a', '', '');
        link.href = url;
        link.download = 'sonaris-diagnostico-ipad.txt';
        document.body.appendChild(link);
        link.click();
        link.parentNode.removeChild(link);
        root.setTimeout(function () { root.URL.revokeObjectURL(url); }, 1000);
        diagnosticMessage = 'Registro exportado como archivo de texto.';
      } catch (error) { diagnosticMessage = 'No se pudo exportar. Usa «Copiar registro».'; }
      refreshDiagnostics();
    }
    try {
      if (root.navigator.share) {
        var result = root.navigator.share({ title: 'Diagnóstico de Sonaris KV', text: text });
        if (result && result.then) result.then(function () {
          diagnosticMessage = 'Registro compartido.';
          refreshDiagnostics();
        }).catch(function (error) {
          if (!error || error.name !== 'AbortError') download();
        });
        return;
      }
    } catch (error) { /* Se descarga un archivo si no hay hoja de compartir. */ }
    download();
  }

  function renderDiagnostics() {
    if (!root.SonarisDiagnostic) return;
    diagnosticPanel = card('Diagnóstico');
    var toggleRow = node('label', 'settings-row diagnostic-toggle-row', 'Registrar diagnóstico');
    var toggle = node('input', 'diagnostic-toggle');
    toggle.type = 'checkbox';
    toggle.setAttribute('data-diagnostic-toggle', '');
    toggle.setAttribute('aria-label', 'Registrar diagnóstico');
    toggle.checked = root.SonarisDiagnostic.isEnabled();
    toggle.addEventListener('change', function () {
      diagnosticMessage = '';
      try { root.SonarisDiagnostic.setEnabled(toggle.checked); }
      catch (error) { diagnosticMessage = 'No se pudo cambiar el registro.'; }
      refreshDiagnostics();
    });
    toggleRow.appendChild(toggle);
    diagnosticPanel.appendChild(toggleRow);
    diagnosticPanel.appendChild(node('p', 'settings-note',
      'Desactivado por defecto. El registro se guarda solo en este dispositivo y no incluye las direcciones completas del streaming.'));
    diagnosticSummary = node('div', 'diagnostic-summary');
    diagnosticPanel.appendChild(diagnosticSummary);
    if (root.SonarisDiagnostic.getRecoveryNotice()) {
      diagnosticPanel.appendChild(node('p', 'diagnostic-recovery', ''));
    }
    var actions = node('div', 'diagnostic-actions');
    button(actions, 'Copiar registro', function () { copyDiagnosticText(root.SonarisDiagnostic.exportText()); });
    button(actions, 'Compartir / exportar como texto', function () { exportDiagnosticText(root.SonarisDiagnostic.exportText()); });
    button(actions, 'Borrar registro', function () {
      if (root.confirm && !root.confirm('¿Borrar el registro de diagnóstico guardado en este dispositivo?')) return;
      root.SonarisDiagnostic.clear();
      diagnosticMessage = 'Registro borrado.';
      refreshDiagnostics();
    }, 'settings-button is-danger');
    diagnosticPanel.appendChild(actions);
    diagnosticFallback = node('textarea', 'diagnostic-copy-fallback');
    diagnosticFallback.readOnly = true;
    diagnosticFallback.setAttribute('aria-label', 'Texto del registro para copiar manualmente');
    diagnosticFallback.hidden = true;
    diagnosticPanel.appendChild(diagnosticFallback);
    diagnosticStatus = node('p', 'settings-status diagnostic-status', '');
    diagnosticPanel.appendChild(diagnosticStatus);
    diagnosticPanel.appendChild(node('p', 'settings-note',
      'Eventos recientes (máximo 100 visibles; la exportación incluye hasta 1500). El más reciente aparece arriba.'));
    var list = node('ol', 'diagnostic-events');
    diagnosticEvents = list;
    diagnosticPanel.appendChild(list);
    refreshDiagnostics();
    if (!diagnosticUnsubscribe) diagnosticUnsubscribe = root.SonarisDiagnostic.subscribe(function () {
      if (host && host.classList.contains('is-settings')) refreshDiagnostics();
    });
  }

  function paint() {
    if (!host || !host.classList.contains('is-settings')) return;
    var scroll = root.pageYOffset;
    host.textContent = '';
    renderQuality();
    if (notice) host.firstChild.appendChild(node('p', 'settings-status', notice));

    renderLyrics();

    if (root.SonarisSound) {
      var sound = card('Funciones experimentales');
      root.SonarisSound.render(sound.appendChild(node('div')), true);
    }
    var playback = card('Reproducción');
    button(playback, 'Temporizador de apagado', function () { root.SonarisShell.openTimer(); });

    renderDiagnostics();

    var account = card('Cuenta');
    account.appendChild(node('p', 'settings-note', context.username + ' · ' + context.serverUrl));
    button(account, 'Cerrar sesión', context.logout, 'settings-button is-danger');

    var app = card('Aplicación');
    app.appendChild(node('p', 'settings-note', root.navigator.standalone ?
      'Instalada en la pantalla de inicio.' :
      'Para instalarla: en Safari toca Compartir y «Añadir a pantalla de inicio».'));
    button(app, 'Borrar letras guardadas', function () {
      try { root.localStorage.removeItem('sonaris-kv-lyrics-v3'); } catch (error) { /* Opcional. */ }
      root.SonarisShell.toast('Letras guardadas borradas');
    });
    button(app, 'Buscar actualización', function () { root.SonarisShell.checkUpdate(); });
    root.scrollTo(0, scroll);
  }

  function render(items, options) {
    host = items;
    context = options;
    notice = '';
    if (!unsubscribe) unsubscribe = root.SonarisQuality.subscribe(function () { paint(); });
    paint();
    root.SonarisQuality.refresh(root.SonarisQuality.getState().lyricsWifi);
  }

  root.SonarisSettingsView = { render: render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
