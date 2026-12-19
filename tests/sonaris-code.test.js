'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const code = require('../js/sonaris-code');
global.SonarisKVSocial = require('../js/social');
const qr = require('../js/qrcode');
const serverUrl = 'https://music.example.test';
const fingerprint = createHash('sha256').update(serverUrl).digest('hex').slice(0, 32);
const api = { serverUrl: 'https://MUSIC.example.test:443///', username: 'privado' };
const item = { id: 'a89e-09', public: true, name: '🎵 & <prueba>', owner: 'otro' };

test('Sonaris Codes v1: solo biblioteca, tipo e id. La portada y el orden no afectan', async () => {
  for (const [kind, method] of Object.entries({s:'getSong', a:'getAlbum', p:'getPlaylist', r:'getArtist'})) {
    const link = await code.link(api, kind, item);
    assert.equal(link, 'sonaris://v1/' + fingerprint + '/' + kind + '/' + item.id);
    assert.equal(link, await code.link(api, kind, {...item, name:'Otro nombre', coverArt:'nueva'}));
    const q = qr(0, 'M');
    q.addData(link, 'Byte');
    q.make();
    assert.ok(q.getModuleCount() >= 21);
    const receiver = { serverUrl, [method]: async id => { assert.equal(id, item.id); return item; } };
    assert.deepEqual(await code.read(receiver, link), {kind, item});
  }
});

test('Altas después de generar el código, ediciones y eliminaciones', async () => {
  const songs = [{ id:'old' }];
  const client = { serverUrl, getPlaylist: async () => ({...item, entry:songs.slice()}),
    getSong: async id => songs.find(s => s.id === id) };
  const playlist = await code.link(api, 'p', item);
  const old = await code.link(api, 's', songs[0]);
  assert.equal((await code.read(client, playlist)).item.entry.length, 1);
  songs.unshift({id:'new'});
  assert.equal((await code.read(client, playlist)).item.entry.length, 2);
  assert.equal((await code.read(client, old)).item.id, 'old');
  assert.equal((await code.read(client, await code.link(client, 's', songs[0]))).item.id, 'new');
  songs.pop();
  await assert.rejects(code.read(client, old), /disponible/);
});

test('Privacidad al emitir y al recibir, incluso después de compartir', async () => {
  const link = await code.link(api, 'p', item);
  for (const patch of [{public:false}, {public:undefined}, {name:'__sonaris_ritmo_v1_x'},
    {name:'__sonaris_social_v1_profile__x'}, {missing:true}]) {
    const privateItem = {...item, ...patch};
    await assert.rejects(code.link(api, 'p', privateItem));
    await assert.rejects(code.read({serverUrl, getPlaylist: async () => privateItem}, link), /privada/);
  }
  await assert.rejects(code.read({serverUrl,getPlaylist:async()=>({...item,id:'different'})}, link),/privada/);
});

test('Enlaces ajenos, sesión, ruta base y errores de red', async () => {
  const link = await code.link(api, 's', item);
  await assert.rejects(code.read(null, link), /sesión/);
  await assert.rejects(code.read({serverUrl:serverUrl+'/otra'}, link), /otra biblioteca/);
  await assert.rejects(code.read(api, link.replace('v1','v2')), /Actualiza/);
  for (const text of ['https://other.invalid/',link+'/file',link+'?u=name',link+'#',link.replace('/s/','/x/')]) {
    await assert.rejects(code.read(api,text), /incompleto/);
  }
  for (const [subsonicCode, msg] of [[70,/disponible/],[50,/disponible/],[40,/sesión/],[0,/conexión/]]) {
    await assert.rejects(code.read({ serverUrl, getSong: async () => { throw {subsonicCode}; } },link), msg);
  }
});

test('Errores HTTP sin exponer texto del servidor y esquemas de ID no válidos', async () => {
  const link = await code.link(api, 's', item);
  for (const [status, message] of [[401, /sesión/], [403, /disponible/], [404, /disponible/], [503, /conexión/]]) {
    await assert.rejects(code.read({serverUrl, getSong: async () => { throw {status}; }}, link), message);
  }
  for (const id of ['', 'externo:1', 'https://other.invalid/', 'a'.repeat(129), null]) {
    assert.equal(code.valid('s', {id}), false);
  }
});

test('El lector local recupera una tarjeta con un id de Navidrome largo', async () => {
  const decode = require('../js/jsQR');
  const value = await code.link(api, 'p', {...item, id:'722cf488-3707-432b-859c-446a964f31c4'});
  const symbol = qr(0, 'M');
  symbol.addData(value, 'Byte');
  symbol.make();
  const count = symbol.getModuleCount();
  const width = (count + 8) * 5;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 20; y < width - 20; y++) {
    for (let x = 20; x < width - 20; x++) {
      if (!symbol.isDark(Math.floor(y / 5) - 4, Math.floor(x / 5) - 4)) continue;
      const start = (y * width + x) * 4;
      pixels.fill(0, start, start + 3);
    }
  }
  assert.equal(decode(pixels, width, width).data, value);
});
