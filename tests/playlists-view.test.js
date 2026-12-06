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
