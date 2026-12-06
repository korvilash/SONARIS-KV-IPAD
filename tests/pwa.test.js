const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file.split('?')[0]));
const html = read('index.html');

function worker() {
  const listeners = {};
  const context = {
    URL, Request, Response, Promise,
    caches: { open: () => Promise.resolve({}), keys: () => Promise.resolve([]), match: () => Promise.resolve() },
    fetch: () => Promise.resolve({ ok: false }),
    self: {
      registration: { scope: 'https://music.example.test/app/' },
      addEventListener: (name, listener) => { listeners[name] = listener; }
    }
  };
  vm.runInNewContext(read('sw.js') + '\nglobalThis.shell = SHELL;', context);
  return {
    shell: context.shell,
    handles(url, headers, method) {
      let handled = false;
      listeners.fetch({
        request: { url, method: method || 'GET', mode: 'cors', headers: new Headers(headers) },
        respondWith: () => { handled = true; },
        waitUntil: () => {}
      });
      return handled;
    }
  };
}

test('the manifest installs a standalone app named Sonaris KV', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Sonaris KV');
  assert.equal(manifest.display, 'standalone');
  manifest.icons.forEach((icon) => assert.ok(exists(icon.src), icon.src));
});

test('every file referenced by the page exists', () => {
  const references = Array.from(html.matchAll(/(?:src|href)="((?:js|css|icons|assets|manifest)[^"]*)"/g), (m) => m[1]);
  assert.ok(references.length > 30);
  references.forEach((file) => assert.ok(exists(file), file));
});

test('the offline shell lists exactly the scripts and styles the page loads', () => {
  const shell = Array.from(worker().shell);
  const loaded = Array.from(html.matchAll(/(?:src|href)="((?:js|css)\/[^"]*)"/g), (m) => m[1]);
  assert.deepEqual(shell.filter((url) => /^(js|css)\//.test(url)).sort(), loaded.sort());
  shell.filter((url) => url !== './').forEach((url) => assert.ok(exists(url), url));
});

test('the service worker never touches audio, APIs or other origins', () => {
  const { handles } = worker();
  const base = 'https://music.example.test/app/';
  assert.equal(handles(base + 'js/app.js?v=1'), true);
  assert.equal(handles(base + 'rest/stream.view?id=1'), false);
  assert.equal(handles(base + 'listen/api/v1/me'), false);
  assert.equal(handles('https://music.example.test/rest/stream.view?id=1'), false);
  assert.equal(handles('https://other.example.test/app/js/app.js'), false);
  assert.equal(handles(base + 'js/app.js', { range: 'bytes=0-1' }), false);
  assert.equal(handles(base + 'js/app.js', {}, 'POST'), false);
});

test('the client code carries no embedded credentials', () => {
  fs.readdirSync(path.join(root, 'js')).forEach((file) => {
    assert.doesNotMatch(read('js/' + file), /(password|token|secret|api[_-]?key)\s*[:=]\s*['"][A-Za-z0-9+/]{12,}['"]/i, file);
  });
});

test('the app is an iPad app: any orientation, iPad splash screens only, nothing for iPhone', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.orientation, 'any');
  const splash = Array.from(html.matchAll(/rel="apple-touch-startup-image" href="([^"]+)" media="([^"]+)"/g));
  assert.equal(splash.length, 18);
  splash.forEach(([, file, media]) => {
    assert.ok(exists(file), file);
    const [w, h] = file.match(/(\d+)x(\d+)\.png$/).slice(1).map(Number);
    const device = media.match(/device-width: (\d+)px\) and \(device-height: (\d+)px/).slice(1).map(Number);
    assert.ok(device[0] >= 744, 'only tablets: ' + media);
    const portrait = media.includes('orientation: portrait');
    assert.deepEqual(portrait ? [w, h] : [h, w], [device[0] * 2, device[1] * 2], file);
  });
  const folder = fs.readdirSync(path.join(root, 'icons', 'splash'));
  assert.equal(folder.length, 18);
});

test('no user-facing text or storage key still refers to the iPhone', () => {
  const files = ['index.html', 'manifest.webmanifest', 'README.md'].concat(
    fs.readdirSync(path.join(root, 'js')).map((name) => 'js/' + name));
  files.forEach((file) => {
    const text = read(file);
    // El README y device.js mencionan el iPhone solo para decir que no se admite.
    if (file === 'README.md' || file === 'js/device.js') return;
    assert.doesNotMatch(text.replace(/<section id="device-block"[\s\S]*?<\/section>/, ''), /iphone/i, file);
  });
});

test('the offline cache never shares a name with the iPhone version', () => {
  assert.match(read('sw.js'), /const CACHE = 'sonaris-kv-ipad-shell-v\d+'/);
});
