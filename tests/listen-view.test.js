const test = require('node:test');
const assert = require('node:assert/strict');
const ListenView = require('../js/listen-view.js');

test('weekly and monthly activity has one bar per day, gaps included', () => {
  const days = ListenView.activity({
    period: 'this_month', from: '2026-03-01T00:00:00Z', to: '2026-04-01T00:00:00Z',
    daily: [{ date: '2026-03-02', listen_count: 4 }]
  }, new Date('2026-03-04T12:00:00Z'));
  assert.deepEqual(days.map((day) => [day.label, day.count]),
    [['01/03', 0], ['02/03', 4], ['03/03', 0], ['04/03', 0]]);
});

test('yearly and all-time activity adds up by month', () => {
  const daily = [{ date: '2025-11-30', listen_count: 1 }, { date: '2026-01-02', listen_count: 2 },
    { date: '2026-01-20', listen_count: 3 }];
  const all = ListenView.activity({ period: 'all_time', from: null, to: null, daily },
    new Date('2026-02-05T00:00:00Z'));
  assert.deepEqual(all.map((month) => [month.key, month.count]),
    [['2025-11', 1], ['2025-12', 0], ['2026-01', 5], ['2026-02', 0]]);
  assert.deepEqual(ListenView.activity({ period: 'all_time', daily: [] }, new Date()), []);
});

test('highlights give the daily average, the best day and the weekdays', () => {
  const result = ListenView.highlights({
    from: '2026-03-01T00:00:00Z', to: '2026-04-01T00:00:00Z', listen_count: 6,
    daily: [{ date: '2026-03-01', listen_count: 1 }, { date: '2026-03-02', listen_count: 5 }]
  }, new Date('2026-03-03T12:00:00Z'));
  assert.equal(result.average, 2);
  assert.equal(result.best.date, '2026-03-02');
  assert.deepEqual(result.weekdays, [5, 0, 0, 0, 0, 0, 1]);
});

// Doble mínimo del DOM: solo lo que usa el formulario de conexión.
function element() {
  return {
    children: [], handlers: {}, value: '', textContent: '', hidden: false,
    classList: { add() {} },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    setAttribute() {},
    addEventListener(name, handler) { this.handlers[name] = handler; }
  };
}

function find(node, match) {
  if (match(node)) return node;
  for (const child of node.children || []) {
    const found = find(child, match);
    if (found) return found;
  }
  return null;
}

test('the connect form pairs with a code and only uses a token when asked to', async () => {
  const calls = [];
  const status = { pending: 0, rejected: 0, error: '' };
  global.SonarisListen = {
    getEndpoint: () => (calls.length ? 'http://192.168.1.25:8765' : ''),
    isConfigured: () => false,
    getStatus: () => status,
    onStatus() {},
    register(...args) { calls.push(['register', ...args]); return Promise.resolve({ kind: 'pair', status }); },
    login(...args) { calls.push(['login', ...args]); return Promise.resolve({ kind: 'navidrome', status }); },
    configure(...args) { calls.push(['configure', ...args]); return Promise.resolve(status); }
  };
  global.document = { createElement: element, createTextNode: element, querySelector: () => null };
  const items = element();
  items.removeChild = () => {};
  ListenView.create({
    items, title: element(), clearItems() {}, setMessage() {}, navigation: () => 1
  }).loadListen(1);

  const form = find(items, (node) => node.className === 'listen-config-form');
  const input = (placeholder) => find(form, (node) => node.placeholder === placeholder);
  const button = (label) => find(form, (node) => node.textContent === label);
  const submit = () => form.handlers.submit({ preventDefault() {} });

  input('192.168.1.25').value = '192.168.1.25';
  input('1234-5678').value = '1234-5678';
  submit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls[0], ['register', '192.168.1.25', '1234-5678', undefined]);
  assert.ok(find(form, (node) => node.textContent === 'Dispositivo conectado hasta cerrar la aplicación.'));

  // Sin código se entra con la cuenta de Navidrome.
  input('1234-5678').value = '';
  submit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.pop(), ['login', 'http://192.168.1.25:8765', undefined]);

  button('Usar un token').handlers.click();
  find(form, (node) => node.type === 'password').value = 'secret';
  submit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.pop(), ['configure', 'http://192.168.1.25:8765', 'secret', undefined]);
});
