(function (root) {
  'use strict';

  // Las salas viven en Sonaris Listen. El prefijo solo sirve para ocultar y borrar
  // las playlists que creaban las versiones anteriores.
  var OLD_PREFIX = '__sonaris_ritmo_v1_';
  var PROTOCOL = 'sonaris-ritmo';
  var VERSION = 1;
  // Latido del anfitrión y respaldo del invitado: lo normal es enterarse de los cambios al instante.
  var TICK_MS = 2000;
  // El anfitrión mira su reproductor con esta frecuencia y publica en cuanto algo cambia.
  var WATCH_MS = 250;
  // Cuánto deja el invitado la petición abierta en Listen esperando un cambio.
  var HOLD_SECONDS = 8;
  // Una espera más corta que esto, sin cambios, es que Listen no la aceptó.
  var REFUSED_HOLD_MS = 1000;
  // Un salto mayor que esto entre lo esperado y lo que suena es un cambio de posición del anfitrión.
  var JUMP_SECONDS = 0.8;
  var MAX_LATENCY_MS = 1500;
  var INVITE_POLL_MS = 15000;
  // En cola abierta, intentos de obtener una canción pedida antes de descartarla.
  var ACCEPT_ATTEMPTS = 5;

  function isInternalPlaylist(name) {
    return typeof name === 'string' && name.indexOf(OLD_PREFIX) === 0;
  }

  function normalizeServerUrl(value) {
    return String(value || '').trim().replace(/\/+$/, '').toLowerCase();
  }

  function encodeInvite(serverUrl, roomId) {
    var payload = JSON.stringify({
      app: 'sonaris-kv',
      protocol: PROTOCOL,
      version: VERSION,
      serverUrl: String(serverUrl || '').replace(/\/+$/, ''),
      roomId: roomId
    });
    try {
      var encoded = root.btoa(unescape(encodeURIComponent(payload)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return 'sonaris-ritmo1-' + encoded;
    } catch (error) {
      return '';
    }
  }

  function decodeInvite(value, serverUrl) {
    var text = String(value || '').trim();
    var roomId = text.match(/^[a-f0-9]{8}$/i);
    if (roomId) return { roomId: roomId[0].toLowerCase() };
    var match = text.match(/sonaris-ritmo1-([A-Za-z0-9_-]+)/);
    if (!match) throw new Error('Escribe el código de Ritmo o pega una invitación de Sonaris.');
    var payload;
    try {
      var base64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4) base64 += '=';
      payload = JSON.parse(decodeURIComponent(escape(root.atob(base64))));
    } catch (error) {
      throw new Error('La invitación de Ritmo no es válida.');
    }
    if (!payload || payload.app !== 'sonaris-kv' || payload.protocol !== PROTOCOL ||
        payload.version !== VERSION ||
        !/^[a-f0-9]{8}$/i.test(payload.roomId || '') ||
        !/^https?:\/\//i.test(payload.serverUrl || '')) {
      throw new Error('La invitación de Ritmo no es válida.');
    }
    if (normalizeServerUrl(payload.serverUrl) !== normalizeServerUrl(serverUrl)) {
      throw new Error('La invitación pertenece a otra dirección de Navidrome.');
    }
    return { roomId: payload.roomId.toLowerCase() };
  }

  function create(options) {
    options = options || {};
    var api = options.api;
    var listen = options.listen;
    var player = options.player;
    var username = options.username || (api && api.username) || '';
    var onChange = options.onChange || function () {};
    var onNotice = options.onNotice || function () {};
    var failedAccepts = Object.create(null);
    var setTimer = options.setInterval || function (callback, delay) {
      return root.setInterval(callback, delay);
    };
    var clearTimer = options.clearInterval || function (id) {
      root.clearInterval(id);
    };
    var now = options.now || function () { return Date.now(); };
    var later = options.setTimeout || function (callback, delay) {
      return root.setTimeout(callback, delay);
    };
    var cancelLater = options.clearTimeout || function (id) {
      root.clearTimeout(id);
    };
    var session = null;
    var room = null;
    var timer = null;
    var watchTimer = null;
    var chainTimer = null;
    var lastPublished = null;
    var lastRev = null;
    var chain = false;
    // Lo que tarda un mensaje en llegar a Listen (media ida y vuelta), suavizado.
    var oneWay = 0;
    var inviteTimer = null;
    var invites = [];
    var submitting = Object.create(null);
    var sequence = 0;
    var queue = Promise.resolve();
    var ticking = null;
    var disposed = false;
    var cleaned = false;
    var lastError = '';
    var lastSignature = '';

    function connected() {
      return Boolean(listen && listen.isConfigured());
    }

    function sessionSnapshot() {
      if (!session || !room) {
        return { active: false, role: 'none', invites: invites.slice(), error: lastError };
      }
      var requests = room.requests || [];
      return {
        active: true,
        role: session.role,
        sessionId: session.roomId,
        name: room.name,
        host: room.host,
        participants: room.participants.slice(),
        currentTrack: room.currentTrack,
        isPlaying: room.isPlaying,
        queueMode: room.queueMode,
        invited: room.invited.slice(),
        rejected: room.rejected.slice(),
        playQueue: room.playQueue.slice(),
        suggestions: session.role === 'host' ? requests.slice() : [],
        pending: session.role === 'guest' ? requests.map(function (item) {
          return { id: item.trackId, trackId: item.trackId, requestId: item.requestId,
            title: 'Canción solicitada', artist: '', addedBy: username };
        }) : [],
        invite: encodeInvite(api.serverUrl, session.roomId),
        error: lastError
      };
    }

    function notify(force) {
      var snapshot = sessionSnapshot();
      var next = JSON.stringify(snapshot);
      if (!force && next === lastSignature) return;
      lastSignature = next;
      onChange(snapshot);
    }

    function fail(error) {
      lastError = error && error.message ? error.message : String(error || 'Error desconocido');
      notify(true);
    }

    // Las operaciones van de una en una para que no se pisen.
    function serial(operation) {
      var result = queue.then(operation);
      queue = result.then(function () {}, function () {});
      return result;
    }

    function send(change) {
      if (!connected()) {
        return Promise.reject(new Error('Ritmo necesita Sonaris Listen. Conéctalo en la pestaña Listen.'));
      }
      return listen.ritmo(change);
    }

    function roomCall(active, action, data) {
      var change = { action: action, room: active.roomId };
      Object.keys(data || {}).forEach(function (key) { change[key] = data[key]; });
      return send(change).then(function (view) {
        if (session === active && view && view.sessionId) {
          room = view;
          lastError = '';
        }
        return view;
      });
    }

    function stopTimer() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      if (watchTimer !== null) clearTimer(watchTimer);
      watchTimer = null;
      if (chainTimer !== null) cancelLater(chainTimer);
      chainTimer = null;
      lastPublished = null;
      lastRev = null;
      chain = false;
      oneWay = 0;
    }

    function measure(wireMs) {
      var sample = Math.max(0, Math.min(MAX_LATENCY_MS, wireMs / 2));
      oneWay = oneWay ? oneWay * 0.7 + sample * 0.3 : sample;
    }

    function bind(view) {
      if (disposed) throw new Error('La conexión de Ritmo se ha cerrado.');
      session = { role: view.role, roomId: view.sessionId };
      room = view;
      lastError = '';
      if (session.role === 'guest') {
        player.setPlaybackLocked(true);
        player.stop();
      }
      stopTimer();
      timer = setTimer(runTick, TICK_MS);
      if (session.role === 'host') watchTimer = setTimer(watchHost, WATCH_MS);
      notify(true);
      runTick();
      return sessionSnapshot();
    }

    function playback() {
      var track = player.getCurrentTrack();
      var state = player.getPlaybackState();
      var upcoming = player.getQueue();
      return {
        trackId: track && track.id ? String(track.id) : null,
        isPlaying: Boolean(state.isPlaying),
        positionMs: Math.max(0, Number(state.positionSeconds) || 0) * 1000,
        playQueue: upcoming.tracks.slice(upcoming.index + 1, upcoming.index + 31).map(function (item) {
          return String(item.id);
        })
      };
    }

    function insertNext(track) {
      if (typeof player.insertNext === 'function') player.insertNext(track);
      else player.addToQueue(track);
    }

    function publish(active) {
      var started = now();
      var data = playback();
      lastPublished = {
        trackId: data.trackId, isPlaying: data.isPlaying, positionMs: data.positionMs,
        at: started, queue: data.playQueue.join(',')
      };
      // La posición ya tiene la edad de lo que tarde en llegar a Listen: se le indica.
      if (oneWay) data.delayMs = Math.round(oneWay);
      return roomCall(active, 'sync', { playback: data }).then(function (view) {
        measure(now() - started);
        return view;
      });
    }

    // Publica sin esperar al latido cuando el anfitrión pausa, reanuda, salta o cambia de canción.
    function watchHost() {
      if (!session || session.role !== 'host' || ticking || !lastPublished) return;
      var data = playback();
      var last = lastPublished;
      var expected = last.positionMs + (last.isPlaying ? now() - last.at : 0);
      if (data.trackId !== last.trackId || data.isPlaying !== last.isPlaying ||
          data.playQueue.join(',') !== last.queue ||
          Math.abs(data.positionMs - expected) > JUMP_SECONDS * 1000) {
        runTick();
      }
    }

    function accept(active, item) {
      return api.getSong(item.trackId).then(function (track) {
        if (!track) throw new Error('No se encontró la canción en Navidrome.');
        if (session !== active) return null;
        return roomCall(active, 'resolve', { requestId: item.requestId, accepted: true }).then(function () {
          insertNext(track);
        });
      });
    }

    // Una canción que no se puede obtener no debe reintentarse para siempre ni frenar a las demás.
    function acceptAutomatically(active, item) {
      return accept(active, item).catch(function () {
        failedAccepts[item.requestId] = (failedAccepts[item.requestId] || 0) + 1;
        if (failedAccepts[item.requestId] < ACCEPT_ATTEMPTS || session !== active) return null;
        delete failedAccepts[item.requestId];
        return roomCall(active, 'resolve', { requestId: item.requestId, accepted: false }).then(function () {
          onNotice('No se pudo añadir una canción pedida: no está disponible.');
        });
      });
    }

    function hostTick(active) {
      return publish(active).then(function () {
        if (session !== active || room.queueMode !== 'open' || !room.requests.length) return null;
        return room.requests.slice().reduce(function (work, item) {
          return work.then(function () { return session === active ? acceptAutomatically(active, item) : null; });
        }, Promise.resolve()).then(function () {
          return session === active ? publish(active) : null;
        });
      });
    }

    function guestTick(active) {
      var requestedAt = now();
      // Con la última versión ya recibida, Listen mantiene la petición abierta hasta que cambie algo.
      var wait = lastRev === null ? {} : { since: lastRev, hold: HOLD_SECONDS };
      return roomCall(active, 'sync', wait).then(function (view) {
        if (session !== active) return null;
        var previousRev = lastRev;
        lastRev = typeof view.rev === 'number' ? view.rev : null;
        // Si Listen contesta al momento y sin novedades, no pudo dejar la petición en espera (están
        // todas ocupadas): se espera al latido en vez de repetirla enseguida y saturar el servidor.
        chain = lastRev !== null && !(lastRev === previousRev && (Number(view.heldMs) || 0) < REFUSED_HOLD_MS);
        // Lo que esperó en el servidor no es red; se resta para medirla.
        measure(now() - requestedAt - (Number(view.heldMs) || 0));
        var target = (view.positionMs + (view.isPlaying ? view.positionAgeMs + oneWay : 0)) / 1000;
        var hostTrackId = view.currentTrack && view.currentTrack.trackId;
        var local = player.getCurrentTrack();
        var current = player.getPlaybackState();
        var localQueue = player.getQueue();
        var localIds = localQueue.tracks.slice(localQueue.index + 1).map(function (track) {
          return String(track.id);
        });
        var ids = view.playQueue.map(function (item) { return item.trackId; });
        var queueChanged = JSON.stringify(ids) !== JSON.stringify(localIds);
        function loadUpcoming() {
          return Promise.all(ids.map(function (id) {
            return api.getSong(id).then(function (track) {
              if (!track) throw new Error('No se encontró una canción de la cola compartida.');
              return track;
            });
          }));
        }
        if (!hostTrackId) {
          if (local) player.stop();
          if (!ids.length || (!queueChanged && !local)) return null;
          return loadUpcoming().then(function (tracks) {
            if (session === active) player.setSynchronizedQueue(tracks);
          });
        }
        var needsLoad = !local || String(local.id) !== String(hostTrackId);
        // Parado y en su sitio no hay nada que hacer; sonando, el reproductor ajusta la deriva.
        if (!needsLoad && !queueChanged && current.isPlaying === view.isPlaying && !view.isPlaying &&
            Math.abs(current.positionSeconds - target) <= 0.3) return null;
        return Promise.all([
          needsLoad ? api.getSong(hostTrackId) : local,
          queueChanged ? loadUpcoming() : null
        ]).then(function (results) {
          if (session !== active) return;
          if (!results[0]) throw new Error('No se encontró la canción actual en Navidrome.');
          player.setSynchronizedPlayback(results[0], api, target, view.isPlaying, results[1]);
        });
      });
    }

    // Se sale de la sala en este equipo.
    function drop(reason) {
      if (!session) return;
      if (session.role === 'guest') player.setPlaybackLocked(false);
      stopTimer();
      session = null;
      room = null;
      lastError = reason || '';
      notify(true);
    }

    function runTick() {
      if (!session) return Promise.resolve();
      if (ticking) return ticking;
      var active = session;
      ticking = serial(function () {
        if (session !== active) return null;
        return active.role === 'host' ? hostTick(active) : guestTick(active);
      }).then(function () {
        ticking = null;
        if (session !== active) return null;
        notify(false);
        // Siguiente espera enseguida: así no se pierde ningún cambio entre una petición y otra.
        if (active.role === 'guest' && chain && chainTimer === null) {
          chainTimer = later(function () { chainTimer = null; runTick(); }, 20);
        }
        if (active.role === 'host' && room.hadParticipants && !room.participants.length) {
          return leave('La sala se cerró automáticamente al quedar solo el anfitrión.');
        }
        return null;
      }).catch(function (error) {
        ticking = null;
        chain = false;
        if (session !== active) return;
        if (error.status === 410 || (active.role === 'guest' && error.status === 403)) drop(error.message);
        else fail(error);
      });
      return ticking;
    }

    function removeOldPlaylists() {
      if (cleaned || !api.getPlaylists) return;
      cleaned = true;
      api.getPlaylists().then(function (playlists) {
        return (playlists || []).filter(function (playlist) {
          return playlist && isInternalPlaylist(playlist.name) &&
            String(playlist.owner).toLowerCase() === username.toLowerCase();
        }).reduce(function (previous, playlist) {
          return previous.then(function () { return api.deletePlaylist(playlist.id); });
        }, Promise.resolve());
      }).catch(function () { cleaned = false; });
    }

    function refreshInvites() {
      if (disposed || session || !connected()) return Promise.resolve(sessionSnapshot());
      removeOldPlaylists();
      return send().then(function (result) {
        if (disposed || session) return sessionSnapshot();
        invites = result.invites.map(function (item) {
          return { sessionId: item.sessionId, name: item.name, host: item.host };
        });
        lastError = '';
        notify(false);
        return sessionSnapshot();
      });
    }

    function start(change) {
      if (disposed) return Promise.reject(new Error('La conexión de Ritmo se ha cerrado.'));
      if (session) return Promise.reject(new Error('Ya estás en una sala de Ritmo.'));
      return serial(function () { return send(change).then(bind); });
    }

    function join(value, invitedOnly) {
      var invitation;
      try { invitation = decodeInvite(value, api.serverUrl); }
      catch (error) { return Promise.reject(error); }
      return start({ action: 'join', room: invitation.roomId, invited: invitedOnly });
    }

    function rejectInvite(roomId) {
      if (disposed || session) {
        return Promise.reject(new Error('No puedes rechazar una invitación mientras estás en una sala.'));
      }
      return send({ action: 'reject', room: String(roomId || '') }).then(function () {
        invites = invites.filter(function (item) { return item.sessionId !== roomId; });
        lastError = '';
        notify(true);
        return sessionSnapshot();
      });
    }

    function hostAction(action, data, message) {
      var active = session;
      if (!active || active.role !== 'host') return Promise.reject(new Error(message));
      return serial(function () {
        if (session !== active) return sessionSnapshot();
        return roomCall(active, action, data).then(function () {
          notify(true);
          return sessionSnapshot();
        });
      });
    }

    function suggestTrack(trackId) {
      var active = session;
      if (!active || active.role !== 'guest') {
        return Promise.reject(new Error('Solo los invitados pueden sugerir canciones.'));
      }
      trackId = String(trackId || '');
      if (!trackId) return Promise.reject(new Error('La canción no tiene un identificador de Navidrome.'));
      if (submitting[trackId]) {
        return Promise.reject(new Error('La solicitud de esta canción ya se está enviando.'));
      }
      submitting[trackId] = true;
      var requestId = Date.now().toString(36) + '-' + (++sequence).toString(36) + '-' +
        Math.random().toString(36).slice(2, 8);
      return serial(function () {
        if (session !== active) throw new Error('La sala de Ritmo ya no está activa.');
        return roomCall(active, 'suggest', { trackId: trackId, requestId: requestId });
      }).then(function () {
        delete submitting[trackId];
        notify(true);
      }, function (error) {
        delete submitting[trackId];
        throw error;
      });
    }

    function acceptSuggestion(item) {
      var active = session;
      if (!active || active.role !== 'host' || !item) {
        return Promise.reject(new Error('Solo el anfitrión puede aceptar sugerencias.'));
      }
      return serial(function () {
        if (session !== active) return null;
        return accept(active, item).then(function () { return publish(active); }).then(function () {
          notify(true);
        });
      });
    }

    function leave(reason) {
      if (!session) return Promise.resolve();
      var old = session;
      drop(reason);
      return serial(function () { return send({ action: 'leave', room: old.roomId }); }).then(function () {});
    }

    function close() {
      disposed = true;
      if (inviteTimer !== null) clearTimer(inviteTimer);
      inviteTimer = null;
      return leave('');
    }

    inviteTimer = setTimer(function () {
      refreshInvites().catch(fail);
    }, INVITE_POLL_MS);
    refreshInvites().catch(fail);

    return {
      createSession: function (name) {
        return start({ action: 'create', name: String(name || '').trim().slice(0, 80) });
      },
      joinSession: function (value) { return join(value, false); },
      joinInvitedSession: function (roomId) { return join(String(roomId || ''), true); },
      inviteUser: function (target) {
        return hostAction('invite', { target: String(target || '') },
          'Solo el anfitrión puede invitar amigos a Ritmo.');
      },
      rejectInvite: rejectInvite,
      refreshInvites: refreshInvites,
      suggestTrack: suggestTrack,
      acceptSuggestion: acceptSuggestion,
      rejectSuggestion: function (item) {
        return hostAction('resolve', { requestId: item && item.requestId, accepted: false },
          'Solo el anfitrión puede rechazar sugerencias.');
      },
      setQueueMode: function (mode) {
        return hostAction('mode', { mode: mode }, 'Solo el anfitrión puede cambiar el modo de la cola.');
      },
      kickUser: function (target) {
        return hostAction('kick', { target: target }, 'Solo el anfitrión puede expulsar de la sala.');
      },
      leave: leave,
      close: close,
      // Espera al ciclo en curso y ejecuta uno nuevo.
      poll: function () { return Promise.resolve(ticking).then(runTick); },
      getSnapshot: sessionSnapshot,
      setListener: function (listener) {
        onChange = listener || function () {};
        notify(true);
      }
    };
  }

  root.SonarisKVRitmo = {
    create: create,
    isInternalPlaylist: isInternalPlaylist,
    encodeInvite: encodeInvite,
    decodeInvite: decodeInvite
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisKVRitmo;
})(typeof globalThis !== 'undefined' ? globalThis : this);
