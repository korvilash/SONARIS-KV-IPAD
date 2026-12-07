(function (root) {
  'use strict';

  // Dentro de una playlist propia: ordenar arrastrando y añadir canciones buscando.
  var EDGE = 70;
  var SPEED = 12;
  // Canciones añadidas desde que se abrió la app: se señalan al ordenar.
  var recent = {};

  function ids(tracks) {
    return tracks.map(function (track) { return String(track.id); });
  }

  // Guardar el orden reescribe la lista entera: si cambió en otro sitio mientras
  // se ordenaba, no se pisa.
  function saveOrder(api, playlistId, before, after) {
    return api.getPlaylist(playlistId).then(function (playlist) {
      if (ids(playlist.entry).join() !== before.join()) {
        throw new Error('La playlist ha cambiado en otro sitio. Ciérrala y vuelve a ordenar.');
      }
      return api.replacePlaylistTracks(playlistId, after);
    });
  }

  // De una en una: dos añadidos a la vez podrían pisarse en el servidor.
  function createAdder(api, playlistId) {
    var chain = Promise.resolve();
    var added = 0;
    return {
      add: function (songId) {
        var result = chain.then(function () {
          return api.updatePlaylist(playlistId, { songIdsToAdd: [songId] });
        }).then(function () { added += 1; });
        chain = result.catch(function () {});
        return result;
      },
      finish: function () { return chain.then(function () { return added; }); }
    };
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function button(className, text, run) {
    var element = node('button', className, text);
    element.type = 'button';
    element.addEventListener('click', run);
    return element;
  }

  function panel(label) {
    var element = node('section', 'overlay-panel tool-panel');
    element.setAttribute('aria-label', label);
    var card = node('div', 'overlay-card tool-card');
    var heading = node('div', 'overlay-heading');
    heading.appendChild(node('h2', '', label));
    card.appendChild(heading);
    element.appendChild(card);
    document.body.appendChild(element);
    var release = hold(element);
    function close() {
      release();
      element.remove();
    }
    return { card: card, heading: heading, close: close };
  }

  // Para una ventana con campos de texto. Devuelve la función que lo deshace.
  function hold(element) {
    // La página de detrás se queda quieta: al salir el teclado, iPadOS la
    // desplazaría hasta el final.
    var top = root.scrollY;
    var style = document.body.style;
    style.position = 'fixed';
    style.top = -top + 'px';
    style.width = '100%';

    // La ventana ocupa solo lo que el teclado deja libre.
    var viewport = root.visualViewport;
    function fit() {
      element.style.top = viewport.offsetTop + 'px';
      element.style.height = viewport.height + 'px';
      element.style.bottom = 'auto';
    }
    if (viewport) {
      viewport.addEventListener('resize', fit);
      viewport.addEventListener('scroll', fit);
      fit();
    }

    element.classList.add('is-held');
    return function () {
      if (viewport) {
        viewport.removeEventListener('resize', fit);
        viewport.removeEventListener('scroll', fit);
      }
      element.classList.remove('is-held');
      element.style.top = element.style.height = element.style.bottom = '';
      style.position = style.top = style.width = '';
      root.scrollTo(0, top);
    };
  }

  function tag(row, text) {
    var information = row.querySelector('.tool-information');
    var label = information.querySelector('.tool-tag');
    if (!label) label = information.appendChild(node('span', 'tool-tag'));
    label.textContent = text;
  }

  function trackLine(track, setCover) {
    var row = node('div', 'tool-row');
    var cover = node('img', 'track-cover');
    cover.alt = '';
    cover.loading = 'lazy';
    setCover(cover, track.coverArt || track.albumId, 100);
    var information = node('div', 'tool-information');
    information.appendChild(node('strong', '', track.title || 'Canción sin título'));
    information.appendChild(node('small', '', track.artist || ''));
    row.appendChild(cover);
    row.appendChild(information);
    return row;
  }

  // options: { api, playlist, tracks, setCover(image, id, size), onChanged() }
  function reorder(options) {
    var view = panel('Ordenar canciones');
    var list = node('div', 'tool-list');
    var message = node('p', 'tool-message', 'Arrastra ≡ para mover cada canción.');
    message.setAttribute('role', 'status');
    var drag = null;
    var pointerY = 0;
    var frame = null;

    function close() {
      stop();
      view.close();
    }

    function place() {
      var others = Array.prototype.filter.call(list.children, function (row) { return row !== drag; });
      var next = null;
      others.some(function (row) {
        var box = row.getBoundingClientRect();
        if (pointerY >= box.top + box.height / 2) return false;
        next = row;
        return true;
      });
      if (drag.nextElementSibling !== next) list.insertBefore(drag, next);
    }

    // Cerca de los bordes la lista avanza sola.
    function scroll() {
      if (!drag) return;
      var box = list.getBoundingClientRect();
      if (pointerY < box.top + EDGE) list.scrollTop -= SPEED;
      else if (pointerY > box.bottom - EDGE) list.scrollTop += SPEED;
      place();
      frame = root.requestAnimationFrame(scroll);
    }

    function move(event) {
      pointerY = event.clientY;
    }

    function stop() {
      if (!drag) return;
      place();
      drag.classList.remove('is-dragging');
      // La que has cambiado de sitio queda marcada.
      var moved = Array.prototype.indexOf.call(list.children, drag) !== Number(drag.getAttribute('data-index'));
      drag.classList.toggle('is-moved', moved);
      if (moved) tag(drag, 'Movida');
      else if (drag.classList.contains('is-added')) tag(drag, 'Nueva');
      else if (drag.querySelector('.tool-tag')) drag.querySelector('.tool-tag').remove();
      drag = null;
      root.cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', stop);
      document.removeEventListener('pointercancel', stop);
    }

    options.tracks.forEach(function (track, index) {
      var row = trackLine(track, options.setCover);
      row.setAttribute('data-index', String(index));
      if ((recent[options.playlist.id] || {})[track.id]) {
        row.classList.add('is-added');
        tag(row, 'Nueva');
      }
      var handle = node('button', 'tool-handle', '≡');
      handle.type = 'button';
      handle.setAttribute('aria-label', 'Mover ' + (track.title || 'canción'));
      handle.addEventListener('pointerdown', function (event) {
        if (drag) return;
        event.preventDefault();
        drag = row;
        pointerY = event.clientY;
        row.classList.add('is-dragging');
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
        frame = root.requestAnimationFrame(scroll);
      });
      row.appendChild(handle);
      list.appendChild(row);
    });

    var cancel = button('', 'Cancelar', close);
    var save = button('tool-confirm', 'Guardar', function () {
      var before = ids(options.tracks);
      var after = Array.prototype.map.call(list.children, function (row) {
        return before[Number(row.getAttribute('data-index'))];
      });
      if (after.join() === before.join()) {
        close();
        return;
      }
      save.disabled = true;
      message.textContent = 'Guardando…';
      saveOrder(options.api, options.playlist.id, before, after).then(function () {
        close();
        options.onChanged();
      }).catch(function (error) {
        save.disabled = false;
        message.textContent = 'No se pudo guardar: ' + error.message;
      });
    });
    view.heading.appendChild(cancel);
    view.heading.appendChild(save);
    view.card.appendChild(message);
    view.card.appendChild(list);
  }

  function addSongs(options) {
    var view = panel('Añadir canciones');
    var input = node('input', 'tool-search');
    var message = node('p', 'tool-message', 'Busca y toca + para añadirla.');
    var list = node('div', 'tool-list');
    var adder = createAdder(options.api, options.playlist.id);
    var present = {};
    var timer = null;
    var sequence = 0;
    var count = 0;
    var added = recent[options.playlist.id] || (recent[options.playlist.id] = {});

    ids(options.tracks).forEach(function (id) { present[id] = true; });
    input.type = 'search';
    input.placeholder = 'Canción, artista o álbum';
    input.setAttribute('aria-label', 'Buscar canciones para añadir');
    input.setAttribute('autocorrect', 'off');
    message.setAttribute('role', 'status');

    function result(song) {
      var row = trackLine(song, options.setCover);
      function mark() {
        row.classList.add('is-added');
        tag(row, 'Añadida');
      }
      var add = button('tool-add', present[song.id] ? '✓' : '+', function () {
        present[song.id] = true;
        add.disabled = true;
        add.textContent = '…';
        row.classList.add('is-added');
        adder.add(song.id).then(function () {
          add.textContent = '✓';
          added[song.id] = true;
          mark();
          count += 1;
          message.textContent = (count === 1 ? '1 canción añadida' : count + ' canciones añadidas');
        }).catch(function (error) {
          delete present[song.id];
          row.classList.remove('is-added');
          add.disabled = false;
          add.textContent = '+';
          message.textContent = 'No se pudo añadir: ' + error.message;
        });
      });
      add.disabled = Boolean(present[song.id]);
      add.setAttribute('aria-label', (present[song.id] ? 'Ya está: ' : 'Añadir ') + (song.title || 'canción'));
      row.appendChild(add);
      if (added[song.id]) mark();
      else if (present[song.id]) tag(row, 'Ya está en la lista');
      list.appendChild(row);
    }

    function search() {
      var query = input.value.trim();
      var turn = ++sequence;
      if (!query) {
        list.textContent = '';
        message.textContent = 'Busca y toca + para añadirla.';
        return;
      }
      message.textContent = 'Buscando…';
      options.api.search(query).then(function (found) {
        if (turn !== sequence) return;
        list.textContent = '';
        found.song.forEach(result);
        message.textContent = found.song.length ? '' : 'No se encontraron canciones.';
      }).catch(function (error) {
        if (turn === sequence) message.textContent = 'No se pudo buscar: ' + error.message;
      });
    }

    input.addEventListener('input', function () {
      root.clearTimeout(timer);
      timer = root.setTimeout(search, 300);
    });
    input.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      root.clearTimeout(timer);
      input.blur();
      search();
    });

    view.heading.appendChild(button('tool-confirm', 'Hecho', function () {
      root.clearTimeout(timer);
      view.close();
      adder.finish().then(function (total) { if (total) options.onChanged(); });
    }));
    view.card.appendChild(input);
    view.card.appendChild(message);
    view.card.appendChild(list);
  }

  var api = { hold: hold, reorder: reorder, addSongs: addSongs, saveOrder: saveOrder, createAdder: createAdder };
  root.SonarisPlaylistTools = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
