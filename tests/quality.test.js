const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load(trace) {
  const values = {};
  const requests = [];
  const network = { ip: trace };
  const context = {
    URL,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (key) => values[key] || null,
      setItem: (key, value) => { values[key] = value; }
    },
    fetch(url, options) {
      requests.push({ url, method: options && options.method });
      if (network.ip === null) return Promise.reject(new TypeError('offline'));
      return Promise.resolve({ ok: true, text: () => Promise.resolve('fl=1\nip=' + network.ip + '\nts=1\n') });
    }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../js/quality.js'), 'utf8'), context);
  return { quality: context.SonarisQuality, network, requests, values };
}

const flac = { suffix: 'flac', bitRate: 950 };
const params = (list) => JSON.parse(JSON.stringify(list.map((source) => source.params)));

test('IPv4 is kept whole and IPv6 is reduced to its /64 prefix', () => {
  const { quality } = load('');
  assert.equal(quality.networkKey('203.0.113.7'), '203.0.113.7');
  assert.equal(quality.networkKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(quality.networkKey('2001:db8:1:2::5'), '2001:db8:1:2::/64');
  assert.equal(quality.networkKey('2001:db8::5'), '2001:db8:0:0::/64');
  assert.equal(quality.networkKey('<html>'), '');
});

test('automatic mode uses the original only on trusted networks', async () => {
  const { quality, network } = load('203.0.113.7');
  quality.setProbeTargets(['https://music.example.test/navidrome']);
  await quality.update({ mode: 'auto' });
  assert.equal(quality.effective(), 'aac');
  await quality.trustCurrentNetwork();
  assert.equal(quality.effective(), 'max');
  network.ip = '198.51.100.9';
  await quality.refresh(true);
  assert.equal(quality.getState().network, 'other');
  assert.equal(quality.effective(), 'aac');
  network.ip = '203.0.113.7';
  await quality.refresh(true);
  assert.equal(quality.effective(), 'max');
});

test('when the network cannot be identified automatic mode saves data and says so', async () => {
  const { quality } = load(null);
  quality.setProbeTargets(['https://music.example.test']);
  await quality.update({ mode: 'auto' });
  assert.equal(quality.getState().network, 'unknown');
  assert.equal(quality.effective(), 'aac');
  await assert.rejects(quality.trustCurrentNetwork(), /No se puede identificar/);
});

test('manual modes never probe the network', async () => {
  const { quality, requests } = load('203.0.113.7');
  quality.setProbeTargets(['https://music.example.test']);
  await quality.refresh(false);
  await quality.update({ mode: 'aac' });
  assert.equal(requests.length, 0);
});

test('repeated stalls lower the quality only when protection is on', () => {
  const { quality } = load('');
  quality.update({ protect: false });
  [1, 2, 3, 4].forEach(() => assert.equal(quality.reportStall(), false));
  quality.update({ protect: true, mode: 'max' });
  assert.equal(quality.reportStall(), false);
  assert.equal(quality.reportStall(), false);
  assert.equal(quality.reportStall(), true);
  assert.equal(quality.effective(), 'aac');
});

test('lossy files that are already light are not recompressed', () => {
  const { quality } = load('');
  assert.deepEqual(params(quality.sources({ suffix: 'mp3', bitRate: 128 }, null, 'aac'))[0], { format: 'raw' });
  assert.deepEqual(params(quality.sources(flac, null, 'aac'))[0], { format: 'aac', maxBitRate: 256 });
});

test('Opus is converted to AAC by default, whatever its bitrate or the quality mode', () => {
  const { quality, values } = load('');
  const opus = { suffix: 'opus', bitRate: 96 };
  ['max', 'aac'].forEach((mode) => {
    const list = params(quality.sources(opus, () => 'probably', mode));
    assert.deepEqual(list[0], { format: 'aac', maxBitRate: 256 });
    assert.deepEqual(list.at(-1), { format: 'raw' });
  });
  quality.update({ opusAac: false });
  assert.deepEqual(params(quality.sources(opus, () => 'probably', 'max'))[0], { format: 'raw' });
  assert.match(values['sonaris-kv.ipad.quality.v1'], /"opusAac":false/);
});

test('with the conversion off, a light Opus file is not inflated to a heavier AAC', () => {
  const { quality } = load('');
  quality.update({ opusAac: false });
  const opus = { suffix: 'opus', bitRate: 136 };
  assert.deepEqual(params(quality.sources(opus, () => 'probably', 'aac'))[0], { format: 'raw' });
  assert.deepEqual(params(quality.sources(opus, () => '', 'aac'))[0], { format: 'aac', maxBitRate: 256 });
});

test('formats Safari cannot play are converted without losing quality when possible', () => {
  const { quality } = load('');
  assert.deepEqual(params(quality.sources({ suffix: 'wv' }, null, 'max'))[0], { format: 'flac' });
  assert.deepEqual(params(quality.sources({ suffix: 'wma' }, null, 'max'))[0], { format: 'aac', maxBitRate: 256 });
});

test('the next transcode is warmed with a HEAD request only once', () => {
  const { quality, requests } = load('');
  quality.warm('a', 'https://music.example.test/rest/stream.view?id=a');
  quality.warm('a', 'https://music.example.test/rest/stream.view?id=a&s=2');
  assert.deepEqual(requests.map((request) => request.method), ['HEAD']);
});

test('lyrics from the internet can be limited to the trusted Wi-Fi', async () => {
  const { quality, network, requests } = load('203.0.113.7');
  quality.setProbeTargets(['https://music.example.test/navidrome']);
  assert.equal(await quality.lyricsOnline(), true);
  assert.equal(requests.length, 0);
  await quality.update({ lyricsWifi: true });
  assert.equal(await quality.lyricsOnline(), false);
  await quality.trustCurrentNetwork();
  assert.equal(await quality.lyricsOnline(), true);
  network.ip = '198.51.100.9';
  await quality.refresh(true);
  assert.equal(await quality.lyricsOnline(), false);
});
