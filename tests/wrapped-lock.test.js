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
  state.editions = [{ year: 2027, from: '2027-01-01T00:00:00Z', to: null, unlocked: false }];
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
