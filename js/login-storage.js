(function (root) {
  'use strict';

  var STORAGE_KEY = 'sonaris-kv.remembered-login.v2';
  var PASSWORD_KEY = 'sonaris-kv.remembered-password.v1';
  var LEGACY_STORAGE_KEY = 'sonaris-kv.remembered-login.v1';
  var SESSION_KEY = 'sonaris-kv.ipad.session.v1';

  function normalizeServerUrl(value) {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null;
    try {
      var parsed = new root.URL(value);
      if (!parsed.hostname || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
          parsed.username || parsed.password || parsed.search || parsed.hash) return null;
      return value.replace(/\/+$/, '');
    } catch (error) {
      return null;
    }
  }

  function clearLegacy() {
    try {
      root.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return null;
    } catch (error) {
      return error;
    }
  }

  function clear() {
    try {
      root.localStorage.removeItem(SESSION_KEY);
      root.localStorage.removeItem(PASSWORD_KEY);
      root.localStorage.removeItem(STORAGE_KEY);
      root.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return null;
    } catch (error) {
      return error;
    }
  }

  function read() {
    var serialized;
    try {
      serialized = root.localStorage.getItem(STORAGE_KEY);
      if (!serialized) {
        var legacy = root.localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacy) {
          var oldCredentials = JSON.parse(legacy);
          var oldServerUrl = oldCredentials && normalizeServerUrl(oldCredentials.serverUrl);
          if (oldServerUrl && typeof oldCredentials.username === 'string' && oldCredentials.username) {
            root.localStorage.setItem(STORAGE_KEY, JSON.stringify({
              serverUrl: oldServerUrl,
              username: oldCredentials.username
            }));
            root.localStorage.removeItem(LEGACY_STORAGE_KEY);
            return {
              credentials: { serverUrl: oldServerUrl, username: oldCredentials.username },
              error: null
            };
          }
          root.localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      } else {
        root.localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    } catch (error) {
      return { credentials: null, error: clearLegacy() || error };
    }
    if (!serialized) return { credentials: null, error: null };

    var credentials;
    try {
      credentials = JSON.parse(serialized);
    } catch (error) {
      return { credentials: null, error: clear() || error };
    }
    var serverUrl = credentials && normalizeServerUrl(credentials.serverUrl);
    if (!credentials || !serverUrl ||
        typeof credentials.username !== 'string' || !credentials.username) {
      return { credentials: null, error: clear() };
    }
    return {
      credentials: {
        serverUrl: serverUrl,
        username: credentials.username
      },
      error: null
    };
  }

  function save(credentials) {
    var serverUrl = credentials && normalizeServerUrl(credentials.serverUrl);
    if (!credentials || !serverUrl ||
        typeof credentials.username !== 'string' || !credentials.username) {
      return new Error('No se puede guardar una sesión con datos incompletos.');
    }
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        serverUrl: serverUrl,
        username: credentials.username
      }));
      root.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return null;
    } catch (error) {
      return error;
    }
  }

  // La contraseña solo se guarda cifrada por la app de escritorio
  // (SonarisSecrets); en un navegador no se guarda nunca.
  function canSavePassword() {
    return Boolean(root.SonarisSecrets);
  }

  // Servidor y usuario van dentro del cifrado: la contraseña solo vale para ellos.
  function savePassword(credentials) {
    if (!canSavePassword()) return Promise.resolve();
    return root.SonarisSecrets.encrypt(JSON.stringify({
      serverUrl: normalizeServerUrl(credentials.serverUrl),
      username: credentials.username,
      password: credentials.password
    })).then(function (encrypted) {
      root.localStorage.setItem(PASSWORD_KEY, encrypted);
    });
  }

  function readPassword(identity) {
    if (!canSavePassword()) return Promise.resolve('');
    return new Promise(function (resolve) {
      resolve(root.localStorage.getItem(PASSWORD_KEY));
    }).then(function (encrypted) {
      if (!encrypted) return '';
      return root.SonarisSecrets.decrypt(encrypted).then(function (serialized) {
        var saved = JSON.parse(serialized);
        return saved.serverUrl === normalizeServerUrl(identity.serverUrl) &&
          saved.username === identity.username ? saved.password : '';
      });
    });
  }

  // En el iPad no hay almacén cifrado accesible a la web: si el usuario pide
  // mantener la sesión se guarda el par sal/token de Subsonic, nunca la contraseña.
  function saveSession(identity, session) {
    var serverUrl = identity && normalizeServerUrl(identity.serverUrl);
    if (!serverUrl || !identity.username || !session || !session.salt || !session.token) {
      return new Error('No se puede guardar una sesión con datos incompletos.');
    }
    try {
      root.localStorage.setItem(SESSION_KEY, JSON.stringify({
        serverUrl: serverUrl, username: identity.username, salt: session.salt, token: session.token
      }));
      return null;
    } catch (error) {
      return error;
    }
  }

  function readSession(identity) {
    try {
      var saved = JSON.parse(root.localStorage.getItem(SESSION_KEY));
      return saved && identity && saved.serverUrl === normalizeServerUrl(identity.serverUrl) &&
        saved.username === identity.username && saved.salt && saved.token ?
        { salt: saved.salt, token: saved.token } : null;
    } catch (error) {
      return null;
    }
  }

  root.SonarisLoginStorage = {
    saveSession: saveSession,
    readSession: readSession,
    read: read,
    save: save,
    clear: clear,
    canSavePassword: canSavePassword,
    savePassword: savePassword,
    readPassword: readPassword
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.SonarisLoginStorage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
