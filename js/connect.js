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

    function locked() {
      return player.isPlaybackLocked() || inRoom();
    }

    function reset() {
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
      if (pending || locked() || !valid() || getApi() !== api) return;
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

    function render() {
      badge();
      if (!panel.open) return;
      var local = find(id);
      var selected = find(remote);
      var source = selected || local;
      // No reconstruir controles durante el arrastre ni perder el foco en cada latido.
      var signature = JSON.stringify([remote, move, !!offer, !!starting, devices.map(function (d) {
        return [d.id, d.event, d.playing, d.online, d.locked, d.duration];
      })]);
      if (last === signature) {
        var slider = content.querySelector('input');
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
      node('p', source.title || 'Sin reproducción');
      if (selected) {
        function command(action, to) {
          send({ action: action, expected: selected.event, target: remote, to: to || 0 });
        }
        var range = node('input', '');
        range.type = 'range';
        range.max = selected.duration;
        range.value = selected.position;
        range.disabled = !selected.duration;
        range.setAttribute('aria-label', 'Posición en ' + name(selected));
        range.onchange = function () { command('seek', Number(range.value)); };
        node('output', clock(selected.position) + ' / ' + clock(selected.duration));
        var row = node('div', '', 'sc-row');
        button('Anterior', function () { command('previous'); }, '', row);
        button(selected.playing ? 'Pausar' : 'Reproducir', function () {
          command(selected.playing ? 'pause' : 'play');
        }, 'sc-primary', row);
        button('Siguiente', function () { command('next'); }, '', row);
        button('Dejar de controlar', function () { remote = null; render(); });
      }
      if (local.locked) {
        node('p', 'Sal de Ritmo para usar Connect.');
        return;
      }
      devices.forEach(function (d) {
        if (d.id === id || !d.online || d.locked || !d.event || d.id === remote) return;
        var control = button('Controlar ' + name(d), function () { remote = d.id; render(); schedule(0); }, 'sc-primary');
        node('small', d.title, '', control);
      });
      if (devices.length < 2) node('p', 'Abre Sonaris con tu cuenta en otro dispositivo.');
      else if (!local.locked) {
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
      if (locked() || !command.event || player.connectEvent() !== command.event) return;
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
      if (remote && (locked() || !find(remote) || !find(remote).online || !find(remote).event || find(remote).locked)) {
        remote = null;
        message.textContent = 'Control remoto finalizado.';
      }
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
      var session = id;
      var state = player.getPlaybackState();
      var track = player.getCurrentTrack();
      var change = locked() ? {} : pending || {};
      pending = null;
      var progress = player.connectProgress();
      var request = Object.assign({
        active: progress.active, listened: progress.listened, scrobbled: progress.scrobbled,
        watching: panel.open && remote || '',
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
        schedule(pending ? 0 : failures ? Math.min(30000, 3000 * failures) :
          move ? 450 : controlled || panel.open && remote ? 650 :
          panel.open || devices.length > 1 && state.isPlaying ? 1200 : 4000);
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
