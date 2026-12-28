// Las historias del Wrapped (ES5).
// Con «reducir movimiento» no hay animaciones: cada revelación es un botón.
(function (root) {
  'use strict';

  var VOLUME = 30;
  // Dónde empieza cada canción: así nunca suena el silencio de la entrada.
  var SONG_START = 0.25;
  var HOLD_MS = 250;
  var PLAYLIST = 'Sonaris Wrapped ';
  var CHEST_STATES = {
    fiel: { name: 'Lobo Fiel', motto: 'Siempre con tu manada.', sharedMotto: 'Siempre con mi manada.', accent: '#dcff25' },
    superfan: { name: 'Perro Incondicional', motto: 'Tu artista favorito es tu mundo.', sharedMotto: 'Mi artista favorito es mi mundo.', accent: '#ff577a' },
    bucle: { name: 'Loro Repetidor', motto: 'Otra vez, y otra, y otra.', accent: '#25e8e2' },
    albumero: { name: 'Búho Melómano', motto: 'Cada disco merece su tiempo.', accent: '#ffdf13' },
    explorador: { name: 'Zorro Explorador', motto: 'Siempre detrás de nuevos sonidos.', accent: '#76f598' },
    estrenos: { name: 'Guepardo Cazaestrenos', motto: 'Llegas antes que nadie.', sharedMotto: 'Llego antes que nadie.', accent: '#ff549d' },
    nostalgico: { name: 'Elefante Nostálgico', motto: 'Hay canciones que nunca se olvidan.', accent: '#ffa584' },
    eclectico: { name: 'Camaleón Musical', motto: 'Todos los géneros son tu color.', sharedMotto: 'Todos los géneros son mi color.', accent: '#ceff26' },
    coleccionista: { name: 'Ardilla Coleccionista', motto: 'Cada canción es un pequeño tesoro.', accent: '#19d5ff' },
    incansable: { name: 'Hormiga Incansable', motto: 'Día tras día, canción tras canción.', accent: '#ffed07' },
    noctambulo: { name: 'Murciélago Nocturno', motto: 'Cuando todos duermen, tú le das al play.', sharedMotto: 'Cuando todos duermen, yo le doy al play.', accent: '#6bd7ff' },
    madrugador: { name: 'Gallo Madrugador', motto: 'El día empieza con música.', accent: '#ff9e22' },
    finde: { name: 'Delfín Festivo', motto: 'El fin de semana es tu escenario.', sharedMotto: 'El fin de semana es mi escenario.', accent: '#ff58b0' },
    equilibrio: { name: 'Panda Equilibrado', motto: 'Un poco de todo, a tu ritmo.', sharedMotto: 'Un poco de todo, a mi ritmo.', accent: '#78ffba' },
    estreno: { name: 'Pollito Debutante', motto: 'Tu aventura musical acaba de empezar.', sharedMotto: 'Mi aventura musical acaba de empezar.', accent: '#ffdf1e' }
  };

  function number(value) {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function plural(count, one, many) { return count === 1 ? one : many; }

  function plays(count) { return number(count) + plural(count, ' escucha', ' escuchas'); }

  function fit(text, letters) {
    var longest = String(text).split(/\s+/).reduce(function (most, word) { return Math.max(most, word.length); }, 1);
    return Math.max(0.55, Math.min(1, letters / longest)).toFixed(2);
  }

  function nameOf(kind, item) { return kind === 'tracks' ? item.title : item.name; }

  function withName(items) {
    return (items || []).filter(function (item) { return item.name; });
  }

  // Solo hay historias para lo que el servidor ha podido calcular.
  function buildSlides(data) {
    if (!data.listen_count) return [{ type: 'empty' }];
    var songs = data.top_tracks || [];
    var albums = withName(data.top_albums);
    var artists = (data.top_artists || []).slice(0, 5);
    var slides = [{ type: 'intro' }];
    if (data.first_listen) slides.push({ type: 'first', song: data.first_listen });
    slides.push({ type: 'minutes', seconds: data.listened_seconds });
    if (data.music_age) slides.push({ type: 'age', age: data.music_age });
    if (data.genres && data.genres.count) slides.push({ type: 'genres', genres: data.genres });
    if (data.status && CHEST_STATES[data.status.key]) slides.push({ type: 'status', status: data.status });
    if (data.unique) slides.push({ type: 'songs', tracks: data.unique.tracks, plays: data.listen_count });
    for (var place = Math.min(3, songs.length); place >= 1; place -= 1) {
      slides.push({ type: ['winner', 'second', 'third'][place - 1], place: place, song: songs[place - 1] });
    }
    if (songs.length) {
      slides.push({ type: 'topsongs', items: songs.slice(0, 20) });
      if (!data.preview) slides.push({ type: 'playlist', items: songs.slice(0, 20) });
    }
    if (albums.length) {
      slides.push({ type: 'crate', items: albums.slice(0, 3) });
      slides.push({ type: 'topalbums', items: albums.slice(0, 20) });
    }
    if (artists.length) slides.push({ type: 'artists', items: artists });
    slides.push({ type: 'farewell' }, { type: 'summary' });
    return slides;
  }

  // Una canción por historia; las del podio se reservan para su revelación.
  // `null` = se busca al llegar (el álbum o artista que esté en pantalla).
  function soundtrack(slides, data, extra) {
    var top = (data.top_tracks || []).map(function (track) { return track.track_id; });
    var used = {};
    var queue = top.slice(3).concat(extra || []).filter(function (id) {
      if (!id || used[id] || top.slice(0, 3).indexOf(id) >= 0) return false;
      used[id] = true;
      return true;
    });
    var spare = queue.length ? queue : top;
    var position = 0;
    return slides.map(function (slide) {
      if (slide.song) return slide.song.track_id;
      if (slide.type === 'crate' || slide.type === 'topalbums' || slide.type === 'artists') return null;
      if ((slide.type === 'summary' || slide.type === 'farewell') && top.length) return top[0];
      if (!spare.length) return '';
      position += 1;
      return spare[(position - 1) % spare.length];
    });
  }

  // Frase de cada estado con las cifras que lo justifican.
  function reason(status, shared) {
    function voice(screen, image) { return shared ? image : screen; }
    var m = status.metrics;
    var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
    return {
      fiel: 'El ' + percent(m.top_artists_share) + voice(' de tus escuchas fue para tus cinco artistas favoritos.',
        ' de mis escuchas fue para mis cinco artistas favoritos.'),
      superfan: 'El ' + percent(m.top_artist_share) + ' de todo lo que sonó fue de un mismo artista.',
      bucle: 'El ' + percent(m.repeat_share) + voice(' de las veces volviste a una canción que ya había sonado.',
        ' de las veces volví a una canción que ya había sonado.'),
      albumero: 'El ' + percent(m.album_share) + voice(' de las veces seguiste con otra canción del mismo disco.',
        ' de las veces seguí con otra canción del mismo disco.'),
      explorador: 'El ' + percent(m.new_artists_share) + voice(' de tus artistas eran nuevos para ti este año.',
        ' de mis artistas eran nuevos para mí este año.'),
      estrenos: 'El ' + percent(m.fresh_share) + voice(' de lo que escuchaste acababa de salir.',
        ' de lo que escuché acababa de salir.'),
      nostalgico: 'El ' + percent(m.old_share) + voice(' de tus escuchas tiene quince años o más.',
        ' de mis escuchas tiene quince años o más.'),
      eclectico: number(m.genres || 0) + voice(' géneros distintos y ninguno manda: te va todo.',
        ' géneros distintos y ninguno manda: me va todo.'),
      coleccionista: number(m.tracks || 0) + voice(' canciones distintas. Casi nunca te quedas en la misma.',
        ' canciones distintas. Casi nunca me quedo en la misma.'),
      incansable: 'Música el ' + percent(m.days_share) + ' de los días, ' + number(m.minutes_per_day || 0) +
        ' minutos en cada uno.',
      noctambulo: 'El ' + percent(m.night_share) + voice(' de tus escuchas fue entre medianoche y las seis.',
        ' de mis escuchas fue entre medianoche y las seis.'),
      madrugador: 'El ' + percent(m.morning_share) + voice(' de tus escuchas fue antes de las diez de la mañana.',
        ' de mis escuchas fue antes de las diez de la mañana.'),
      finde: 'El ' + percent(m.weekend_share) + voice(' de tu música sonó en sábado o domingo.',
        ' de mi música sonó en sábado o domingo.'),
      equilibrio: voice('Repites lo que te gusta sin dejar de moverte: ni un extremo ni otro.',
        'Repito lo que me gusta sin dejar de moverme: ni un extremo ni otro.'),
      estreno: voice('Todavía hay pocas escuchas para encasillarte. El año que viene lo sabremos.',
        'Todavía hay pocas escuchas para encasillarme. El año que viene lo sabré.')
    }[status.key];
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className || '';
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function add(parent, tag, className, text) {
    var element = node(tag, className, text);
    parent.appendChild(element);
    return element;
  }

  var creating = Object.create(null);

  // Comprueba solo los puestos necesarios, con seis lecturas simultáneas como máximo.
  function availableTracks(api, data, current, more) {
    var ids = [];
    var seen = Object.create(null);
    var omitted = 0;
    function resolve(track) {
      if (!track.track_id) return null;
      if (String(track.track_id).indexOf('externo:') === 0) {
        return api.search(track.title + ' ' + track.artist).then(function (found) {
          var match = found.song.filter(function (song) {
            return song.title === track.title && song.artist === track.artist &&
              (!track.album || song.album === track.album);
          })[0];
          return match && match.id;
        });
      }
      return api.getSong(track.track_id).then(function (song) {
        if (!song || !song.id) throw new Error('Respuesta incompleta de Navidrome');
        return song.id;
      }, function (error) {
        // Solo el código Subsonic 70 confirma que el recurso ya no existe.
        if (Number(error.subsonicCode) === 70) return null;
        throw error;
      });
    }
    function page(result, offset) {
      var tracks = result.playlist_tracks;
      if (!Array.isArray(tracks) || (result.playlist_more && !tracks.length)) {
        throw new Error('Ranking incompleto de Sonaris Listen');
      }
      var index = 0;
      function batch() {
        current();
        if (ids.length === 70 || index === tracks.length) {
          if (ids.length < 70 && result.playlist_more) {
            return more(offset + index).then(function (next) { return page(next, offset + index); });
          }
          return Promise.resolve({ ids: ids, omitted: omitted });
        }
        var group = tracks.slice(index, index + Math.min(6, 70 - ids.length));
        index += group.length;
        return Promise.all(group.map(resolve)).then(function (values) {
          values.forEach(function (id) {
            if (!id || seen[id]) omitted += 1;
            else {
              seen[id] = true;
              ids.push(id);
            }
          });
          return batch();
        });
      }
      return batch();
    }
    return page(data, 0);
  }

  function savePlaylist(options, confirmedId) {
    var api = options.playlistApi;
    var data = options.data;
    var name = PLAYLIST + data.year;
    var me = api.username.toLowerCase();
    var key = JSON.stringify([api.serverUrl, me, name]);
    function current() {
      if (!options.playlistCurrent()) throw new Error('Wrapped caducado');
    }
    if (creating[key]) return Promise.resolve({ busy: true });
    creating[key] = true;
    function clear() { delete creating[key]; }
    return Promise.resolve().then(function () {
      current();
      return api.getPlaylists();
    }).then(function (lists) {
      current();
      var mine = lists.filter(function (list) {
        return list.name === name && String(list.owner || me).toLowerCase() === me;
      })[0];
      if (mine && (!mine.owner || !mine.id)) return { unknownOwner: true };
      if (mine && !confirmedId) return { existing: mine.id };
      if (confirmedId && (!mine || mine.id !== confirmedId)) return { changed: true };
      return availableTracks(api, data, current, options.moreTracks).then(function (selection) {
        current();
        if (!selection.ids.length) return { count: 0, omitted: selection.omitted };
        return api.saveWrappedPlaylist(name, selection.ids, confirmedId).then(function () {
          return { count: selection.ids.length, omitted: selection.omitted };
        });
      });
    }).then(function (result) {
      clear();
      return result;
    }, function (error) {
      clear();
      throw error;
    });
  }

  // Una baraja por apertura. Nunca ordenar ni modificar las listas del perfil.
  function decorativeCovers(data, candidates) {
    var excluded = Object.create(null);
    var seen = Object.create(null);
    function key(name) {
      return String(name || '').toLowerCase().trim().replace(/\s+/g, ' ')
        .replace(/\s*[-–(\[]*\s*deluxe(?: edition| version)?[)\]]?$/, '').trim();
    }
    (data.top_tracks || []).concat([data.first_listen]).forEach(function (song) {
      if (song) excluded[key(song.album)] = true;
    });
    (data.top_albums || []).forEach(function (album) { excluded[key(album.name)] = true; });
    var deck = candidates.filter(function (album) {
      var name = key(album.name);
      var id = album.coverArt;
      if (!id || !name || excluded[name] || seen[id]) return false;
      seen[id] = true;
      return true;
    });
    for (var i = deck.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var swap = deck[i];
      deck[i] = deck[j];
      deck[j] = swap;
    }
    return deck;
  }

  // options: { data, userName, extraSongs(), albumSong(album), artistSong(artist, skip), coverUrl(kind, item),
  //   covers(), logoUrl, streamUrl(id), startUrl(id, fraction), createAudio(), pausePlayer(), sleepDeadline(), playlistApi, playlistCurrent(), moreTracks(offset), onClose() }
  function open(options) {
    var data = options.data;
    var logoUrl = options.logoUrl || 'assets/sonaris-logo.png';
    var spec = null;
    var slides = buildSlides(data);
    var still = Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var index = 0;
    var elapsed = 0;
    var duration = 0;
    var held = false;
    var muted = false;
    var closed = false;
    var panel = false;
    var timers = [];
    var urls = {};
    var opener = document.activeElement;
    var shell = document.getElementById('app-shell');
    // El temporizador de apagado también calla las historias. Se lee antes de pausar la cola.
    var stopAt = options.sleepDeadline ? options.sleepDeadline() : 0;
    function asleep() { return Boolean(stopAt) && Date.now() >= stopAt; }
    var resumePlayer = options.pausePlayer ? options.pausePlayer() : null;
    var audio = root.Audio && options.streamUrl && resumePlayer !== false ?
      (options.createAudio ? options.createAudio() : new root.Audio()) : null;
    var playing = '';
    var tracks = soundtrack(slides, data, []);

    var overlay = node('div', 'wx' + (still ? ' is-still' : ''));
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Sonaris Wrapped ' + data.year);
    var frame = add(overlay, 'div', 'wx-frame');
    var palette = root.SonarisWrappedTheme(data.year);
    Object.keys(palette).forEach(function (key) {
      overlay.style.setProperty('--edition-' + key, palette[key]);
    });
    var back = add(frame, 'div', 'wx-back');
    back.setAttribute('aria-hidden', 'true');
    ['wx-blob is-a', 'wx-blob is-b', 'wx-sonar'].forEach(function (name) { add(back, 'span', name); });
    var bars = add(frame, 'div', 'wx-bars');
    var segments = slides.map(function () { return add(bars, 'span', 'wx-bar'); });
    var fills = segments.map(function (segment) { return add(segment, 'span', 'wx-bar-fill'); });
    var top = add(frame, 'div', 'wx-top');
    var brand = add(top, 'span', 'wx-brand', 'SONARIS');
    var edition = add(brand, 'em', '');
    var stage = add(frame, 'div', 'wx-stage');

    function control(label, text, run) {
      var button = add(top, 'button', 'wx-control', text);
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', run);
      return button;
    }

    var shareButton = !data.preview && root.SonarisWrappedCard ? control('Compartir esta historia', '', shareStory) : null;
    if (shareButton) {
      shareButton.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
        '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ' +
        'd="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8"/></svg>';
      shareButton.hidden = true;
    }
    var pauseButton = control('Pausar', '❚❚', function () { setHeld(!held); });
    var muteButton = audio ? control('Silenciar', '♪', toggleMute) : null;
    var closeButton = control('Cerrar', '✕', close);
    document.body.appendChild(overlay);
    if (shell) shell.setAttribute('inert', '');

    // Todo se mide en --u: la historia se ve igual en cualquier pantalla.
    function measure() {
      var width = frame.clientWidth;
      var height = frame.clientHeight;
      if (width && height) overlay.style.setProperty('--u', Math.min(width / 100, height / 172) + 'px');
      if (refit) refit();
    }
    measure();
    root.addEventListener('resize', measure);

    // La colección no se puede desplazar: si no cabe, se encoge entera.
    var refit = null;
    function shrinkToFit(page, last) {
      page.style.removeProperty('--u');
      var unit = parseFloat(overlay.style.getPropertyValue('--u'));
      for (var turn = 0; unit && turn < 4; turn += 1) {
        var room = page.clientHeight - 4;
        var used = last.offsetTop + last.offsetHeight;
        if (!room || !(used > room)) return;
        unit *= Math.max(.5, room / used - .02);
        page.style.setProperty('--u', unit + 'px');
      }
    }

    function later(run, ms) {
      var at = index;
      timers.push(root.setTimeout(function () {
        if (!closed && at === index) run();
      }, ms));
    }

    // Sin animaciones, lo que se haría con el tiempo ocurre al pulsar un botón.
    function sequence(page, label, steps, finish) {
      if (!still) {
        steps.forEach(function (step) { later(step[1], step[0]); });
        later(finish.run, finish.at);
        return;
      }
      var button = action(page, label, function () {
        button.remove();
        finish.run();
      }, 'is-main');
    }

    function play(id) {
      if (!audio || closed || asleep() || id === playing) return;
      playing = id;
      if (!id || String(id).indexOf('externo:') === 0) {
        audio.pause();
        return;
      }
      // Si la música llega convertida no se puede adelantar: la app pide al
      // servidor que empiece ya en ese punto (options.startUrl).
      var later = options.startUrl ? options.startUrl(id, SONG_START) : null;
      var point = 0;
      audio.loop = Boolean(later);
      audio.onloadedmetadata = later ? null : function () {
        if (!isFinite(audio.duration) || audio.duration <= 0) return;
        point = audio.duration * SONG_START;
        audio.currentTime = point;
      };
      // Al repetirse vuelve al mismo punto, no al silencio del principio.
      audio.onended = later ? null : function () {
        audio.currentTime = point;
        start();
      };
      audio.src = options.streamUrl(id);
      start();
      if (later) later.then(function (url) {
        if (closed || asleep() || playing !== id || !url) return;
        audio.src = url;
        start();
      }).catch(function () { /* Suena desde el principio. */ });
    }

    function start() {
      var started = audio.play();
      if (started && started.catch) started.catch(function () { /* Sin música se ve igual. */ });
    }

    var asked = 0;
    function playLookup(finder, item) {
      if (!finder) return;
      var at = index;
      var mine = ++asked;
      var skip = (data.top_tracks || []).slice(0, 3).map(function (track) { return track.track_id; });
      finder(item, skip).then(function (id) {
        // Solo manda la última petición.
        if (!closed && at === index && mine === asked && id) play(id);
      }).catch(function () { /* Sigue la música anterior. */ });
    }

    if (audio) {
      audio.volume = VOLUME / 100; // iOS lo ignora
      audio.ontimeupdate = function () { if (asleep()) audio.pause(); };
      if (options.extraSongs) {
        options.extraSongs().then(function (ids) {
          tracks = soundtrack(slides, data, ids);
        }).catch(function () { /* Bastan las canciones del año. */ });
      }
    }

    function toggleMute() {
      muted = !muted;
      audio.muted = muted;
      muteButton.classList.toggle('is-off', muted);
      muteButton.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    }

    function setHeld(value) {
      held = value;
      pauseButton.textContent = held ? '▶' : '❚❚';
      pauseButton.setAttribute('aria-label', held ? 'Continuar' : 'Pausar');
      overlay.classList.toggle('is-held', held);
    }

    // ---------- Portadas ----------

    function urlOf(kind, item, size) {
      var key = (size || 600) + ':' + kind + '\n' + nameOf(kind, item) + '\n' + (item.artist || '');
      if (!urls[key]) {
        urls[key] = options.coverUrl ? Promise.resolve(options.coverUrl(kind, item, size)).catch(function () {
          delete urls[key];
          return null;
        }) : Promise.resolve(null);
      }
      return urls[key];
    }

    // Hasta que llega la portada (o si no existe) se ve la inicial.
    function picture(kind, item, className, size) {
      var holder = node('span', 'wx-art ' + (className || ''));
      add(holder, 'i', '', Array.from(String(nameOf(kind, item) || '?'))[0].toUpperCase());
      // Compartir también puede pulsarse antes de recibir la URL de la portada.
      holder.wrappedCover = urlOf(kind, item, size);
      holder.wrappedCover.then(function (url) {
        if (!url) return;
        var image = node('img', '');
        image.alt = '';
        image.draggable = false;
        image.onerror = function () { image.remove(); };
        image.src = url;
        holder.appendChild(image);
      });
      return holder;
    }

    // Solo imágenes del perfil. El fondo no revela las cartas ni el podio antes de tiempo.
    var backdropSize = 1200;
    function backdrop(kind, item) {
      if (!item) return;
      var layer = effect('wx-photo');
      layer.setAttribute('aria-hidden', 'true');
      if (kind === 'artists') layer.appendChild(picture(kind, item));
      else layer.appendChild(picture(kind, item, 'wx-soft-cover', backdropSize));
    }

    function gallery(page, kind, items, style) {
      if (!items.length) return;
      var group = add(page, 'div', 'wx-gallery ' + style);
      group.setAttribute('aria-hidden', 'true');
      items.forEach(function (item, position) {
        var tile = picture(kind, item);
        tile.style.animationDelay = (position * 0.045) + 's';
        group.appendChild(tile);
      });
    }

    // Reservar las mismas posiciones al volver atrás, incluso si la red tarda.
    var pool = options.covers ? options.covers(true).then(function (albums) {
      return decorativeCovers(data, albums);
    }).catch(function () { return []; }) : Promise.resolve([]);

    function poolImage(position) {
      var holder = node('span', 'wx-art');
      add(holder, 'i', '', '♪');
      holder.wrappedCover = pool.then(function (deck) {
        if (closed || !deck[position]) return null;
        return deck[position].url();
      }).catch(function () { return null; });
      holder.wrappedCover.then(function (url) {
        if (!url || closed) return;
        var image = add(holder, 'img', '');
        image.alt = '';
        image.draggable = false;
        image.onerror = function () { image.remove(); };
        image.src = url;
      });
      return holder;
    }

    function decorativeGallery(page, first, count, style) {
      var group = add(page, 'div', 'wx-gallery ' + style);
      group.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < count; i += 1) {
        var tile = poolImage(first + i);
        tile.style.animationDelay = (i * 0.045) + 's';
        group.appendChild(tile);
      }
    }

    // ---------- Piezas ----------

    // Cada bloque entra un poco después que el anterior.
    function rise(element, order) {
      element.classList.add('wx-rise');
      element.style.animationDelay = (order * 0.14) + 's';
      return element;
    }

    function text(parent, className, value, order) {
      return rise(add(parent, 'p', className, value), order === undefined ? parent.children.length : order);
    }

    function action(parent, label, run, className) {
      var button = add(parent, 'button', 'wx-button ' + (className || ''), label);
      button.type = 'button';
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        run(button);
      });
      return button;
    }

    function countUp(element, target, ms) {
      if (still) {
        element.textContent = number(target);
        return;
      }
      element.textContent = '0';
      var start = Date.now();
      var timer = root.setInterval(function () {
        var progress = Math.min(1, (Date.now() - start) / ms);
        element.textContent = number(target * (1 - Math.pow(1 - progress, 4)));
        if (progress >= 1) root.clearInterval(timer);
      }, 33);
      timers.push(timer);
    }

    function equalizer(parent, amount) {
      var wave = add(parent, 'div', 'wx-wave');
      wave.setAttribute('aria-hidden', 'true');
      for (var bar = 0; bar < amount; bar += 1) {
        var piece = add(wave, 'span', '');
        piece.style.height = 25 + (bar * 53 % 76) + '%';
        piece.style.animationDelay = (bar * 7 % 13) * -0.11 + 's';
      }
      return wave;
    }

    // Los efectos cubren toda la pantalla, cabecera incluida.
    function effect(className) {
      return add(frame, 'div', className + ' wx-fx');
    }

    function clearEffects() {
      Array.prototype.slice.call(frame.children).forEach(function (item) {
        if ((' ' + item.className + ' ').indexOf(' wx-fx ') >= 0) item.remove();
      });
    }

    function confetti(amount) {
      if (still) return;
      var rain = effect('wx-confetti');
      rain.setAttribute('aria-hidden', 'true');
      for (var piece = 0; piece < amount; piece += 1) {
        var bit = add(rain, 'span', 'is-' + (piece % 4));
        bit.style.left = (piece * 37 % 100) + '%';
        bit.style.animationDelay = (piece % 11) * 0.13 + 's';
        bit.style.animationDuration = 2.4 + (piece % 5) * 0.4 + 's';
      }
    }

    function rows(parent, kind, items, counts) {
      var list = add(parent, 'ol', 'wx-list wx-ranking');
      items.forEach(function (item, position) {
        var row = rise(add(list, 'li', 'wx-row'), Math.min(position + 1, 8) * 0.5);
        add(row, 'span', 'wx-rank', String(position + 1));
        var holder = kind === 'albums' ? add(row, 'span', 'wx-sleeve-mini') : row;
        holder.appendChild(picture(kind, item, kind === 'artists' ? 'is-round' : ''));
        var copy = add(row, 'span', 'wx-row-copy');
        add(copy, 'strong', '', nameOf(kind, item));
        if (kind !== 'artists') add(copy, 'span', '', item.artist);
        if (counts) add(row, 'span', 'wx-row-count', number(item.listen_count));
      });
      return list;
    }

    function topFive(page, kind, items) {
      var last = rows(page, kind, items.slice(0, 5), false);
      if (items.length > 5) {
        last = action(page, 'Ver Top ' + items.length, function () {
          var title = kind === 'albums' ? 'Tus ' + items.length + ' álbumes' : 'Tu Top ' + items.length;
          showList(title, kind, items);
        });
      }
      refit = function () { shrinkToFit(page, last); };
      refit();
    }

    // La lista completa se abre encima de la historia.
    function showList(title, kind, items) {
      refit = null;
      panel = true;
      share(null);
      clearEffects();
      stage.textContent = '';
      var page = add(stage, 'div', 'wx-page is-list');
      add(page, 'p', 'wx-kicker', 'Ordenado por escuchas');
      add(page, 'h2', 'wx-title', title);
      var scroll = add(page, 'div', 'wx-scroll');
      rows(scroll, kind, items, true);
      action(page, 'Volver', function () { closePanel(); }, 'is-main').focus({ preventScroll: true });
    }

    function closePanel() {
      panel = false;
      render();
    }

    // ---------- Podio de canciones ----------

    function songPlate(page, slide) {
      if (slide.place !== 1) backdrop('tracks', slide.song);
      var sticker = add(page, 'div', 'wx-sticker');
      sticker.appendChild(picture('tracks', slide.song));
      add(sticker, 'span', 'wx-sticker-tag', 'CROMO N.º ' + slide.place);
      var plate = add(page, 'div', 'wx-plate');
      rise(add(plate, 'p', 'wx-place', '#' + slide.place), 0);
      rise(add(plate, 'h2', 'wx-title', slide.song.title), 2);
      rise(add(plate, 'p', 'wx-artist', slide.song.artist), 3);
    }

    function shareSong(slide, kicker) {
      share({ kicker: kicker, image: { kind: 'tracks', item: slide.song }, rank: '#' + slide.place,
        title: slide.song.title, subtitle: slide.song.artist });
    }

    // 3: un mazo de cromos que pasa hasta que sale el tuyo.
    function third(page, slide) {
      text(page, 'wx-kicker', 'Buscando entre tus cromos…', 0);
      var album = add(page, 'div', 'wx-lanes');
      var cards = [];
      var selected;
      for (var lane = 0; lane < 3; lane += 1) {
        var strip = add(add(album, 'div', 'wx-lane is-' + lane), 'div', 'wx-strip');
        for (var card = 0; card < 12; card += 1) {
          var center = lane === 1 && card === 6;
          var sticker = poolImage(18 + cards.length);
          if (center) selected = sticker;
          strip.appendChild(sticker);
          cards.push(sticker);
        }
      }
      var steps = [];
      for (var flash = 0; flash < 14; flash += 1) {
        (function (turn) {
          steps.push([500 + turn * 170 + turn * turn * 9, function () {
            cards.forEach(function (item) { item.classList.remove('is-lit'); });
            var highlight = turn === 13 ? selected : cards[(turn * 17 + 5) % cards.length];
            highlight.classList.add('is-lit');
          }]);
        })(flash);
      }
      sequence(page, 'Descubrir la número 3', steps, { at: 5000, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu tercera canción más escuchada', 0);
        songPlate(page, slide);
        shareSong(slide, 'Mi tercera canción más escuchada');
        play(slide.song.track_id);
      } });
    }

    // Las cartas se abren en abanico y se recogen detrás de la segunda.
    function second(page, slide) {
      text(page, 'wx-kicker', 'Solo queda una por encima. ¿Quién es la segunda?', 0);
      var hand = add(page, 'div', 'wx-hand');
      hand.setAttribute('aria-hidden', 'true');
      [-2, 2, -1, 1, 0].forEach(function (position) {
        var back = add(hand, 'div', 'wx-hand-card', position ? '✦' : '2');
        back.style.setProperty('--tilt', position * 13 + 'deg');
        back.style.setProperty('--shift', position * 18 + '%');
      });
      var steps = [[3500, function () { hand.classList.add('is-picked'); }]];
      sequence(page, 'Descubrir la número 2', steps, { at: 4900, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu segunda canción más escuchada', 0);
        songPlate(page, slide);
        shareSong(slide, 'Mi segunda canción más escuchada');
        play(slide.song.track_id);
      } });
    }

    // El disco de la cuenta atrás se abre para dar paso al cromo dorado.
    function winner(page, slide) {
      text(page, 'wx-kicker', 'Y la que no pudiste soltar…', 0);
      var record = add(page, 'div', 'wx-count-record');
      record.setAttribute('aria-hidden', 'true');
      add(record, 'span', 'wx-rays');
      add(record, 'p', 'wx-countdown', still ? '1' : '✦');
      play('');
      var steps = [3, 2, 1].map(function (value, position) {
        return [1400 + position * 1000, function () {
          var count = node('p', 'wx-countdown is-beat', String(value));
          record.replaceChild(count, record.lastChild);
        }];
      });
      sequence(page, 'Descubrir tu número 1', steps, { at: 4500, run: function () {
        page.textContent = '';
        var scene = effect('wx-scene');
        scene.setAttribute('aria-hidden', 'true');
        scene.appendChild(picture('tracks', slide.song, 'wx-soft-cover', backdropSize));
        if (!still) effect('wx-flash');
        urlOf('tracks', slide.song).then(tint);
        text(page, 'wx-kicker', 'Tu canción número 1 de ' + data.year, 0);
        songPlate(page, slide);
        confetti(60);
        shareSong(slide, 'Mi canción número 1 de ' + data.year);
        play(slide.song.track_id);
      } });
    }

    // El color dominante de la portada tiñe su historia.
    function tint(url) {
      if (!url) return;
      var at = index;
      var image = new root.Image();
      image.crossOrigin = 'anonymous';
      image.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = canvas.height = 12;
          var context = canvas.getContext('2d');
          context.drawImage(image, 0, 0, 12, 12);
          var pixels = context.getImageData(0, 0, 12, 12).data;
          var best = [255, 200, 80];
          var score = -1;
          for (var i = 0; i < pixels.length; i += 4) {
            var high = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
            var low = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
            if ((high - low) * high > score) {
              score = (high - low) * high;
              best = [pixels[i], pixels[i + 1], pixels[i + 2]];
            }
          }
          if (at === index && !closed) frame.style.setProperty('--c1', best.join(','));
        } catch (error) { /* Portada sin permiso de lectura: se queda el tema. */ }
      };
      image.src = url;
    }

    // ---------- Álbumes que se apartan ----------

    function crate(page, slide) {
      text(page, 'wx-kicker', 'Tus tres álbumes del año', 0);
      text(page, 'wx-hint', slide.items.length > 1 ? 'Arrastra las portadas para ver qué hay detrás' : '', 1);
      var box = add(page, 'div', 'wx-crate');
      box.setAttribute('data-hold', '');
      var caption = add(page, 'div', 'wx-caption');
      var sleeves = slide.items.map(function (album, rank) {
        var sleeve = node('div', 'wx-sleeve is-' + rank);
        sleeve.appendChild(picture('albums', album));
        add(sleeve, 'span', 'wx-sleeve-rank', String(rank + 1));
        return { element: sleeve, album: album, rank: rank, moved: false, x: 0, y: 0 };
      });
      // La número uno queda al fondo.
      sleeves.forEach(function (sleeve) { box.appendChild(sleeve.element); });
      var button = slide.items.length > 1 ? action(page, 'Apartar portada', function () {
        var front = frontSleeve();
        if (front) move(front, (front.rank % 2 ? 1 : -1) * box.clientWidth * 0.42, front.rank * 8);
        else sleeves.forEach(function (sleeve) { move(sleeve, 0, 0); });
      }) : null;

      // La que se ve delante y tiene otra detrás.
      function frontSleeve() {
        for (var rank = sleeves.length - 1; rank > 0; rank -= 1) {
          if (!sleeves[rank].moved) return sleeves[rank];
        }
        return null;
      }

      function place(sleeve) {
        var turn = sleeve.moved ? (sleeve.x < 0 ? -14 : 14) : 0;
        sleeve.element.style.transform = sleeve.moved
          ? 'translate(' + sleeve.x + 'px,' + sleeve.y + 'px) rotate(' + turn + 'deg) scale(.62)' : '';
        sleeve.element.classList.toggle('is-moved', sleeve.moved);
      }

      var heard = null;
      // Suena el disco que está delante: al entrar, el tercero.
      function describe() {
        var front = sleeves.slice().reverse().filter(function (sleeve) { return !sleeve.moved; })[0] || sleeves[0];
        if (front !== heard) {
          heard = front;
          var previous = frame.querySelector('.wx-photo');
          if (previous) previous.remove();
          backdrop('albums', front.album);
          playLookup(options.albumSong, front.album);
        }
        caption.textContent = '';
        add(caption, 'p', 'wx-place is-small', '#' + (front.rank + 1));
        add(caption, 'h2', 'wx-title is-medium', front.album.name);
        add(caption, 'p', 'wx-artist', front.album.artist);
        if (button) button.textContent = frontSleeve() ? 'Apartar portada' : 'Volver a apilar';
      }

      function move(sleeve, x, y) {
        sleeve.x = x;
        sleeve.y = y;
        sleeve.moved = Math.abs(x) > box.clientWidth * 0.2 || Math.abs(y) > box.clientHeight * 0.2;
        if (!sleeve.moved) sleeve.x = sleeve.y = 0;
        sleeve.x = Math.max(-box.clientWidth * 0.4, Math.min(box.clientWidth * 0.4, sleeve.x));
        sleeve.y = Math.max(-box.clientHeight * 0.25, Math.min(box.clientHeight * 0.25, sleeve.y));
        place(sleeve);
        describe();
      }

      sleeves.forEach(function (sleeve) {
        var drag = null;
        sleeve.element.addEventListener('pointerdown', function (event) {
          drag = { x: event.clientX - sleeve.x, y: event.clientY - sleeve.y };
          sleeve.element.classList.add('is-dragging');
          if (sleeve.element.setPointerCapture) sleeve.element.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        sleeve.element.addEventListener('pointermove', function (event) {
          if (!drag) return;
          sleeve.x = event.clientX - drag.x;
          sleeve.y = event.clientY - drag.y;
          sleeve.element.style.transform = 'translate(' + sleeve.x + 'px,' + sleeve.y + 'px) rotate(' +
            (sleeve.x / 18) + 'deg)';
        });
        function drop() {
          if (!drag) return;
          drag = null;
          sleeve.element.classList.remove('is-dragging');
          move(sleeve, sleeve.x, sleeve.y);
        }
        sleeve.element.addEventListener('pointerup', drop);
        sleeve.element.addEventListener('pointercancel', drop);
      });
      describe();
      share({ kicker: 'Mis tres álbumes del año', covers: slide.items.map(function (album) {
        return { kind: 'albums', item: album };
      }), rows: rankedRows('albums', slide.items) });
    }

    // ---------- Cromos de artista ----------

    function cardStrip(card, rank) {
      var strip = add(card, 'div', 'wx-card-strip');
      add(strip, 'b', '', 'SONARIS');
      add(strip, 'span', '', 'WRAPPED');
      var label = add(strip, 'em', '', 'ARTISTA N.º ');
      add(label, 'strong', '', String(rank));
      add(card, 'span', 'wx-card-shine');
    }

    function artistCard(artist, rank) {
      var card = node('div', 'wx-card' + (rank === 1 ? ' is-gold' : ''));
      var face = add(card, 'div', 'wx-card-face');
      face.appendChild(picture('artists', artist, 'wx-card-photo'));
      add(face, 'span', 'wx-card-rank', '#' + rank);
      var name = add(face, 'span', 'wx-card-name', artist.name);
      // La palabra más larga tiene que caber sin partirse.
      name.style.setProperty('--fit', fit(artist.name, 7));
      cardStrip(card, rank);
      return card;
    }

    // El reverso: el marco de Sonaris, sin nada que delate de quién es.
    function cardBack(rank) {
      var card = node('div', 'wx-card is-back' + (rank === 1 ? ' is-gold' : ''));
      var face = add(card, 'div', 'wx-card-face');
      var crest = add(face, 'img', 'wx-card-crest');
      crest.alt = '';
      crest.draggable = false;
      crest.src = logoUrl;
      add(face, 'span', 'wx-card-rank', '#' + rank);
      cardStrip(card, rank);
      return card;
    }

    // El sobre: tira superior que se rompe, cuerpo metálico y la luz que sale al abrirlo.
    function buildPack(page, total) {
      var button = add(page, 'button', 'wx-pack' + (total === 1 ? ' is-gold' : ''));
      button.type = 'button';
      button.setAttribute('aria-label', 'Abrir el sobre de tus artistas');
      add(button, 'span', 'wx-pack-beam');
      var body = add(button, 'span', 'wx-pack-body');
      var logo = add(body, 'img', 'wx-pack-logo');
      logo.alt = '';
      logo.draggable = false;
      logo.src = logoUrl;
      add(body, 'b', '', 'SONARIS');
      add(body, 'span', 'wx-pack-band', 'WRAPPED ' + data.year);
      add(body, 'span', 'wx-pack-title', total === 1 ? 'N.º 1' : 'TOP ' + total);
      add(body, 'em', '', total === 1 ? 'TU ARTISTA' : 'TUS ARTISTAS');
      add(body, 'span', 'wx-pack-stars', '★ ★ ★ ★ ★');
      add(body, 'span', 'wx-pack-shine');
      add(button, 'span', 'wx-pack-top');
      return button;
    }

    // Un solo sobre: del 5.º al 1.º, pasando cada carta con el dedo. El primero tiene su ceremonia.
    function artistsStory(page, slide) {
      var total = slide.items.length;
      var position = total - 1;
      var busy = false;

      function clear() {
        busy = false;
        share(null);
        clearEffects();
        page.textContent = '';
        frame.classList.remove('is-gold');
        page.style.removeProperty('--u');
        refit = null;
      }

      function sealed() {
        clear();
        position = total - 1;
        text(page, 'wx-kicker', 'Tus artistas del año', 0);
        var envelope = buildPack(page, total);
        add(page, 'p', 'wx-hint', total === 1 ? 'Toca el sobre para abrirlo'
          : total + ' cartas dentro. Toca el sobre para abrirlo');
        envelope.addEventListener('click', function (event) {
          event.stopPropagation();
          if (busy) return;
          busy = true;
          envelope.classList.add('is-opening');
          if (still) return reveal();
          later(reveal, total === 1 ? 2200 : 1350);
        });
      }

      function reveal() {
        var rank = position + 1;
        var artist = slide.items[position];
        clear();
        var gold = rank === 1;
        frame.classList.toggle('is-gold', gold);
        backdrop('artists', artist);
        text(page, 'wx-kicker', gold ? 'Tu artista del año' : 'Carta ' + (total - position) + ' de ' + total, 0);
        var deck = add(page, 'div', 'wx-deck');
        if (gold) {
          add(deck, 'span', 'wx-rays');
          if (!still) effect('wx-flash');
          confetti(70);
        }
        // Debajo espera la siguiente, boca abajo.
        if (position) deck.appendChild(cardBack(rank - 1)).classList.add('is-next');
        var holder = add(deck, 'div', 'wx-card-holder' + (gold ? ' is-gold' : position === total - 1 ? ' is-fresh' : ''));
        holder.appendChild(artistCard(artist, rank));
        var button = action(page, position ? 'Siguiente carta' : 'Ver mi colección', function () {
          if (position) pass(holder, -1);
          else collection();
        }, 'is-main' + (gold ? ' is-late' : ''));
        if (position) {
          text(page, 'wx-hint', 'Desliza la carta para ver la siguiente', 0);
          swipeable(holder);
        }
        share({ card: { item: artist, rank: rank }, kicker: gold ? 'Mi artista del año' : 'Mi artista n.º ' + rank });
        playLookup(options.artistSong, artist);
        return button;
      }

      // La carta sale por un lado y queda el reverso de la siguiente.
      function pass(holder, side) {
        if (busy) return;
        busy = true;
        share(null);
        position -= 1;
        if (still) return reveal();
        holder.classList.add('is-leaving');
        holder.style.transform = 'translateX(' + side * 130 + '%) rotate(' + side * 18 + 'deg)';
        later(waiting, 320);
      }

      function waiting() {
        var rank = position + 1;
        clear();
        busy = true;
        frame.classList.toggle('is-gold', rank === 1);
        text(page, 'wx-kicker', rank === 1 ? 'La última carta. Tu artista del año' : 'Carta ' + (total - position) +
          ' de ' + total, 0).style.animationDelay = '0s';
        var deck = add(page, 'div', 'wx-deck');
        var back = deck.appendChild(cardBack(rank));
        if (rank === 1) back.classList.add('is-charging');
        later(reveal, rank === 1 ? 2200 : 650);
      }

      function swipeable(holder) {
        var from = null;
        var moved = 0;
        holder.setAttribute('data-hold', '');
        holder.addEventListener('pointerdown', function (event) {
          if (busy) return;
          from = event.clientX;
          moved = 0;
          holder.classList.add('is-dragging');
          if (holder.setPointerCapture) holder.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        holder.addEventListener('pointermove', function (event) {
          if (from === null) return;
          moved = event.clientX - from;
          holder.style.transform = 'translateX(' + moved + 'px) rotate(' + moved / 22 + 'deg)';
        });
        function drop(event) {
          if (from === null) return;
          from = null;
          holder.classList.remove('is-dragging');
          if (event.type === 'pointerup' && Math.abs(moved) > holder.clientWidth * 0.25) pass(holder, moved < 0 ? -1 : 1);
          else holder.style.transform = '';
        }
        holder.addEventListener('pointerup', drop);
        holder.addEventListener('pointercancel', drop);
      }

      function collection() {
        clear();
        text(page, 'wx-kicker', 'Tu colección ' + data.year, 0);
        var album = add(page, 'div', 'wx-collection');
        slide.items.forEach(function (artist, rank) {
          album.appendChild(rise(artistCard(artist, rank + 1), rank + 1));
        });
        var again = action(page, 'Abrir de nuevo', sealed);
        refit = function () { shrinkToFit(page, again); };
        refit();
        share({ kicker: 'Mis artistas de ' + data.year, cards: slide.items.map(function (artist, rank) {
          return { item: artist, rank: rank + 1 };
        }) });
      }

      sealed();
    }

    // ---------- Playlist ----------

    function playlist(page, slide) {
      var name = PLAYLIST + data.year;
      text(page, 'wx-kicker', 'Llévate tu año puesto', 0);
      backdrop('tracks', slide.items[0]);
      var fan = add(page, 'div', 'wx-fan');
      slide.items.slice(0, 5).forEach(function (song, position) {
        var cover = picture('tracks', song, 'is-' + position);
        fan.appendChild(cover);
      });
      text(page, 'wx-title is-medium', name, 2);
      var count = Math.min(70, (data.playlist_tracks || []).length);
      var subtitle = count > 1 ? 'Hasta ' + count + ' canciones en el orden de tu ranking' :
        (count ? 'Tu canción del año' : 'Tu música del año');
      text(page, 'wx-artist', subtitle, 3);
      var status = add(page, 'p', 'wx-hint');
      status.setAttribute('role', 'status');
      if (!Array.isArray(data.playlist_tracks)) {
        status.textContent = 'Actualiza Sonaris Listen en el servidor para crear la playlist de hasta 70 canciones.';
        return;
      }
      if (!options.playlistApi || !data.playlist_tracks.length) {
        status.textContent = 'No hay canciones disponibles para esta playlist.';
        return;
      }
      var existing = null;
      var button = action(page, 'Crear mi playlist del año', function () {
        if (button.disabled) return;
        if (existing) {
          button.hidden = true;
          button.disabled = true;
          status.textContent = '¿Sustituir todas las canciones de «' + name + '» por tu ranking?';
          var cancel = action(page, 'Cancelar', function () {
            dismiss();
            status.textContent = 'Tu playlist sigue igual.';
            button.focus();
          });
          var confirm = action(page, 'Sí, sustituir canciones', function () {
            dismiss();
            save(existing);
          }, 'is-main');
          var dismiss = function () {
            cancel.remove();
            confirm.remove();
            button.disabled = false;
            button.hidden = false;
          };
          cancel.focus();
        } else save(null);
      }, 'is-main');

      function save(id) {
        button.disabled = true;
        button.textContent = 'Comprobando canciones…';
        status.textContent = '';
        savePlaylist(options, id).then(function (result) {
          button.disabled = false;
          if (result.existing) {
            existing = result.existing;
            button.textContent = 'Actualizar playlist';
            status.textContent = 'Ya tienes «' + name + '». Puedes actualizarla con hasta 70 canciones.';
          } else if (result.busy || result.changed || result.unknownOwner) {
            existing = null;
            button.textContent = 'Volver a comprobar';
            status.textContent = result.busy ? 'Ya hay una operación en curso.' :
              'La playlist ha cambiado o no se ha podido verificar su propietario.';
          } else {
            button.disabled = true;
            button.textContent = result.count ? '✓ Guardada en tu biblioteca' : 'Sin canciones disponibles';
            status.textContent = result.count ? result.count + plural(result.count, ' canción guardada.', ' canciones guardadas.') :
              'No se ha creado ni modificado ninguna playlist.';
            if (result.omitted) status.textContent += ' Omitidas: ' + result.omitted + '.';
            if (result.count) confetti(30);
          }
        }, function () {
          button.disabled = false;
          existing = null;
          button.textContent = 'Reintentar';
          status.textContent = options.playlistCurrent() ?
            'No se pudo confirmar el guardado. Comprueba la conexión y tu biblioteca antes de reintentar.' :
            'El perfil o la edición ha cambiado. Vuelve a abrir el Wrapped.';
        });
      }
    }

    // ---------- Cofre y estado musical ----------

    // Tres tintas y una cinta que recorre el frontal como una onda sonora.
    function chestArt() {
      return '<svg viewBox="0 0 320 268" aria-hidden="true">' +
        '<g stroke="#0c0815" stroke-width="5" stroke-linejoin="round" fill="#0c0815">' +
        '<path d="M37 150L59 112H267L291 149Z" fill="#fff9ee"/>' +
        '<g class="wx-lid">' +
        '<path d="M34 145V124Q34 70 87 70H236Q286 70 286 124V145Z" fill="currentColor"/>' +
        '<path d="M37 115Q41 75 82 73H126Q94 91 96 138H37ZM205 73H239Q284 77 284 125V140H241Q245 95 205 73Z" fill="#9d78ff"/>' +
        '<path d="M35 134H286V146H35Z"/>' +
        '<path d="M123 107h15l7-12 9 23 10-34 10 29 6-12 5 6h13" fill="none" stroke-width="7" stroke-linecap="round"/></g>' +
        '<g class="wx-chest-disc"><circle cx="160" cy="85" r="67" stroke="#fff9ee"/>' +
        '<path d="M106 78Q109 51 139 35M214 92Q211 119 181 135" fill="none" stroke="#9d78ff" stroke-width="10"/>' +
        '<circle cx="160" cy="85" r="25" fill="currentColor"/><circle cx="160" cy="85" r="4"/></g>' +
        '<path d="M34 145H286V212L266 232H52L34 214Z"/>' +
        '<path d="M34 145H286V211H34Z" fill="#9d78ff"/>' +
        '<path d="M36 193Q62 121 106 174T187 178Q224 125 284 180V207Q235 153 197 197Q187 209 171 209H127Q116 209 95 191Q62 156 51 209H36Z" fill="currentColor" stroke="none"/>' +
        '<path d="M36 158L70 206M56 148L99 209M225 149L270 208M254 149L283 188" fill="none" stroke-width="8"/>' +
        '<path d="M110 219H210" stroke="currentColor" stroke-width="4"/>' +
        '<g class="wx-lock"><circle cx="160" cy="149" r="37" fill="#fff9ee"/>' +
        '<circle cx="160" cy="149" r="29" fill="currentColor" stroke-width="3"/>' +
        '<path d="M155 151a10 10 0 1 1 10 0l4 14h-18Z" stroke="none"/></g>' +
        '<path d="M35 42Q37 64 58 65Q37 67 35 89Q33 67 12 65Q33 64 35 42M276 26Q278 51 300 52Q278 54 276 78Q274 54 252 52Q274 51 276 26" stroke="none" fill="#fff9ee"/></g></svg>';
    }


    // Tres cifras que respaldan el estado: la que lo define y dos de contexto.
    function stats(status, shared) {
      var m = status.metrics;
      var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
      var main = {
        fiel: ['top_artists_share', percent(m.top_artists_share), shared ? 'en mis 5 favoritos' : 'en tus 5 favoritos'],
        superfan: ['top_artist_share', percent(m.top_artist_share), 'en un artista'],
        bucle: ['repeat_share', percent(m.repeat_share), 'repetidas'],
        albumero: ['album_share', percent(m.album_share), 'en orden de disco'],
        explorador: ['new_artists_share', percent(m.new_artists_share), 'artistas nuevos'],
        estrenos: ['fresh_share', percent(m.fresh_share), 'recién salido'],
        nostalgico: ['old_share', percent(m.old_share), 'de hace 15 años'],
        eclectico: ['genres', number(m.genres || 0), 'géneros'],
        coleccionista: ['repeat_share', percent(1 - m.repeat_share), 'sin repetir'],
        incansable: ['days_share', percent(m.days_share), 'de los días'],
        noctambulo: ['night_share', percent(m.night_share), 'de madrugada'],
        madrugador: ['morning_share', percent(m.morning_share), 'por la mañana'],
        finde: ['weekend_share', percent(m.weekend_share), 'en finde']
      }[status.key];
      var rest = [['tracks', 'canciones'], ['artists', 'artistas'], ['minutes_per_day', 'min al día'], ['genres', 'géneros']]
        .filter(function (pair) { return m[pair[0]] > 0 && !(main && main[0] === pair[0]); })
        .map(function (pair) { return [number(m[pair[0]]), pair[1]]; });
      return (main ? [[main[1], main[2]]] : []).concat(rest).slice(0, 3);
    }

    // Una sola composición para la revelación y el PNG vertical.
    function animalCard(status, state, shared) {
      var keys = Object.keys(CHEST_STATES);
      var strength = status.strength === undefined ? 0.5 : Math.max(0, Math.min(1, status.strength));
      var stars = 3 + Math.round(strength * 2);
      var figures = stats(status, shared);
      var explanation = reason(status, shared);
      var motto = shared && state.sharedMotto || state.motto;
      var accent = state.accent;
      var canvas = node('canvas', 'wx-animal');
      canvas.width = 1080;
      canvas.height = 1920;
      canvas.textContent = state.name;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', [state.name, motto, explanation].concat(
        figures.map(function (pair) { return pair.join(' '); }), stars + ' de 5 estrellas').join('. '));
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) return canvas;

      function font(size) {
        ctx.font = '900 ' + size + 'px "DejaVu Sans", Arial, sans-serif';
      }
      function label(value, x, y, size, color, width, centered) {
        font(size);
        ctx.fillStyle = color;
        ctx.textAlign = centered ? 'center' : 'left';
        ctx.fillText(value, x, y, width);
      }
      function headline(value, base, height) {
        font(190);
        var metrics = ctx.measureText(value);
        ctx.save();
        ctx.translate(540, base);
        ctx.scale(Math.min(993 / metrics.width, 1.3), height / (metrics.actualBoundingBoxAscent || 144));
        ctx.fillStyle = ctx.strokeStyle = accent;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeText(value, 0, 0);
        ctx.fillText(value, 0, 0);
        ctx.restore();
      }

      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 10;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      [0, 0, -13, 15, -26, 24, -10, 0, 0].forEach(function (offset, i) {
        ctx.lineTo(48 + 10 * i, 74 + offset);
      });
      ctx.stroke();
      label('SONARIS', 146, 92, 52, '#fff', 262);
      label('WRAPPED ' + data.year, 652, 92, 47, '#fff', 380);
      label((shared ? 'M I' : 'T U') + '   A N I M A L   M U S I C A L', 540, 184, 39, '#fff', 960, true);
      var words = state.name.split(' ');
      if (state.name.length <= 12) headline(state.name, 438, 205);
      else {
        headline(words[0], 320, 105);
        headline(words[1], 450, 115);
      }
      label('♫', 540, 1100, 500, accent, 900, true);
      label(motto, 47, 1467, 74, '#fff', 986);
      font(45);
      var lines = [''];
      explanation.split(' ').forEach(function (word) {
        var last = lines.length - 1;
        var line = (lines[last] + ' ' + word).trim();
        if (lines[last] && ctx.measureText(line).width > 972) lines.push(word);
        else lines[last] = line;
      });
      var step = Math.min(51, 147 / lines.length);
      lines.forEach(function (line, i) {
        label(line, 49, 1534 + step * i, Math.min(45, step), '#fff', 984);
      });
      var unit = 987 / Math.max(1, figures.length);
      figures.forEach(function (pair, i) {
        var x = 46 + (i + 0.5) * unit;
        label(pair[0], x, 1760, 91, accent, unit - 50, true);
        label(pair[1], x, 1813, 38, '#fff', unit - 34, true);
      });
      label(new Array(stars + 1).join('★') + new Array(6 - stars).join('☆'), 46, 1887, 42, accent, 260);
      label(('0' + (keys.indexOf(status.key) + 1)).slice(-2) + ' / ' + keys.length, 870, 1886, 40, '#fff', 164);
      return canvas;
    }


    function statusStory(page, slide) {
      var status = slide.status;
      var state = CHEST_STATES[status.key];
      var picture = node('img');
      var ready = false;
      var card;
      // El cofre puede abrirse antes de que termine de cargar la ilustración.
      function drawPicture(canvas) {
        if (picture.naturalWidth) {
          canvas.getContext('2d').drawImage(picture, 0, 24, 800, 760, 40, 460, 1000, 950);
        }
        return canvas;
      }
      function finishPicture() {
        ready = true;
        if (!card || closed || page.parentNode !== stage) return;
        drawPicture(card);
        share({ animal: function () { return drawPicture(animalCard(status, state, true)); } });
      }
      picture.onload = picture.onerror = finishPicture;
      picture.src = 'assets/wrapped-animals/' + status.key + '.webp';
      var kicker = text(page, 'wx-kicker', 'Tu estado musical está aquí dentro', 0);
      var chest = add(page, 'div', 'wx-chest');
      chest.setAttribute('aria-hidden', 'true');
      chest.innerHTML = chestArt();
      var phase = function (name) { return function () { chest.classList.add(name); }; };
      sequence(page, 'Abrir el cofre', [[850, phase('is-unlocked')], [1300, phase('is-open')],
        [2720, phase('is-leaving')]], { at: 3080, run: function () {
        kicker.textContent = state.name;
        page.classList.add('is-animal');
        card = animalCard(status, state);
        page.insertBefore(card, chest);
        if (ready) finishPicture();
      } });
    }

    // ---------- Compartir ----------

    // Cada historia dice qué se vería en su imagen; sin nada, no hay botón.
    function share(value) {
      spec = value;
      if (shareButton) shareButton.hidden = !value;
    }

    function rankedRows(kind, items) {
      return items.slice(0, 5).map(function (item, position) {
        return { rank: position + 1, kind: kind, item: item, name: nameOf(kind, item),
          detail: kind === 'artists' ? '' : item.artist };
      });
    }

    // La vista previa se pone encima: al volver, la historia sigue como estaba.
    function preview(paint, shape, file) {
      var open = stage.querySelector('.wx-sheet');
      if (open) open.remove();
      panel = true;
      var sheet = add(stage, 'div', 'wx-sheet');
      var view = add(sheet, 'div', 'wx-page is-list');
      var status = add(view, 'p', 'wx-kicker', 'Preparando la imagen…');
      status.setAttribute('role', 'status');
      var backButton = action(view, 'Volver', closeSheet, 'is-quiet');
      paint().then(function (canvas) {
        if (closed || !sheet.parentNode) return;
        status.textContent = shape === 'square' ? 'Formato cuadrado' : 'Formato vertical';
        canvas.className = 'wx-canvas is-' + shape;
        view.insertBefore(canvas, backButton);
        var buttons = node('div', 'wx-actions');
        view.insertBefore(buttons, backButton);
        function run(task, done) {
          return function () {
            Promise.resolve(task(canvas, file)).then(function () {
              if (done) status.textContent = done;
            }, function () { status.textContent = 'No se pudo. Inténtalo otra vez.'; });
          };
        }
        var native = root.SonarisWrappedCard.canShare();
        var first = native ? action(buttons, 'Compartir', run(root.SonarisWrappedCard.share), 'is-main') : null;
        var save = action(buttons, 'Descargar', run(root.SonarisWrappedCard.download, 'Imagen guardada'),
          native ? '' : 'is-main');
        (first || save).focus({ preventScroll: true });
      }, function () { status.textContent = 'No se pudo crear la imagen.'; });
      backButton.focus({ preventScroll: true });
    }

    function closeSheet() {
      var sheet = stage.querySelector('.wx-sheet');
      if (sheet) sheet.remove();
      panel = false;
      if (shareButton) shareButton.focus({ preventScroll: true });
    }

    function shareStory() {
      if (!spec || panel) return;
      var story = { year: data.year };
      Object.keys(spec).forEach(function (key) { story[key] = spec[key]; });
      var name = 'sonaris-wrapped-' + data.year + '-' + slides[index].type + '.png';
      preview(function () {
        if (story.animal) return Promise.resolve(story.animal());
        return root.SonarisWrappedCard.fromViewer(overlay, 'vertical', story, function () {
          return root.SonarisWrappedCard.renderStory(story, urlOf, logoUrl, null);
        });
      }, 'vertical', name);
    }

    // ---------- Resumen para compartir ----------

    function summary(page) {
      var Card = root.SonarisWrappedCard;
      var genre = data.genres && data.genres.items && data.genres.items[0];
      var numbers = {
        year: data.year,
        artists: (data.top_artists || []).slice(0, 5),
        songs: (data.top_tracks || []).slice(0, 5),
        minutes: Math.floor(data.listened_seconds / 60),
        genre: genre ? genre.name : ''
      };
      var sheet = rise(add(page, 'div', 'wx-summary'), 0);
      var head = add(sheet, 'div', 'wx-summary-head');
      var logo = add(head, 'img', 'wx-summary-logo');
      logo.alt = 'Sonaris';
      logo.src = logoUrl;
      add(head, 'p', 'wx-summary-brand', 'SONARIS KV · WRAPPED ' + data.year);
      gallery(sheet, 'artists', numbers.artists, 'is-lineup');
      var columns = add(sheet, 'div', 'wx-summary-columns');
      [['Top artistas', 'artists', numbers.artists], ['Top canciones', 'tracks', numbers.songs]]
        .forEach(function (column) {
          var half = add(columns, 'div', 'wx-summary-top');
          add(half, 'p', 'wx-summary-label', column[0]);
          var list = add(half, 'ol', '');
          column[2].forEach(function (item, position) {
            var row = add(list, 'li', '');
            add(row, 'b', '', String(position + 1));
            add(row, 'span', '', nameOf(column[1], item));
          });
        });
      var figures = add(sheet, 'div', 'wx-summary-columns');
      [['Minutos', number(numbers.minutes)], ['Género top', numbers.genre]].forEach(function (figure) {
        if (!figure[1]) return;
        var half = add(figures, 'div', 'wx-summary-figure');
        add(half, 'p', 'wx-summary-label', figure[0]);
        add(half, 'strong', '', figure[1]);
      });
      if (Card && !data.preview) {
        var shapes = add(page, 'div', 'wx-actions');
        [['vertical', 'Imagen vertical', 'is-main'], ['square', 'Imagen cuadrada', '']].forEach(function (choice) {
          action(shapes, choice[1], function () {
            preview(function () {
              return Card.fromViewer(overlay, choice[0], numbers, function () {
                return Card.render(numbers, urlOf, choice[0], logoUrl);
              });
            }, choice[0],
              'sonaris-wrapped-' + data.year + (choice[0] === 'square' ? '-cuadrada' : '') + '.png');
          }, choice[2]);
        });
      }
      action(page, 'Ver otra vez', function () { go(0); }, 'is-quiet');
    }

    // ---------- Historias ----------

    // Una cifra enorme que, con muchos dígitos, encoge para caber.
    function giant(page, value) {
      var big = add(page, 'p', 'wx-giant');
      big.style.setProperty('--fit', Math.min(1, 3.8 / number(value).length).toFixed(2));
      return big;
    }

    var RENDERERS = {
      empty: function (page) {
        text(page, 'wx-title', 'Sin escuchas en ' + data.year);
        text(page, 'wx-artist', 'Cuando escuches música aparecerá aquí tu año.');
      },
      intro: function (page) {
        text(page, 'wx-kicker', 'Sonaris presenta', 0);
        decorativeGallery(page, 0, 3, 'is-sleeves');
        var hello = add(page, 'h2', 'wx-hello');
        add(hello, 'span', '', 'Hola,');
        var name = add(hello, 'b', '');
        Array.from(String(options.userName || 'melómano')).forEach(function (letter, position) {
          var piece = add(name, 'i', '', letter);
          piece.style.animationDelay = (0.35 + Math.min(position, 16) * 0.055) + 's';
        });
        name.style.setProperty('--fit', fit(options.userName || '', 7));
        add(name, 'i', '', '.');
        text(page, 'wx-welcome', 'Bienvenido al', 5);
        var year = text(page, 'wx-year', '', 6);
        add(year, 'span', '', 'WRAPPED ');
        year.appendChild(document.createTextNode(String(data.year)));
        equalizer(page, 24);
        var note = text(page, 'wx-artist', 'Ya hemos contado cada canción y cada minuto.\n¿Cómo crees que ha sonado tu año?', 9);
        refit = function () { shrinkToFit(page, note); };
        refit();
      },
      first: function (page, slide) {
        var song = slide.song;
        backdrop('tracks', song);
        var when = new Date(song.started_at);
        text(page, 'wx-kicker', 'Todo empezó con esta', 0);
        var date = rise(add(page, 'p', 'wx-date'), 1);
        add(date, 'strong', '', String(when.getDate()));
        add(date, 'span', '', when.toLocaleDateString('es-ES', { month: 'long' }) + ' · ' +
          when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
        var disc = add(page, 'div', 'wx-record is-sliding');
        add(disc, 'span', 'wx-vinyl');
        disc.appendChild(picture('tracks', song));
        text(page, 'wx-title', song.title, 6);
        text(page, 'wx-artist', song.artist, 7);
        text(page, 'wx-hint', 'La primera canción de ' + data.year + ' que guardó Sonaris', 8);
        share({ kicker: 'Mi año empezó con esta', vinyl: true, image: { kind: 'tracks', item: song }, title: song.title,
          subtitle: song.artist,
          note: when.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) });
      },
      minutes: function (page, slide) {
        backdrop('tracks', (data.top_tracks || [])[6] || data.first_listen);
        var minutes = Math.floor(slide.seconds / 60);
        text(page, 'wx-kicker', 'Has escuchado', 0);
        countUp(giant(page, minutes), minutes, 3200);
        text(page, 'wx-title is-medium', plural(minutes, 'minuto', 'minutos') + ' de música', 2);
        equalizer(page, 32).classList.add('is-tall');
        share({ kicker: 'He escuchado', hero: number(minutes),
          title: plural(minutes, 'minuto', 'minutos') + ' de música',
          pill: minutes < 60 ? '' : number(Math.floor(minutes / 60)) + ' h ' + (minutes % 60) + ' min' });
        if (minutes < 60) return;
        var total = rise(add(page, 'p', 'wx-pill'), 0);
        total.style.animationDelay = still ? '0s' : '3.2s';
        add(total, 'strong', '', number(Math.floor(minutes / 60)) + ' h ' + (minutes % 60) + ' min');
        if (minutes >= 1440) {
          add(total, 'span', '', ' · ' + (minutes / 1440).toFixed(1).replace('.', ',') + ' días sin parar');
        }
      },
      age: function (page, slide) {
        var age = slide.age;
        text(page, 'wx-kicker', 'Tu edad musical', 0);
        if (age.age === null) {
          text(page, 'wx-title', 'Aún no se puede saber', 1);
          text(page, 'wx-artist', age.pending_artists
            ? 'Sonaris está buscando los discos de ' + age.pending_artists +
              plural(age.pending_artists, ' artista', ' artistas') + '. Vuelve en unos minutos.'
            : 'Faltan fechas fiables en demasiadas de tus canciones, y Sonaris no se las inventa.', 2);
          return;
        }
        var dial = add(page, 'div', 'wx-dial');
        dial.style.setProperty('--turn', Math.min(1, age.age / 60));
        add(dial, 'span', 'wx-dial-ring');
        countUp(add(dial, 'strong', ''), age.age, 2600);
        add(dial, 'span', '', plural(age.age, 'año', 'años'));
        text(page, 'wx-artist', 'Escuchas como alguien de ' + age.age + plural(age.age, ' año', ' años') + '.', 3);
        // Los tres años son medias ponderadas, sin identificar a los artistas.
        var milestones = [
          { year: age.debut_year, name: 'Debut de artistas' },
          { year: age.release_year, name: 'Lanzamiento de canciones' },
          { year: age.latest_year, name: 'Últimos álbumes' }
        ].filter(function (point) { return point.year; });
        if (milestones.length) {
          var timeline = add(page, 'div', 'wx-timeline');
          add(timeline, 'strong', 'wx-timeline-title', 'Años medios');
          milestones.forEach(function (point, position) {
            var entry = rise(add(timeline, 'p', ''), 4 + position);
            add(entry, 'b', '', String(point.year));
            add(entry, 'span', '', point.name);
          });
        }
        text(page, 'wx-hint', 'Ponderado por escuchas · calculado con el ' + Math.round(age.coverage * 100) +
          ' % de ellas · fechas según MusicBrainz y tu biblioteca', 10);
        share({ kicker: 'Mi edad musical', hero: String(age.age), title: plural(age.age, 'año', 'años'),
          subtitle: milestones.length ? 'Años medios' : '',
          rows: milestones.map(function (point) {
            return { name: point.name, detail: String(point.year) };
          }) });
      },
      genres: function (page, slide) {
        var genres = slide.genres;
        backdrop('tracks', (data.top_tracks || [])[7]);
        text(page, 'wx-kicker', 'Has viajado por', 0);
        countUp(giant(page, genres.count), genres.count, 2200);
        text(page, 'wx-title is-medium', plural(genres.count, 'género distinto', 'géneros distintos'), 2);
        var cloud = add(page, 'div', 'wx-cloud');
        share({ kicker: 'He viajado por', hero: number(genres.count),
          title: plural(genres.count, 'género distinto', 'géneros distintos'),
          chips: genres.items.slice(0, 10).map(function (genre) { return genre.name; }) });
        var visibleGenres = genres.items.slice(0, 14);
        var letters = visibleGenres.reduce(function (sum, genre) { return sum + String(genre.name).length; }, 0);
        if (letters > 240) cloud.classList.add('is-dense');
        var most = genres.items[0].listen_count;
        visibleGenres.forEach(function (genre, position) {
          var tag = rise(add(cloud, 'span', 'is-' + (position % 4), genre.name), 3 + position * 0.7);
          var weight = 3.4 + 5 * genre.listen_count / Math.max(1, most);
          var limit = Math.max(4, 140 / Math.max(1, String(genre.name).length));
          tag.style.fontSize = 'calc(var(--u) * ' + Math.min(weight, limit).toFixed(2) + ')';
        });
        if (genres.coverage < 0.995) {
          text(page, 'wx-hint', 'Según el ' + Math.round(genres.coverage * 100) +
            ' % de tus escuchas, las que tienen género en tu biblioteca', 12);
        }
        refit = function () { shrinkToFit(page, page.lastElementChild); };
        refit();
      },
      status: statusStory,
      songs: function (page, slide) {
        text(page, 'wx-kicker', 'Por tus oídos han pasado', 0);
        countUp(giant(page, slide.tracks), slide.tracks, 2800);
        text(page, 'wx-title is-medium', plural(slide.tracks, 'canción distinta', 'canciones distintas'), 2);
        decorativeGallery(page, 3, 15, 'is-wall');
        share({ kicker: 'Por mis oídos han pasado', hero: number(slide.tracks),
          title: plural(slide.tracks, 'canción distinta', 'canciones distintas'),
          pill: number(slide.plays) + plural(slide.plays, ' reproducción', ' reproducciones') });
        text(page, 'wx-pill', 'Y ' + number(slide.plays) + plural(slide.plays, ' reproducción', ' reproducciones') +
          ' en total', 6);
      },
      third: third,
      second: second,
      winner: winner,
      topsongs: function (page, slide) {
        backdrop('tracks', slide.items[0]);
        text(page, 'wx-kicker', 'La banda sonora de ' + data.year, 0);
        add(page, 'h2', 'wx-title is-medium', 'Tus canciones');
        topFive(page, 'tracks', slide.items);
        share({ ranking: 'tracks',
          rows: rankedRows('tracks', slide.items) });
      },
      playlist: playlist,
      crate: crate,
      topalbums: function (page, slide) {
        backdrop('albums', slide.items[0]);
        text(page, 'wx-kicker', 'Discos que se quedaron contigo', 0);
        add(page, 'h2', 'wx-title is-medium', 'Tus álbumes');
        topFive(page, 'albums', slide.items);
        share({ ranking: 'albums',
          rows: rankedRows('albums', slide.items) });
        playLookup(options.albumSong, slide.items[0]);
      },
      artists: artistsStory,
      farewell: function (page) {
        if (data.top_artists && data.top_artists.length) {
          gallery(page, 'artists', data.top_artists.slice(0, 5), 'is-portraits');
        } else {
          var rings = add(page, 'div', 'wx-rings');
          rings.setAttribute('aria-hidden', 'true');
          for (var ring = 0; ring < 4; ring += 1) add(rings, 'span', '').style.animationDelay = (ring * 0.7) + 's';
        }
        text(page, 'wx-title', 'Gracias por sonar con nosotros', 1);
        text(page, 'wx-artist', (options.userName ? options.userName + ', ¿qué' : '¿Qué') +
          ' canción te llevarás de ' + data.year + '?', 5);
        text(page, 'wx-artist', 'Nos vemos en la próxima canción.', 10);
        equalizer(page, 24).classList.add('is-calm');
        text(page, 'wx-year is-small', 'SONARIS', 13);
      },
      summary: summary
    };

    var DURATIONS = { intro: 9, first: 10, minutes: 11, age: 15, genres: 12, status: 14, songs: 9, third: 13,
      second: 13, winner: 18, farewell: 11 };

    function render() {
      var slide = slides[index];
      timers.forEach(function (timer) { root.clearInterval(timer); });
      timers = [];
      panel = false;
      share(null);
      clearEffects();
      stage.textContent = '';
      stage.className = 'wx-stage';
      frame.className = 'wx-frame';
      frame.style.removeProperty('--c1');
      frame.setAttribute('data-story', slide.type);
      duration = still ? 0 : (DURATIONS[slide.type] || 0) * 1000;
      var page = add(stage, 'div', 'wx-page is-' + slide.type);
      if (slide.type !== 'winner' && slide.type !== 'third' && slide.type !== 'second') {
        if (tracks[index] !== null) play(tracks[index]);
      } else play('');
      if (!still) add(stage, 'div', 'wx-wipe').setAttribute('aria-hidden', 'true');
      RENDERERS[slide.type](page, slide);
    }

    function go(target) {
      panel = false;
      refit = null;
      index = Math.max(0, Math.min(slides.length - 1, target));
      elapsed = 0;
      var manual = still || !DURATIONS[slides[index].type];
      edition.textContent = ' WRAPPED ' + data.year + ' · ' + (index + 1) + '/' + slides.length;
      fills.forEach(function (fill, position) {
        segments[position].className = position === index ? 'wx-bar is-current' : 'wx-bar';
        fill.style.transform = position < index || (position === index && manual) ? 'scaleX(1)' : 'scaleX(0)';
      });
      render();
    }

    function next() {
      if (index < slides.length - 1) go(index + 1);
    }

    var tick = root.setInterval(function () {
      if (audio && asleep() && !audio.paused) audio.pause();
      if (held || panel || !duration || index >= slides.length - 1 || document.hidden) return;
      elapsed += 100;
      fills[index].style.transform = 'scaleX(' + Math.min(1, elapsed / duration) + ')';
      if (elapsed >= duration) go(index + 1);
    }, 100);

    // Como en las historias: tocar avanza o retrocede; mantener pulsado, pausa.
    var press = null;
    var wasHeld = false;
    stage.addEventListener('pointerdown', function (event) {
      if (panel || event.target.closest('button, [data-hold], .wx-scroll, canvas')) return;
      wasHeld = held;
      press = { at: Date.now(), x: event.clientX };
      setHeld(true);
    });
    function release(event) {
      if (!press) return;
      var quick = Date.now() - press.at < HOLD_MS;
      var area = stage.getBoundingClientRect();
      var backwards = press.x - area.left < area.width * 0.3;
      press = null;
      setHeld(wasHeld);
      if (quick && event.type === 'pointerup') {
        if (backwards) go(index - 1);
        else next();
      }
    }
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    function onKey(event) {
      // El resto de la aplicación no debe reaccionar mientras está abierto.
      event.stopPropagation();
      var onButton = event.target.closest && event.target.closest('button');
      if (event.key === 'Escape') {
        if (stage.querySelector('.wx-sheet')) closeSheet();
        else if (panel) closePanel();
        else close();
      } else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === ' ' && !onButton) setHeld(!held);
      else return;
      event.preventDefault();
    }
    root.addEventListener('keydown', onKey, true);

    function close() {
      if (closed) return;
      closed = true;
      root.clearInterval(tick);
      timers.forEach(function (timer) { root.clearInterval(timer); });
      root.removeEventListener('keydown', onKey, true);
      root.removeEventListener('resize', measure);
      root.removeEventListener('pointerup', release);
      root.removeEventListener('pointercancel', release);
      if (audio) {
        audio.ontimeupdate = null;
        audio.onloadedmetadata = null;
        audio.onended = null;
        audio.pause();
        audio.removeAttribute('src');
      }
      overlay.remove();
      if (shell) shell.removeAttribute('inert');
      // Si el temporizador venció durante las historias, la música no vuelve.
      if (typeof resumePlayer === 'function' && !asleep()) resumePlayer();
      if (opener && opener.focus) opener.focus();
      if (options.onClose) options.onClose();
    }

    go(0);
    closeButton.focus();
    return { close: close };
  }

  root.SonarisWrappedStories = { decorativeCovers: decorativeCovers, open: open, savePlaylist: savePlaylist, buildSlides: buildSlides, soundtrack: soundtrack, reason: reason,
    states: CHEST_STATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedStories;
})(typeof globalThis !== 'undefined' ? globalThis : this);
