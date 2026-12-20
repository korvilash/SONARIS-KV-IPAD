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
  state.editions = state.editions || [{ year: 2027, from: '2027-01-01T00:00:00Z', to: null, unlocked: false }];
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

test('an announced year takes priority during a break and the admin can plan the following start', async () => {
  const editions = [{ year: 2026, unlocked: true, closed: true },
    { year: 2027, unlocked: false, scheduled: true, announced: true, published: false,
      from: '2027-01-01T00:00:00Z', to: '2027-11-29T00:00:00Z', next_start: { days: 0 } }];
  const user = await render({ editions, admin: false });
  assert.ok(user.includes('Wrapped 2027 en camino') && user.includes('Año anterior'));
  assert.ok(!user.includes('Guardar inicio'));
  const admin = await render({ editions, admin: true });
  assert.ok(admin.includes('Guardar inicio') && !admin.includes('Desbloquear Wrapped para todos'));
  const changes = [];
  const panel = global.SonarisWrappedAdmin.panel(editions, editions[1], (tag, cls, text) =>
    Object.assign(element(), { tag, className: cls, textContent: text }), async change => changes.push(change));
  const flatten = node => [node, ...node.children.flatMap(flatten)];
  const all = flatten(panel);
  const control = label => all.find(n => n.textContent === label);
  const save = control('Guardar inicio');
  control('7 días').handlers.click();
  save.handlers.click();
  control('Sin descanso').handlers.click();
  save.handlers.click();
  const field = all.find(n => n.tag === 'input' && n.type === 'date');
  field.value = '2028-11-29';
  field.handlers.input();
  assert.ok(save.disabled);
  field.value = '2028-01-01';
  field.handlers.input();
  assert.ok(!save.disabled);
  save.handlers.click();
  assert.deepEqual(changes, [
    { action: 'schedule', year: 2027, days: 7 },
    { action: 'schedule', year: 2027, days: 0 },
    { action: 'schedule', year: 2027, at: '2028-01-01T00:00:00Z' }
  ]);
});
