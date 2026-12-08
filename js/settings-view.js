(function (root) {
  'use strict';

  var host = null;
  var context = null;
  var unsubscribe = null;
  var notice = '';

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

  function paint() {
    if (!host || !host.classList.contains('is-settings')) return;
    var scroll = root.pageYOffset;
    host.textContent = '';
    renderQuality();
    if (notice) host.firstChild.appendChild(node('p', 'settings-status', notice));

    renderLyrics();

    var playback = card('Reproducción');
    button(playback, 'Temporizador de apagado', function () { root.SonarisShell.openTimer(); });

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
