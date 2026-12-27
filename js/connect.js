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

    function badge() {
      var device = find(remote);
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

    function remoteControls(device) {
      function command(action, to) {
        send({ action: action, expected: device.event, target: device.id, to: to || 0 });
      }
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
        var seek = node('input', '', 'sc-seek');
        seek.type = 'range';
        seek.max = device.duration;
        seek.value = device.position;
        seek.disabled = !device.duration;
        seek.setAttribute('aria-label', 'Posición en ' + name(device));
        var time = node('output', clock(device.position) + ' / ' + clock(device.duration));
        seek.oninput = function () { time.textContent = clock(Number(seek.value)) + ' / ' + clock(device.duration); };
        seek.onchange = function () { command('seek', Number(seek.value)); };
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
          var volume = node('input', '', 'sc-volume', level);
          volume.type = 'range';
          volume.value = device.volume;
          volume.setAttribute('aria-label', 'Volumen en ' + name(device));
          var amount = node('span', device.volume + '%', '', level);
          volume.oninput = function () { amount.textContent = volume.value + '%'; };
          volume.onchange = function () { command('volume', Number(volume.value)); };
        } else node('small', 'Ajusta el volumen con los botones del ' + device.platform + '.', '', level);
        button('Elegir música para ' + name(device), function () { panel.close(); }, 'sc-primary');
      } else node('small', 'Actualiza el destino para elegir canciones y controlar el volumen.');
      button('Dejar de controlar', function () { remote = requested = pending = null; render(); });
    }

    function render() {
      badge();
      if (!panel.open) return;
      var local = find(id);
      var selected = find(remote);
      var source = selected || local;
      // No reconstruir controles durante el arrastre ni perder el foco en cada latido.
      var signature = JSON.stringify([remote, move, !!offer, !!starting, devices.map(function (d) {
        return [d.id, d.event, d.playing, d.online, d.locked, d.duration, d.shuffle, d.repeat, d.muted, d.controls];
      })]);
      if (last === signature) {
        var level = content.querySelector('.sc-volume');
        if (level && document.activeElement !== level) {
          level.value = selected.volume;
          content.querySelector('.sc-level span').textContent = selected.volume + '%';
        }
        var slider = content.querySelector('.sc-seek');
        if (slider && document.activeElement !== slider) slider.value = selected.position;
        var time = content.querySelector('output');
        if (time) time.textContent = clock(selected.position) + ' / ' + clock(selected.duration);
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
        var control = button('Controlar ' + name(d), function () { remote = d.id; render(); schedule(0); }, 'sc-primary');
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

    function receive(response) {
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
      var progress = player.connectProgress();
      var modes = player.connectModes();
      var level = player.connectVolume();
      var request = Object.assign({
        ack: received && received.event === player.connectEvent() && progress.audible ? received.key : '',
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
        receive(response);
      }).catch(function (error) {
        if (session !== id) return;
        failures++;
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
          devices = [];
          remote = offer = move = starting = null;
          render();
        }
      }).then(function () {
        if (session !== id) return;
        busy = false;
        schedule(pending ? 0 : changed ? 120 : failures ? Math.min(30000, 3000 * failures) :
          move ? 450 : controlled || remote && panel.open ? 500 :
          panel.open || devices.length > 1 && (state.isPlaying || !document.hidden) ? 1200 : 4000);
      });
    }

    reset();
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
