const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createListen(options = {}) {
  const entries = new Map();
  const values = {};
  const requests = [];
  let createdStore = false;
  const database = {
    objectStoreNames: { contains: () => createdStore },
    createObjectStore() { createdStore = true; return {}; },
    transaction() {
      const transaction = {};
      transaction.objectStore = () => ({
        get(eventId) {
          const request = {};
          queueMicrotask(() => {
            request.result = entries.get(eventId);
            request.onsuccess();
            if (transaction.oncomplete) transaction.oncomplete();
          });
          return request;
        },
        put(record) {
          entries.set(record.event_id, record);
          queueMicrotask(() => transaction.oncomplete && transaction.oncomplete());
        },
        delete(eventId) {
          entries.delete(eventId);
          queueMicrotask(() => transaction.oncomplete && transaction.oncomplete());
        },
        openCursor() {
          const request = {};
          const records = Array.from(entries.values());
          let index = 0;
          function next() {
            const cursor = index < records.length ? {
              value: records[index],
              continue() { index += 1; queueMicrotask(next); }
            } : null;
            request.result = cursor;
            request.onsuccess();
          }
          queueMicrotask(next);
          return request;
        }
      });
      return transaction;
    }
  };
  const context = {
    URL,
    URLSearchParams,
    Promise,
    Date,
    localStorage: {
      getItem(key) { return values[key] || null; },
      setItem(key, value) { values[key] = value; },
      removeItem(key) { delete values[key]; }
    },
    indexedDB: {
      open() {
        const request = { result: database };
        queueMicrotask(() => {
          if (!createdStore) request.onupgradeneeded();
          request.onsuccess();
        });
        return request;
      }
    },
    fetch(url, init) {
      requests.push({ url, init });
      if (options.fetch) return options.fetch(url, init);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          id: 'user-id',
          navidrome_server: 'https://music.example.test',
          navidrome_username: 'listener'
        })
      });
    },
    addEventListener() {},
    setInterval(handler) { if (options.interval) options.interval(handler); return 1; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/listen.js'), 'utf8'), context);
  return {
    listen: context.SonarisListen,
    requests,
    values,
    entries
  };
}

test('logs in with the Navidrome session and reconnects without storing secrets', async () => {
  const fixture = createListen({
    fetch(url) {
      const body = url.endsWith('/api/v1/login') ? { token: 'listen-token', kind: 'navidrome' } : {
        navidrome_server: 'https://music.example.test', navidrome_username: 'listener'
      };
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    }
  });
  const proof = () => ({ salt: 'abc123', token: 'proof-token' });
  await fixture.listen.setIdentity('https://music.example.test', 'listener', proof);
  await fixture.listen.login('192.168.1.25', false);
  const sent = fixture.requests.find((request) => request.url.endsWith('/api/v1/login'));
  assert.equal(sent.url, 'http://192.168.1.25:8765/api/v1/login');
  assert.equal(JSON.parse(sent.init.body).token, 'proof-token');
  assert.doesNotMatch(JSON.stringify(fixture.values), /proof-token|listen-token|abc123/);
  assert.match(fixture.values['sonaris-kv.listen-login.v1'], /192\.168\.1\.25/);
});

test('retries the Navidrome login when Listen was down at startup', async () => {
  let down = true;
  let tick;
  const fixture = createListen({
    interval: (handler) => { tick = handler; },
    fetch(url) {
      if (down) return Promise.reject(new Error('apagado'));
      const body = url.endsWith('/api/v1/login') ? { token: 'listen-token' } : {
        navidrome_server: 'https://music.example.test', navidrome_username: 'listener'
      };
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    }
  });
  fixture.values['sonaris-kv.listen-login.v1'] = JSON.stringify({
    endpoint: 'http://192.168.1.25:8765', identity: 'https://music.example.test\nlistener', persist: false
  });
  await fixture.listen.setIdentity('https://music.example.test', 'listener',
    () => ({ salt: 'abc123', token: 'proof' }));
  assert.equal(fixture.listen.isConfigured(), false);
  down = false;
  tick();
  for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fixture.listen.isConfigured(), true);
});

test('qualified listens remain in the durable outbox until the matching API accepts them', async () => {
  const fixture = createListen();
  await fixture.listen.setIdentity('https://music.example.test/', 'listener');
  await fixture.listen.submit({
    event_id: 'event-1',
    track_id: 'navidrome-track',
    title: 'Track',
    artist: 'Artist'
  });
  assert.equal(fixture.entries.size, 1);
  assert.equal(fixture.requests.length, 0);

  const status = await fixture.listen.configure(
    'https://listen.example.test',
    'high-entropy-token',
    true
  );
  assert.equal(status.pending, 0);
  assert.equal(fixture.entries.size, 0);
  assert.equal(fixture.values['sonaris-kv.listen-config.v1'].includes('high-entropy-token'), true);
  assert.equal(
    fixture.requests.some((request) => request.url.endsWith('/api/v1/scrobbles')),
    true
  );
  assert.equal(
    fixture.requests.find((request) => request.url.endsWith('/api/v1/scrobbles'))
      .init.headers.Authorization,
    'Bearer high-entropy-token'
  );
  await fixture.listen.getHistory('all_time', null, 50);
  const historyRequest = fixture.requests.find((request) => request.url.includes('/api/v1/me/history?'));
  assert.equal(historyRequest.url.endsWith('?period=all_time&limit=50'), true);
});

test('a Listen token for a different Navidrome identity cannot be configured', async () => {
  const fixture = createListen({
    fetch() {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          id: 'other-user',
          navidrome_server: 'https://music.example.test',
          navidrome_username: 'someone-else'
        })
      });
    }
  });
  await fixture.listen.setIdentity('https://music.example.test', 'listener');
  await assert.rejects(
    fixture.listen.configure('https://listen.example.test', 'wrong-user-token', false),
    /otra identidad/
  );
  assert.equal(fixture.listen.isConfigured(), false);
  assert.equal(fixture.requests.some((request) => request.url.endsWith('/api/v1/scrobbles')), false);
});

test('switching Navidrome account stops using the previous account token', async () => {
  let username = 'listener';
  const fixture = createListen({
    fetch() {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({
        navidrome_server: 'https://music.example.test', navidrome_username: username
      }) });
    }
  });
  await fixture.listen.setIdentity('https://music.example.test', 'Listener');
  await fixture.listen.configure('https://listen.example.test', 'first-token', false);
  await fixture.listen.setIdentity(null, null);
  await fixture.listen.setIdentity('https://music.example.test', 'other');
  assert.equal(fixture.listen.isConfigured(), false);
  assert.equal(fixture.listen.getStatus().error, '');
});

test('registration uses the active Navidrome identity and persists the issued token when requested', async () => {
  const fixture = createListen({
    fetch(url) {
      if (url.endsWith('/api/v1/register')) {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: () => Promise.resolve({ user_id: 'new-user', token: 'new-listen-token' })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          id: 'new-user',
          navidrome_server: 'https://music.example.test',
          navidrome_username: 'listener'
        })
      });
    }
  });
  await fixture.listen.setIdentity('https://music.example.test', 'listener');

  const result = await fixture.listen.register(
    'https://listen.example.test',
    'valid-invitation-code',
    true
  );

  assert.equal(result.token, 'new-listen-token');
  assert.equal(fixture.listen.isConfigured(), true);
  assert.equal(
    JSON.parse(fixture.values['sonaris-kv.listen-config.v1']).token,
    'new-listen-token'
  );
  const registration = fixture.requests.find((request) => request.url.endsWith('/api/v1/register'));
  assert.equal(registration.init.method, 'POST');
  assert.deepEqual(JSON.parse(registration.init.body), {
    invite_code: 'valid-invitation-code',
    navidrome_server: 'https://music.example.test',
    navidrome_username: 'listener',
    label: 'Sonaris KV'
  });
});

test('a rejected listen is set aside so later listens still sync', async () => {
  const sent = [];
  const fixture = createListen({
    fetch(url, init) {
      let status = 200;
      if (url.endsWith('/api/v1/scrobbles')) {
        const id = JSON.parse(init.body).event_id;
        sent.push(id);
        if (id === 'bad') status = 422;
      }
      return Promise.resolve({
        ok: status === 200,
        status,
        json: () => Promise.resolve({
          navidrome_server: 'https://music.example.test',
          navidrome_username: 'listener'
        })
      });
    }
  });
  await fixture.listen.setIdentity('https://music.example.test', 'listener');
  await fixture.listen.submit({ event_id: 'bad' });
  await fixture.listen.submit({ event_id: 'good' });
  const status = await fixture.listen.configure('https://listen.example.test', 'token', false);

  assert.equal(sent.includes('good'), true);
  assert.equal(fixture.entries.has('good'), false);
  assert.equal(fixture.entries.get('bad').rejected, 422);
  assert.equal(status.pending, 0);
  assert.equal(status.rejected, 1);
});

test('forgetting the connection removes the stored token', async () => {
  const fixture = createListen();
  await fixture.listen.configure('https://listen.example.test', 'token', true);
  assert.equal(fixture.listen.getEndpoint(), 'https://listen.example.test');
  assert.equal(fixture.listen.forget(), null);
  assert.equal(fixture.listen.isConfigured(), false);
  assert.equal(fixture.values['sonaris-kv.listen-config.v1'], undefined);
});

test('a bare LAN address and a spaced pairing code are enough to connect', async () => {
  const fixture = createListen({
    fetch(url) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          user_id: 'user', token: 'paired-token', kind: 'pair',
          navidrome_server: 'https://music.example.test',
          navidrome_username: 'listener'
        })
      });
    }
  });
  await fixture.listen.setIdentity('https://music.example.test', 'listener');
  const result = await fixture.listen.register('192.168.1.25', ' 1234-5678 ', false);

  assert.equal(result.kind, 'pair');
  assert.equal(fixture.requests[0].url, 'http://192.168.1.25:8765/api/v1/register');
  assert.equal(JSON.parse(fixture.requests[0].init.body).invite_code, '12345678');
  assert.equal(fixture.listen.getEndpoint(), 'http://192.168.1.25:8765');
  assert.equal(fixture.values['sonaris-kv.listen-config.v1'], undefined);
});

test('addresses are completed without downgrading public servers to HTTP', async () => {
  const fixture = createListen();
  for (const [typed, expected] of [
    ['movil.local:9000', 'http://movil.local:9000'],
    ['100.101.102.103', 'http://100.101.102.103:8765'],
    ['listen.example.net', 'https://listen.example.net'],
    ['http://192.168.1.25/', 'http://192.168.1.25']
  ]) {
    await fixture.listen.configure(typed, 'token', false);
    assert.equal(fixture.listen.getEndpoint(), expected, typed);
  }
  await fixture.listen.setIdentity('https://music.example.test', 'listener');
  await assert.rejects(
    fixture.listen.register('http://listen.example.net', '12345678', false),
    /HTTPS/
  );
});

test('an unreachable server and a revoked token explain what to do', async () => {
  const offline = createListen({ fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
  await assert.rejects(offline.listen.configure('192.168.1.25', 'token', false), /misma red/);
  const revoked = createListen({
    fetch: () => Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({}) })
  });
  await assert.rejects(revoked.listen.configure('192.168.1.25', 'token', false), /código nuevo/);
});

test('a token is accepted from any URL registered for the account', async () => {
  const fixture = createListen({
    fetch: () => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        navidrome_server: 'https://music.example.test',
        navidrome_aliases: ['http://192.168.1.5:4533'],
        navidrome_username: 'listener'
      })
    })
  });
  await fixture.listen.setIdentity('http://192.168.1.5:4533/', 'listener');
  await fixture.listen.configure('192.168.1.25', 'token', false);
  assert.equal(fixture.listen.isConfigured(), true);
});

test('finds Listen next to Navidrome without any setup, and respects forgetting it', async () => {
  const fixture = createListen({
    fetch(url) {
      const body = url.endsWith('/healthz') ? { service: 'sonaris-listen' }
        : url.endsWith('/api/v1/login') ? { token: 'listen-token' }
          : { navidrome_server: 'https://music.example.test', navidrome_username: 'listener' };
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    }
  });
  const proof = () => ({ salt: 'abc123', token: 'proof' });
  await fixture.listen.setIdentity('https://music.example.test', 'listener', proof);
  assert.equal(fixture.listen.getEndpoint(), 'https://music.example.test/listen');
  await fixture.listen.forget();
  fixture.requests.length = 0;
  await fixture.listen.setIdentity('https://music.example.test', 'listener', proof);
  assert.equal(fixture.listen.isConfigured(), false);
  assert.equal(fixture.requests.length, 0);
});

test('Wrapped pages use the same edition and a change of identity invalidates the session', async () => {
  const { listen, requests } = createListen();
  await listen.configure('https://listen.example.test', 'token', false);
  const current = listen.wrappedSession();
  await listen.getWrapped(2025);
  await listen.getWrapped(2025, 100);
  assert.ok(requests.some(r => r.url.endsWith('/me/wrapped/2025')));
  assert.ok(requests.some(r => r.url.endsWith('/me/wrapped/2025?playlist_offset=100')));
  await listen.previewWrapped(2025);
  await listen.wrappedUsers(2025);
  await listen.previewWrapped(2025, 'bob');
  assert.ok(requests.some(r => r.url.endsWith('/me/wrapped/2025?preview=users')));
  assert.ok(requests.some(r => r.url.endsWith('/me/wrapped/2025?preview=1&profile=bob')));
  assert.ok(requests.some(r => r.url.endsWith('/me/wrapped/2025?preview=1')));
  assert.equal(current(), true);
  await listen.setIdentity('https://music.example.test', 'listener');
  assert.equal(current(), false);
});


test('a late acknowledgement cannot delete newer progress queued for the same play', async () => {
  let release;
  const sent = [];
  const ok = { ok: true, status: 200, json: async () => ({
    navidrome_server: 'https://music.example.test', navidrome_username: 'listener'
  }) };
  const f = createListen({ fetch(url, init) {
    if (url.endsWith('/scrobbles/progress')) {
      sent.push(JSON.parse(init.body).listened_seconds);
      if (sent.length === 1) return new Promise(resolve => { release = () => resolve(ok); });
    }
    return Promise.resolve(ok);
  } });
  await f.listen.setIdentity('https://music.example.test/', 'listener');
  await f.listen.configure('https://listen.example.test', 'high-entropy-token', true);
  const send = seconds => f.listen.submit({ event_id: 'same', progress: true, listened_seconds: seconds });
  const first = send(30);
  await new Promise(resolve => setImmediate(resolve));
  const last = send(59);
  await new Promise(resolve => setImmediate(resolve));
  release();
  await Promise.all([first, last]);
  assert.deepEqual(sent, [30, 59]);
  assert.equal(f.entries.size, 0);
});

test('offline progress keeps the highest total when a stale session resumes', async () => {
  const f = createListen();
  await f.listen.setIdentity('https://music.example.test/', 'listener');
  for (const seconds of [30, 45, 80, 60]) {
    await f.listen.submit({ event_id: 'offline', progress: true, listened_seconds: seconds });
  }
  assert.equal(f.entries.size, 1);
  assert.equal(f.entries.get('offline').event.listened_seconds, 80);
});

test('Connect exige identidad, usa el token local y caduca al salir', async () => {
  const { listen, requests } = createListen();
  await listen.configure('https://listen.example.test', 'test-token', false);
  await assert.rejects(listen.connect({}), /sesión/);
  await listen.setIdentity('https://music.example.test', 'listener');
  const current = listen.connectSession();
  await listen.connect({ id: 'tab', platform: 'PC' });
  const request = requests.find(r => r.url.endsWith('/api/v1/connect'));
  assert.equal(request.init.headers.Authorization, 'Bearer test-token');
  assert.deepEqual(JSON.parse(request.init.body), {id: 'tab', platform: 'PC'});
  assert.equal(current(), true);
  await listen.setIdentity(null, null);
  assert.equal(current(), false);
  await assert.rejects(listen.connect({}), /sesión/);
});
