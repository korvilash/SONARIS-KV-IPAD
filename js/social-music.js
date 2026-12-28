// Panel musical de Social. La sesión y el reproductor pertenecen a la plataforma.
(function (root) {
  'use strict';
  var animals = ['explorador', 'noctambulo', 'albumero', 'bucle', 'fiel', 'estreno',
    'incansable', 'coleccionista', 'eclectico', 'equilibrio'];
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
    var nav = node(box, 'div', '', 'music-nav');
    var note = node(box, 'div', '', 'music-notice');
    note.setAttribute('role', 'status');
    var body = node(box, 'div', '', 'music-grid');
    var route = 0;
    var current = env.snapshot;
    var people = {};
    var blocks = [];
    var tab = '';
    var access = '';
    var tabButtons = {};
    var inbox;
    var synced = false;
    var liveKey = '';
    var lastHome = 0;
    var publicLists;
    var liveRows = [];
    function accessKey() {
      return JSON.stringify(current.users.map(function (u) {
        return [u.username, u.nickname, u.isFriend, u.incomingRequest];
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
      body.textContent = '';
      if (name !== 'Inicio') liveRows = [];
      note.textContent = '';
      Object.keys(tabButtons).forEach(function (key) {
        tabButtons[key].setAttribute('aria-pressed', String(key === name));
      });
      panel.classList.toggle('music-manage', name === 'Amigos' || name === 'Descubrir');
      panel.classList.toggle('music-own', name === 'Mi perfil');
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
        panel.classList.add('music-manage', 'music-own');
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
    function songRow(parent, item, sub) {
      var line = row(parent, item.title || 'Playlist pública', sub);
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
      var editor = card('Enviar a ' + user(name).nickname, 'music-violet');
      var message = field(editor, 'Escribe una nota');
      var results = card('Elige música');
      function choose(value) {
        results.textContent = '';
        row(results, value.title || 'Playlist pública', '');
        button(results, 'Enviar', function () {
          return send(name, value, message.value).then(function () { results.textContent = 'Mensaje enviado'; });
        }, true);
      }
      if (item) return choose(item);
      var q = field(editor, 'Canción, álbum o artista');
      button(editor, 'Buscar', function () {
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
      button(editor, 'Mis playlists públicas', function () { return playlists(results, me, choose); });
    }
    function playlists(parent, name, choose) {
      return api.getPlaylists().then(function (all) {
        var list = all.filter(function (p) {
          return p.public === true && String(p.owner).toLowerCase() === name &&
            !SonarisKVSocial.isInternalPlaylist(p.name);
        });
        if (choose) parent.textContent = '';
        if (!list.length) node(parent, 'small', 'Sin playlists públicas');
        list.forEach(function (p) {
          button(parent, p.name, function () {
            if (choose) choose({ kind: 'playlist', id: p.id, title: p.name });
            else env.playlist(p.id);
          });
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
        if (!friends().length) node(to, 'p', 'Añade amigos para enviar recomendaciones.');
        var received = card('Recibido');
        if (!data.messages.length) node(received, 'p', 'Aquí aparecerán tus recomendaciones.');
        data.messages.forEach(function (m) {
          var name = user(m.sender).nickname;
          node(received, 'small', (m.seen ? '' : 'NUEVO · ') + name + ' · ' + new Date(m.created * 1000).toLocaleString());
          if (m.note) node(received, 'p', m.note);
          var item = m.item;
          if (item.kind === 'playlist') {
            api.getPlaylists().then(function (list) {
              var found = list.filter(function (p) {
                return p.id === item.id && p.public === true && !SonarisKVSocial.isInternalPlaylist(p.name);
              })[0];
              if (found) songRow(received, { title: found.name, id: item.id, kind: 'playlist' }, name);
              else node(received, 'p', 'Playlist no disponible');
            }).catch(fail);
          } else songRow(received, item, '');
          if (item.kind === 'song') button(received, '♡ Guardar', function () { return save(item); });
          button(received, 'Responder', function () { compose(m.sender, item); });
        });
      });
    }
    function save(item) {
      return api.setStarred(item.id, true).then(function () {
        note.textContent = 'Añadida a favoritos';
        return syncFavorites();
      });
    }
    function syncFavorites() {
      return api.getStarred().then(function (data) {
        if (valid()) return call('favorites', { songs: data.song.slice(0, 30).map(ref) });
      });
    }
    function live(u) {
      var n = u.username.toLowerCase();
      var s = u.listening;
      var el = card(u.nickname, 'music-violet');
      var line = row(el, s.title, s.artist);
      if (s.coverArt) {
        var image = node(line, 'img');
        image.alt = '';
        env.cover(image, s.coverArt, 160);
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
      button(el, 'Invitar a Ritmo', function () { return env.invite(u.username); });
    }
    function home() {
      return page('Inicio', 'home', {}, function (data) {
        people = Object.create(null);
        data.people.forEach(function (p) { people[p.name] = p; });
        blocks = data.blocks;
        inbox.textContent = 'Bandeja' + (data.unread ? ' · ' + data.unread : '');
        if (!synced) { synced = true; syncFavorites().catch(function () { synced = false; }); }
        lastHome = Date.now();
        liveRows = [];
        var playing = friends().filter(function (u) { return u.listening; });
        if (!playing.length) {
          var welcome = card('Escuchando ahora', 'music-violet');
          node(welcome, 'p', 'Cuando tus amigos escuchen música, aparecerán aquí.');
          button(welcome, 'Descubrir personas', discover, true);
        }
        playing.forEach(live);
        var feed = card('Actividad de tus amigos');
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
    function profile(name, isPublic) {
      var own = name === me;
      return page(own ? 'Mi perfil' : 'Amigos', isPublic ? 'card' : 'profile', { target: name }, function (d) {
        var head = card(own ? current.profile.nickname : d.nickname || user(name).nickname, 'banner-' + (d.banner || 0));
        avatar(head, d.avatar, true);
        node(head, 'p', d.bio);
        if (d.since) node(head, 'small', 'En Sonaris desde ' + d.since);
        if (d.song) songRow(head, d.song, 'Canción destacada');
        if (own) button(head, 'Editar perfil', function () { go('Mi perfil'); edit(card('Editar perfil', 'banner-' + (d.banner || 0)), d); }, true);
        else {
          if (!isPublic) button(head, 'Enviar música', function () { compose(name); });
          button(head, 'Bloquear', function () {
            button(head, 'Confirmar bloqueo', function () {
              return call('block', { target: name }).then(env.refresh).then(home);
            }, true);
          });
        }
        if (d.match) {
          var m = d.match;
          var match = card('Compatibilidad musical', 'music-violet');
          node(match, 'h2', m.score === null ? 'Faltan escuchas' : m.score + ' %');
          node(match, 'p', 'Últimos 90 días · ' + m.artists.length + ' artistas · ' + m.songs + ' canciones · ' + m.genres.length + ' géneros en común');
          node(match, 'p', m.artists.slice(0, 5).join(' · '));
          button(match, 'Crear Blend juntos', function () { return blends([name]); }, true);
        }
        if (d.artistsTop) {
          var stats = card(own ? 'Tu música' : 'Su música');
          node(stats, 'p', d.artistsTop.join(' · ') || 'Aún sin artistas');
          Object.keys(labels).forEach(function (key) { node(stats, 'small', labels[key] + ' · ' + d[key]); });
          if (d.animal) {
            avatar(stats, d.animal, true);
            node(stats, 'strong', 'Wrapped ' + d.year + ' · ' + d.animal);
          }
          var badges = card('Insignias');
          if (!d.badges.length) node(badges, 'p', 'Aún sin insignias');
          d.badges.forEach(function (badge) {
            row(badges, ((d.pins || []).indexOf(badge) >= 0 ? '★ ' : '') + badge, '',
              animals[['Explorador','Noctámbulo','Melómano','Imparable','Veterano','Espíritu musical','Coleccionista','Alma gemela'].indexOf(badge)]);
          });
        }
        playlists(card('Playlists públicas'), name).catch(fail);
        if (d.favorites && d.favorites.length) {
          var favorites = card('Favoritos');
          d.favorites.forEach(function (s) { songRow(favorites, s); });
        }
      });
    }
    function directory(known) {
      go(known ? 'Amigos' : 'Descubrir');
      var list = card(known ? 'Mis amigos' : 'Descubrir personas');
      node(list, 'p', 'Al aceptar una amistad, ambos compartís actividad, estadísticas y favoritos.');
      current.users.forEach(function (u) {
        var n = u.username.toLowerCase();
        if (u.isFriend !== known || blocks.indexOf(n) >= 0) return;
        var line = row(list, u.nickname, known ? (u.online ? 'En línea' : 'Sin conexión') : '', user(n).avatar || animals[0]);
        button(line, 'Ver perfil', function () { return profile(n, !known); });
      });
      if (!known) blocks.forEach(function (n) {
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
            node(line, 'strong', p[key] === undefined ? '—' : String(p[key]));
          });
      });
    }
    function blends(members, leave) {
      return page('Blend', leave ? 'leave' : members ? 'mix' : 'mixes', { members: members, id: leave }, function (data) {
        var picker = card('Sonaris Blend', 'music-violet');
        var chosen = [];
        node(picker, 'p', 'Elige hasta cinco amigos. La mezcla se renueva cada lunes con los últimos 90 días completos.');
        friends().forEach(function (u) {
          var name = u.username.toLowerCase();
          var control = button(picker, u.nickname, function () {
            if (chosen.indexOf(name) >= 0) chosen.splice(chosen.indexOf(name), 1);
            else if (chosen.length < 5) chosen.push(name);
            control.setAttribute('aria-pressed', String(chosen.indexOf(name) >= 0));
          });
        });
        button(picker, 'Crear Blend', function () {
          if (!chosen.length) throw new Error('Elige al menos un amigo.');
          return blends(chosen);
        }, true);
        data.mixes.forEach(function (mix) {
          var list = card(mix.members.map(function (n) { return user(n).nickname; }).join(' × '), 'banner-2');
          mix.members.forEach(function (n) { avatar(list, user(n).avatar); });
          node(list, 'p', 'Semana del ' + mix.week + ' · ' + mix.tracks.length + ' canciones');
          if (mix.tracks.length) button(list, 'Historia semanal', function () {
            go('Blend');
            var story = card('Vuestra semana · ' + mix.week, 'music-violet');
            node(story, 'h2', mix.tracks.length + ' canciones');
            mix.members.forEach(function (n) {
              var tracks = mix.tracks.filter(function (s) { return s.source === n; });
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
          button(list, 'Salir del Blend', function () { return blends(null, mix.id); });
          mix.tracks.forEach(function (s) {
            var author = user(s.source);
            var line = row(list, s.title, s.artist + ' · ' + author.nickname, author.avatar || animals[0]);
            button(line, '▶', function () { return open(ref(s)); }).setAttribute('aria-label', 'Escuchar ' + s.title);
          });
        });
      });
    }

    var tabs = {
      Inicio: home, Amigos: function () { directory(true); }, Bandeja: messages, Descubrir: discover,
      'Mi perfil': function () { return profile(me); }, Blend: function () { return blends(); },
      'Clasificación': function () { return charts('this_week', 'minutes'); }
    };
    Object.keys(tabs).forEach(function (name) { tabButtons[name] = button(nav, name, tabs[name]); });
    inbox = tabButtons.Bandeja;
    function update(snapshot, parent) {
      current = snapshot;
      parent.insertBefore(box, parent.firstChild);
      panel = parent;
      panel.classList.add('music-ready');
      panel.classList.toggle('music-manage', tab === 'Amigos' || tab === 'Descubrir');
      panel.classList.toggle('music-own', tab === 'Mi perfil');
      var signature = accessKey();
      if (tab === 'Inicio') snapshot.users.forEach(function (u) {
        liveRows.forEach(function (updateRow) { updateRow(u); });
      });
      var nextLive = JSON.stringify(friends().map(function (u) { return u.listening && u.listening.id; }));
      var changed = liveKey !== nextLive;
      liveKey = nextLive;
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
