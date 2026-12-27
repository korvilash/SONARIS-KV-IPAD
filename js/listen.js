(function (root) {
  'use strict';

  var CONFIG_KEY = 'sonaris-kv.listen-config.v1';
  // Dirección e identidad (sin secretos) para volver a entrar con Navidrome.
  var LOGIN_KEY = 'sonaris-kv.listen-login.v1';
  var OPT_OUT_KEY = 'sonaris-kv.listen-optout';
  var sessionProof = null;
  var DATABASE_NAME = 'sonaris-kv-listen';
  var STORE_NAME = 'outbox';
  var DEFAULT_PORT = '8765';
  var REQUEST_TIMEOUT_MS = 15000;
  var errorMessage = '';
  var config = readConfig();
  var currentIdentity = null;
  var currentIdentityServer = null;
  var currentIdentityUsername = null;
  var verifiedConfigKey = null;
  var pendingCount = 0;
  var rejectedCount = 0;
  var listeners = [];
  var databasePromise = null;
  var flushPromise = null;
  var flushAgain = false;

  function readConfig() {
    try {
      var serialized = root.localStorage.getItem(CONFIG_KEY);
      if (!serialized) return null;
      var saved = JSON.parse(serialized);
      if (!validEndpoint(saved && saved.endpoint) ||
          typeof saved.token !== 'string' || !saved.token) {
        throw new Error('La configuración guardada de Sonaris Listen no es válida.');
      }
      return { endpoint: saved.endpoint.replace(/\/+$/, ''), token: saved.token };
    } catch (error) {
      if (error && error.name === 'SecurityError') {
        errorMessage = 'El almacenamiento local no está disponible para Sonaris Listen.';
      } else if (error && error.message) {
        errorMessage = error.message;
      }
      return null;
    }
  }

  function validEndpoint(value) {
    if (typeof value !== 'string') return false;
    try {
      var parsed = new root.URL(value);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname && !parsed.username && !parsed.password &&
        !parsed.search && !parsed.hash;
    } catch (error) {
      return false;
    }
  }

  // Red local o privada (incluye Tailscale): ahí se admite HTTP.
  function isPrivateHost(hostname) {
    var host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      var parts = host.split('.').map(Number);
      return parts[0] === 10 || parts[0] === 127 ||
        (parts[0] === 192 && parts[1] === 168) ||
        (parts[0] === 169 && parts[1] === 254) ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127);
    }
    if (host.indexOf(':') !== -1) return host === '::1' || /^f[cde]/.test(host);
    return Boolean(host) && (host.indexOf('.') === -1 || /\.(local|lan|home\.arpa)$/.test(host));
  }

  // Permite escribir solo "192.168.1.25": completa el esquema y, en la red
  // local, el puerto por defecto. Una URL completa se respeta.
  function normalizeEndpoint(value) {
    var text = String(value || '').trim().replace(/\/+$/, '');
    if (!text || /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;
    try {
      var parsed = new root.URL('http://' + text);
      if (!isPrivateHost(parsed.hostname)) return 'https://' + text;
      var slash = text.indexOf('/');
      var authority = slash === -1 ? text : text.slice(0, slash);
      var path = slash === -1 ? '' : text.slice(slash);
      if (!/:\d+$/.test(authority)) authority += ':' + DEFAULT_PORT;
      return 'http://' + authority + path;
    } catch (error) {
      return text;
    }
  }

  // Sin límite, un teléfono dormido dejaría la sincronización colgada.
  function send(url, options) {
    return new Promise(function (resolve, reject) {
      var timer = root.setTimeout && root.setTimeout(function () {
        reject(new Error('Sonaris Listen no respondió a tiempo. Comprueba que el servidor está encendido.'));
      }, REQUEST_TIMEOUT_MS);
      function done() { if (timer) root.clearTimeout(timer); }
      root.fetch(url, options).then(function (response) {
        done();
        resolve(response);
      }, function () {
        done();
        reject(new Error('No se pudo conectar con Sonaris Listen. Comprueba la dirección, ' +
          'que el servidor está en marcha y que ambos están en la misma red.'));
      });
    });
  }

  function identityKey(server, username) {
    var parsed = new root.URL(String(server || ''));
    var serverKey = parsed.protocol.toLowerCase() + '//' + parsed.host.toLowerCase() +
      parsed.pathname.replace(/\/+$/, '');
    // Navidrome no distingue mayúsculas en el usuario.
    return serverKey + '\n' + String(username || '').trim().toLowerCase();
  }

  // Las identidades guardadas por versiones anteriores conservan las mayúsculas.
  function foldIdentity(value) {
    var text = String(value || '');
    var cut = text.indexOf('\n');
    return cut < 0 ? text : text.slice(0, cut + 1) + text.slice(cut + 1).toLowerCase();
  }

  // Una cuenta puede aceptar varias URL del mismo Navidrome (add-url).
  function matchesIdentity(account) {
    return [account.navidrome_server].concat(account.navidrome_aliases || []).some(function (server) {
      return identityKey(server, account.navidrome_username) === currentIdentity;
    });
  }

  // Nombre que distingue los aparatos en `sonaris-listen devices`.
  function deviceLabel() {
    var agent = String(root.navigator && root.navigator.userAgent || '');
    if (/Electron/i.test(agent)) return 'Sonaris KV (Windows)';
    return agent ? 'Sonaris KV (iPad)' : 'Sonaris KV';
  }

  function emitStatus() {
    var status = getStatus();
    listeners.slice().forEach(function (listener) { listener(status); });
  }

  function getStatus() {
    return {
      configured: Boolean(config),
      pending: pendingCount,
      rejected: rejectedCount,
      error: errorMessage
    };
  }

  function updateCounts(records) {
    var own = records.filter(function (record) {
      return currentIdentity && foldIdentity(record.identity) === currentIdentity;
    });
    rejectedCount = own.filter(function (record) { return record.rejected; }).length;
    pendingCount = own.length - rejectedCount;
  }

  function openDatabase() {
    if (databasePromise) return databasePromise;
    if (!root.indexedDB) {
      return Promise.reject(new Error('Este dispositivo no ofrece IndexedDB para la cola pendiente.'));
    }
    databasePromise = new Promise(function (resolve, reject) {
      var request = root.indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = function () {
        var database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: 'event_id' });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () {
        databasePromise = null;
        reject(request.error || new Error('No se pudo abrir la cola persistente de escuchas.'));
      };
      request.onblocked = function () {
        databasePromise = null;
        reject(new Error('La base local de escuchas está bloqueada por otra sesión de Sonaris.'));
      };
    });
    return databasePromise;
  }

  function listPending() {
    return openDatabase().then(function (database) {
      return new Promise(function (resolve, reject) {
        var transaction = database.transaction(STORE_NAME, 'readonly');
        var request = transaction.objectStore(STORE_NAME).openCursor();
        var records = [];
        request.onsuccess = function () {
          var cursor = request.result;
          if (!cursor) return resolve(records);
          records.push(cursor.value);
          cursor.continue();
        };
        request.onerror = function () {
          reject(request.error || new Error('No se pudo leer la cola de escuchas.'));
        };
      });
    });
  }

  function putPending(record) {
    return openDatabase().then(function (database) {
      return new Promise(function (resolve, reject) {
        // strict: en disco antes de darla por guardada, aunque se vaya la luz.
        var transaction = database.transaction(STORE_NAME, 'readwrite', { durability: 'strict' });
        var store = transaction.objectStore(STORE_NAME);
        if (!record.event.progress) store.put(record);
        else {
          // Una sesión restaurada puede tener menos segundos que la cola sin red.
          var request = store.get(record.event_id);
          request.onsuccess = function () {
            var old = request.result;
            if (!old || (old.identity === record.identity &&
                old.event.listened_seconds <= record.event.listened_seconds)) store.put(record);
          };
        }
        transaction.oncomplete = resolve;
        transaction.onerror = function () {
          reject(transaction.error || new Error('No se pudo guardar la escucha pendiente.'));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error('Se canceló el guardado de la escucha pendiente.'));
        };
      });
    });
  }

  function confirmPending(record, rejection) {
    return openDatabase().then(function (database) {
      return new Promise(function (resolve, reject) {
        var transaction = database.transaction(STORE_NAME, 'readwrite');
        // Durante el envío pudo llegar otro total del mismo evento. Comparar y
        // confirmar en una sola transacción para no borrar un avance posterior.
        var store = transaction.objectStore(STORE_NAME);
        var request = store.get(record.event_id);
        request.onsuccess = function () {
          var current = request.result;
          if (!current || current.identity !== record.identity ||
              current.event.listened_seconds !== record.event.listened_seconds) return;
          if (rejection) {
            current.rejected = rejection;
            store.put(current);
          } else store.delete(record.event_id);
        };
        transaction.oncomplete = resolve;
        transaction.onerror = function () {
          reject(transaction.error || new Error('No se pudo confirmar la escucha sincronizada.'));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error('Se canceló la confirmación de la escucha.'));
        };
      });
    });
  }

  function apiRequest(targetConfig, path, body) {
    if (!targetConfig) return Promise.reject(new Error('Configura primero la API de Sonaris Listen.'));
    var options = {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + targetConfig.token }
    };
    if (body) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return send(targetConfig.endpoint + path, options).then(function (response) {
      if (!response.ok) {
        // Social y Ritmo explican sus rechazos (nick en uso, sala cerrada, etc.).
        if ((path === '/api/v1/social' || path === '/api/v1/ritmo') && response.status !== 401) {
          return response.json().catch(function () { return {}; }).then(function (content) {
            var refused = new Error(content.detail && content.detail !== 'Not Found' ? content.detail :
              'Tu Sonaris Listen no admite esta función. Actualízalo.');
            refused.status = response.status;
            throw refused;
          });
        }
        var error = new Error(response.status === 401
          ? 'Este dispositivo ya no está autorizado. Vuelve a conectarlo con un código nuevo.'
          : 'La API de Sonaris Listen respondió con HTTP ' + response.status + '.');
        error.status = response.status;
        throw error;
      }
      return response.json();
    });
  }

  function configKey(targetConfig) {
    return targetConfig.endpoint + '\n' + targetConfig.token;
  }

  function verifyIdentity(targetConfig) {
    var key = configKey(targetConfig);
    if (verifiedConfigKey === key) return Promise.resolve();
    return apiRequest(targetConfig, '/api/v1/me').then(function (account) {
      if (currentIdentity && !matchesIdentity(account)) {
        var refused = new Error('El token de Listen pertenece a otra identidad de Navidrome.');
        refused.otherIdentity = true;
        throw refused;
      }
      verifiedConfigKey = key;
    });
  }

  function flush() {
    if (flushPromise) {
      flushAgain = true;
      return flushPromise;
    }
    if (!currentIdentity) {
      pendingCount = 0;
      rejectedCount = 0;
      emitStatus();
      return Promise.resolve(getStatus());
    }

    flushPromise = listPending().then(function (records) {
      updateCounts(records);
      emitStatus();
      if (!config) return getStatus();
      var chain = Promise.resolve();
      records.forEach(function (record) {
        chain = chain.then(function () {
          var targetConfig = config;
          if (!targetConfig || record.rejected || foldIdentity(record.identity) !== currentIdentity) return;
          return verifyIdentity(targetConfig).then(function () {
            var route = record.event.progress ? '/api/v1/scrobbles/progress' : '/api/v1/scrobbles';
            return apiRequest(targetConfig, route, record.event).then(function () {
              return confirmPending(record);
            }, function (error) {
              // El servidor nunca aceptará este evento: se aparta sin borrarlo
              // para que no bloquee a los siguientes.
              if (error.status !== 400 && error.status !== 413 && error.status !== 422) throw error;
              return confirmPending(record, error.status);
            });
          });
        });
      });
      return chain.then(listPending).then(function (remaining) {
        updateCounts(remaining);
        errorMessage = '';
        emitStatus();
        return getStatus();
      });
    }).catch(function (error) {
      errorMessage = error.message || 'No se pudieron sincronizar las escuchas pendientes.';
      return listPending().then(function (records) {
        updateCounts(records);
        emitStatus();
        return getStatus();
      }).catch(function (storageError) {
        errorMessage += ' ' + (storageError.message || 'No se pudo actualizar el estado de la cola.');
        emitStatus();
        return getStatus();
      });
    }).then(function (status) {
      flushPromise = null;
      var again = flushAgain && !errorMessage;
      flushAgain = false;
      return again ? flush() : status;
    });
    return flushPromise;
  }

  // Si el servidor no estaba al iniciar sesión, se vuelve a intentar entrar.
  var reconnectPending = null;
  function keepAlive() {
    if (config || !currentIdentity) return flush();
    reconnectPending = reconnectPending || reconnect();
    if (!reconnectPending) return flush();
    return reconnectPending.then(function (status) {
      reconnectPending = null;
      return status;
    });
  }

  function retryRejected() {
    return listPending().then(function (records) {
      return records.reduce(function (chain, record) {
        if (!record.rejected || foldIdentity(record.identity) !== currentIdentity) return chain;
        delete record.rejected;
        return chain.then(function () { return putPending(record); });
      }, Promise.resolve());
    }).catch(function () {
      // Un fallo de la cola local no invalida la conexión; flush lo deja en el estado.
    }).then(flush);
  }

  function forget() {
    try {
      root.localStorage.removeItem(CONFIG_KEY);
      root.localStorage.removeItem(LOGIN_KEY);
      // Quien se desconecta a propósito no se vuelve a conectar solo.
      root.localStorage.setItem(OPT_OUT_KEY, '1');
    } catch (error) {
      return error;
    }
    config = null;
    verifiedConfigKey = null;
    errorMessage = '';
    emitStatus();
    return null;
  }

  function configure(endpoint, token, persist) {
    endpoint = normalizeEndpoint(endpoint);
    token = String(token || '').trim();
    if (!validEndpoint(endpoint)) {
      return Promise.reject(new Error('Escribe la dirección de tu servidor Sonaris Listen.'));
    }
    if (!token) return Promise.reject(new Error('El token de Sonaris Listen es obligatorio.'));
    var nextConfig = { endpoint: endpoint, token: token };
    return apiRequest(nextConfig, '/api/v1/me').then(function (account) {
      if (currentIdentity && !matchesIdentity(account)) {
        throw new Error('El token de Listen pertenece a otra identidad de Navidrome.');
      }
      if (persist) {
        try {
          root.localStorage.setItem(CONFIG_KEY, JSON.stringify(nextConfig));
        } catch (error) {
          throw new Error('No se pudo guardar el token en este dispositivo: ' + error.message);
        }
      } else {
        try {
          root.localStorage.removeItem(CONFIG_KEY);
        } catch (error) {
          throw new Error('No se pudo borrar el token guardado: ' + error.message);
        }
      }
      config = nextConfig;
      verifiedConfigKey = configKey(config);
      errorMessage = '';
      emitStatus();
      return flush().then(retryRejected);
    });
  }

  function checkTarget(endpoint) {
    if (!validEndpoint(endpoint)) return 'Escribe la dirección de tu servidor Sonaris Listen.';
    var target = new root.URL(endpoint);
    if (target.protocol !== 'https:' && !isPrivateHost(target.hostname)) {
      return 'Fuera de la red local, la dirección debe usar HTTPS.';
    }
    if (!currentIdentityServer || !currentIdentityUsername) {
      return 'Inicia sesión en Navidrome antes de conectar Sonaris Listen.';
    }
    return '';
  }

  function enroll(endpoint, path, credentials, persist) {
    credentials.navidrome_server = currentIdentityServer;
    credentials.navidrome_username = currentIdentityUsername;
    credentials.label = deviceLabel();
    return send(endpoint + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    }).then(function (response) {
      if (response.ok) return response.json();
      return response.json().then(function (body) {
        var detail = body && typeof body.detail === 'string' ? body.detail : '';
        throw new Error(detail || 'La API respondió con HTTP ' + response.status + '.');
      }, function () {
        throw new Error('La API respondió con HTTP ' + response.status + '.');
      });
    }).then(function (registration) {
      if (!registration || typeof registration.token !== 'string' || !registration.token) {
        throw new Error('La API no devolvió un token de Sonaris Listen válido.');
      }
      return configure(endpoint, registration.token, persist).then(function (status) {
        return { token: registration.token, userId: registration.user_id,
          kind: registration.kind, status: status };
      }, function (error) {
        error.registrationToken = registration.token;
        error.registrationUserId = registration.user_id;
        error.registrationKind = registration.kind;
        throw error;
      });
    });
  }

  function register(endpoint, inviteCode, persist) {
    endpoint = normalizeEndpoint(endpoint);
    inviteCode = String(inviteCode || '').trim();
    // El código de emparejamiento se puede escribir con espacios o guiones.
    var digits = inviteCode.replace(/[\s-]/g, '');
    if (/^\d{8}$/.test(digits)) inviteCode = digits;
    var problem = checkTarget(endpoint);
    if (problem) return Promise.reject(new Error(problem));
    if (!inviteCode) return Promise.reject(new Error('Escribe el código que muestra el servidor.'));
    return enroll(endpoint, '/api/v1/register', { invite_code: inviteCode }, persist);
  }

  // Sin código: Listen comprueba la sesión actual contra Navidrome.
  function login(endpoint, persist) {
    endpoint = normalizeEndpoint(endpoint);
    var problem = checkTarget(endpoint);
    if (problem) return Promise.reject(new Error(problem));
    if (!sessionProof) return Promise.reject(new Error('Vuelve a iniciar sesión en Navidrome.'));
    var proof = sessionProof();
    var identity = currentIdentity;
    return enroll(endpoint, '/api/v1/login', { salt: proof.salt, token: proof.token }, persist)
      .then(function (result) {
        try {
          root.localStorage.removeItem(OPT_OUT_KEY);
          root.localStorage.setItem(LOGIN_KEY, JSON.stringify({
            endpoint: endpoint, identity: identity, persist: Boolean(persist)
          }));
        } catch (error) {
          // Sin almacenamiento solo falta reconectar sola la próxima vez.
        }
        return result;
      });
  }

  function reconnect() {
    var saved = null;
    try {
      saved = JSON.parse(root.localStorage.getItem(LOGIN_KEY));
    } catch (error) {
      saved = null;
    }
    if (!saved || foldIdentity(saved.identity) !== currentIdentity || !sessionProof) return null;
    return login(saved.endpoint, saved.persist).then(function (result) {
      return result.status;
    }).catch(function (error) {
      errorMessage = error.message;
      emitStatus();
      return getStatus();
    });
  }

  // Sin configurar nada: se busca Listen junto al propio Navidrome. La prueba de
  // sesión solo viaja a ese mismo equipo.
  function discover() {
    var server;
    try {
      if (root.localStorage.getItem(OPT_OUT_KEY)) return null;
      server = new root.URL(currentIdentityServer);
    } catch (error) {
      return null;
    }
    if (!sessionProof) return null;
    var candidates = [currentIdentityServer.replace(/\/+$/, '') + '/listen'];
    if (isPrivateHost(server.hostname)) candidates.push('http://' + server.hostname + ':' + DEFAULT_PORT);
    var identity = currentIdentity;
    function attempt(index) {
      var endpoint = candidates[index];
      if (!endpoint || identity !== currentIdentity) return Promise.resolve(getStatus());
      if (checkTarget(endpoint)) return attempt(index + 1);
      return send(endpoint + '/healthz', { method: 'GET' }).then(function (response) {
        return response.ok ? response.json() : null;
      }).then(function (health) {
        if (!health || health.service !== 'sonaris-listen') return attempt(index + 1);
        return login(endpoint, false).then(function (result) { return result.status; });
      }).catch(function () { return attempt(index + 1); });
    }
    return attempt(0);
  }

  function setIdentity(server, username, proof) {
    sessionProof = proof || null;
    currentIdentityServer = server ? String(server).trim() : null;
    currentIdentityUsername = username ? String(username).trim() : null;
    currentIdentity = server && username ? identityKey(server, username) : null;
    verifiedConfigKey = null;
    var reconnecting = !config && currentIdentity && (reconnect() || discover());
    if (reconnecting) return trackReconnect(reconnecting);
    if (config && currentIdentity) {
      var previous = config;
      return verifyIdentity(previous).then(function () {
        return flush();
      }).catch(function (error) {
        if (error.otherIdentity && config === previous) return switchAccount();
        errorMessage = error.message || 'No se pudo validar la identidad de Sonaris Listen.';
        emitStatus();
        return getStatus();
      });
    }
    return flush();
  }

  function trackReconnect(reconnecting) {
    reconnectPending = reconnecting;
    return reconnecting.then(function (status) {
      reconnectPending = null;
      return status;
    });
  }

  // El token es de otra cuenta de Navidrome: se deja de usar y se entra con la actual.
  function switchAccount() {
    config = null;
    verifiedConfigKey = null;
    errorMessage = '';
    emitStatus();
    var reconnecting = reconnect() || discover();
    return reconnecting ? trackReconnect(reconnecting) : flush();
  }

  function submit(event) {
    if (!event || !event.event_id || !currentIdentity) {
      return Promise.reject(new Error('No se puede guardar una escucha sin una sesión de usuario activa.'));
    }
    return putPending({
      event_id: event.event_id,
      identity: currentIdentity,
      event: event,
      queued_at: new Date().toISOString()
    }).then(function () {
      if (!event.progress) pendingCount += 1;
      errorMessage = '';
      emitStatus();
      return flush();
    });
  }

  function request(path) {
    if (!config) return Promise.reject(new Error('Configura primero la API de Sonaris Listen.'));
    return verifyIdentity(config).then(function () { return apiRequest(config, path); });
  }

  function query(path, parameters) {
    var queryParameters = {};
    Object.keys(parameters || {}).forEach(function (key) {
      if (parameters[key] !== undefined && parameters[key] !== null && parameters[key] !== '') {
        queryParameters[key] = parameters[key];
      }
    });
    var queryString = new root.URLSearchParams(queryParameters).toString();
    return request(path + (queryString ? '?' + queryString : ''));
  }

  function shared(path, change) {
    if (!config) return Promise.reject(new Error('Sonaris Listen no está conectado.'));
    var target = config;
    return verifyIdentity(target).then(function () { return apiRequest(target, path, change); });
  }

  function setStatusListener(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.push(listener);
    listener(getStatus());
    return function () {
      listeners = listeners.filter(function (candidate) { return candidate !== listener; });
    };
  }

  if (root.addEventListener) {
    root.addEventListener('online', function () { keepAlive(); });
    root.addEventListener('focus', function () { keepAlive(); });
  }
  if (root.setInterval) root.setInterval(function () { keepAlive(); }, 30000);

  root.SonarisListen = {
    configure: configure,
    register: register,
    login: login,
    setIdentity: setIdentity,
    submit: submit,
    flush: flush,
    forget: forget,
    isConfigured: function () { return Boolean(config); },
    getEndpoint: function () { return config ? config.endpoint : ''; },
    getStatus: getStatus,
    onStatus: setStatusListener,
    getHistory: function (period, before, limit, cursor) {
      return query('/api/v1/me/history', {
        period: period || 'all_time',
        before: before,
        limit: limit || 50,
        cursor: cursor
      });
    },
    getStats: function (period) {
      return query('/api/v1/me/stats', { period: period || 'all_time' });
    },
    getTop: function (kind, period, limit) {
      return query('/api/v1/me/top/' + encodeURIComponent(kind), {
        period: period || 'all_time',
        limit: limit || 10
      });
    },
    social: function (change) {
      return shared('/api/v1/social', change);
    },
    connectSession: function () {
      var session = config;
      var identity = currentIdentity;
      return function () { return session === config && identity === currentIdentity; };
    },
    connect: function (change) {
      var session = config;
      var identity = currentIdentity;
      if (!session || !identity) return Promise.reject(new Error('Inicia sesión para usar Connect.'));
      return verifyIdentity(session).then(function () {
        if (session !== config || identity !== currentIdentity) throw new Error('La sesión ha cambiado.');
        return apiRequest(session, '/api/v1/connect', change);
      });
    },
    waves: function (change) {
      return shared('/api/v1/waves', change);
    },
    ritmo: function (change) {
      return shared('/api/v1/ritmo', change);
    },
    getWrappedState: function () {
      return request('/api/v1/wrapped');
    },
    changeWrapped: function (change) {
      return verifyIdentity(config).then(function () {
        return apiRequest(config, '/api/v1/wrapped', change);
      });
    },
    wrappedSession: function () {
      var account = config;
      var identity = currentIdentity;
      return function () { return account === config && identity === currentIdentity; };
    },
    wrappedUsers: function (year) {
      return query('/api/v1/me/wrapped/' + encodeURIComponent(year), { preview: 'users' });
    },
    previewWrapped: function (year, profile) {
      return query('/api/v1/me/wrapped/' + encodeURIComponent(year), { preview: 1, profile: profile });
    },
    getWrapped: function (year, offset) {
      var path = '/api/v1/me/wrapped/' + encodeURIComponent(year);
      return offset ? query(path, { playlist_offset: offset }) : request(path);
    }
  };
  listPending().then(function (records) {
    updateCounts(records);
    emitStatus();
    flush();
  }).catch(function (error) {
    errorMessage = error.message || 'No se pudo abrir la cola persistente de escuchas.';
    emitStatus();
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
