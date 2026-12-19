const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function client() {
  const root = { SonarisCode: {}, setTimeout, clearTimeout };
  root.self = root;
  vm.createContext(root);
  for (const file of ['wave-rs.js', 'code-waves.js', 'code-wave-reader.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), root);
  }
  return root;
}

const id = '109afa7ebabc5643';
const link = 'sonaris://v1/' + 'a'.repeat(32) + '/s/track';

test('Waves conserva el QR sin Listen, con Listen antiguo o si el tipo no coincide', async () => {
  const root = client();
  const waves = root.SonarisCode.waves;
  assert.equal(await waves.issue(link, 's'), null);
  root.SonarisListen = { isConfigured: () => true, waves: async () => { throw { status: 404 }; } };
  assert.equal(await waves.issue(link, 's'), null);
  root.SonarisListen.waves = async () => ({ code: id, link });
  assert.equal(await waves.issue(link, 'a'), null);
  assert.equal(await waves.issue(link, 's'), id);
  assert.equal(await waves.resolve(id), link);
  await assert.rejects(waves.resolve('11' + id.slice(2)), /no válida/);
});

function render(waves) {
  const data = new Uint8ClampedArray(660 * 212 * 4).fill(255);
  function paint(x, y, w, h) {
    for (let i = y; i < y + h; i++) data.fill(0, 4 * (660 * i + x), 4 * (660 * i + x + w));
  }
  let bars = 0, start, solid = false;
  waves.draw({
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, stroke() {},
    setLineDash(pattern) { solid = !pattern.length; },
    fillRect(x, y, w, h) { if (w === 24) paint(x, y, w, h); },
    moveTo(x, y) { start = y; },
    lineTo(x, y) {
      assert.ok(solid);
      bars++;
      paint(x - 5, start - 5, 10, y - start + 10);
    }
  }, id, 0, 0, 660);
  assert.equal(bars, 32);
  return { data, width: 660, height: 212 };
}

test('El símbolo lleva 32 barras continuas', () => {
  render(client().SonarisCode.waves);
});

test('El lector recupera una onda dañada y descarta un fotograma vacío', () => {
  const waves = client().SonarisCode.waves;
  const frame = render(waves);
  assert.equal(waves.decode(frame), id);
  for (let y = 0; y < 212; y++) {
    const row = 660 * y;
    frame.data.fill(255, 4 * (row + (y < 50 ? 0 : 55)), 4 * (row + 105));
  }
  assert.equal(waves.decode(frame), id);
  frame.data.fill(255);
  assert.equal(waves.decode(frame), null);
});
