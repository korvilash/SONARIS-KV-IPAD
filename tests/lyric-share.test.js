const test = require('node:test');
const assert = require('node:assert/strict');
const Share = require('../js/lyric-share.js');

// Un lienzo que apunta lo que se escribe; cada carácter mide media letra.
function fakeCanvas() {
  const written = [];
  const context = {
    font: '', written,
    measureText(text) { return { width: Array.from(text).length * parseInt(this.font.split(' ')[1], 10) * 0.55 }; },
    fillText(text, x, y) { written.push({ text, x, y, size: parseInt(this.font.split(' ')[1], 10) }); },
    createLinearGradient: () => ({ addColorStop() {} })
  };
  ['fillRect', 'beginPath', 'moveTo', 'arcTo', 'arc', 'closePath', 'fill', 'stroke', 'save', 'restore', 'clip', 'drawImage']
    .forEach((name) => { context[name] = () => {}; });
  return { width: 0, height: 0, getContext: () => context, context };
}

test('only verses with text are offered, keeping the one that is playing', () => {
  const synced = Share.linesFrom({ status: 'synced', activeIndex: 2, lines: [
    { text: 'Uno' }, { text: '' }, { text: '  ' }, { text: '¿Dos? — «ñ» 🎵' }] });
  assert.deepEqual(synced, { lines: ['Uno', '¿Dos? — «ñ» 🎵'], active: 0 });
  assert.deepEqual(Share.linesFrom({ status: 'plain', plainLyrics: 'A\r\n\r\nB' }), { lines: ['A', 'B'], active: -1 });
  ['loading', 'instrumental', 'unavailable', 'empty'].forEach((status) => {
    assert.deepEqual(Share.linesFrom({ status, lines: [{ text: 'x' }] }).lines, []);
  });
});

test('the selection is always a run of consecutive verses', () => {
  let range = Share.pick(null, 3).range;
  assert.deepEqual(range, { start: 3, end: 3 });
  range = Share.pick(range, 6).range;
  assert.deepEqual(range, { start: 3, end: 6 });
  range = Share.pick(range, 1).range;
  assert.deepEqual(range, { start: 1, end: 6 });
  assert.deepEqual(Share.pick(range, 1).range, { start: 2, end: 6 });
  assert.deepEqual(Share.pick(range, 6).range, { start: 1, end: 5 });
  assert.deepEqual(Share.pick(range, 4).range, { start: 1, end: 4 });
  assert.equal(Share.pick({ start: 2, end: 2 }, 2).range, null);
});

test('the selection stops at the maximum and a far tap starts again', () => {
  const full = { start: 0, end: Share.MAX_LINES - 1 };
  assert.deepEqual(Share.pick(full, Share.MAX_LINES), { range: full, full: true });
  assert.deepEqual(Share.pick(full, 40), { range: { start: 40, end: 40 }, full: false });
});

test('long verses wrap without losing characters, with or without spaces', () => {
  const canvas = fakeCanvas();
  canvas.context.font = '800 40px x';
  const rows = Share.wrap(canvas.context, 'una frase bastante larga que no cabe en una sola fila', 300);
  assert.ok(rows.length > 1);
  assert.equal(rows.join(' '), 'una frase bastante larga que no cabe en una sola fila');
  const japanese = '夜に駆ける'.repeat(10) + '👨‍👩‍👧'.repeat(5);
  assert.equal(Share.wrap(canvas.context, japanese, 200).join(''), japanese);
});

test('every style and format writes all the verses, the song, the artist and the brand inside the card', () => {
  const lines = Array.from({ length: Share.MAX_LINES }, (_, i) => 'Verso número ' + i + ' con bastantes palabras para ocupar sitio');
  Share.STYLES.forEach((style) => Share.FORMATS.forEach((format) => {
    const canvas = fakeCanvas();
    Share.paint(canvas, { lines, title: 'Mi canción', artist: 'Artista' }, {}, style.id, format.id);
    assert.deepEqual([canvas.width, canvas.height], [format.width, format.height]);
    const all = canvas.context.written.map((item) => item.text).join(' ');
    lines.forEach((line) => assert.ok(all.includes(line), style.id + ' ' + format.id + ' ' + line));
    ['Mi canción', 'Artista', 'SONARIS KV'].forEach((text) => assert.ok(all.includes(text), text));
    canvas.context.written.forEach((item) => assert.ok(item.y > 0 && item.y < format.height, style.id + ' ' + format.id));
  }));
});

test('file names are safe whatever the title', () => {
  assert.match(Share.fileName('¿Qué pasó? / a:b'), /^sonaris-Que-paso-a-b-\d+\.png$/);
  assert.match(Share.fileName('夜に駆ける'), /^sonaris-letra-\d+\.png$/);
});

test('the cover background is a smooth blur, without blocks', () => {
  const width = 120, height = 40;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const value = i % width < width / 2 ? 0 : 240;
    pixels.set([value, 90, value, 255], i * 4);
  }
  Share.blurPixels(pixels, width, height, 7);
  const row = Array.from({ length: width }, (_, x) => pixels[(width * 20 + x) * 4]);
  assert.deepEqual([row[0], row[width - 1]], [0, 240]);
  row.slice(1).forEach((value, x) => assert.ok(value >= row[x] && value - row[x] <= 16, 'salto en ' + x));
  assert.equal(pixels[(width * 20 + 60) * 4 + 1], 90);
  assert.equal(pixels[3], 255);
});

// Un paréntesis sin cerrar anula en silencio las reglas que le siguen.
test('the stylesheet has balanced brackets', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../css/app.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|"[^"]*"|'[^']*'/g, '');
  ['()', '{}', '[]'].forEach(([open, close]) => assert.equal(css.split(open).length, css.split(close).length, open + close));
});
