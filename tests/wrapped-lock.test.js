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
