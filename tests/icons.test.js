// Los iconos se cargan como <img>: no heredan color y deben existir.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const folder = path.join(root, 'assets', 'icons');

test('no icon relies on currentColor, which an image renders black', () => {
  const broken = fs.readdirSync(folder).filter((name) => name.endsWith('.svg') &&
    fs.readFileSync(path.join(folder, name), 'utf8').includes('currentColor'));
  assert.deepEqual(broken, []);
});

test('every icon referenced by the interface exists', () => {
  const sources = ['index.html', 'js/app.js']
    .map((name) => fs.readFileSync(path.join(root, name), 'utf8')).join('\n');
  const names = new Set();
  for (const match of sources.matchAll(/assets\/icons\/([\w-]+)\.svg|(?:setIcon|setIconText|createIcon)\((?:\w+, )?'([\w-]+)'/g)) {
    names.add(match[1] || match[2]);
  }
  assert.ok(names.size > 10);
  assert.deepEqual([...names].filter((name) => !fs.existsSync(path.join(folder, name + '.svg'))), []);
});
