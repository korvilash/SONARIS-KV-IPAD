(function (root) {
  'use strict';

  // Sin distinguir mayúsculas ni tildes.
  function fold(text) {
    var value = String(text || '').toLowerCase();
    return value.normalize ? value.normalize('NFD').replace(/[̀-ͯ]/g, '') : value;
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function create(options) {
    var items = options.items;
    var selected = 'all';
    var query = '';
    var current = null;

    // Aplica pestaña y búsqueda, y recalcula los contadores.
    function refresh() {
      if (!current) return;
      var needle = fold(query).trim();
      var matches = 0;
      current.sections.forEach(function (entry) {
        var visible = 0;
        var total = 0;
        Array.prototype.forEach.call(entry.list.children, function (child) {
          if (child === entry.empty) return;
          total += 1;
          var show = !needle || fold(child.textContent).indexOf(needle) !== -1;
          child.hidden = !show;
          if (show) visible += 1;
        });
        entry.count.textContent = String(total);
        entry.empty.hidden = total > 0;
        var chosen = selected === 'all' || selected === entry.key;
        // Al buscar se ocultan los apartados sin coincidencias.
        entry.element.hidden = !chosen || (Boolean(needle) && !visible);
        if (chosen) matches += visible;
      });
      current.noResults.hidden = !needle || matches > 0;
      current.chips.forEach(function (chip) {
        var active = chip.key === selected;
        chip.element.setAttribute('aria-pressed', String(active));
        chip.element.className = 'lists-chip' + (active ? ' is-active' : '');
      });
    }

    // sections: { key, label, title, listClass, emptyText, fill(list) }
    function render(sections) {
      var toolbar = node('div', 'lists-toolbar');
      var chipBar = node('div', 'lists-chips');
      var search = node('input', 'lists-filter');
      search.type = 'search';
      search.placeholder = 'Filtrar en tus listas';
      search.setAttribute('aria-label', 'Filtrar en tus listas');
      search.value = query;
      search.addEventListener('input', function () {
        query = search.value;
        refresh();
      });

      current = { sections: [], chips: [], noResults: node('p', 'lists-no-results', 'Nada coincide con la búsqueda.') };

      function addChip(key, label, count) {
        var chip = node('button', 'lists-chip', label);
        chip.type = 'button';
        if (count) chip.appendChild(count);
        chip.addEventListener('click', function () {
          selected = key;
          refresh();
        });
        chipBar.appendChild(chip);
        current.chips.push({ key: key, element: chip });
      }

      toolbar.appendChild(chipBar);
      toolbar.appendChild(search);
      items.appendChild(toolbar);
      addChip('all', 'Todo');

      sections.forEach(function (section) {
        var element = node('section', 'lists-subsection lists-' + section.key);
        element.id = 'lists-' + section.key + '-subsection';
        element.appendChild(node('h2', 'lists-subsection-title', section.title));
        var list = node('div', section.listClass);
        element.appendChild(list);
        section.fill(list);
        var empty = node('p', 'home-empty lists-empty', section.emptyText);
        element.appendChild(empty);
        items.appendChild(element);
        var count = node('span', 'lists-chip-count');
        addChip(section.key, section.label, count);
        current.sections.push({ key: section.key, element: element, list: list, empty: empty, count: count });
      });

      items.appendChild(current.noResults);
      refresh();
    }

    return {
      render: render,
      refresh: refresh,
      // Otra cuenta no debe heredar la búsqueda anterior.
      reset: function () {
        selected = 'all';
        query = '';
        current = null;
      }
    };
  }

  function duration(seconds) {
    var minutes = Math.max(0, Math.floor(Number(seconds) / 60) || 0);
    if (!minutes && seconds > 0) return 'Menos de 1 min';
    if (minutes < 60) return minutes + ' min';
    var hours = Math.floor(minutes / 60);
    return hours + (hours === 1 ? ' hora' : ' horas') + (minutes % 60 ? ' y ' + minutes % 60 + ' min' : '');
  }

  // La API Subsonic entrega las carátulas. Para cambiarlas Navidrome usa su API web.
  function uploadCover(client, playlist, file, password) {
    if (!playlist.owner || playlist.owner.toLowerCase() !== client.username.toLowerCase() || !playlist.id) {
      return Promise.reject(new Error('Solo el propietario puede cambiar la portada.'));
    }
    if (new URL(client.serverUrl).protocol !== 'https:') {
      return Promise.reject(new Error('Conecta a Navidrome por HTTPS para cambiar la portada.'));
    }
    if (!file || file.size > 20 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      return Promise.reject(new Error('Elige una imagen JPG, PNG o WebP de hasta 20 MB.'));
    }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 30000);
    function post(path, headers, body) {
      return client.fetch(client.serverUrl + path, {
        method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: headers, body: body
      }).then(function (response) {
        if (response.status === 403) throw new Error('Navidrome no permite subir portadas con esta cuenta.');
        if (response.status === 401) throw new Error('Navidrome no ha autorizado el cambio de portada.');
        if (response.status === 413) throw new Error('La portada supera el tamaño permitido por el servidor.');
        if (!response.ok) throw new Error('Comprueba que Navidrome admita subir portadas (HTTP ' + response.status + ').');
        return response;
      }, function () { throw new Error('No se pudo conectar con Navidrome para subir la portada. Comprueba la red y los permisos de acceso.'); });
    }
    if (!client.password && !password) {
      clearTimeout(timer);
      return Promise.reject(new Error('Introduce tu contraseña de Navidrome para subir la portada.'));
    }
    return post('/auth/login', { 'Content-Type': 'application/json' },
      JSON.stringify({ username: client.username, password: client.password || password }))
      .then(function (response) { return response.json(); })
      .then(function (session) {
        if (!session.token) throw new Error('No se pudo iniciar la sesión de Navidrome.');
        var form = new FormData();
        form.append('image', file, 'portada.' + file.type.split('/')[1]);
        return post('/api/playlist/' + encodeURIComponent(playlist.id) + '/image',
          { 'X-ND-Authorization': 'Bearer ' + session.token }, form);
      }).then(function (response) {
        return response.json().then(function (result) {
          if (result.status !== 'ok') throw new Error('Navidrome no ha confirmado el cambio de portada.');
          if (playlist.coverArt && client.coverUrl) client.coverUrl(playlist.coverArt, 300, true);
        });
      }).then(function () { clearTimeout(timer); }, function (error) { clearTimeout(timer); throw error; });
  }

  function prepareCover(file) {
    if (!file || file.size > 20 * 1024 * 1024 || !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type)) {
      return Promise.reject(new Error('Elige una foto de hasta 20 MB en un formato compatible.'));
    }
    return new Promise(function (resolve, reject) {
      var image = new Image();
      var url = URL.createObjectURL(file);
      function fail() { reject(new Error('No se pudo leer la imagen. Prueba con otra foto.')); }
      image.onerror = function () { URL.revokeObjectURL(url); fail(); };
      image.onload = function () {
        URL.revokeObjectURL(url);
        try {
          var canvas = document.createElement('canvas');
          var edge = Math.min(image.naturalWidth, image.naturalHeight);
          canvas.width = canvas.height = Math.min(1200, edge);
          var ctx = canvas.getContext('2d');
          ctx.drawImage(image, (image.naturalWidth - edge) / 2, (image.naturalHeight - edge) / 2,
            edge, edge, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(function (blob) { if (blob) resolve(blob); else fail(); }, 'image/jpeg', 0.9);
        } catch (error) { fail(); }
      };
      image.src = url;
    });
  }

  root.SonarisPlaylistsView = { create: create, fold: fold, duration: duration, prepareCover: prepareCover, uploadCover: uploadCover };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisPlaylistsView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
