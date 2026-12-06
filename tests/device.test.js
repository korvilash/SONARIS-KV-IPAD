const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/device.js'), 'utf8');

const IPAD_OLD = 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1';
const IPAD_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';

function load(userAgent, platform, maxTouchPoints) {
  const attributes = {};
  const notice = { hidden: true };
  const context = {
    navigator: { userAgent, platform, maxTouchPoints },
    document: {
      documentElement: { setAttribute: (name, value) => { attributes[name] = value; } },
      getElementById: (id) => (id === 'device-block' ? notice : null)
    }
  };
  context.globalThis = context;
  vm.runInNewContext(source, context);
  return { device: context.SonarisDevice, attributes, notice };
}

test('an iPad is recognised, including iPadOS 13+ which reports itself as a Mac', () => {
  assert.equal(load(IPAD_OLD, 'iPad', 5).device.ipad, true);
  assert.equal(load(IPAD_MAC, 'MacIntel', 5).device.ipad, true);
  assert.equal(load(IPAD_MAC, 'MacIntel', 5).device.blocked, false);
});

test('iPhones, iPods and Android phones are blocked with a notice', () => {
  [[IPHONE, 'iPhone'], [ANDROID_PHONE, 'Linux armv8l']].forEach(([agent, platform]) => {
    const { device, attributes, notice } = load(agent, platform, 5);
    assert.equal(device.blocked, true, agent);
    assert.equal(device.ipad, false, agent);
    assert.equal(attributes['data-blocked'], 'phone');
    assert.equal(notice.hidden, false);
  });
});

test('a desktop browser is allowed (development) but is not an iPad', () => {
  const { device, notice } = load('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36', 'Win32', 0);
  assert.equal(device.blocked, false);
  assert.equal(device.ipad, false);
  assert.equal(notice.hidden, true);
});

test('a real Mac without a touch screen is not mistaken for an iPad', () => {
  assert.equal(load(IPAD_MAC, 'MacIntel', 0).device.ipad, false);
});
