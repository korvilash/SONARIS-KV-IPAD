const test = require('node:test');
const assert = require('node:assert/strict');
const LoginStorage = require('../js/login-storage.js');

const credentials = {
  serverUrl: 'https://music.example.test/',
  username: 'listener',
  password: 'secret'
};

function installStorage(implementation) {
  const previous = global.localStorage;
  global.localStorage = implementation;
  return () => {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  };
}

test('remembered Navidrome identity is restored without persisting its password', () => {
  const values = {};
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  try {
    assert.equal(LoginStorage.save(credentials), null);
    assert.deepEqual(LoginStorage.read(), {
      credentials: {
        serverUrl: 'https://music.example.test',
        username: 'listener'
      },
      error: null
    });
    assert.equal(values['sonaris-kv.remembered-login.v2'].includes('secret'), false);
    assert.equal(LoginStorage.clear(), null);
    assert.deepEqual(LoginStorage.read(), { credentials: null, error: null });
  } finally {
    restore();
  }
});

test('legacy saved passwords are discarded while keeping the Navidrome identity', () => {
  const values = {
    'sonaris-kv.remembered-login.v1': JSON.stringify(credentials)
  };
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  try {
    assert.deepEqual(LoginStorage.read(), {
      credentials: {
        serverUrl: 'https://music.example.test',
        username: 'listener'
      },
      error: null
    });
    assert.equal(values['sonaris-kv.remembered-login.v1'], undefined);
    assert.equal(values['sonaris-kv.remembered-login.v2'].includes('secret'), false);
  } finally {
    restore();
  }
});

test('invalid remembered credentials are discarded', () => {
  const values = { 'sonaris-kv.remembered-login.v1': '{"serverUrl":"file:///tmp"}' };
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  try {
    assert.deepEqual(LoginStorage.read(), { credentials: null, error: null });
    assert.equal(values['sonaris-kv.remembered-login.v1'], undefined);
  } finally {
    restore();
  }
});

test('storage failures are returned to the caller', () => {
  const failure = new Error('storage disabled');
  const restore = installStorage({
    getItem: () => { throw failure; },
    setItem: () => { throw failure; },
    removeItem: () => { throw failure; }
  });
  try {
    assert.equal(LoginStorage.read().error, failure);
    assert.equal(LoginStorage.save(credentials), failure);
    assert.equal(LoginStorage.clear(), failure);
  } finally {
    restore();
  }
});

test('the password is stored only encrypted and only for its own identity', async () => {
  const values = {};
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  global.SonarisSecrets = {
    encrypt: async (text) => Buffer.from(text).toString('base64'),
    decrypt: async (data) => Buffer.from(data, 'base64').toString()
  };
  try {
    await LoginStorage.savePassword(credentials);
    assert.equal(JSON.stringify(values).includes('secret'), false);
    assert.equal(await LoginStorage.readPassword(credentials), 'secret');
    assert.equal(await LoginStorage.readPassword({ ...credentials, username: 'other' }), '');
    assert.equal(await LoginStorage.readPassword(
      { ...credentials, serverUrl: 'https://other.example.test' }), '');
    assert.equal(LoginStorage.clear(), null);
    assert.equal(await LoginStorage.readPassword(credentials), '');
  } finally {
    delete global.SonarisSecrets;
    restore();
  }
});

test('without desktop encryption the password is never stored', async () => {
  const values = {};
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  try {
    await LoginStorage.savePassword(credentials);
    assert.deepEqual(values, {});
    assert.equal(await LoginStorage.readPassword(credentials), '');
  } finally {
    restore();
  }
});

test('a remembered session stores the Subsonic token for that account only, never the password', () => {
  const values = {};
  const restore = installStorage({
    getItem: (key) => values[key] || null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; }
  });
  try {
    assert.equal(LoginStorage.saveSession(credentials, { salt: 'abc', token: 'def' }), null);
    assert.equal(JSON.stringify(values).includes('secret'), false);
    assert.deepEqual(LoginStorage.readSession(credentials), { salt: 'abc', token: 'def' });
    assert.equal(LoginStorage.readSession({ serverUrl: credentials.serverUrl, username: 'other' }), null);
    LoginStorage.clear();
    assert.equal(LoginStorage.readSession(credentials), null);
  } finally {
    restore();
  }
});
