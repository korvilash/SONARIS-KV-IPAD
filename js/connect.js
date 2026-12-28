(function (root) {
  'use strict';

  function init(platform, getApi, inRoom) {
    var listen = root.SonarisListen;
    var player = root.SonarisKVPlayer;
    var panel = document.getElementById('sonaris-connect');
    var buttons = document.querySelectorAll('.sc-open');
    var content = panel.querySelector('.sc-content');
    var message = panel.querySelector('[role=status]');
    var id, api, valid, timer, busy, devices, remote, move, offer, starting, pending, last;
    var failures = 0;
    var updated = 0;
    var controlled = false;
    var requestNumber = 0;
    var requested, received, changed;

    function locked() {
      return player.isPlaybackLocked() || inRoom();
    }

    function reset() {
      clearQueueView();
      receipts = [];
      previewOffset = undefined;
      if (toast) toast.hidden = true;
      requested = received = null;
      api = getApi();
      valid = listen.connectSession();
      id = Array.from(root.crypto.getRandomValues(new Uint32Array(4))).join('-');
      devices = [];
      remote = move = offer = starting = pending = null;
      last = '';
      content.textContent = message.textContent = '';
      if (panel.open) panel.close();
      busy = false;
      failures = 0;
      controlled = false;
      badge();
    }

    function find(key) {
      return devices.filter(function (device) { return device.id === key; })[0];
    }

    function name(device) {
      if (!device) return 'Dispositivo';
      var others = devices.filter(function (d) { return d.platform === device.platform; });
      var user = api && api.username ? ' de ' + api.username : '';
      return device.platform + user + (others.length > 1 ? ' ' + (others.indexOf(device) + 1) : '');
    }

    // Mantener los botones y el foco entre actualizaciones de Connect.
    var strip, stripKey, progress, elapsed;

    function remoteBar(device) {
      var local = document.getElementById('player-bar');
      if (!local) return;
      var visible = device && !move && !locked();
      local.parentNode.classList.toggle('sc-both', !!(visible && !local.hidden && player.getPlaybackState().isPlaying));
      if (!visible) {
        if (strip) strip.remove();
        strip = stripKey = null;
        return;
      }
      var key = JSON.stringify([device.id, name(device), device.event, device.cover, device.title,
        device.artist, device.playing, device.count]);
      if (key !== stripKey) {
        stripKey = key;
        if (!strip) {
          strip = document.createElement('aside');
          strip.className = 'sc-strip';
          strip.setAttribute('aria-label', 'Control remoto de Sonaris');
          local.before(strip);
        }
        var focus = Array.from(strip.querySelectorAll('button')).indexOf(document.activeElement);
        strip.textContent = '';
        var details = button('', function () { buttons[0].click(); }, 'sc-details', strip);
        if (device.cover && api.coverUrl) {
          var art = node('img', '', '', details);
          art.alt = '';
          art.onerror = function () { art.hidden = true; };
          art.src = api.coverUrl(device.cover, 180);
        }
        var info = node('span', '', '', details);
        var status = !device.event ? 'Controlando ' : device.playing ? 'Sonando en ' : 'En pausa en ';
        node('small', status + name(device), '', info);
        node('strong', device.title || 'Elige una canción', '', info);
        var byline = node('span', '', '', info);
        elapsed = node('time', '', 'sc-clock', byline);
        byline.appendChild(document.createTextNode(device.artist || ''));
        details.title = 'Abrir Sonaris Connect · ' + name(device);
        function transport(kind, label) {
          icon(strip, kind, label + ' en ' + name(device), function () {
            if (remote === device.id && !move) send({ action: kind, expected: device.event, target: device.id });
          });
        }
        if (device.event) {
          transport('previous', 'Anterior');
          if (device.playing) transport('pause', 'Pausar');
          else transport('play', 'Reanudar');
          transport('next', 'Siguiente');
        }
        var queue = button('Cola', supported(device) ? openQueue : details.onclick, 'sc-direct', strip);
        if (supported(device)) node('span', String(device.count), '', queue);
        queue.setAttribute('aria-label', 'Ver cola de ' + name(device) +
          (supported(device) ? ', ' + device.count + ' pendientes' : ''));
        progress = node('div', '', 'sc-elapsed', strip);
        var restore = strip.querySelectorAll('button')[focus];
        if (restore) restore.focus({ preventScroll: true });
      }
      elapsed.textContent = device.event ? clock(device.position) + (device.artist ? ' · ' : '') : '';
      progress.style.width = (device.duration ? Math.min(100, device.position * 100 / device.duration) : 0) + '%';
    }

    // La sesión del sistema refleja al destino. No inicia audio ni registra escuchas.
    function systemControls(device) {
      // Una sesión multimedia no disponible no debe cortar los latidos de Connect.
      try { syncSystemControls(device); } catch (_) { /* El panel sigue disponible. */ }
    }

    function syncSystemControls(device) {
      var media = root.SonarisMediaSession;
      if (!media || !media.mirror) return;
      if (!device || !device.event || !device.online || move || locked() || !valid() ||
          getApi() !== api || player.getPlaybackState().isPlaying) {
        media.mirror(null);
        return;
      }
      var artwork = device.cover && api.coverUrl ? api.coverUrl(device.cover, 256) : '';
      media.mirror(device, name(device), artwork, function (action, value) {
        var current = find(remote);
        if (!current || current.id !== device.id || current.event !== device.event ||
            !current.online || move || locked() || !valid() || getApi() !== api ||
            player.getPlaybackState().isPlaying) return;
        if (['play', 'pause', 'next', 'previous', 'seek'].indexOf(action) < 0) return;
        var to = action === 'seek' ? Math.max(0, Math.min(current.duration, Number(value) || 0)) : 0;
        send({ action: action, expected: current.event, target: current.id, to: to });
      });
    }

    function badge() {
      var device = find(remote);
      remoteBar(device);
      systemControls(device);
      buttons.forEach(function (button) {
        button.classList.toggle('sc-active', Boolean(device || move));
        button.querySelector('span').textContent = device ? device.platform : move ? 'Transferir' : 'Connect';
        button.setAttribute('aria-label', device ? 'Controlando ' + name(device) : 'Sonaris Connect');
      });
    }

    function schedule(delay) {
      clearTimeout(timer);
      timer = setTimeout(poll, delay);
    }

    function send(change) {
      if ((pending && change.action !== 'queue' && change.action !== pending.action) || locked() || !valid() || getApi() !== api) return;
      pending = change;
      message.textContent = 'Conectando…';
      schedule(0);
    }

    function node(tag, text, cls, parent) {
      var item = document.createElement(tag);
      item.className = cls || '';
      item.textContent = text;
      (parent || content).appendChild(item);
      return item;
    }

    function button(text, fn, cls, parent) {
      var item = node('button', text, cls, parent);
      item.type = 'button';
      item.onclick = fn;
      return item;
    }

    function clock(seconds) {
      return Math.floor(seconds / 60) + ':' + ('0' + Math.floor(seconds % 60)).slice(-2);
    }

    // Las órdenes entrantes entran por playHere, nunca vuelven a salir hacia otro mando.
    player.setConnectRoute(function (tracks, index, random) {
      if (!remote || locked() || !valid() || getApi() !== api) return false;
      var destination = find(remote);
      function warn(text) {
        message.textContent = text;
        if (!panel.open) panel.showModal();
        return true;
      }
      if (!destination || !destination.online || move || failures) return warn('Comprueba el destino antes de reproducir.');
      if (destination.controls !== 2) return warn('Actualiza Sonaris en el destino para elegir canciones.');
      if (!tracks || !tracks.length) return true;
      var key = id + '-' + (++requestNumber);
      var data = JSON.stringify({ key: key, tracks: tracks.map(player.connectTrack), random: Boolean(random),
        index: Math.max(0, Math.min(tracks.length - 1, Math.floor(Number(index) || 0))) });
      if (data.length > 512000 || new Blob([JSON.stringify(data)]).size > 1000000) {
        return warn('La lista es demasiado grande para enviarla completa. Elige una lista más corta.');
      }
      requested = { key: key, target: remote, local: player.connectEvent(), at: Date.now() };
      send({ action: 'queue', expected: destination.event, target: remote, data: data });
      if (!panel.open) panel.showModal();
      render();
      return true;
    });

    function receiveQueue(command) {
      var order = JSON.parse(command.data);
      if (!Array.isArray(order.tracks) || !order.tracks[order.index] || !Number.isInteger(order.index) ||
          order.tracks.some(function (track) { return !track || typeof track.id !== 'string' || !track.id; })) return;
      remote = null;
      player.playHere(order.tracks.map(player.connectTrack), api, order.index, order.random === true);
      // Si el sistema bloquea el inicio automático, ofrecer un gesto en el destino.
      var event = player.connectEvent();
      received = { key: order.key, event: event };
      var session = id;
      setTimeout(function () {
        if (session !== id || !valid() || api !== getApi() || locked() ||
            player.connectEvent() !== event || player.getPlaybackState().isPlaying) return;
        message.textContent = 'Si el audio no ha arrancado, pulsa Reproducir aquí.';
        if (!panel.open && !document.hidden) panel.showModal();
        render();
      }, 3500);
    }

    var glyphs = {
      previous: 'M5 5v14M19 5L8 12l11 7z',
      next: 'M19 5v14M5 5l11 7-11 7z',
      play: 'M7 4v16l13-8z',
      pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
      shuffle: 'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-3m4-6c2-3 3-3 7-3m-3-3 3 3-3 3',
      repeat: 'M3 12V9q0-4 4-4h13m-3-3 3 3-3 3M21 12v3q0 4-4 4H4m3-3-3 3 3 3',
      sound: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12',
      silent: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6'
    };

    function icon(parent, kind, label, action, active) {
      var control = button('', action, 'sc-key sc-' + kind, parent);
      control.setAttribute('aria-label', label);
      control.title = label;
      if (active !== undefined) control.setAttribute('aria-pressed', String(active));
      control.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + glyphs[kind] + '"/></svg>';
      return control;
    }

    // Las ediciones son independientes de «reproducir ahora»: no sustituyen la colección.
    var page = null;
    var rows = null;
    var previewOffset;
    var receipts = [];
    var edits = [];
    var waiting = null;
    var toast, toastTimer;

    function clearQueueView() {
      page = rows = waiting = null;
      edits = [];
    }

    function notice(text) {
      if (panel.open) {
        message.textContent = text;
        return;
      }
      if (!toast) {
        toast = node('div', '', 'sc-notice', document.body);
        toast.setAttribute('role', 'status');
      }
      toast.textContent = text;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toast.hidden = true; }, 3200);
    }

    function supported(device) {
      return device && Number.isInteger(device.revision);
    }

    function editRemote(edit) {
      var device = find(remote);
      if (!remote || locked() || !valid() || api !== getApi()) return false;
      if (!supported(device)) {
        notice('Actualiza Listen y Sonaris en el destino para editar la cola.');
        return true;
      }
      if (move || failures || !device.online || edits.length >= 24) {
        notice('No se pudo enviar el cambio. Comprueba el destino.');
        return true;
      }
      edit.key = id + '-' + (++requestNumber);
      var data = JSON.stringify(edit);
      if (data.length > 32000) {
        notice('Los datos de la canción son demasiado grandes.');
        return true;
      }
      edits.push({ action: 'edit', target: remote, expected: device.event, data: data,
        key: edit.key, kind: edit.kind, at: Date.now() });
      notice('Actualizando la cola de ' + name(device) + '…');
      schedule(0);
      return true;
    }

    root.SonarisConnect.enqueue = function (track, kind) {
      return remote && editRemote({ kind: kind, track: player.connectTrack(track) });
    };

    function syncQueue(response, request) {
      previewOffset = response.previewOffset;
      var device = find(remote);
      if (!device || move || locked()) {
        clearQueueView();
        return;
      }
      if (waiting) {
        var acknowledgements = device.receipts || [];
        if (acknowledgements.indexOf(waiting.key) !== -1) {
          var labels = { append: 'Añadida al final', prepend: 'Sonará a continuación',
            jump: 'Canción seleccionada', remove: 'Canción retirada', move: 'Orden actualizado' };
          notice(labels[waiting.kind] + ' · ' + name(device));
          waiting = null;
        } else if (acknowledgements.indexOf('!' + waiting.key) !== -1 || Date.now() - waiting.at > 10000) {
          notice('Cambio sin confirmar. Comprueba la cola antes de repetirlo.');
          waiting = null;
        }
      }
      if (page === null) return;
      if (page >= device.count) page = Math.max(0, Math.floor((device.count - 1) / 25) * 25);
      if (request.watching === remote && page === request.page) {
        rows = response.rows ? JSON.parse(response.rows) : null;
      } else rows = null;
    }

    function showPage(offset) {
      page = offset;
      rows = null;
      last = '';
      render();
      panel.scrollTop = 0;
      schedule(0);
    }

    function openQueue() {
      if (!remote || locked() || !valid() || getApi() !== api) return;
      if (!panel.open) panel.showModal();
      showPage(0);
    }

    function queueView(device) {
      var top = node('div', '', 'sc-qhead');
      button('‹ Volver', function () { showPage(null); }, '', top);
      node('strong', 'Cola · ' + device.count, '', top);
      node('small', name(device) + (device.title ? ' · Ahora: ' + device.title : ' · Sin reproducción'));
      if (!device.count) node('p', 'No hay canciones pendientes.');
      else if (!rows) node('p', 'Cargando la cola…');
      else {
        var list = node('ol', '', 'sc-qlist');
        list.start = page + 1;
        rows.forEach(function (track, i) {
          var index = page + i;
          var row = node('li', '', '', list);
          function action(text, title, kind, to) {
            var control = button(text, function () {
              editRemote({ kind: kind, index: index, to: to, revision: device.revision });
            }, '', row);
            control.title = title;
            control.setAttribute('aria-label', title + ': ' + track.title);
            return control;
          }
          var play = action('', 'Reproducir ahora', 'jump');
          var thumb = node('span', '♪', 'sc-thumb', play);
          thumb.setAttribute('aria-hidden', 'true');
          if (track.cover && api.coverUrl) {
            var image = node('img', '', '', thumb);
            image.alt = '';
            image.loading = 'lazy';
            image.onerror = function () { image.remove(); };
            image.src = api.coverUrl(track.cover, 96);
          }
          var song = node('span', '', 'sc-song', play);
          node('strong', (index + 1) + '. ' + track.title, '', song);
          node('small', track.artist, '', song);
          action('↑', 'Subir', 'move', index - 1).disabled = index === 0;
          action('↓', 'Bajar', 'move', index + 1).disabled = index === device.count - 1;
          action('×', 'Quitar de la cola', 'remove');
        });
        if (device.count > 25) {
          var pages = node('div', '', 'sc-row');
          button('Anteriores', function () { showPage(page - 25); }, '', pages).disabled = !page;
          button('Siguientes', function () { showPage(page + 25); }, '', pages).disabled = page + 25 >= device.count;
        }
      }
      button('Elegir más canciones', function () { panel.close(); }, 'sc-primary');
    }

    // Mostrar el valor elegido hasta que llegue la confirmación del destino.
    function meter(device, kind, parent, command) {
      var seek = kind === 'seek';
      var slider = node('input', '', 'sc-' + kind, parent);
      slider.type = 'range';
      slider.max = seek ? device.duration : 100;
      slider.disabled = seek && !device.duration;
      slider.setAttribute('aria-label', (seek ? 'Posición en ' : 'Volumen en ') + name(device));
      var readout = node(seek ? 'output' : 'span', '', '', parent);
      var current = seek ? node('b', '', '', readout) : readout;
      if (seek) node('span', clock(device.duration), '', readout);
      var dragging = false;
      var until = 0;
      function paint() {
        var value = Number(slider.value);
        slider.style.setProperty('--sc-fill', (slider.max > 0 ? 100 * value / slider.max : 0) + '%');
        current.textContent = seek ? clock(value) : value + '%';
        slider.setAttribute('aria-valuetext', current.textContent + (seek ? ' de ' + clock(device.duration) : ''));
      }
      slider.onpointerdown = function (event) {
        dragging = true;
        slider.setPointerCapture(event.pointerId);
      };
      slider.onpointerup = slider.onpointercancel = slider.onlostpointercapture = slider.onblur = function () { dragging = false; };
      slider.oninput = paint;
      slider.onchange = function () {
        dragging = false;
        until = Date.now() + 3000;
        command(kind, Number(slider.value));
      };
      slider.draggingFor = function (target) {
        return dragging && target.id === device.id && target.event === device.event;
      };
      slider.syncValue = function (value) {
        if (dragging || (Date.now() < until && Math.abs(value - slider.value) > (seek ? 1 : 0))) return;
        until = 0;
        slider.value = Math.floor(value);
        paint();
      };
      slider.syncValue(seek ? device.position : device.volume);
    }

    function remoteControls(device) {
      function command(action, to) {
        send({ action: action, expected: device.event, target: device.id, to: to || 0 });
      }
      if (supported(device)) button('Cola de reproducción · ' + device.count, openQueue, 'sc-queue-open');
      else node('small', 'Actualiza Listen y el destino para ver la cola.');
      var card = node('div', '', 'sc-track');
      if (device.cover && api.coverUrl) {
        var art = node('img', '', '', card);
        art.alt = '';
        art.onerror = function () { art.hidden = true; };
        art.src = api.coverUrl(device.cover, 180);
      }
      var info = node('div', '', '', card);
      node('strong', device.title || 'Elige una canción', '', info);
      node('small', device.artist || 'Desde tu biblioteca', '', info);
      if (device.event) {
        meter(device, 'seek', content, command);
        var row = node('div', '', 'sc-transport');
        if (device.controls === 2) icon(row, 'shuffle', 'Aleatorio', function () {
          command('shuffle', device.shuffle ? 0 : 1);
        }, device.shuffle);
        icon(row, 'previous', 'Anterior', function () { command('previous'); });
        icon(row, device.playing ? 'pause' : 'play', device.playing ? 'Pausar' : 'Reproducir', function () {
          command(device.playing ? 'pause' : 'play');
        });
        icon(row, 'next', 'Siguiente', function () { command('next'); });
        if (device.controls === 2) {
          var repeat = icon(row, 'repeat', 'Repetir · ' + (device.repeat === 'one' ? 'canción' :
            device.repeat === 'all' ? 'lista' : 'desactivado'), function () { command('repeat'); }, device.repeat !== 'off');
          if (device.repeat === 'one') node('b', '1', '', repeat);
        }
      }
      if (device.controls === 2) {
        var level = node('div', '', 'sc-level');
        icon(level, device.muted ? 'silent' : 'sound', device.muted ? 'Activar sonido' : 'Silenciar', function () {
          command('mute', device.muted ? 0 : 1);
        }, device.muted);
        if (device.volume !== null) {
          meter(device, 'volume', level, command);
        } else node('small', 'Ajusta el volumen con los botones del ' + device.platform + '.', '', level);
        button('Elegir música para ' + name(device), function () { panel.close(); }, 'sc-primary');
      } else node('small', 'Actualiza el destino para elegir canciones y controlar el volumen.');
      button('Dejar de controlar', function () { clearQueueView(); remote = requested = pending = null; render(); });
    }

    function render() {
      badge();
      if (!panel.open) return;
      var local = find(id);
      var selected = find(remote);
      var source = selected || local;
      // No reconstruir controles durante el arrastre ni perder el foco en cada latido.
      var signature = JSON.stringify([remote, page, Boolean(rows), selected && selected.revision, move, !!offer, !!starting, devices.map(function (d) {
        return [d.id, d.event, d.playing, d.online, d.locked, d.duration, d.shuffle, d.repeat, d.muted, d.controls];
      })]);
      if (selected && !move && page === null && Array.from(content.querySelectorAll('input[type=range]')).some(function (input) {
        return input.draggingFor && input.draggingFor(selected);
      })) return;
      if (last === signature) {
        var level = content.querySelector('.sc-volume');
        if (level) level.syncValue(selected.volume);
        var slider = content.querySelector('.sc-seek');
        if (slider) slider.syncValue(selected.position);
        return;
      }
      last = signature;
      var controls = Array.from(content.querySelectorAll('button,input'));
      var focus = controls.indexOf(document.activeElement);
      content.textContent = '';
      if (!local) return;
      if (move) {
        node('strong', name(find(move.source)) + ' → ' + name(find(move.target)), 'sc-now');
        node('p', find(move.source).title);
        if (move.target === id && offer && !starting) {
          button('Continuar en este ' + platform, start, 'sc-primary');
          node('small', 'El otro dispositivo se pausará cuando empiece a sonar aquí.');
        } else {
          node('p', starting ? 'Iniciando reproducción…' : move.ready ?
            'Confirma en ' + name(find(move.target)) + ' para continuar.' : 'Preparando la cola…');
        }
        if (!starting) button('Cancelar', function () { send({ action: 'cancel', move: move.id }); });
        return;
      }
      node('strong', name(source) + (selected ? ' · Control remoto' : ' · Este dispositivo'), 'sc-now');
      if (selected && page !== null && supported(selected)) {
        queueView(selected);
        return;
      }
      if (selected) remoteControls(selected);
      else {
        node('p', source.title || 'Sin reproducción');
        if (source.event && !source.playing && !local.locked) {
          button('Reproducir aquí', function () {
            if (!player.getPlaybackState().isPlaying) player.toggle();
          });
        }
      }
      if (local.locked) {
        node('p', 'Sal de Ritmo para usar Connect.');
        return;
      }
      devices.forEach(function (d) {
        if (d.id === id || !d.online || d.locked || (!d.event && d.controls !== 2) || d.id === remote) return;
        var control = button('Controlar ' + name(d), function () { clearQueueView(); remote = d.id; render(); schedule(0); }, 'sc-primary');
        node('small', d.title || 'Disponible', '', control);
      });
      if (devices.length < 2) node('p', 'Abre Sonaris con tu cuenta en otro dispositivo.');
      else if (!local.locked && source.event) {
        node('h3', source.event ? 'Transferir reproducción' : 'Dispositivos');
        devices.forEach(function (d) {
          if (d.id === source.id || (selected && d.id !== id)) return;
          var item = button(name(d) + (d.id === id ? ' · Este dispositivo' : ''), function () {
            send({ action: 'move', source: source.id, target: d.id });
          });
          item.disabled = !source.event || !d.online || d.locked;
          node('small', !d.online ? 'Desconectado' : d.locked ? 'En Ritmo' : d.title || 'Disponible', '', item);
        });
      }
      var airplay = document.getElementById('airplay-open');
      if (airplay && !airplay.hidden) button('AirPlay', function () { panel.close(); airplay.click(); });
      var next = content.querySelectorAll('button,input')[focus];
      if (next) next.focus({ preventScroll: true });
    }

    function start() {
      if (locked() || !move || !offer || starting || !valid() || api !== getApi()) return;
      var source = find(move.source);
      if (!source || !source.online || source.event !== offer.event || Date.now() - updated > 8000) {
        message.textContent = 'Actualizando el dispositivo…';
        schedule(0);
        return;
      }
      try {
        offer.active = source.active;
        offer.listened = source.listened;
        offer.scrobbled = source.scrobbled;
        var elapsed = source.playing ? source.age + (Date.now() - updated) / 1000 : 0;
        var position = source.position + Math.min(elapsed, 2);
        if (source.duration && position >= source.duration) throw new Error();
        if (!player.connectStart(offer, api, position, true)) throw new Error();
        starting = Date.now();
        render();
        schedule(250);
      } catch (_) {
        send({ action: 'cancel', move: move.id });
        message.textContent = 'No se pudo recuperar la cola.';
      }
    }

    function apply(command) {
      if (locked()) return;
      if (command.action === 'edit') {
        var edit = JSON.parse(command.data);
        if (!edit || typeof edit.key !== 'string' || edit.key.length > 95) return;
        var ok = player.editQueue(edit, api);
        receipts = receipts.concat([(ok ? '' : '!') + edit.key]).slice(-16);
        return;
      }
      if (command.action === 'queue') return receiveQueue(command);
      if (command.action === 'volume' && player.connectLevel) return player.connectLevel(command.position);
      if (command.action === 'mute') return player.connectMute(Boolean(command.position));
      if (!command.event || player.connectEvent() !== command.event) return;
      if (command.action === 'shuffle') player.setShuffle(Boolean(command.position));
      if (command.action === 'repeat') player.cycleRepeat();
      if (command.action === 'next') player.next();
      if (command.action === 'previous') player.previous();
      if (command.action === 'seek') player.seekToPosition(command.position);
      if ((command.action === 'play' || command.action === 'pause') &&
          player.getPlaybackState().isPlaying !== (command.action === 'play')) player.toggle();
    }

    function receive(response, request) {
      controlled = response.controlled;
      devices = response.devices;
      updated = Date.now();
      if (remote && (locked() || !find(remote) || !find(remote).online || (!find(remote).event && find(remote).controls !== 2) || find(remote).locked)) {
        remote = null;
        message.textContent = 'Control remoto finalizado.';
      }
      if (requested) {
        if (requested.target !== remote || updated - requested.at > 15000) {
          requested = null;
          message.textContent = 'Sin confirmación. Comprueba el otro dispositivo.';
        } else if (find(remote).ack === requested.key && find(remote).playing) {
          apply({ action: 'pause', event: requested.local });
          requested = null;
          message.textContent = 'Sonando en ' + name(find(remote));
        } else message.textContent = 'Esperando a ' + name(find(remote)) + '…';
      }
      changed = response.commands.length > 0;
      response.commands.forEach(apply);
      var previous = move;
      var wasStarting = Boolean(starting);
      move = response.move;
      syncQueue(response, request);
      if (!move || !previous || previous.id !== move.id) {
        if (previous && previous.target === id && wasStarting) {
          player.connectFinish(previous.event, previous.accepted ? find(previous.source) : null);
        }
        offer = starting = null;
        if (previous && !move && !previous.accepted && previous.target === id) {
          if (wasStarting) apply({ action: 'pause', event: previous.event });
        }
        if (previous && !move) message.textContent = previous.accepted ? 'Transferencia completada.' :
          'Transferencia cancelada o caducada.';
      }
      if (move && move.source === id) {
        if (move.accepted) {
          apply({ action: 'pause', event: move.event });
          if (player.connectProgress().pending) return;
          send({ action: 'cancel', move: move.id });
        } else if (!move.ready) {
          var snapshot = player.connectSnapshot();
          var data = JSON.stringify(snapshot);
          if (!snapshot || snapshot.event !== move.event || new Blob([JSON.stringify(data)]).size > 1000000 || data.length > 512000) {
            send({ action: 'cancel', move: move.id });
            message.textContent = 'La cola ha cambiado o es demasiado grande.';
          } else send({ action: 'offer', move: move.id, data: data });
        }
      } else if (move && move.target === id) {
        if (response.data) {
          offer = JSON.parse(response.data);
          if (!panel.open && !document.hidden) panel.showModal();
        }
        if (move.accepted) {
          remote = null;
          message.textContent = 'Reproduciendo aquí.';
        } else if (starting && player.connectEvent() === move.event && player.connectProgress().audible && player.getPlaybackState().isPlaying) {
          send({ action: 'accept', move: move.id });
        } else if (starting && Date.now() - starting > 12000) {
          apply({ action: 'pause', event: move.event });
          player.connectFinish(move.event, null);
          starting = null;
          message.textContent = 'El audio no ha arrancado. Pulsa para reintentar.';
        }
      }
      render();
    }

    function poll() {
      if (api !== getApi() || !valid()) reset();
      if (busy) return;
      if (!api || !listen.isConfigured()) {
        systemControls(null);
        message.textContent = 'Conecta tu cuenta de Sonaris Listen para usar Connect.';
        schedule(4000);
        return;
      }
      busy = true;
      changed = false;
      var session = id;
      var state = player.getPlaybackState();
      var track = player.getCurrentTrack();
      var change = locked() ? {} : pending || {};
      pending = null;
      if (!change.action && !waiting && edits.length && !locked() && !move) {
        var edit = edits.shift();
        if (edit.target === remote && Date.now() - edit.at < 10000) {
          waiting = edit;
          change = { action: 'edit', target: remote, expected: edit.expected, data: edit.data };
        } else notice('El cambio de cola ha caducado.');
      }
      var queue = player.queueState();
      var progress = player.connectProgress();
      var modes = player.connectModes();
      var level = player.connectVolume();
      var request = Object.assign({
        ack: received && received.event === player.connectEvent() && progress.audible ? received.key : '',
        revision: queue.revision, count: queue.count, receipts: receipts,
        page: remote && panel.open ? page : null,
        preview: Number.isInteger(previewOffset) && !locked() && !change.action ?
          { offset: previewOffset, rows: JSON.stringify(player.queuePreview(previewOffset)) } : undefined,
        controls: 2, volume: level, muted: modes.muted || level === 0, shuffle: modes.shuffle, repeat: modes.repeat,
        artist: Array.from(String(track && track.artist || '')).slice(0, 160).join(''),
        cover: Array.from(String(track && track.coverArt || '')).slice(0, 512).join(''),
        active: progress.active, listened: progress.listened, scrobbled: progress.scrobbled,
        watching: remote || '',
        id: id, platform: platform, title: Array.from(String(track && track.title || '')).slice(0, 160).join(''),
        position: Math.max(0, state.positionSeconds || 0), duration: Math.max(0, state.durationSeconds || 0),
        playing: state.isPlaying, event: player.connectEvent() || '', locked: locked(),
        received: offer && move ? move.id : ''
      }, change);
      listen.connect(request).then(function (response) {
        if (session !== id || !valid() || api !== getApi()) return;
        if (failures || change.action || !devices.length) message.textContent = '';
        failures = 0;
        receive(response, request);
      }).catch(function (error) {
        if (session !== id) return;
        failures++;
        if (change.action === 'edit') notice('Sin confirmación. Comprueba la cola del destino.');
        if (change.action === 'queue') {
          requested = null;
          if (!panel.open) panel.showModal();
        }
        message.textContent = error.status === 404 ? 'Actualiza Sonaris Listen para usar Connect.' :
          error.status === 409 ? 'El dispositivo ya no está disponible o hay una transferencia en curso.' :
          'No se pudo conectar con Sonaris Listen.';
        if (Date.now() - updated > 12000) {
          if (starting && move && !move.accepted) apply({ action: 'pause', event: move.event });
          if (starting && move) player.connectFinish(move.event, find(move.source));
          clearQueueView();
          devices = [];
          remote = offer = move = starting = null;
          render();
        }
      }).then(function () {
        if (session !== id) return;
        busy = false;
        schedule(pending ? 0 : changed ? 120 : failures ? Math.min(30000, 3000 * failures) :
          (Number.isInteger(previewOffset) || (!waiting && edits.length)) ? 100 : move ? 450 : controlled || remote && panel.open ? 500 :
          panel.open || devices.length > 1 && (state.isPlaying || !document.hidden) ? 1200 : 4000);
      });
    }

    reset();
    document.addEventListener('click', function (event) {
      if (!remote || locked() || !valid() || getApi() !== api || !event.target.closest) return;
      if (!event.target.closest('[data-pane-button="queue"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openQueue();
    }, true);
    panel.addEventListener('close', function () { page = rows = null; last = ''; });
    buttons.forEach(function (button) {
      button.onclick = function () {
        if (api !== getApi() || !valid()) reset();
        panel.showModal();
        render();
        schedule(0);
      };
    });
    panel.querySelector('.sc-close').onclick = function () { panel.close(); };
    panel.addEventListener('keydown', function (event) { event.stopPropagation(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (offer && move && !move.accepted && valid() && api === getApi() && !panel.open) panel.showModal();
      schedule(0);
    });
    schedule(1000);
  }

  root.SonarisConnect = { init: init };
})(window);
