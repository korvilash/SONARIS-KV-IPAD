const test = require('node:test');
const assert = require('node:assert/strict');
const PlaylistsView = require('../js/playlists-view.js');

function element() {
  return {
    children: [], handlers: {}, textContent: '', className: '', hidden: false, value: '',
    appendChild(child) { this.children.push(child); return child; },
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, handler) { this.handlers[name] = handler; }
  };
}

function card(text) {
  return Object.assign(element(), { textContent: text });
}

test('tabs and the filter show matching cards and keep counts up to date', () => {
  global.document = { createElement: element };
  const items = element();
  const view = PlaylistsView.create({ items });
  let mine;
  view.render([
    { key: 'playlists', label: 'Mis playlists', title: 'Mis playlists', listClass: 'grid', emptyText: 'Vacío',
      fill: (list) => { mine = list; list.appendChild(card('Canción de verano')); list.appendChild(card('Rock')); } },
    { key: 'community', label: 'Comunidad', title: 'Comunidad', listClass: 'grid', emptyText: 'Vacío', fill() {} }
  ]);
  const [toolbar, own, community, noResults] = items.children;
  const [chips, search] = toolbar.children;
  const count = (chip) => chip.children[0].textContent;

  assert.equal(count(chips.children[1]), '2');
  assert.equal(community.hidden, false);

  search.value = 'CANCION';
  search.handlers.input();
  assert.deepEqual(mine.children.map((child) => child.hidden), [false, true]);
  assert.equal(community.hidden, true);
  assert.equal(noResults.hidden, true);

  chips.children[2].handlers.click();
  assert.equal(own.hidden, true);
  assert.equal(noResults.hidden, false);
  assert.equal(chips.children[2]['aria-pressed'], 'true');

  search.value = '';
  search.handlers.input();
  chips.children[1].handlers.click();
  mine.children.pop();
  view.refresh();
  assert.equal(count(chips.children[1]), '1');
  assert.equal(own.hidden, false);
  assert.equal(community.hidden, true);
});

test('Duraciones de playlist con horas completas y minutos restantes', () => {
  for (const [seconds, text] of [[0,'0 min'], [32,'Menos de 1 min'], [3599,'59 min'], [3600,'1 hora'],
    [3661,'1 hora y 1 min'], [7254,'2 horas'], [8100,'2 horas y 15 min'], [90000,'25 horas']]) {
    assert.equal(PlaylistsView.duration(seconds), text);
  }
});

test('Solo el dueño sube la portada por HTTPS a Navidrome y nunca envía el token a otro servidor', async () => {
  const calls = [];
  const client = {
    username:'Ana', password:'test', serverUrl:'https://nav.test/music',
    async fetch(url, init) {
      calls.push({url, init});
      return {ok:true, json:async()=>({token:'abc',status:'ok'})};
    }
  };
  const playlist = {owner:'ana', id:'a/b'};
  const photo = new Blob(['jpeg'], {type:'image/jpeg'});
  await assert.rejects(PlaylistsView.uploadCover(client, {...playlist, owner:'Bob'}, photo), /propietario/);
  await assert.rejects(PlaylistsView.uploadCover({...client,serverUrl:'http://nav.test'}, playlist, photo), /HTTPS/);
  await assert.rejects(PlaylistsView.uploadCover(client, playlist, new Blob(['bad'])), /JPG/);
  assert.equal(calls.length, 0);
  await PlaylistsView.uploadCover(client, playlist, photo);
  assert.deepEqual(calls.map(c=>c.url), ['https://nav.test/music/auth/login','https://nav.test/music/api/playlist/a%2Fb/image']);
  assert.ok(calls.every(c=>c.init.method==='POST' && c.init.redirect==='error' && c.init.credentials==='omit'));
  assert.equal(calls[1].init.headers['X-ND-Authorization'], 'Bearer abc');
  assert.equal(calls[1].init.body.get('image').type, 'image/jpeg');
  const restored = {...client, password:''};
  await assert.rejects(PlaylistsView.uploadCover(restored,playlist,photo), /contraseña/);
  await PlaylistsView.uploadCover(restored,playlist,photo,'one-time');
  assert.equal(restored.password,'');
  assert.equal(JSON.parse(calls[2].init.body).password,'one-time');
  client.fetch=async()=>({ok:false,status:403});
  await assert.rejects(PlaylistsView.uploadCover(client,playlist,photo), /no permite/);
});
