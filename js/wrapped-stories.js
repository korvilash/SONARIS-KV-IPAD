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
    fiel: { name: 'Lobo Fiel', motto: 'Siempre con tu manada.', accent: '#dcff25' },
    superfan: { name: 'Perro Incondicional', motto: 'Tu artista favorito es tu mundo.', accent: '#ff577a' },
    bucle: { name: 'Loro Repetidor', motto: 'Otra vez, y otra, y otra.', accent: '#25e8e2' },
    albumero: { name: 'Búho Melómano', motto: 'Cada disco merece su tiempo.', accent: '#ffdf13' },
    explorador: { name: 'Zorro Explorador', motto: 'Siempre detrás de nuevos sonidos.', accent: '#76f598' },
    estrenos: { name: 'Guepardo Cazaestrenos', motto: 'Llegas antes que nadie.', accent: '#ff549d' },
    nostalgico: { name: 'Elefante Nostálgico', motto: 'Hay canciones que nunca se olvidan.', accent: '#ffa584' },
    eclectico: { name: 'Camaleón Musical', motto: 'Todos los géneros son tu color.', accent: '#ceff26' },
    coleccionista: { name: 'Ardilla Coleccionista', motto: 'Cada canción es un pequeño tesoro.', accent: '#19d5ff' },
    incansable: { name: 'Hormiga Incansable', motto: 'Día tras día, canción tras canción.', accent: '#ffed07' },
    noctambulo: { name: 'Murciélago Nocturno', motto: 'Cuando todos duermen, tú le das al play.', accent: '#6bd7ff' },
    madrugador: { name: 'Gallo Madrugador', motto: 'El día empieza con música.', accent: '#ff9e22' },
    finde: { name: 'Delfín Festivo', motto: 'El fin de semana es tu escenario.', accent: '#ff58b0' },
    equilibrio: { name: 'Panda Equilibrado', motto: 'Un poco de todo, a tu ritmo.', accent: '#78ffba' },
    estreno: { name: 'Pollito Debutante', motto: 'Tu aventura musical acaba de empezar.', accent: '#ffdf1e' }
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
      slides.push({ type: 'playlist', items: songs.slice(0, 20) });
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
  function reason(status) {
    var m = status.metrics;
    var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
    return {
      fiel: 'El ' + percent(m.top_artists_share) + ' de tus escuchas fue para tus cinco artistas favoritos.',
      superfan: 'El ' + percent(m.top_artist_share) + ' de todo lo que sonó fue de un mismo artista.',
      bucle: 'El ' + percent(m.repeat_share) + ' de las veces volviste a una canción que ya había sonado.',
      albumero: 'El ' + percent(m.album_share) + ' de las veces seguiste con otra canción del mismo disco.',
      explorador: 'El ' + percent(m.new_artists_share) + ' de tus artistas eran nuevos para ti este año.',
      estrenos: 'El ' + percent(m.fresh_share) + ' de lo que escuchaste acababa de salir.',
      nostalgico: 'El ' + percent(m.old_share) + ' de tus escuchas tiene quince años o más.',
      eclectico: number(m.genres || 0) + ' géneros distintos y ninguno manda: te va todo.',
      coleccionista: number(m.tracks || 0) + ' canciones distintas. Casi nunca te quedas en la misma.',
      incansable: 'Música el ' + percent(m.days_share) + ' de los días, ' + number(m.minutes_per_day || 0) +
        ' minutos en cada uno.',
      noctambulo: 'El ' + percent(m.night_share) + ' de tus escuchas fue entre medianoche y las seis.',
      madrugador: 'El ' + percent(m.morning_share) + ' de tus escuchas fue antes de las diez de la mañana.',
      finde: 'El ' + percent(m.weekend_share) + ' de tu música sonó en sábado o domingo.',
      equilibrio: 'Repites lo que te gusta sin dejar de moverte: ni un extremo ni otro.',
      estreno: 'Todavía hay pocas escuchas para encasillarte. El año que viene lo sabremos.'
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
    var pool = [];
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

    var shareButton = root.SonarisWrappedCard ? control('Compartir esta historia', '', shareStory) : null;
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

    function urlOf(kind, item) {
      var key = kind + '\n' + nameOf(kind, item) + '\n' + (item.artist || '');
      if (!urls[key]) {
        urls[key] = options.coverUrl ? Promise.resolve(options.coverUrl(kind, item)).catch(function () {
          delete urls[key];
          return null;
        }) : Promise.resolve(null);
      }
      return urls[key];
    }

    // Hasta que llega la portada (o si no existe) se ve la inicial.
    function picture(kind, item, className) {
      var holder = node('span', 'wx-art ' + (className || ''));
      add(holder, 'i', '', Array.from(String(nameOf(kind, item) || '?'))[0].toUpperCase());
      urlOf(kind, item).then(function (url) {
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
    function backdrop(kind, item) {
      if (!item) return;
      var layer = effect('wx-photo');
      layer.setAttribute('aria-hidden', 'true');
      layer.appendChild(picture(kind, item));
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

    function poolImage(position) {
      var image = node('span', 'wx-art');
      if (pool.length) {
        var picture = add(image, 'img', '');
        picture.alt = '';
        picture.src = pool[position % pool.length];
      }
      return image;
    }

    // Portadas de relleno para las búsquedas: las del año y algunas de la biblioteca.
    (data.top_tracks || []).slice(0, 20).forEach(function (song) {
      urlOf('tracks', song).then(function (url) {
        if (url && pool.indexOf(url) < 0) pool.push(url);
      });
    });
    if (options.covers) {
      options.covers().then(function (images) {
        images.forEach(function (image) { if (image.src) pool.push(image.src); });
      }).catch(function () { /* Bastan las del año. */ });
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
      var list = add(parent, 'ol', 'wx-list');
      items.forEach(function (item, position) {
        var row = rise(add(list, 'li', 'wx-row'), Math.min(position + 1, 8) * 0.5);
        add(row, 'span', 'wx-rank', String(position + 1));
        row.appendChild(picture(kind, item, kind === 'artists' ? 'is-round' : ''));
        var copy = add(row, 'span', 'wx-row-copy');
        add(copy, 'strong', '', nameOf(kind, item));
        if (kind !== 'artists') add(copy, 'span', '', item.artist);
        if (counts) add(row, 'span', 'wx-row-count', number(item.listen_count));
      });
      return list;
    }

    // La lista completa se abre encima de la historia.
    function showList(title, kind, items) {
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
      for (var lane = 0; lane < 3; lane += 1) {
        var strip = add(add(album, 'div', 'wx-lane is-' + lane), 'div', 'wx-strip');
        for (var card = 0; card < 12; card += 1) {
          var sticker = poolImage(lane * 4 + card % 6);
          strip.appendChild(sticker);
          cards.push(sticker);
        }
      }
      var steps = [];
      for (var flash = 0; flash < 14; flash += 1) {
        (function (turn) {
          steps.push([500 + turn * 170 + turn * turn * 9, function () {
            cards.forEach(function (item) { item.classList.remove('is-lit'); });
            cards[(turn * 17 + 5) % cards.length].classList.add('is-lit');
          }]);
        })(flash);
      }
      sequence(page, 'Descubrir la número 3', steps, { at: 5000, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu tercera canción más escuchada', 0);
        var sticker = add(page, 'div', 'wx-sticker');
        sticker.appendChild(picture('tracks', slide.song));
        add(sticker, 'span', 'wx-sticker-tag', 'CROMO N.º 3');
        songPlate(page, slide);
        shareSong(slide, 'Mi tercera canción más escuchada');
        play(slide.song.track_id);
      } });
    }

    // 2: un sonar que va apagando portadas hasta dejar una.
    function second(page, slide) {
      text(page, 'wx-kicker', 'Solo queda una por encima. ¿Quién es la segunda?', 0);
      var radar = add(page, 'div', 'wx-radar');
      add(radar, 'span', 'wx-sweep');
      var dots = [];
      for (var dot = 0; dot < 10; dot += 1) {
        var echo = poolImage(dot + 3);
        var angle = dot * 2.4;
        var reach = 22 + (dot % 3) * 12;
        echo.style.left = (50 + Math.cos(angle) * reach) + '%';
        echo.style.top = (50 + Math.sin(angle) * reach) + '%';
        radar.appendChild(echo);
        dots.push(echo);
      }
      var core = add(radar, 'span', 'wx-core', '?');
      var steps = dots.map(function (echo, position) {
        return [900 + position * 330, function () { echo.classList.add('is-gone'); }];
      });
      sequence(page, 'Descubrir la número 2', steps, { at: 4900, run: function () {
        page.textContent = '';
        text(page, 'wx-kicker', 'Tu segunda canción más escuchada', 0);
        var disc = add(page, 'div', 'wx-record');
        add(disc, 'span', 'wx-vinyl');
        disc.appendChild(picture('tracks', slide.song));
        songPlate(page, slide);
        shareSong(slide, 'Mi segunda canción más escuchada');
        play(slide.song.track_id);
      } });
      return core;
    }

    // 1: sala a oscuras, 3-2-1, destello y la portada a toda pantalla.
    function winner(page, slide) {
      frame.classList.add('is-cinema');
      text(page, 'wx-kicker', 'Y la que no pudiste soltar…', 0);
      var count = add(page, 'p', 'wx-countdown', '');
      play('');
      var steps = [3, 2, 1].map(function (value, position) {
        return [1400 + position * 1000, function () {
          count.textContent = String(value);
          count.classList.remove('is-beat');
          void count.offsetWidth;
          count.classList.add('is-beat');
        }];
      });
      sequence(page, 'Descubrir tu número 1', steps, { at: 4500, run: function () {
        page.textContent = '';
        frame.classList.remove('is-cinema');
        var scene = effect('wx-scene');
        scene.setAttribute('aria-hidden', 'true');
        scene.appendChild(picture('tracks', slide.song));
        if (!still) effect('wx-flash');
        urlOf('tracks', slide.song).then(tint);
        text(page, 'wx-kicker', 'Tu canción número 1 de ' + data.year, 0);
        var crown = add(page, 'div', 'wx-champion');
        add(crown, 'span', 'wx-rays');
        crown.appendChild(picture('tracks', slide.song));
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
      add(strip, 'em', '', 'ARTISTA N.º ' + rank);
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
        share({ card: { item: artist, rank: rank }, kicker: 'Mi artista n.º ' + rank });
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
      share({ kicker: 'Mi playlist del año', title: name,
        covers: slide.items.slice(0, 5).map(function (song) { return { kind: 'tracks', item: song }; }),
        rows: rankedRows('tracks', slide.items) });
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

    // Dibujo propio: cofre de nogal con herrajes de latón, tapa abovedada, terciopelo y tesoro.
    function chestArt() {
      var gradient = function (id, stops, across) {
        return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (across ? 1 : 0) + '" y2="' + (across ? 0 : 1) + '">' +
          stops.map(function (stop) { return '<stop offset="' + stop[0] + '" stop-color="' + stop[1] + '"/>'; }).join('') +
          '</linearGradient>';
      };
      var radial = function (id, stops, at) {
        return '<radialGradient id="' + id + '"' + (at || '') + '>' +
          stops.map(function (stop) {
            return '<stop offset="' + stop[0] + '" stop-color="' + stop[1] + '" stop-opacity="' +
              (stop[2] === undefined ? 1 : stop[2]) + '"/>';
          }).join('') + '</radialGradient>';
      };
      var path = function (d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '" ' + (extra || '') + '/>'; };
      var brass = 'stroke="#4a2c05" stroke-width="1.4"';
      var grain = function (top, bottom) {
        var lines = '';
        for (var line = 0; line < 22; line += 1) {
          lines += 'M' + (36 + line * 53 % 128) + ' ' + (top + line * 37 % (bottom - top)) + 'q' + (9 + line % 5 * 3) + ' ' +
            (line % 2 ? 2.4 : -2.4) + ' ' + (22 + line % 7 * 6) + ' 0';
        }
        return path(lines, 'none', 'stroke="#1d0b03" stroke-width="1" opacity=".5"');
      };
      var rivet = function (x, y) {
        return '<circle cx="' + x + '" cy="' + (y + 0.8) + '" r="3.2" fill="#2a1602" opacity=".7"/>' +
          '<circle cx="' + x + '" cy="' + y + '" r="2.9" fill="url(#wxcStud)"/>';
      };
      var band = function (x, y, height) {
        var studs = '';
        for (var at = y + 7; at < y + height - 3; at += 17) studs += rivet(x + 8, at);
        return '<rect x="' + x + '" y="' + y + '" width="16" height="' + height + '" fill="url(#wxcBrass)" ' + brass + '/>' +
          path('M' + (x + 3) + ' ' + y + 'v' + height, 'none', 'stroke="#fff6c8" stroke-width="1.4" opacity=".7"') + studs;
      };
      var coin = function (x, y, turn) {
        return '<g transform="rotate(' + turn + ' ' + x + ' ' + y + ')">' +
          '<ellipse cx="' + x + '" cy="' + (y + 2.2) + '" rx="10" ry="5.6" fill="#7a4d06"/>' +
          '<ellipse cx="' + x + '" cy="' + y + '" rx="10" ry="5.6" fill="url(#wxcCoin)" stroke="#8a5a08" stroke-width=".8"/>' +
          '<ellipse cx="' + x + '" cy="' + y + '" rx="6.4" ry="3.3" fill="none" stroke="#a86d0c" stroke-width=".8"/></g>';
      };
      var coins = '';
      for (var i = 0; i < 40; i += 1) {
        var x = 52 + i * 41 % 136;
        var heap = Math.max(6, Math.round(24 - Math.abs(x - 120) / 4));
        coins += coin(x, 104 - i * 17 % heap - i % 3 * 2, i * 23 % 40 - 20);
      }
      var gem = function (x, y, size, color) {
        return path('M' + (x - size) + ' ' + y + 'l' + size * 0.45 + ' ' + -size * 0.7 + 'h' + size * 1.1 + 'l' + size * 0.45 +
          ' ' + size * 0.7 + 'l' + -size + ' ' + size * 1.1 + 'Z', color, 'stroke="#fff" stroke-width=".9"') +
          path('M' + (x - size) + ' ' + y + 'h' + size * 2 + 'M' + (x - size * 0.55) + ' ' + (y - size * 0.7) + 'L' + x + ' ' +
            (y + size * 1.1) + 'L' + (x + size * 0.55) + ' ' + (y - size * 0.7), 'none',
            'stroke="#fff" stroke-width=".7" opacity=".75"');
      };
      // Voluta de filigrana; `side` -1 la refleja.
      var scroll = function (x, y, side) {
        var d = 'M' + x + ' ' + y + 'c' + 14 * side + ' -2 ' + 18 * side + ' 8 ' + 10 * side + ' 12c' + -7 * side + ' 3 ' +
          -11 * side + ' -5 ' + -4 * side + ' -7M' + x + ' ' + y + 'c' + 10 * side + ' -12 ' + 24 * side + ' -9 ' +
          26 * side + ' 0';
        return path(d, 'none', 'stroke="#3a2002" stroke-width="3.4" stroke-linecap="round"') +
          path(d, 'none', 'stroke="url(#wxcRail)" stroke-width="1.8" stroke-linecap="round"');
      };
      var jewel = function (x, y, r, color) {
        return '<circle cx="' + x + '" cy="' + y + '" r="' + (r + 2) + '" fill="url(#wxcStud)" stroke="#4a2c05"/>' +
          '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '"/>' +
          '<circle cx="' + (x - r * 0.35) + '" cy="' + (y - r * 0.35) + '" r="' + r * 0.32 + '" fill="#fff" opacity=".9"/>';
      };
      var note = function (x, y, color) {
        var stem = 'M' + (x + 4.6) + ' ' + y + 'v-15q7 1 9 8';
        return path(stem, 'none', 'stroke="#4a2c05" stroke-width="4.4" stroke-linecap="round"') +
          path(stem, 'none', 'stroke="' + color + '" stroke-width="2.4" stroke-linecap="round"') +
          '<ellipse cx="' + x + '" cy="' + (y + 1) + '" rx="5.4" ry="4" fill="' + color + '" stroke="#4a2c05"/>';
      };
      var crown = path('M88 80l-4-30 13 12 9-20 9 20 13-12-4 30Z', 'url(#wxcBrass)', 'stroke="#4a2c05" stroke-width="1.6"') +
        '<rect x="87" y="76" width="38" height="9" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        jewel(84, 49, 2.4, '#ff4f78') + jewel(106, 40, 2.8, '#4fe0ff') + jewel(128, 49, 2.4, '#ff4f78') +
        jewel(106, 80.5, 2.2, '#7ee04a');
      var record = '<circle cx="170" cy="70" r="25" fill="url(#wxcCoin)" stroke="#7a4d06" stroke-width="1.6"/>' +
        '<circle cx="170" cy="70" r="19" fill="none" stroke="#a86d0c"/><circle cx="170" cy="70" r="14" fill="none" stroke="#a86d0c"/>' +
        '<circle cx="170" cy="70" r="8" fill="#a4245c" stroke="#4a2c05"/><circle cx="170" cy="70" r="2" fill="#fff6cf"/>' +
        path('M153 60q6-12 18-13', 'none', 'stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8"');
      var spill = coin(44, 104, -18) + coin(58, 106, 12) + coin(184, 105, -8) + coin(197, 103, 22) +
        coin(18, 182, -14) + coin(30, 186, 10) + coin(24, 177, 4) + coin(12, 189, 20) + coin(214, 184, -20) +
        coin(228, 188, 8) + coin(221, 178, 16) + jewel(40, 188, 3.6, '#e8397f') + jewel(204, 190, 3.2, '#38d6ef');
      var pearls = '';
      for (var p = 0; p < 17; p += 1) {
        pearls += '<circle cx="' + (150 + p * 3.4) + '" cy="' + (92 + Math.round(Math.sin(p / 5.2) * 24)) +
          '" r="2.3" fill="url(#wxcPearl)"/>';
      }

      return '<svg viewBox="0 0 240 200" aria-hidden="true"><defs>' +
        gradient('wxcWood', [[0, '#8a4a20'], [0.45, '#6b3414'], [1, '#331505']]) +
        gradient('wxcSide', [[0, '#5a2b10'], [1, '#1f0c02']]) +
        gradient('wxcDome', [[0, '#3a1806'], [0.28, '#a9622c'], [0.55, '#71391a'], [1, '#2c1204']]) +
        gradient('wxcBrass', [[0, '#7a5010'], [0.3, '#fbe39a'], [0.55, '#c8962c'], [1, '#6a420a']], true) +
        gradient('wxcRail', [[0, '#ffeeb0'], [0.45, '#d4a237'], [1, '#6d450b']]) +
        gradient('wxcVelvet', [[0, '#2c0414'], [1, '#8a1442']]) +
        radial('wxcStud', [[0, '#fff8d8'], [0.5, '#d7a63c'], [1, '#5f3b06']], ' cx=".35" cy=".3" r=".8"') +
        radial('wxcCoin', [[0, '#fffbe0'], [0.45, '#f4c445'], [1, '#a86d0c']], ' cx=".35" cy=".3" r=".9"') +
        radial('wxcPearl', [[0, '#fff'], [1, '#b9a9c9']], ' cx=".35" cy=".3" r=".8"') +
        gradient('wxcBeam', [[0, '#ffe9a000'], [1, '#fff3c4cc']]) +
        radial('wxcGlow', [[0, '#fffbe6'], [0.5, '#ffd666', 0.75], [1, '#ffd666', 0]]) +
        '</defs>' +
        '<ellipse cx="122" cy="188" rx="108" ry="10" fill="#000" opacity=".55"/>' +
        // Tapa abierta, vista por dentro.
        '<g class="wx-lid-open">' +
        path('M34 104L26 40Q28 12 62 12H178Q212 12 214 40L206 104Z', 'url(#wxcDome)', 'stroke="url(#wxcRail)" stroke-width="7"') +
        path('M47 102L40 45Q43 25 68 25H172Q197 25 200 45L193 102Z', 'url(#wxcVelvet)', 'stroke="#2a1602" stroke-width="2"') +
        path('M72 28L68 100M104 26V100M136 26V100M168 28l4 72', 'none', 'stroke="#b8316a" stroke-width="2" opacity=".55"') +
        rivet(52, 30) + rivet(188, 30) + rivet(120, 18) +
        '<circle cx="120" cy="48" r="17" fill="none" stroke="url(#wxcRail)" stroke-width="2.4"/>' +
        note(115, 56, '#f4c445') + scroll(99, 46, -1) + scroll(141, 46, 1) + '</g>' +
        '<g class="wx-treasure"><ellipse cx="120" cy="92" rx="104" ry="44" fill="url(#wxcGlow)"/>' +
        path('M52 100L8 0H232L188 100Z', 'url(#wxcBeam)', 'opacity=".7"') + record + crown + coins +
        gem(76, 84, 11, '#38d6ef') + gem(150, 78, 13, '#e8397f') + gem(116, 76, 9, '#7ee04a') + gem(178, 92, 7, '#9b6bff') +
        pearls + note(52, 52, '#ffd666') + note(196, 34, '#ff8ac8') + note(78, 22, '#6ef0ff') + '</g>' +
        // Cuerpo: frente de tres tablas y un costado en sombra.
        path('M206 104l18-10v66l-18 18Z', 'url(#wxcSide)', 'stroke="#1a0901" stroke-width="2"') +
        path('M34 104H206V172Q206 178 200 178H40Q34 178 34 172Z', 'url(#wxcWood)', 'stroke="#1a0901" stroke-width="2"') +
        grain(110, 170) +
        path('M34 128H206M34 152H206M206 128l18-11M206 152l18-13', 'none', 'stroke="#180801" stroke-width="2.4"') +
        path('M34 130H206M34 154H206', 'none', 'stroke="#c58046" stroke-width="1" opacity=".5"') +
        '<rect x="30" y="170" width="180" height="11" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        path('M210 171l16-15v8l-16 16Z', '#7a5010') +
        '<rect x="34" y="181" width="18" height="8" rx="3" fill="url(#wxcRail)"/>' +
        '<rect x="188" y="181" width="18" height="8" rx="3" fill="url(#wxcRail)"/>' +
        '<rect x="30" y="100" width="180" height="11" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        path('M210 101l16-9v9l-16 10Z', '#7a5010') +
        band(48, 110, 62) + band(176, 110, 62) +
        scroll(94, 118, -1) + scroll(146, 118, 1) + scroll(94, 158, -1) + scroll(146, 158, 1) +
        jewel(86, 175.5, 2.6, '#38d6ef') + jewel(120, 175.5, 3, '#e8397f') + jewel(154, 175.5, 2.6, '#38d6ef') +
        path('M34 112h14v6h-8v10h-6ZM206 112h-14v6h8v10h6ZM34 170h14v-6h-8v-10h-6ZM206 170h-14v-6h8v-10h6Z',
          'url(#wxcRail)', brass) +
        // Tapa cerrada: medio barril de tablas.
        '<g class="wx-lid">' +
        path('M206 102V70Q204 42 180 34l16-8q26 8 28 38v30Z', 'url(#wxcSide)', 'stroke="#1a0901" stroke-width="2"') +
        path('M34 102V74Q34 34 76 34H164Q206 34 206 74V102Z', 'url(#wxcDome)', 'stroke="#1a0901" stroke-width="2"') +
        grain(44, 92) +
        path('M37 62H203M35 80H205M48 46H192', 'none', 'stroke="#180801" stroke-width="2.2"') +
        path('M76 34l16-8h104l-16 8Z', '#8a4a20', 'stroke="#1a0901" stroke-width="1.4"') +
        band(48, 38, 58) + band(176, 38, 58) +
        '<rect x="30" y="91" width="180" height="12" rx="3" fill="url(#wxcRail)" ' + brass + '/>' +
        scroll(99, 66, -1) + scroll(141, 66, 1) +
        '<circle cx="120" cy="64" r="20" fill="url(#wxcBrass)" stroke="#4a2c05" stroke-width="1.8"/>' +
        '<circle cx="120" cy="64" r="15" fill="url(#wxcVelvet)" stroke="#4a2c05"/>' + note(115, 72, '#ffd666') +
        jewel(120, 41, 3.4, '#38d6ef') + jewel(64, 96.5, 2.8, '#e8397f') + jewel(176, 96.5, 2.8, '#e8397f') + '</g>' +
        '<path class="wx-seam" d="M34 103H206" stroke="#fff6cf" stroke-width="4" stroke-linecap="round"/>' +
        '<g class="wx-lock">' +
        path('M100 92h40v30q0 12-20 18-20-6-20-18Z', 'url(#wxcBrass)', 'stroke="#4a2c05" stroke-width="2"') +
        path('M105 97h30v24q0 8-15 13-15-5-15-13Z', 'none', 'stroke="#7a5010" stroke-width="1.2"') +
        '<circle cx="120" cy="108" r="5.6" fill="#190901"/>' + path('M117 110h6l2.4 13h-10.8Z', '#190901') +
        rivet(106, 98) + rivet(134, 98) + '</g>' +
        '<g class="wx-treasure">' + spill + '</g></svg>';
    }

    // Tres cifras que respaldan el estado: la que lo define y dos de contexto.
    function stats(status) {
      var m = status.metrics;
      var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
      var main = {
        fiel: ['top_artists_share', percent(m.top_artists_share), 'en tus 5 favoritos'],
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
    function animalCard(status, state) {
      var keys = Object.keys(CHEST_STATES);
      var strength = status.strength === undefined ? 0.5 : Math.max(0, Math.min(1, status.strength));
      var stars = 3 + Math.round(strength * 2);
      var figures = stats(status);
      var explanation = reason(status);
      var accent = state.accent;
      var canvas = node('canvas', 'wx-animal');
      canvas.width = 1080;
      canvas.height = 1920;
      canvas.textContent = state.name;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', [state.name, state.motto, explanation].concat(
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
      label('T U   A N I M A L   M U S I C A L', 540, 184, 39, '#fff', 960, true);
      var words = state.name.split(' ');
      if (state.name.length <= 12) headline(state.name, 438, 205);
      else {
        headline(words[0], 320, 105);
        headline(words[1], 450, 115);
      }
      label('♫', 540, 1100, 500, accent, 900, true);
      label(state.motto, 47, 1467, 74, '#fff', 986);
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
      function finishPicture() {
        ready = true;
        if (!card || closed || page.parentNode !== stage) return;
        if (picture.naturalWidth) {
          card.getContext('2d').drawImage(picture, 0, 24, 800, 760, 40, 460, 1000, 950);
        }
        share({ animal: card });
      }
      picture.onload = picture.onerror = finishPicture;
      picture.src = 'assets/wrapped-animals/' + status.key + '.webp';
      var kicker = text(page, 'wx-kicker', 'Tu estado musical está aquí dentro', 0);
      var chest = add(page, 'div', 'wx-chest');
      chest.setAttribute('aria-hidden', 'true');
      add(chest, 'span', 'wx-chest-aura');
      add(chest, 'span', 'wx-chest-rays');
      var art = add(chest, 'span', 'wx-chest-art');
      art.innerHTML = chestArt();
      for (var spark = 0; spark < 14; spark += 1) {
        var mote = add(chest, 'span', 'wx-spark');
        var angle = spark * 2.4;
        mote.style.setProperty('--x', (Math.cos(angle) * (24 + spark * 7 % 20)).toFixed(1));
        mote.style.setProperty('--y', (-Math.abs(Math.sin(angle)) * (22 + spark * 11 % 26) - 6).toFixed(1));
        mote.style.animationDelay = (spark % 7) * 0.13 + 's';
      }
      var phase = function (name) { return function () { chest.classList.add(name); }; };
      sequence(page, 'Abrir el cofre', [[600, phase('is-shaking')], [1900, phase('is-unlocked')],
        [2500, function () {
          chest.classList.remove('is-shaking');
          chest.classList.add('is-open');
          if (!still) effect('wx-flash is-soft');
        }]], { at: 4300, run: function () {
        chest.classList.remove('is-shaking');
        ['is-open', 'is-unlocked', 'is-gone'].forEach(function (name) { chest.classList.add(name); });
        kicker.textContent = state.name;
        page.classList.add('is-animal');
        card = animalCard(status, state);
        page.insertBefore(card, chest);
        confetti(40);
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
        if (story.animal) {
          var copy = node('canvas');
          copy.width = story.animal.width;
          copy.height = story.animal.height;
          copy.getContext('2d').drawImage(story.animal, 0, 0);
          return Promise.resolve(copy);
        }
        return root.SonarisWrappedCard.renderStory(story, urlOf, logoUrl, null);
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
      backdrop('artists', numbers.artists[0]);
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
      if (Card) {
        var shapes = add(page, 'div', 'wx-actions');
        [['vertical', 'Imagen vertical', 'is-main'], ['square', 'Imagen cuadrada', '']].forEach(function (choice) {
          action(shapes, choice[1], function () {
            preview(function () { return Card.render(numbers, urlOf, choice[0], logoUrl); }, choice[0],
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
        var covers = data.top_tracks || [];
        gallery(page, 'tracks', covers.length >= 6 ? covers.slice(3, 6) : covers.slice(0, 3), 'is-sleeves');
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
        share({ kicker: 'Mi año empezó con esta', image: { kind: 'tracks', item: song }, title: song.title,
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
        var factors = add(page, 'div', 'wx-stats');
        [[age.release_year, 'tus canciones'], [age.debut_year, 'debut de tus artistas'],
          [age.latest_year, 'su último álbum']].forEach(function (factor, position) {
          if (!factor[0]) return;
          var tile = rise(add(factors, 'p', ''), 4 + position);
          add(tile, 'strong', '', String(factor[0]));
          add(tile, 'span', '', factor[1]);
        });
        var list = add(page, 'div', 'wx-careers');
        age.artists.slice(0, 3).forEach(function (artist, position) {
          var row = rise(add(list, 'p', ''), 7 + position);
          var portrait = picture('artists', artist, 'wx-portrait');
          portrait.setAttribute('aria-hidden', 'true');
          row.appendChild(portrait);
          add(row, 'strong', '', artist.name);
          add(row, 'span', '', 'empezó en ' + artist.debut +
            (artist.latest ? ' · último álbum en ' + artist.latest : ''));
        });
        text(page, 'wx-hint', 'Ponderado por escuchas · calculado con el ' + Math.round(age.coverage * 100) +
          ' % de ellas · fechas según MusicBrainz y tu biblioteca', 10);
        share({ kicker: 'Mi edad musical', hero: String(age.age), title: plural(age.age, 'año', 'años'),
          subtitle: 'Según mis canciones, cuándo empezaron mis artistas y su último álbum',
          rows: age.artists.slice(0, 3).map(function (artist) {
            return { name: artist.name, detail: 'desde ' + artist.debut };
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
        var most = genres.items[0].listen_count;
        genres.items.slice(0, 14).forEach(function (genre, position) {
          var tag = rise(add(cloud, 'span', 'is-' + (position % 4), genre.name), 3 + position * 0.7);
          tag.style.fontSize = 'calc(var(--u) * ' + (3.4 + 5 * genre.listen_count / most).toFixed(2) + ')';
        });
        if (genres.coverage < 0.995) {
          text(page, 'wx-hint', 'Según el ' + Math.round(genres.coverage * 100) +
            ' % de tus escuchas, las que tienen género en tu biblioteca', 12);
        }
      },
      status: statusStory,
      songs: function (page, slide) {
        text(page, 'wx-kicker', 'Por tus oídos han pasado', 0);
        countUp(giant(page, slide.tracks), slide.tracks, 2800);
        text(page, 'wx-title is-medium', plural(slide.tracks, 'canción distinta', 'canciones distintas'), 2);
        var selection = (data.top_tracks || []).slice(0, 15);
        // Mezclar las columnas visualmente sin cambiar el orden del ranking.
        var wall = selection.filter(function (_, i) { return i % 2; }).concat(
          selection.filter(function (_, i) { return !(i % 2); }));
        gallery(page, 'tracks', wall, 'is-wall');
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
        rows(page, 'tracks', slide.items.slice(0, 5), false);
        share({ kicker: 'La banda sonora de mi ' + data.year, title: 'Mis canciones',
          rows: rankedRows('tracks', slide.items) });
        if (slide.items.length > 5) {
          action(page, 'Ver Top ' + slide.items.length, function () {
            showList('Tu Top ' + slide.items.length, 'tracks', slide.items);
          });
        }
      },
      playlist: playlist,
      crate: crate,
      topalbums: function (page, slide) {
        backdrop('albums', slide.items[0]);
        text(page, 'wx-kicker', 'Discos que se quedaron contigo', 0);
        add(page, 'h2', 'wx-title is-medium', 'Tus álbumes');
        var shelf = add(page, 'div', 'wx-shelf');
        slide.items.slice(0, 5).forEach(function (album, position) {
          var item = rise(add(shelf, 'div', 'wx-shelf-item is-' + position), position + 1);
          item.appendChild(picture('albums', album));
          add(item, 'span', 'wx-rank', String(position + 1));
          var copy = add(item, 'span', 'wx-row-copy');
          add(copy, 'strong', '', album.name);
          add(copy, 'span', '', album.artist);
        });
        if (slide.items.length > 5) {
          action(page, 'Ver Top ' + slide.items.length, function () {
            showList('Tus ' + slide.items.length + ' álbumes', 'albums', slide.items);
          });
        }
        share({ kicker: 'Discos que se quedaron conmigo', title: 'Mis álbumes',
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
        text(page, 'wx-artist', (options.userName ? options.userName + ', cada' : 'Cada') +
          ' canción que pusiste dejó aquí un poco de tu año.', 5);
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

  root.SonarisWrappedStories = { open: open, savePlaylist: savePlaylist, buildSlides: buildSlides, soundtrack: soundtrack, reason: reason,
    states: CHEST_STATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedStories;
})(typeof globalThis !== 'undefined' ? globalThis : this);
