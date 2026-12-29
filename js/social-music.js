// Panel musical de Social. La sesión y el reproductor pertenecen a la plataforma.
(function (root) {
  'use strict';
  var animals = ['explorador', 'noctambulo', 'albumero', 'bucle', 'fiel', 'estreno',
    'incansable', 'coleccionista', 'eclectico', 'equilibrio', 'superfan', 'madrugador', 'finde', 'nostalgico', 'estrenos'];
  var labels = { minutes: 'Minutos', artists: 'Artistas', songs: 'Canciones', albums: 'Álbumes', streak: 'Racha' };

  function node(parent, tag, value, style) {
    var el = document.createElement(tag);
    el.className = style || '';
    if (value) el.textContent = value;
    parent.appendChild(el);
    return el;
  }

  function mount(panel, env) {
    var api = env.api;
    var me = api.username.toLowerCase();
    var box = node(panel, 'section', '', 'music-social music-' + env.device);
    var hero = node(box, 'header', '', 'music-heading');
    var headline = node(hero, 'div');
    node(headline, 'small', 'SONARIS  /  SOCIAL');
    var heading = node(headline, 'h2', 'Inicio');
    var presence = node(hero, 'span');
    var nav = node(box, 'nav', '', 'music-nav');
    nav.setAttribute('aria-label', 'Secciones de Social');
    var hint = node(box, 'p', '', 'music-hint');
    var guide = {
      Amigos: 'Busca a alguien por su apodo o abre su perfil para comparar vuestros gustos.',
      Bandeja: 'Elige a un amigo para enviarle música. Puede escucharla cuando vuelva a entrar.',
      Blend: 'Una playlist que mezcla lo que escucháis tú y tus amigos. Se renueva cada lunes.',
      'Clasificación': 'Compara tus escuchas con las de tus amigos. Elige un periodo y qué quieres comparar.',
      'Mi perfil': 'Elige tus favoritos en Mis imprescindibles. Tus amigos verán el orden que guardes.'
    };
    var note = node(box, 'div', '', 'music-notice');
    note.setAttribute('role', 'status');
    var body = node(box, 'div', '', 'music-grid');
    var route = 0;
    var current = env.snapshot;
    var people = {};
    var blocks = [];
    var tab = '';
    var syncIdentity = null;
    var directoryFilter = '';
    var access = '';
    var tabButtons = {};
    var inbox;
    var liveKey = '';
    var lastHome = 0;
    var publicLists;
    var liveRows = [];
    function accessKey() {
      return JSON.stringify(current.users.map(function (u) {
        return [u.username, u.nickname, u.isFriend, u.incomingRequest, u.requested, u.declined];
      }));
    }

    function valid() { return env.valid() && document.body.contains(box); }
    function fail(error) {
      if (valid()) note.textContent = error.message || 'No se pudo completar la acción.';
    }
    function call(op, payload) {
      var data = payload || {};
      data.action = 'music';
      data.op = op;
      return SonarisListen.social(data);
    }
    function button(parent, title, action, primary) {
      var control = node(parent, 'button', title, primary ? 'music-main' : '');
      control.type = 'button';
      control.onclick = function () {
        if (control.disabled || !valid()) return;
        control.disabled = true;
        note.textContent = '';
        Promise.resolve().then(action).catch(fail).then(function () { control.disabled = false; });
      };
      return control;
    }
    function field(parent, label, value, max) {
      var input = node(parent, 'input');
      input.placeholder = label;
      input.setAttribute('aria-label', label);
      input.maxLength = max || 200;
      input.value = value || '';
      return input;
    }
    function card(title, color) {
      var el = node(body, 'article', '', 'music-card ' + (color || ''));
      if (title) node(el, 'h3', title);
      return el;
    }
    function avatar(parent, key, big) {
      var image = node(parent, 'img', '', big ? 'music-big' : '');
      image.alt = '';
      image.src = 'assets/wrapped-animals/' + (animals.indexOf(key) >= 0 ? key : animals[0]) + '.webp';
      return image;
    }
    function row(parent, title, sub, image) {
      var line = node(parent, 'div', '', 'music-row');
      if (image) avatar(line, image);
      var copy = node(line, 'div');
      node(copy, 'strong', title);
      if (sub) node(copy, 'small', sub);
      return line;
    }
    function go(name) {
      route++;
      tab = name;
      heading.textContent = name === 'Inicio' ? 'Tu círculo' : name === 'Blend' ? 'Mezclas con amigos' : name;
      hint.textContent = guide[name] || '';
      hint.hidden = !hint.textContent;
      panel.classList.remove('music-manage');
      syncIdentity = null;
      directoryFilter = '';
      box.setAttribute('data-view', name);
      body.textContent = '';
      if (name !== 'Inicio') liveRows = [];
      if (name !== 'Inicio' && document.body.contains(box) && box.getBoundingClientRect().top < 0) {
        box.scrollIntoView({ block: 'start' });
      }
      note.textContent = '';
      Object.keys(tabButtons).forEach(function (key) {
        tabButtons[key].setAttribute('aria-pressed', String(key === name));
      });

      return route;
    }
    function page(name, op, payload, draw) {
      var id = go(name);
      note.textContent = 'Cargando…';
      return call(op, payload).then(function (data) {
        if (id !== route || !valid()) return;
        note.textContent = '';
        draw(data);
      }).catch(function (error) {
        if (id !== route || !valid()) return;
        panel.classList.add('music-manage');
        fail(error);
      });
    }
    function user(n) { return people[n] || { nickname: n, name: n }; }
    function friends() { return current.users.filter(function (u) { return u.isFriend; }); }
    function ref(song) { return { id: String(song.id), title: song.title, kind: 'song' }; }
    function open(item) {
      if (item.kind === 'album') return env.album(item);
      if (item.kind === 'artist') return env.artist(item);
      if (item.kind === 'playlist') return env.playlist(item.id);
      return api.getSong(item.id).then(function (song) {
        if (!song) throw new Error('La canción ya no está disponible.');
        if (valid()) env.play([song]);
      });
    }
    function artwork(line, id) {
      if (!id || !env.cover) return;
      var image = node(line, 'img', '', 'music-art');
      line.insertBefore(image, line.firstChild);
      env.cover(image, id, 128);
    }
    function songRow(parent, item, sub) {
      var line = row(parent, item.title || 'Playlist pública', sub);
      if (item.kind === 'song') artwork(line, item.id);
      button(line, item.kind === 'song' ? '▶ Escuchar' : 'Abrir', function () { return open(item); });
      return line;
    }
    function send(name, item, message) {
      return call('send', { target: name, item: item, note: message }).then(function () {
        note.textContent = 'Enviado a ' + user(name).nickname;
      });
    }
    function compose(name, item) {
      go('Bandeja');
      hint.textContent = item ? 'Tu respuesta incluirá la recomendación original.' : 'Busca música o elige una playlist pública. Después podrás enviarla con una nota.';
      var editor = card('Enviar a ' + user(name).nickname, 'music-violet');
      button(editor, 'Volver a la bandeja', messages);
      var message = field(editor, 'Añade una nota (opcional)');
      var results = card('Elige música');
      function choose(value) {
        results.textContent = '';
        row(results, value.title || 'Playlist pública', '');
        button(results, 'Enviar', function () {
          return send(name, value, message.value).then(function () {
            results.textContent = 'Enviado a ' + user(name).nickname;
            message.value = '';
          });
        }, true);
      }
      if (item) return choose(item);
      var q = field(editor, 'Canción, álbum o artista');
      var find = button(editor, 'Buscar', function () {
        if (!q.value.trim()) return;
        return api.search(q.value.trim()).then(function (data) {
          results.textContent = '';
          ['song', 'album', 'artist'].forEach(function (kind, i) {
            (data[kind] || []).slice(0, 6).forEach(function (v) {
              var title = v.title || v.name;
              button(results, ['Canción', 'Álbum', 'Artista'][i] + ' · ' + title, function () {
                choose({ kind: kind, id: v.id, title: title });
              });
            });
          });
          if (!results.childNodes.length) results.textContent = 'Sin resultados';
        });
      });
      q.onkeydown = function (event) {
        if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); find.click(); }
      };
      button(editor, 'Mis playlists públicas', function () { return playlists(results, me, choose); });
    }
    function playlists(parent, name, choose) {
      var requestPage = route;
      return api.getPlaylists().then(function (all) {
        if (!valid() || requestPage !== route) return;
        var list = all.filter(function (p) {
          return p && p.id && p.public === true && typeof p.owner === 'string' &&
            p.owner.toLowerCase() === name && p.name && !SonarisKVSocial.isInternalPlaylist(p.name);
        });
        if (choose) {
          parent.textContent = '';
          if (!list.length) node(parent, 'small', 'No tienes playlists públicas para enviar.');
        } else {
          if (!list.length) return;
          var section = card('Playlists públicas', 'profile-playlists');
          parent = node(section, 'div', '', 'pick-grid');
        }
        list.forEach(function (p) {
          var control = button(parent, '', function () {
            if (choose) choose({ kind: 'playlist', id: p.id, title: p.name });
            else env.playlist(p.id);
          });
          control.className = choose ? 'pick-result' : 'pick-tile';
          portrait(control, { id: p.id, title: p.name, kind: 'playlist', cover: p.coverArt || '' }, choose ? 128 : 300);
          var copy = node(control, 'span');
          node(copy, 'strong', p.name);
          if (typeof p.songCount === 'number') {
            node(copy, 'small', p.songCount + (p.songCount === 1 ? ' canción' : ' canciones'));
          }
        });
      });
    }
    function messages() {
      return page('Bandeja', 'inbox', {}, function (data) {
        inbox.textContent = 'Bandeja';
        var to = card('Enviar música', 'music-violet');
        friends().forEach(function (u) {
          button(to, u.nickname, function () { compose(u.username.toLowerCase()); });
        });
        if (!friends().length) {
          node(to, 'p', 'Cuando alguien acepte tu solicitud, podrás enviarle música aquí.');
          button(to, 'Buscar amigos', discover, true);
        }
        var received = card('Recibido');
        if (!data.messages.length) node(received, 'p', 'Aquí aparecerán tus recomendaciones.');
        var catalog;
        data.messages.forEach(function (m) {
          var envelope = node(received, 'section', '', 'music-envelope');
          var name = user(m.sender).nickname;
          node(envelope, 'small', (m.seen ? '' : 'NUEVO · ') + name + ' · ' + new Date(m.created * 1000).toLocaleString());
          if (m.note) node(envelope, 'p', m.note);
          var item = m.item;
          if (item.kind === 'playlist') {
            var slot = node(envelope, 'div');
            if (!catalog) catalog = api.getPlaylists();
            catalog.then(function (list) {
              var found = list.filter(function (p) {
                return p.id === item.id && p.public === true && !SonarisKVSocial.isInternalPlaylist(p.name);
              })[0];
              if (found) songRow(slot, { title: found.name, id: item.id, kind: 'playlist' }, name);
              else node(slot, 'p', 'Playlist no disponible');
            }).catch(fail);
          } else songRow(envelope, item, '');
          if (item.kind === 'song') button(envelope, '♡ Guardar', function () { return save(item); });
          button(envelope, 'Responder', function () { compose(m.sender, item); });
        });
      });
    }
    function save(item) {
      return api.setStarred(item.id, true).then(function () {
        note.textContent = 'Añadida a favoritos';
      });
    }
    function live(u) {
      var n = u.username.toLowerCase();
      var s = u.listening;
      var el = card(u.nickname, 'music-violet');
      el.classList.add('music-playing');
      node(el, 'small', 'ESCUCHANDO AHORA');
      var line = row(el, s.title, s.artist);
      if (s.coverArt || s.id) {
        var image = node(line, 'img');
        image.alt = '';
        env.cover(image, s.coverArt || s.id, 240);
      }
      var bar = node(el, 'progress');
      bar.max = s.durationSeconds || 1;
      bar.value = s.positionSeconds;
      var stamp = Math.floor(s.positionSeconds / 60) + ':' + ('0' + Math.floor(s.positionSeconds % 60)).slice(-2);
      var clock = node(el, 'small', (s.playing ? 'Escuchando' : 'En pausa') + ' · ' + stamp);
      liveRows.push(function (next) {
        if (next.username !== u.username || !next.listening) return;
        s = next.listening;
        bar.value = s.positionSeconds;
        bar.max = s.durationSeconds || 1;
        clock.textContent = (s.playing ? 'Escuchando' : 'En pausa') + ' · ' +
          Math.floor(s.positionSeconds / 60) + ':' + ('0' + Math.floor(s.positionSeconds % 60)).slice(-2);
      });
      if (s.id) {
        button(el, '▶ Desde este segundo', function () {
          return api.getSong(s.id).then(function (song) {
            if (valid() && song) env.at(song, s.positionSeconds);
          });
        }, true);
        button(el, 'Desde el inicio', function () { return open(ref(s)); });
        button(el, '＋ Cola', function () {
          return api.getSong(s.id).then(function (song) { if (valid() && song) env.queue(song); });
        });
        button(el, '♡ Favoritos', function () { return save(s); });
        button(el, '♥ Reaccionar', function () { return send(n, ref(s), '♥ Me encanta'); });
      }
      node(el, 'small', '¿Queréis seguir escuchando juntos? Ritmo mantiene la música sincronizada.');
      button(el, 'Invitar a Ritmo', function () { return env.invite(u.username); });
    }
    function home() {
      return page('Inicio', 'home', {}, function (data) {
        people = Object.create(null);
        data.people.forEach(function (p) { people[p.name] = p; });
        blocks = data.blocks;
        inbox.textContent = 'Bandeja' + (data.unread ? ' · ' + data.unread : '');
        lastHome = Date.now();
        liveRows = [];
        var playing = friends().filter(function (u) { return u.listening; });
        var pending = current.users.filter(function (u) { return u.incomingRequest; });
        if (pending.length) {
          var invitation = card('Solicitudes de amistad', 'music-violet');
          node(invitation, 'p', pending.map(function (u) { return u.nickname; }).join(', ') +
            (pending.length === 1 ? ' quiere ser tu amigo.' : ' quieren ser tus amigos.'));
          button(invitation, 'Revisar solicitudes', discover, true);
        }
        if (!friends().length) {
          var start = card('Encuentra a tu gente', 'music-violet');
          node(start, 'p', 'Busca a alguien de tu servidor y envíale una solicitud. Cuando la acepte, podréis ver qué escucháis y recomendaros música.');
          button(start, 'Buscar amigos', discover, true);
          button(start, 'Personalizar mi perfil', function () { return profile(me); });
          return;
        }
        if (!playing.length) {
          var welcome = card('Escuchando ahora', 'music-violet');
          node(welcome, 'p', 'Cuando tus amigos escuchen música, aparecerán aquí.');
          button(welcome, 'Enviar una canción', messages, true);
          button(welcome, 'Ver mezclas', function () { return blends(); });
        }
        playing.forEach(live);
        var feed = card('Actividad de tus amigos');
        button(feed, 'Actualizar actividad', function () { publicLists = null; return home(); });
        if (!publicLists) publicLists = api.getPlaylists();
        publicLists.then(function (all) {
          if (!valid() || !body.contains(feed)) return;
          all.filter(function (p) {
            var owner = String(p.owner).toLowerCase();
            return p.public === true && owner !== me && people[owner] && !SonarisKVSocial.isInternalPlaylist(p.name);
          }).sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); })
            .slice(0, 5).forEach(function (p) {
              var owner = String(p.owner).toLowerCase();
              songRow(feed, { title: p.name, id: p.id, kind: 'playlist' }, user(owner).nickname + ' · Playlist pública');
            });
        }).catch(function () { publicLists = null; });
        data.people.forEach(function (person) {
          if (person.awards && person.awards.length) row(feed, person.nickname + ' · Insignias', person.awards.join(' · '), person.avatar || animals[0]);
        });
        if (!data.activity.length) node(feed, 'p', 'Todavía no hay escuchas recientes.');
        data.activity.forEach(function (s) {
          var line = row(feed, s.nickname + (s.discovery ? ' descubrió a ' + s.artist + ' · ' : ' · ') + s.title, s.artist + ' · ' + s.date.slice(0, 16) + ' UTC', s.avatar || animals[0]);
          artwork(line, s.id);
          button(line, '▶', function () { return open(ref(s)); }).setAttribute('aria-label', 'Escuchar ' + s.title);
          button(line, '♥', function () { return send(s.name, ref(s), '♥ Me encanta'); }).setAttribute('aria-label', 'Reaccionar a ' + s.title);
        });
      });
    }
    function edit(parent, data) {
      var chosen = data.avatar || animals[0];
      var banner = data.banner || 0;
      var pins = (data.pins || []).slice();
      var bio = field(parent, 'Tu biografía', data.bio);
      node(parent, 'h4', 'Avatar');
      animals.forEach(function (key) {
        var control = button(parent, '', function () {
          chosen = key;
          avatarPreview.src = 'assets/wrapped-animals/' + key + '.webp';
        });
        avatar(control, key);
        control.setAttribute('aria-label', key);
      });
      var avatarPreview = avatar(parent, chosen, true);
      node(parent, 'h4', 'Cabecera');
      ['Bosque', 'Violeta', 'Borgoña', 'Océano'].forEach(function (label, i) {
        button(parent, label, function () { banner = i; parent.className = 'music-card banner-' + i; });
      });
      node(parent, 'h4', 'Fijar hasta tres insignias');
      (data.badges || []).forEach(function (badge) {
        var pin = button(parent, badge, function () {
          if (pins.indexOf(badge) >= 0) pins.splice(pins.indexOf(badge), 1);
          else if (pins.length < 3) pins.push(badge);
          else throw new Error('Ya has fijado tres insignias.');
          pin.setAttribute('aria-pressed', String(pins.indexOf(badge) >= 0));
        });
        pin.setAttribute('aria-pressed', String(pins.indexOf(badge) >= 0));
      });
      var selected = data.song;
      var song = node(parent, 'p', selected ? selected.title : 'Sin canción destacada');
      button(parent, 'Destacar la que suena', function () {
        var track = SonarisKVPlayer.getCurrentTrack();
        if (!track) throw new Error('Primero reproduce una canción.');
        selected = ref(track);
        song.textContent = selected.title;
      });
      button(parent, 'Quitar canción', function () { selected = null; song.textContent = 'Sin canción destacada'; });
      button(parent, 'Guardar perfil', function () {
        return call('edit', { bio: bio.value, avatar: chosen, banner: banner, pins: pins, song: selected || null })
          .then(function () { return profile(me); });
      }, true);
    }
    var categories = {
      song: ['Canciones', 'una canción', 'Buscar canción o artista'],
      album: ['Álbumes', 'un álbum', 'Buscar álbum o artista'],
      artist: ['Artistas', 'un artista', 'Buscar artista']
    };
    // Las URL de imágenes son propias de la sesión. Listen solo recibe identificadores.
    var artistPhotos = Object.create(null);
    function portrait(parent, item, size) {
      var frame = node(parent, 'span', '', 'pick-image pick-' + item.kind);
      frame.setAttribute('aria-hidden', 'true');
      node(frame, 'span', item.title.slice(0, 1).toUpperCase());
      var img = node(frame, 'img');
      img.alt = '';
      var photo = item.kind === 'artist' ? artistPhotos[item.id] : '';
      env.cover(img, item.cover || item.id, size, photo || '', item.id);
      if (item.kind === 'artist' && !item.cover && !photo && size === 320 && api.getArtist) {
        api.getArtist(item.id).then(function (artist) {
          if (!artist || !valid() || !box.contains(img)) return;
          if (artist.artistImageUrl) artistPhotos[item.id] = artist.artistImageUrl;
          if (artist.artistImageUrl || artist.coverArt) {
            env.cover(img, artist.coverArt || item.id, size, artist.artistImageUrl, item.id);
          }
        }).catch(function () { /* Conserva la inicial si falta la foto. */ });
      }
      return frame;
    }
    function editPicks(kind, items) {
      var pageId = go('Mi perfil');
      var chosen = items.slice();
      var label = categories[kind];
      heading.textContent = 'Top 5 · ' + label[0];
      hint.textContent = 'Elige hasta cinco y ordénalos a tu gusto. Solo se publican al guardar.';
      var picked = card('Tu selección', 'pick-editor');
      var tools = node(picked, 'div', '', 'pick-tools');
      var tally = node(tools, 'strong');
      tally.setAttribute('aria-live', 'polite');
      var savePicks = button(tools, 'Guardar', function () {
        var next = chosen.slice();
        return call('picks', { kind: kind, items: next }).then(function () {
          if (valid() && route === pageId) return profile(me);
        });
      }, true);
      button(tools, 'Cancelar', function () { return profile(me); });
      var order = node(picked, 'div');
      var search = card('Añadir ' + label[1], 'pick-search');
      var query = field(search, label[2], '', 120);
      var find = button(search, 'Buscar', load);
      var feedback = node(search, 'small');
      feedback.setAttribute('role', 'status');
      var results = node(search, 'div');
      var matches = [];
      var timer, request = 0;
      function paintResults() {
        results.textContent = '';
        matches.forEach(function (item) {
          var present = chosen.some(function (v) { return v.id === item.id; });
          var line = button(results, '', function () {
            if (chosen.length >= 5 || chosen.some(function (v) { return v.id === item.id; })) return;
            chosen.push(item);
            render();
            query.focus({ preventScroll: true });
          });
          line.className = 'pick-result';
          portrait(line, item, 128);
          var copy = node(line, 'span');
          node(copy, 'strong', item.title);
          if (item.artist) node(copy, 'small', item.artist);
          node(line, 'span', present ? '✓ Añadido' : '+ Añadir');
          line.disabled = present || chosen.length >= 5;
        });
      }
      function render() {
        tally.textContent = chosen.length + ' de 5';
        savePicks.disabled = JSON.stringify(chosen) === JSON.stringify(items);
        order.textContent = '';
        if (!chosen.length) node(order, 'p', 'Busca ' + label[1] + ' para empezar.');
        if (chosen.length === 5) node(order, 'small', 'Para añadir otra elección, quita una primero.');
        chosen.forEach(function (item, index) {
          var line = row(order, (index + 1) + '. ' + item.title, item.artist);
          line.insertBefore(portrait(line, item, 128), line.firstChild);
          var actions = node(line, 'span', '', 'pick-actions');
          function move(delta, icon, title) {
            var control = button(actions, icon, function () {
              var target = index + delta;
              chosen.splice(index, 1);
              if (delta) chosen.splice(target, 0, item);
              render();
              var groups = order.querySelectorAll('.pick-actions');
              var group = groups[Math.min(target, groups.length - 1)];
              if (group) {
                var next = group.children[delta === -1 ? 0 : delta === 1 ? 1 : 2];
                (next.disabled ? group.children[delta === 1 ? 0 : 1] : next).focus();
              } else query.focus();
            });
            control.disabled = index + delta < 0 || index + delta >= chosen.length;
            control.title = title;
            control.setAttribute('aria-label', title + ' ' + item.title);
          }
          move(-1, '↑', 'Subir');
          move(1, '↓', 'Bajar');
          move(0, '×', 'Quitar');
        });
        paintResults();
      }
      function load() {
        clearTimeout(timer);
        var term = query.value.trim();
        var id = ++request;
        if (pageId !== route || !valid() || !term) return;
        feedback.textContent = 'Buscando…';
        return api.search(term).then(function (data) {
          if (request !== id || route !== pageId || !valid()) return;
          matches = (data[kind] || []).filter(function (v) { return v.id && (v.title || v.name); }).map(function (v) {
            if (kind === 'artist' && v.artistImageUrl) artistPhotos[v.id] = v.artistImageUrl;
            var cover = String(v.coverArt || v.albumId || '');
            return { kind: kind, id: String(v.id), title: v.title || v.name,
              artist: kind === 'artist' ? '' : v.artist || v.albumArtist || '',
              cover: /[?&#:/]/.test(cover) ? '' : cover };
          });
          feedback.textContent = matches.length ? '' : 'Sin resultados. Prueba con otro nombre.';
          paintResults();
        }).catch(function () {
          if (request === id && route === pageId) feedback.textContent = 'No se pudo buscar. Pulsa Buscar para reintentar.';
        });
      }
      query.oninput = function () {
        clearTimeout(timer);
        request++;
        matches = [];
        results.textContent = feedback.textContent = '';
        if (query.value.trim()) timer = setTimeout(load, env.device === 'tv' ? 500 : 300);
      };
      query.onkeydown = function (event) {
        if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); find.click(); }
      };
      render();
    }

    function showcase(data, own, name) {
      var picks = data.picks || {};
      var gallery = card('', 'pick-gallery');
      node(gallery, 'small', own ? 'ELEGIDO POR TI' : 'ELECCIÓN DE ' + name.toUpperCase(), 'pick-eyebrow');
      node(gallery, 'h3', own ? 'Mis imprescindibles' : 'Sus imprescindibles');
      if (own && !data.picks) {
        node(gallery, 'p', 'Actualiza Sonaris Listen para elegir tus favoritos.');
        return;
      }
      if (own) node(gallery, 'small', 'Tú eliges cada puesto. Tus escuchas no cambian estas listas.');
      var empty = true;
      Object.keys(categories).forEach(function (kind) {
        var items = picks[kind] || [];
        if (!own && !items.length) return;
        empty = false;
        var section = node(gallery, 'section', '', 'pick-section');
        var bar = node(section, 'div', '', 'pick-tools');
        node(bar, 'h4', 'Top 5 · ' + categories[kind][0]);
        if (own) {
          var choose = button(bar, items.length ? 'Editar' : 'Elegir', function () { editPicks(kind, items); });
          choose.setAttribute('aria-label', choose.textContent + ' ' + categories[kind][0].toLowerCase());
        }
        var grid = node(section, 'div', '', 'pick-grid picks-' + kind);
        items.forEach(function (item, i) {
          var tile = button(grid, '', function () { return open(item); });
          tile.className = 'pick-tile';
          tile.setAttribute('aria-label', (kind === 'song' ? 'Reproducir ' : 'Abrir ') + item.title + ', puesto ' + (i + 1));
          var frame = portrait(tile, item, 320);
          node(frame, 'b', String(i + 1));
          node(tile, 'strong', item.title);
          if (item.artist) node(tile, 'small', item.artist);
        });
        if (own && !items.length) {
          var add = button(grid, '＋  Añadir ' + categories[kind][1], function () { editPicks(kind, items); });
          add.className = 'pick-empty';
        }
      });
      if (empty) node(gallery, 'p', name + ' todavía no ha elegido sus favoritos.');
    }

    function profileControls(head, title) {
      var metrics = node(head, 'div', '', 'profile-links');
      var counters = ['Amigos', 'Recibidas', 'Enviadas'].map(function (label, i) {
        var link = button(metrics, '', function () {
          directory(i === 0, i === 1 ? 'incoming' : i === 2 ? 'sent' : '');
        });
        var value = node(link, 'strong');
        node(link, 'span', label);
        return function (count) {
          value.textContent = String(count);
          link.setAttribute('aria-label', (i ? 'Solicitudes ' + label.toLowerCase() : label) + ' · ' + count);
        };
      });
      syncIdentity = function () {
        title.textContent = current.profile.nickname;
        counters[0](friends().length);
        counters[1](current.users.filter(function (u) { return u.incomingRequest; }).length);
        counters[2](current.users.filter(function (u) { return u.requested; }).length);
      };
      syncIdentity();
      var change = button(head, 'Cambiar apodo', function () {
        change.hidden = true;
        var editor = node(head, 'form', '', 'profile-rename');
        var label = node(editor, 'label', 'Tu apodo en Sonaris');
        var input = field(label, 'Nuevo apodo', current.profile.nickname, 24);
        input.minLength = 2;
        input.required = true;
        node(editor, 'small', 'Elige un apodo único de 2 a 24 caracteres. Lo verán los usuarios de tu servidor.');
        var error = node(editor, 'p');
        error.setAttribute('role', 'alert');
        var save = node(editor, 'button', 'Guardar apodo', 'music-main');
        save.type = 'submit';
        function close() {
          editor.remove();
          change.hidden = false;
          change.focus();
        }
        var cancel = button(editor, 'Cancelar', close);
        editor.onkeydown = function (event) {
          if (event.key === 'Escape' && !save.disabled) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        };
        editor.onsubmit = function (event) {
          event.preventDefault();
          if (!valid() || save.disabled) return;
          var name = input.value.trim().replace(/\s+/g, ' ');
          if (name.length < 2) {
            error.textContent = 'Escribe al menos dos caracteres.';
            return;
          }
          if (name === current.profile.nickname) return close();
          save.disabled = cancel.disabled = input.disabled = true;
          error.textContent = '';
          env.friendship.updateNickname(name).then(function (snapshot) {
            if (!valid() || !box.contains(editor)) return;
            title.textContent = snapshot.profile.nickname;
            close();
            note.textContent = 'Apodo actualizado.';
          }).catch(function (reason) {
            save.disabled = cancel.disabled = input.disabled = false;
            error.textContent = reason.message || 'No se pudo guardar el apodo.';
            input.focus();
          });
        };
        input.focus();
        input.select();
      });
    }

    function profile(name, isPublic) {
      var own = name === me;
      return page(own ? 'Mi perfil' : 'Amigos', isPublic ? 'card' : 'profile', { target: name }, function (d) {
        var nickname = own ? current.profile.nickname : d.nickname || user(name).nickname;
        var head = card('', 'pick-hero banner-' + (d.banner || 0));
        if (!own) {
          hint.hidden = true;
          button(head, isPublic ? 'Volver a buscar amigos' : 'Volver a amigos', function () { directory(!isPublic); });
        }
        var identity = node(head, 'div', '', 'pick-identity');
        avatar(identity, d.avatar, true);
        var intro = node(identity, 'div');
        node(intro, 'small', own ? 'MI PERFIL' : 'PERFIL MUSICAL', 'pick-eyebrow');
        var displayName = node(intro, 'h3', nickname);
        if (d.bio) node(intro, 'p', d.bio);
        if (d.since) node(intro, 'small', 'En Sonaris desde ' + d.since);
        (d.pins || []).forEach(function (badge) {
          if ((d.badges || []).indexOf(badge) >= 0) node(intro, 'small', '★ ' + badge);
        });
        if (d.song) songRow(head, d.song, 'Canción destacada');
        if (own) {
          profileControls(head, displayName);
          button(head, 'Editar perfil', function () {
            go('Mi perfil');
            var form = card('Editar perfil', 'banner-' + (d.banner || 0));
            edit(form, d);
            button(form, 'Cancelar', function () { return profile(me); });
          }, true);
        } else {
          if (!isPublic) button(head, 'Enviar música', function () { compose(name); });
          if (!isPublic) confirmAction(head, 'Eliminar amistad', 'Dejaréis de ver vuestra actividad. Se eliminarán los mensajes entre ambos y dejaréis de compartir mezclas.', function () {
            return env.friendship.removeFriend(name);
          });
          confirmAction(head, 'Bloquear', 'Esta persona dejará de ver tu perfil. Se eliminarán vuestra amistad y los mensajes entre ambos.', function () {
            return call('block', { target: name }).then(env.refresh).then(home);
          });
        }
        if (!isPublic) showcase(d, own, nickname);
        if (d.match) {
          var m = d.match;
          var match = card('Compatibilidad musical', 'music-violet');
          node(match, 'h2', m.score === null ? 'Faltan escuchas' : m.score + ' %');
          if (m.score === null) node(match, 'p', 'Para calcular la compatibilidad, cada uno necesita escuchar al menos cinco canciones distintas en los últimos 90 días.');
          node(match, 'p', 'Últimos 90 días · ' + m.artists.length + ' artistas · ' + m.songs + ' canciones · ' + m.genres.length + ' géneros en común');
          node(match, 'p', m.artists.slice(0, 5).join(' · '));
          node(match, 'small', 'Blend crea una playlist semanal con canciones de los dos.');
          button(match, 'Crear Blend juntos', function () { return blends([name]); }, true);
        }
        if (d.badges) {
          var stats = card('Estadísticas de escucha');
          Object.keys(labels).forEach(function (key) { node(stats, 'small', labels[key] + ' · ' + d[key]); });
          if (d.animal) {
            avatar(stats, d.animal, true);
            node(stats, 'strong', 'Wrapped ' + d.year + ' · ' + d.animal);
          }
          var badges = card('Insignias');
          if (!d.badges.length) node(badges, 'p', 'Las insignias se consiguen escuchando música. Por ejemplo, al escuchar a 100 artistas distintos se desbloquea Explorador.');
          d.badges.forEach(function (badge) {
            row(badges, ((d.pins || []).indexOf(badge) >= 0 ? '★ ' : '') + badge, '',
              animals[['Explorador','Noctámbulo','Melómano','Imparable','Veterano','Espíritu musical','Coleccionista','Alma gemela'].indexOf(badge)]);
          });
        }
        playlists(null, name).catch(function (error) {
          if (body.contains(head)) fail(error);
        });
      });
    }
    function confirmAction(parent, label, explanation, accept) {
      var trigger = button(parent, label, function () {
        trigger.hidden = true;
        var prompt = node(parent, 'div', '', 'music-envelope');
        parent.insertBefore(prompt, trigger.nextSibling);
        node(prompt, 'p', explanation);
        var cancel = button(prompt, 'Cancelar', function () {
          prompt.remove();
          trigger.hidden = false;
          trigger.focus();
        });
        button(prompt, label, accept, true);
        cancel.focus();
      });
    }
    function directory(known, filter) {
      go('Amigos');
      directoryFilter = filter || '';
      if (!known) {
        heading.textContent = 'Buscar amigos';
        hint.textContent = 'Solo aparecen perfiles de tu servidor. Al aceptar una solicitud, ambos compartís actividad, estadísticas y vuestras selecciones del perfil.';
      }
      if (filter) {
        heading.textContent = filter === 'incoming' ? 'Solicitudes recibidas' : 'Solicitudes enviadas';
        hint.textContent = filter === 'incoming' ? 'Decide a quién añadir a tus amigos.' : 'Aquí puedes consultar o cancelar tus solicitudes.';
      }
      var list = card(filter ? '' : known ? 'Mis amigos' : 'Descubrir personas');
      if (filter) button(list, 'Volver a mi perfil', function () { return profile(me); });
      if (known) button(list, 'Buscar amigos y solicitudes', discover, true);
      else button(list, 'Volver a mis amigos', function () { directory(true); });
      var search = field(list, 'Buscar por apodo', '', 24);
      var entries = [];
      var empty = node(list, 'small', 'Sin resultados');
      search.oninput = function () {
        var count = 0;
        entries.forEach(function (entry) {
          entry.line.hidden = entry.nick.indexOf(search.value.trim().toLowerCase()) === -1;
          if (!entry.line.hidden) count++;
        });
        empty.hidden = count > 0;
        empty.textContent = search.value.trim() ? 'Nadie coincide con ese apodo.' :
          filter ? 'No hay solicitudes en esta lista.' : known ? 'Aún no tienes amigos. Pulsa «Buscar amigos y solicitudes» para empezar.' : 'No hay más perfiles disponibles en tu servidor.';
      };
      current.users.slice().sort(function (a, b) {
        return Number(!!b.incomingRequest) - Number(!!a.incomingRequest) || Number(!!b.online) - Number(!!a.online) || a.nickname.localeCompare(b.nickname);
      }).forEach(function (u) {
        var n = u.username.toLowerCase();
        if ((filter === 'incoming' && !u.incomingRequest) || (filter === 'sent' && !u.requested)) return;
        if (u.isFriend !== known || blocks.indexOf(n) >= 0) return;
        var line = row(list, u.nickname, known ? (u.online ? 'En línea' : 'Sin conexión') : '', user(n).avatar || animals[0]);
        entries.push({ nick: u.nickname.toLowerCase(), line: line });
        if (known) button(line, 'Enviar música', function () { compose(n); });
        else if (u.incomingRequest) {
          node(line, 'small', 'Solicitud recibida');
          button(line, 'Aceptar', function () {
            return env.friendship.acceptRequest(u.username).then(function () {
              if (!valid() || tab !== 'Amigos' || !friends().some(function (friend) { return friend.username === u.username; })) return;
              directory(true);
              note.textContent = 'Tú y ' + u.nickname + ' ya sois amigos. Ya podéis enviaros música.';
            });
          }, true);
          button(line, 'Rechazar', function () { return env.friendship.rejectRequest(u.username); });
        } else if (u.requested) {
          node(line, 'small', u.declined ? 'Solicitud rechazada' : 'Solicitud enviada');
          button(line, u.declined ? 'Quitar aviso' : 'Cancelar solicitud', function () { return env.friendship.cancelRequest(u.username); });
        } else {
          button(line, 'Añadir amigo', function () { return env.friendship.requestFriend(u.username); }, true);
        }
        button(line, 'Ver perfil', function () { return profile(n, !known); });
      });
      search.oninput();
      if (!known && !filter) blocks.forEach(function (n) {
        button(list, 'Desbloquear ' + n, function () { return call('unblock', { target: n }).then(env.refresh).then(home); });
      });
    }
    function discover() { directory(false); }
    function charts(period, key) {
      return page('Clasificación', 'charts', { period: period }, function (data) {
        var filters = card('Clasificación', 'music-violet');
        ['Semana', 'Mes', 'Año'].forEach(function (v, i) {
          var value = ['this_week', 'this_month', 'this_year'][i];
          button(filters, v, function () { return charts(value, key); }, period === value);
        });
        node(filters, 'h4', 'Comparar por');
        Object.keys(labels).forEach(function (k) {
          button(filters, labels[k], function () { return charts(period, k); }, k === key);
        });
        var list = card(labels[key]);
        data.people.sort(function (a, b) { return (b[key] || 0) - (a[key] || 0) || a.name.localeCompare(b.name); })
          .forEach(function (p, i) {
            var line = row(list, (i + 1) + ' · ' + p.nickname, '', p.avatar || animals[0]);
            var value = p[key];
            var amount = key === 'minutes' && value >= 60 ?
              Math.floor(value / 60) + ' h ' + value % 60 + ' min' : String(value);
            node(line, 'strong', value === undefined ? '—' : amount);
            var meter = node(list, 'progress');
            meter.setAttribute('aria-label', p.nickname + ' · ' + labels[key]);
            meter.max = data.people[0][key] || 1;
            meter.value = value || 0;
          });
      });
    }
    function credits(song) { return song.sources || [song.source]; }
    function blends(members, leave, refresh) {
      return page('Blend', refresh ? 'refresh' : leave ? 'leave' : members ? 'mix' : 'mixes', { members: members, id: refresh || leave }, function (data) {
        var picker = card('¿Con quién quieres mezclar tu música?', 'music-violet');
        if (!friends().length) {
          node(picker, 'p', 'Para crear tu primera mezcla necesitas al menos un amigo.');
          button(picker, 'Buscar amigos', discover, true);
          return;
        }
        var chosen = [];
        var count = node(picker, 'small', '0 de 5 seleccionados');
        node(picker, 'p', 'Elige de uno a cinco amigos. Si eliges a varios, también tienen que ser amigos entre ellos. Usamos las escuchas de los últimos 90 días.');
        friends().forEach(function (u) {
          var name = u.username.toLowerCase();
          var control = button(picker, u.nickname, function () {
            if (chosen.indexOf(name) >= 0) chosen.splice(chosen.indexOf(name), 1);
            else if (chosen.length < 5) chosen.push(name);
            else throw new Error('Puedes elegir un máximo de cinco amigos.');
            create.disabled = !chosen.length;
            count.textContent = chosen.length + ' de 5 seleccionados';
            control.textContent = (chosen.indexOf(name) >= 0 ? '✓ ' : '') + u.nickname;
            control.setAttribute('aria-pressed', String(chosen.indexOf(name) >= 0));
          });
        });
        var create = button(picker, 'Crear mezcla', function () {
          if (!chosen.length) throw new Error('Elige al menos un amigo.');
          return blends(chosen);
        }, true);
        create.disabled = true;
        if (refresh) note.textContent = 'Mezcla actualizada con las últimas escuchas.';
        data.mixes.forEach(function (mix) {
          var list = card(mix.members.map(function (n) { return user(n).nickname; }).join(' × '), 'banner-2');
          var summary = node(list, 'div', '', 'music-contributions');
          mix.members.forEach(function (n) {
            var total = mix.tracks.filter(function (song) { return credits(song).indexOf(n) >= 0; }).length;
            var detail = total + (total === 1 ? ' canción' : ' canciones');
            if (!total) detail = (mix.unlinked || []).indexOf(n) >= 0 ?
              'Pendiente de vincular con Listen' : 'Sin canciones en el periodo';
            row(summary, user(n).nickname, detail, user(n).avatar || animals[0]);
          });
          var shared = mix.tracks.filter(function (song) { return credits(song).length > 1; }).length;
          if (shared) node(list, 'small', shared + ' en común · Las compartidas cuentan para cada participante y suenan una sola vez.');
          if (mix.unlinked) button(list, 'Actualizar mezcla', function () { return blends(null, null, mix.id); });
          node(list, 'p', 'Semana del ' + mix.week + ' · ' + mix.tracks.length + ' canciones');
          if (mix.tracks.length) button(list, 'Historia semanal', function () {
            go('Blend');
            var story = card('Vuestra semana · ' + mix.week, 'music-violet');
            node(story, 'h2', mix.tracks.length + ' canciones');
            mix.members.forEach(function (n) {
              var tracks = mix.tracks.filter(function (s) { return credits(s).indexOf(n) >= 0; });
              row(story, user(n).nickname + ' · ' + tracks.length, tracks.length ? tracks[0].title + ' · ' + tracks[0].artist : 'Sin escuchas', user(n).avatar || animals[0]);
            });
            button(story, 'Ver mezcla', function () { return blends(); });
          });
          if (mix.tracks.length) button(list, '▶ Escuchar mezcla', function () {
            var songs = [];
            var offset = 0;
            function batch() {
              if (!valid()) return;
              var group = mix.tracks.slice(offset, offset + 5);
              if (!group.length) {
                if (!songs.length) throw new Error('No quedan canciones disponibles.');
                return env.play(songs);
              }
              offset += group.length;
              return Promise.all(group.map(function (s) { return api.getSong(s.id); })).then(function (rows) {
                songs = songs.concat(rows.filter(Boolean));
                return batch();
              });
            }
            return batch();
          }, true);
          confirmAction(list, 'Salir de la mezcla', mix.members.length === 2 ?
            'Si sales, esta mezcla desaparecerá para los dos.' : 'Los demás seguirán compartiendo la mezcla sin tus canciones.', function () {
            return blends(null, mix.id);
          });
          mix.tracks.forEach(function (s) {
            var line = row(list, s.title, s.artist);
            artwork(line, s.id);
            node(line.querySelector('div'), 'small', credits(s).map(function (n) {
              return user(n).nickname;
            }).join(' + '), 'music-credit');
            button(line, '▶', function () { return open(ref(s)); }).setAttribute('aria-label', 'Escuchar ' + s.title);
          });
        });
      });
    }

    var requestPoll = 0;
    function requestBadge(data) {
      tabButtons.Peticiones.textContent = 'Peticiones' + (data.pending ? ' · ' + data.pending : '') +
        (data.unread ? ' · ' + data.unread + ' novedades' : '');
    }
    function requests(manage, filter, message) {
      return page('Peticiones', 'requests', {}, function (data) {
        requestBadge(data);
        var menu = card('Sonaris Request');
        var currentPage = route;
        if (message) note.textContent = message;
        manage = manage && data.admin;
        function reload() { return requests(manage, filter); }
        function change(payload, success) {
          return call('requests', payload).then(function () {
            if (valid() && route === currentPage) return requests(manage, filter, success);
          });
        }
        button(menu, 'Actualizar', reload);
        if (data.admin) button(menu, manage ? 'Mis peticiones' : 'Administrar peticiones · ' + data.pending,
          function () { return requests(!manage); }, true);
        var states = { pending: 'Pendiente', working: 'En proceso', available: 'Disponible', rejected: 'Rechazada' };
        function input(parent, label, max) {
          var wrap = node(parent, 'label', label);
          return field(wrap, label, '', max);
        }
        if (!manage) {
          node(menu, 'p', '¿Echas de menos una canción? Pídesela a los administradores.');
          var title = input(menu, 'Nombre de la canción *');
          var artist = input(menu, 'Artista o artistas *');
          var url = input(menu, 'Enlace de YouTube Music (opcional)', 2048);
          var found = node(menu, 'div');
          function send() {
            if (!title.value.trim() || !artist.value.trim()) throw new Error('Escribe la canción y sus artistas.');
            return change({ operation: 'submit', title: title.value.trim(), artist: artist.value.trim(),
              url: url.value.trim() }, 'Petición enviada a los administradores.');
          }
          title.oninput = artist.oninput = function () { found.textContent = ''; };
          button(menu, 'Enviar petición', function () {
            var name = title.value.trim();
            var by = artist.value.trim();
            if (!name || !by) return send();
            found.textContent = '';
            return api.search(name).then(function (result) {
              if (!valid() || currentPage !== route || name !== title.value.trim() || by !== artist.value.trim()) return;
              var match = (result.song || []).find(function (song) {
                return song.id && String(song.title).toLowerCase() === name.toLowerCase() &&
                  String(song.artist).toLowerCase() === by.toLowerCase();
              });
              if (!match) return send();
              node(found, 'p', 'Esta canción ya está en la biblioteca.');
              button(found, 'Escuchar ahora', function () { return open(ref(match)); });
              button(found, 'Solicitar otra versión', send);
            }, function () {
              node(found, 'p', 'No se pudo consultar la biblioteca.');
              button(found, 'Enviar igualmente', send);
            });
          }, true);
        } else {
          node(menu, 'h4', 'Filtrar por estado');
          Object.keys(states).concat(['']).forEach(function (key) {
            button(menu, states[key] || 'Todas', function () { return requests(true, key); }, (filter || '') === key);
          });
        }
        var history = card(manage ? 'Peticiones del servidor' : 'Mis peticiones');
        var rows = data.items.filter(function (r) { return manage ? !filter || filter === r.status : r.mine; });
        if (!rows.length) node(history, 'p', 'No hay peticiones que mostrar.');
        rows.forEach(function (r) {
          var item = node(history, 'section', '', 'request-entry');
          node(item, 'strong', r.title + ' · ' + r.artist);
          node(item, 'small', (r.unread ? 'Nuevo · ' : '') + states[r.status] + ' · ' +
            new Date(r.created * 1000).toLocaleDateString('es-ES'));
          if (r.handler) node(item, 'small', 'Gestionada por ' + r.handler);
          if (r.reason) node(item, 'p', r.reason);
          function updateStatus(status, song, reason) {
            return change({ operation: status, id: r.id, revision: r.revision, song: song, reason: reason },
              status === 'cancel' ? 'Petición cancelada.' : 'Estado actualizado.');
          }
          if (r.song) button(item, 'Escuchar ahora', function () { return open({ id: r.song }); });
          if (!manage) {
            if (r.status === 'pending') button(item, 'Cancelar petición', function () { return updateStatus('cancel'); });
            return;
          }
          node(item, 'p', r.members.length + (r.members.length === 1 ? ' solicitud · ' : ' solicitudes · ') + r.members.join(', '));
          if (r.url && /^https:\/\/music\.youtube\.com\//i.test(r.url)) {
            var external = node(item, 'a', 'Abrir YouTube Music');
            external.href = r.url;
            external.rel = 'noopener noreferrer';
            external.target = '_blank';

            var link = input(item, 'YouTube Music', 2048);
            link.value = r.url;
            link.readOnly = true;
            link.onclick = function () { link.select(); };
          }
          if (r.status === 'pending') button(item, 'En proceso', function () { return updateStatus('working'); });
          if (r.status !== 'pending' && r.status !== 'working') return;
          var query = input(item, 'Buscar en la biblioteca');
          query.value = r.title;
          var matches = node(item, 'div');
          button(item, 'Vincular canción', function () {
            matches.textContent = '';
            return api.search(query.value.trim()).then(function (result) {
              var songs = (result.song || []).slice(0, 10);
              if (!songs.length) node(matches, 'small', 'Sin resultados. Prueba otro nombre.');
              songs.forEach(function (s) {
                button(matches, 'Marcar disponible · ' + s.title + ' · ' + s.artist + ' · ' + (s.album || ''),
                  function () { return updateStatus('available', String(s.id)); });
              });
            });
          }, true);
          var reason = input(item, 'Motivo del rechazo (opcional)', 300);
          button(item, 'Rechazar', function () { return updateStatus('rejected', '', reason.value); });
        });
      });
    }

    var tabs = {
      Inicio: home, Amigos: function () { directory(true); }, Bandeja: messages,
      Blend: function () { return blends(); },
      Peticiones: function () { return requests(false); },
      'Clasificación': function () { return charts('this_week', 'minutes'); },
      'Mi perfil': function () { return profile(me); }
    };
    Object.keys(tabs).forEach(function (name) { tabButtons[name] = button(nav, name, tabs[name]); });
    tabButtons.Blend.textContent = 'Mezclas';
    inbox = tabButtons.Bandeja;
    function update(snapshot, parent) {
      current = snapshot;
      presence.textContent = friends().filter(function (u) { return u.online; }).length +
        ' en línea · ' + friends().length + (friends().length === 1 ? ' amigo' : ' amigos');
      parent.insertBefore(box, parent.firstChild);
      panel = parent;
      panel.classList.add('music-ready');

      if (Date.now() - requestPoll > 60000 && tab !== 'Peticiones') {
        requestPoll = Date.now();
        call('requests', { operation: 'summary' }).then(function (data) {
          if (valid() && tab !== 'Peticiones') requestBadge(data);
        }).catch(function () { /* Listen anterior: las demás secciones siguen disponibles. */ });
      }
      var pending = current.users.filter(function (u) { return u.incomingRequest; }).length;
      tabButtons.Amigos.textContent = 'Amigos' + (pending ? ' · ' + pending : '');
      if (syncIdentity) syncIdentity();
      var signature = accessKey();
      if (tab === 'Mi perfil' || tab === 'Peticiones') access = signature;
      if (tab === 'Inicio') snapshot.users.forEach(function (u) {
        liveRows.forEach(function (updateRow) { updateRow(u); });
      });
      var nextLive = JSON.stringify(friends().map(function (u) { return u.listening && u.listening.id; }));
      var changed = liveKey !== nextLive;
      liveKey = nextLive;
      if (access !== signature && tab === 'Amigos') {
        access = signature;
        directory(!directoryFilter && heading.textContent !== 'Buscar amigos', directoryFilter);
        return;
      }
      if (access !== signature || (tab === 'Inicio' && changed) || (tab === 'Inicio' && Date.now() - lastHome > 60000 && !box.contains(document.activeElement))) {
        access = signature;
        home();
      }
    }
    update(current, panel);
    return { update: update, box: box, api: api };
  }
  root.SonarisMusicSocial = { mount: mount };
})(window);
