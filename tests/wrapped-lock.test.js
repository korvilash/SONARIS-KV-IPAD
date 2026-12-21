const test = require('node:test');
const assert = require('node:assert/strict');
const ListenView = require('../js/listen-view.js');

function element() {
  return {
    children: [], handlers: {}, style: {}, textContent: '', className: '', classList: { add() {} },
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {},
    addEventListener(name, handler) { this.handlers[name] = handler; }
  };
}

function texts(node) {
  return [node.textContent].concat(...node.children.map(texts)).filter(Boolean);
}

async function render(state) {
  state.editions = state.editions || [{ year: 2027, fixed_calendar: true, closed: true, unlocked: false }];
  global.SonarisWrappedAdmin = require('../js/wrapped-admin.js');
  global.document = { createElement: element, querySelector: () => null };
  global.SonarisListen = {
    onStatus() {},
    isConfigured: () => true,
    getWrappedState: () => Promise.resolve(state),
    getWrapped: () => assert.fail('no debe pedir datos mientras está bloqueado')
  };
  const items = element();
  await ListenView.create({
    items, title: element(), setMessage() {}, navigation: () => 1,
    clearItems() { items.children.length = 0; },
    covers: () => Promise.resolve([element()])
  }).loadWrapped(1);
  return texts(items);
}

test('a locked Wrapped shows the teaser and only offers unlocking to administrators', async () => {
  const user = await render({ unlocked: false, admin: false });
  assert.ok(user.includes('Wrapped 2027 en camino'));
  assert.ok(!user.includes('Desbloquear Wrapped para todos'));
  const admin = await render({ unlocked: false, admin: true });
  assert.ok(admin.includes('Desbloquear Wrapped para todos'));
});

test('opening another profile invalidates the first Wrapped and keeps playlist candidates separate', async () => {
  const calls = [];
  let client = { username: 'alice' };
  let opened;
  global.document = { createElement: element, querySelector: () => null };
  global.SonarisWrappedStories = { open(options) { opened = options; } };
  global.SonarisListen = {
    onStatus() {}, isConfigured: () => true,
    wrappedSession() {
      const session = client;
      return () => client === session;
    },
    getWrappedState: async () => ({ editions: [{ year: 2025, unlocked: true }] }),
    async getWrapped(year, offset) {
      calls.push([client.username, year, offset]);
      return { year, top_tracks: [{ track_id: 'visible' }], playlist_tracks: [{ track_id: client.username }] };
    }
  };
  const items = element();
  const view = ListenView.create({
    items, title: element(), setMessage(message) { if (/No se pudo/.test(message)) assert.fail(message); },
    navigation: () => 1, playlistApi: () => client,
    clearItems() { items.children.length = 0; }
  });
  async function show() {
    await view.loadWrapped(1);
    const play = items.children.flatMap(n => n.children).find(n => n.className.includes('wrapped-play'));
    play.handlers.click();
    return opened;
  }
  const first = await show();
  assert.equal(first.playlistCurrent(), true);
  assert.equal(first.data.playlist_tracks[0].track_id, 'alice');
  client = { username: 'bob' };
  assert.equal(first.playlistCurrent(), false);
  const second = await show();
  assert.equal(second.playlistCurrent(), true);
  assert.equal(second.data.playlist_tracks[0].track_id, 'bob');
  await second.moreTracks(100);
  assert.deepEqual(calls.at(-1), ['bob', 2025, 100]);
});


test('on December 20 the new lock takes priority even for the admin', async () => {
  const editions = [{ year: 2026, fixed_calendar: true, unlocked: true, closed: true },
    { year: 2027, fixed_calendar: true, unlocked: false, announced: true, closed: false,
      next_from: '2027-12-20T00:00:00Z' }];
  for (const admin of [false, true]) {
    const labels = await render({ editions, admin });
    assert.ok(labels.includes('Wrapped 2027 en camino') && labels.includes('Año anterior'));
    assert.ok(!labels.some(t => /Crear Wrapped|Guardar inicio|Desbloquear Wrapped/.test(t)));
    assert.equal(labels.some(t => t.includes('19 de diciembre')), admin);
  }
});

test('only hidden legacy trials have a removal action with confirmation', async () => {
  const row = { year: 2027, fixed_calendar: true, announced: true, closed: false,
    trial: { year: 2028, from: '2026-12-20 15:00:00.000000' } };
  const labels = await render({ editions: [row], admin: false });
  assert.ok(!labels.some(t => t.includes('2028')));
  const changes = [];
  const admin = global.SonarisWrappedAdmin;
  const panel = admin.panel([row], row, (tag, cls, text) =>
    Object.assign(element(), { tag, className: cls, textContent: text }), async change => changes.push(change));
  const remove = panel.children.flatMap(n => n.children).find(n => n.textContent === 'Eliminar prueba de Wrapped 2028');
  remove.handlers.click();
  assert.match(remove.textContent, /Confirmar.*2028/);
  remove.handlers.blur();
  remove.handlers.click();
  assert.equal(changes.length, 0);
  remove.handlers.click();
  assert.deepEqual(changes, [{ action: 'remove', year: 2028, from: row.trial.from, confirm: '2028' }]);
  delete row.trial;
  row.restore_trial = 2028;
  const restore = admin.actions([row], row)[0];
  assert.ok(restore.confirm && restore.payload.action === 'restore' && restore.payload.year === 2028);
});

test('private preview refreshes only on request and closing stories restores the lock', async () => {
  const stories = require('../js/wrapped-stories.js');
  const label = 'Vista previa privada';
  assert.ok(!(await render({ admin: false, preview_available: true })).includes(label));
  assert.ok(!(await render({ admin: true })).includes(label));
  const items = element();
  const state = { admin: true, preview_available: true, editions: [
    { year: 2027, fixed_calendar: true, closed: false, unlocked: false }
  ] };
  let requests = 0;
  let opened;
  global.SonarisWrappedStories = { open(options) { opened = options; } };
  global.SonarisListen = {
    onStatus() {}, isConfigured: () => true, wrappedSession: () => () => true,
    getWrappedState: async () => state,
    async previewWrapped(year) {
      assert.equal(year, 2027);
      return { year, preview: true, listen_count: ++requests, listened_seconds: 180,
        top_tracks: [{ title: 'Tema' }], last_listen: { title: 'Tema', artist: 'A', started_at: '2027-01-02T00:00:00Z' } };
    }
  };
  const view = ListenView.create({
    items, title: element(), setMessage() {}, navigation: () => 1, playlistApi: () => null,
    clearItems() { items.children.length = 0; }
  });
  function find(text, node = items) {
    return node.textContent === text ? node : node.children.map(child => find(text, child)).find(Boolean);
  }
  await view.loadWrapped(1);
  assert.equal(requests, 0);
  await find(label).handlers.click();
  assert.ok(find('1 escucha · 3 min'));
  assert.ok(texts(items).some(t => t.includes('Tema — A')));
  await find('Actualizar recuento').handlers.click();
  assert.ok(find('2 escuchas · 3 min'));
  find('Ver mis historias').handlers.click();
  assert.ok(!stories.buildSlides(opened.data).some(slide => slide.type === 'playlist'));
  await opened.onClose();
  assert.ok(find('Wrapped 2027 en camino'));
  assert.ok(!find('Ver mis historias'));
  await find(label).handlers.click();
  await find('Salir de la vista previa').handlers.click();
  assert.ok(find(label));
  assert.equal(requests, 3);
});

test('only admins can open another profile and pending previews expire with the session', async () => {
  const label = 'Resumen de usuarios';
  assert.ok(!(await render({ admin: false, preview_users: true })).includes(label));
  assert.ok(!(await render({ admin: true })).includes(label));
  const items = element();
  const state = { admin: true, preview_users: true, editions: [
    { year: 2027, fixed_calendar: true, closed: false, unlocked: false }
  ] };
  let valid = true;
  let opened;
  let requests = 0;
  const profile = { id: 'b', name: 'B & <C>', listen_count: 0, listened_seconds: 0 };
  global.SonarisWrappedStories = { open(options) { opened = options; } };
  global.SonarisListen = {
    onStatus() {}, isConfigured: () => true, wrappedSession: () => () => valid,
    getWrappedState: async () => state,
    wrappedUsers: async year => ({ year, users: [profile] }),
    async previewWrapped(year, id) {
      assert.equal(id, 'b');
      requests++;
      return { year, preview: true, profile, listen_count: 0, listened_seconds: 0 };
    }
  };
  const view = ListenView.create({
    items, title: element(), setMessage() {}, navigation: () => 1, playlistApi: () => null,
    userName: () => 'admin', clearItems() { items.children.length = 0; }
  });
  function find(text, node = items) {
    return node.textContent === text ? node : node.children.map(child => find(text, child)).find(Boolean);
  }
  await view.loadWrapped(1);
  await find(label).handlers.click();
  assert.ok(find('Sin escuchas en esta edición'));
  assert.ok(find(profile.name));
  const select = () => items.children[0].children.find(row => row.className.includes('wrapped-profile')).handlers.click();
  await select();
  await find('Actualizar recuento').handlers.click();
  assert.equal(requests, 2);
  find('Ver historias').handlers.click();
  assert.equal(opened.userName, profile.name);
  assert.equal(opened.data.preview, true);
  await opened.onClose();
  assert.ok(find('Volver a Wrapped'));
  const pending = select();
  valid = false;
  await pending;
  assert.ok(!find('Ver historias'));
  assert.ok(!find(profile.name));
});
