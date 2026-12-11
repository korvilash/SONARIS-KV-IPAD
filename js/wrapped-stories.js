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
    fiel: { name: 'Alma Fiel', icon: 'heart', motto: 'Los tuyos, siempre.', colors: ['#ff6b8f', '#a4245c'] },
    bucle: { name: 'En Bucle', icon: 'loop', motto: 'Una vez más.', colors: ['#b98bff', '#4b2bb0'] },
    explorador: { name: 'Explorador Sonoro', icon: 'compass', motto: 'Siempre más allá.', colors: ['#4fe0b8', '#0f6a72'] },
    eclectico: { name: 'Camaleón', icon: 'prism', motto: 'De todo, y bien.', colors: ['#8ce05a', '#1d7a52'] },
    coleccionista: { name: 'Coleccionista', icon: 'records', motto: 'Casi ni una repetida.', colors: ['#6fb6ff', '#2346a8'] },
    incansable: { name: 'Incansable', icon: 'bolt', motto: 'Sin botón de pausa.', colors: ['#ffb347', '#b8461a'] },
    equilibrio: { name: 'Equilibrista', icon: 'balance', motto: 'En su justa medida.', colors: ['#5fd0e8', '#3a4fb0'] },
    estreno: { name: 'Recién Llegado', icon: 'sprout', motto: 'Esto acaba de empezar.', colors: ['#c4ee62', '#3c8a3a'] }
  };
  // Dibujos propios sobre una rejilla de 100×100.
  var ICONS = {
    heart: '<path d="M50 84C22 66 12 50 14 36c2-15 22-22 36-6 14-16 34-9 36 6 2 14-8 30-36 48z"/><path class="wx-ink" d="M24 50h14l6-14 10 28 7-14h15"/>',
    loop: '<path class="wx-line" d="M24 62c-14-14-4-36 16-30l24 36c20 8 32-16 18-30-6-6-14-7-20-5"/><path d="M58 20l18 14-22 8z"/><circle cx="30" cy="74" r="8"/>',
    compass: '<circle class="wx-line" cx="50" cy="50" r="36"/><path d="M68 30L56 56 30 70l14-26z"/><circle class="wx-hole" cx="50" cy="50" r="5"/>',
    prism: '<path d="M50 14l34 62H16z"/><path class="wx-line" d="M4 58l30-8M66 44l30-14M68 52l30-2M70 60l28 10"/>',
    records: '<circle cx="38" cy="58" r="30"/><circle class="wx-hole" cx="38" cy="58" r="9"/><circle class="wx-line" cx="62" cy="40" r="28"/><circle cx="62" cy="40" r="5"/>',
    bolt: '<path d="M58 6L22 56h22l-8 38 42-54H54z"/>',
    balance: '<path class="wx-line" d="M50 18v62M24 80h52M18 32h64"/><path d="M6 52h28c-2 12-26 12-28 0zM66 52h28c-2 12-26 12-28 0z"/><circle cx="50" cy="18" r="8"/>',
    sprout: '<path class="wx-line" d="M50 86V46"/><path d="M50 52C26 56 14 42 14 24c24-4 38 8 36 28zM50 46c-2-22 12-34 36-32 2 20-12 34-36 32z"/>'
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
    var percent = function (value) { return Math.round(value * 100) + ' %'; };
    return {
      fiel: 'El ' + percent(m.top_artists_share) + ' de tus escuchas fue para tus cinco artistas favoritos.',
      bucle: 'El ' + percent(m.repeat_share) + ' de las veces volviste a una canción que ya había sonado.',
      explorador: 'El ' + percent(m.new_artists_share || 0) + ' de tus artistas eran nuevos para ti este año.',
      eclectico: number(m.genres) + ' géneros distintos y ninguno manda: te va todo.',
      coleccionista: number(m.tracks) + ' canciones distintas. Casi nunca te quedas en la misma.',
      incansable: 'Música el ' + percent(m.days_share) + ' de los días, ' + number(m.minutes_per_day) + ' minutos en cada uno.',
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

  function icon(name) {
    var holder = node('span', 'wx-icon');
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = '<svg viewBox="0 0 100 100">' + ICONS[name] + '</svg>';
    return holder;
  }

  var creating = {};

  // options: { data, userName, extraSongs(), albumSong(album), artistSong(artist, skip), coverUrl(kind, item),
  //   covers(), logoUrl, streamUrl(id), startUrl(id, fraction), createAudio(), pausePlayer(), sleepDeadline(), createPlaylist(name, ids), onClose() }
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
    var back = add(frame, 'div', 'wx-back');
    back.setAttribute('aria-hidden', 'true');
    ['wx-blob is-a', 'wx-blob is-b', 'wx-sonar'].forEach(function (name) { add(back, 'span', name); });
    var bars = add(frame, 'div', 'wx-bars');
    var fills = slides.map(function () { return add(add(bars, 'span', 'wx-bar'), 'span', 'wx-bar-fill'); });
    var top = add(frame, 'div', 'wx-top');
    var brand = add(top, 'span', 'wx-brand', 'SONARIS');
    add(brand, 'em', '', ' WRAPPED ' + data.year);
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
      add(holder, 'i', '', String(nameOf(kind, item) || '?').charAt(0).toUpperCase());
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
        var row = rise(add(list, 'li', 'wx-row'), position < 8 ? position + 1 : 0);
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

    function songPlate(page, slide, label) {
      var plate = add(page, 'div', 'wx-plate');
      rise(add(plate, 'p', 'wx-place', '#' + slide.place), 0);
      rise(add(plate, 'h2', 'wx-title', slide.song.title), 2);
      rise(add(plate, 'p', 'wx-artist', slide.song.artist), 3);
      var count = rise(add(plate, 'p', 'wx-pill'), 4);
      add(count, 'strong', '', number(slide.song.listen_count));
      add(count, 'span', '', ' ' + plural(slide.song.listen_count, 'vez', 'veces') + (label || ''));
    }

    function shareSong(slide, kicker) {
      var count = slide.song.listen_count;
      share({ kicker: kicker, image: { kind: 'tracks', item: slide.song }, rank: '#' + slide.place,
        title: slide.song.title, subtitle: slide.song.artist,
        pill: number(count) + ' ' + plural(count, 'vez', 'veces') });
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
        songPlate(page, slide, ', ni una menos');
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
      var songs = slide.items.filter(function (song) {
        return String(song.track_id).indexOf('externo:') !== 0;
      });
      var name = PLAYLIST + data.year;
      text(page, 'wx-kicker', 'Llévate tu año puesto', 0);
      var fan = add(page, 'div', 'wx-fan');
      slide.items.slice(0, 5).forEach(function (song, position) {
        var cover = picture('tracks', song, 'is-' + position);
        fan.appendChild(cover);
      });
      text(page, 'wx-title is-medium', name, 2);
      text(page, 'wx-artist', songs.length + plural(songs.length, ' canción', ' canciones') +
        ', en el orden de tu ranking', 3);
      share({ kicker: 'Mi playlist del año', title: name,
        covers: slide.items.slice(0, 5).map(function (song) { return { kind: 'tracks', item: song }; }),
        rows: rankedRows('tracks', slide.items) });
      if (!options.createPlaylist || !songs.length) return;
      var status = add(page, 'p', 'wx-hint');
      status.setAttribute('role', 'status');
      var button = action(page, 'Crear mi playlist del año', function () {
        button.disabled = true;
        button.textContent = 'Creando…';
        status.textContent = '';
        // Una sola petición aunque se pulse varias veces o se vuelva a la historia.
        if (!creating[name]) {
          creating[name] = Promise.resolve(options.createPlaylist(name, songs.map(function (song) {
            return song.track_id;
          })));
        }
        creating[name].then(function (result) {
          delete creating[name];
          button.textContent = '✓ Guardada en tu biblioteca';
          button.classList.add('is-done');
          status.textContent = result && result.existing
            ? 'Ya tenías «' + name + '»: no se ha creado otra.'
            : '«' + name + '» ya está en tus playlists.';
          if (!(result && result.existing)) confetti(30);
        }, function () {
          delete creating[name];
          button.disabled = false;
          button.textContent = 'Reintentar';
          status.textContent = 'No se pudo crear la playlist.';
        });
      }, 'is-main');
    }

    // ---------- Cofre y estado musical ----------

    // Dibujo propio: tapa cerrada y abierta, tesoro, cuerpo de madera, herrajes y cerradura.
    function chestArt() {
      var coins = '';
      for (var i = 0; i < 16; i += 1) {
        coins += '<ellipse cx="' + (44 + i * 9) + '" cy="' + (86 - (i * 7 % 3) * 5 - (i > 3 && i < 12 ? 5 : 0)) +
          '" rx="9" ry="5.5" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="1"/>';
      }
      var rivets = '';
      [[46, 108], [46, 126], [46, 146], [174, 108], [174, 126], [174, 146]].forEach(function (at) {
        rivets += '<circle cx="' + at[0] + '" cy="' + at[1] + '" r="2.6" fill="#fff3c4"/>';
      });
      var strap = function (x) {
        return '<rect x="' + x + '" y="90" width="14" height="70" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="1.5"/>';
      };
      return '<svg viewBox="0 0 220 170" aria-hidden="true"><defs>' +
        '<linearGradient id="wxWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b4a63"/>' +
        '<stop offset="1" stop-color="#3a1438"/></linearGradient>' +
        '<linearGradient id="wxGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b0"/>' +
        '<stop offset=".5" stop-color="#eab23a"/><stop offset="1" stop-color="#a86d0c"/></linearGradient>' +
        '<radialGradient id="wxGlow"><stop offset="0" stop-color="#fffbe6"/><stop offset=".55" stop-color="#ffd666" stop-opacity=".8"/>' +
        '<stop offset="1" stop-color="#ffd666" stop-opacity="0"/></radialGradient></defs>' +
        '<g class="wx-lid-open"><path d="M32 90 24 30Q26 8 54 8H166Q194 8 196 30L188 90Z" fill="url(#wxWood)" stroke="url(#wxGold)" stroke-width="6"/>' +
        '<path d="M44 88 38 34Q40 20 60 20H160Q180 20 182 34L176 88Z" fill="#5c0f33"/>' +
        '<path d="M70 24 66 86M110 22V86M150 24l4 62" stroke="#7d1a47" stroke-width="3" fill="none"/></g>' +
        '<g class="wx-treasure"><ellipse cx="110" cy="84" rx="92" ry="34" fill="url(#wxGlow)"/>' + coins +
        '<path d="M70 70l9-11 9 11-9 13z" fill="#6ef0ff" stroke="#fff" stroke-width="1.5"/>' +
        '<path d="M134 66l10-12 10 12-10 14z" fill="#ff7ab6" stroke="#fff" stroke-width="1.5"/>' +
        '<path d="M104 64l7-9 7 9-7 10z" fill="#b6ff6e" stroke="#fff" stroke-width="1.2"/></g>' +
        '<path d="M30 90H190V146Q190 160 176 160H44Q30 160 30 146Z" fill="url(#wxWood)" stroke="url(#wxGold)" stroke-width="5"/>' +
        '<path d="M34 117H186M34 139H186" stroke="#2a0d2b" stroke-width="2" opacity=".7"/>' +
        '<rect x="28" y="87" width="164" height="10" rx="4" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="1.5"/>' +
        strap(39) + strap(167) + rivets +
        '<g class="wx-lid"><path d="M30 90V70Q30 34 70 34H150Q190 34 190 70V90Z" fill="url(#wxWood)" stroke="url(#wxGold)" stroke-width="5"/>' +
        '<path d="M36 70H184M48 52H172" stroke="#2a0d2b" stroke-width="2" opacity=".6"/>' +
        '<path d="M39 90V56q4-12 14-17V90zM167 90V39q10 5 14 17V90z" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="1.5"/>' +
        '<rect x="28" y="80" width="164" height="11" rx="4" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="1.5"/></g>' +
        '<path class="wx-seam" d="M32 91H188" stroke="#fff6cf" stroke-width="4" stroke-linecap="round"/>' +
        '<g class="wx-lock"><rect x="94" y="80" width="32" height="36" rx="8" fill="url(#wxGold)" stroke="#8a5a08" stroke-width="2"/>' +
        '<circle cx="110" cy="94" r="5.5" fill="#3a1438"/><path d="M107 96h6l2 12h-10z" fill="#3a1438"/></g></svg>';
    }

    // Tres cifras que respaldan el estado: la que lo define y dos de contexto.
    function stats(status) {
      var m = status.metrics;
      var percent = function (value) { return Math.round((value || 0) * 100) + ' %'; };
      var main = {
        fiel: ['top_artists_share', percent(m.top_artists_share), 'en tus 5 favoritos'],
        bucle: ['repeat_share', percent(m.repeat_share), 'repetidas'],
        explorador: ['new_artists_share', percent(m.new_artists_share), 'artistas nuevos'],
        eclectico: ['genres', number(m.genres || 0), 'géneros'],
        coleccionista: ['repeat_share', percent(1 - m.repeat_share), 'sin repetir'],
        incansable: ['days_share', percent(m.days_share), 'de los días']
      }[status.key];
      var rest = [['tracks', 'canciones'], ['artists', 'artistas'], ['minutes_per_day', 'min al día'], ['genres', 'géneros']]
        .filter(function (pair) { return m[pair[0]] > 0 && !(main && main[0] === pair[0]); })
        .map(function (pair) { return [number(m[pair[0]]), pair[1]]; });
      return (main ? [[main[1], main[2]]] : []).concat(rest).slice(0, 3);
    }

    function statusStory(page, slide) {
      var status = slide.status;
      var state = CHEST_STATES[status.key];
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
        kicker.textContent = 'Tu estado musical';
        var relic = node('div', 'wx-relic is-' + status.key);
        page.insertBefore(relic, chest);
        add(relic, 'span', 'wx-relic-shine');
        add(relic, 'p', 'wx-relic-seal', '★ RELIQUIA SONARIS ★');
        var medal = add(relic, 'div', 'wx-medal');
        add(medal, 'span', 'wx-medal-ring');
        medal.appendChild(icon(state.icon));
        add(relic, 'h2', 'wx-title', state.name);
        add(relic, 'p', 'wx-relic-motto', state.motto);
        add(relic, 'p', 'wx-artist', reason(status));
        var figures = add(relic, 'div', 'wx-stats');
        stats(status).forEach(function (figure, position) {
          var tile = rise(add(figures, 'p', ''), 4 + position);
          add(tile, 'strong', '', figure[0]);
          add(tile, 'span', '', figure[1]);
        });
        confetti(40);
        share({ kicker: 'Mi estado musical', icon: state.icon, colors: state.colors, title: state.name,
          subtitle: reason(status), chips: stats(status).map(function (figure) { return figure.join(' '); }) });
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
      var icons = spec.icon ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300"><style>' +
        'path,circle{fill:#fff}.wx-line{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round;stroke-linejoin:round}' +
        '.wx-ink{fill:none;stroke:#4a1d5c;stroke-width:5;stroke-linecap:round;stroke-linejoin:round}' +
        '.wx-hole{fill:#4a1d5c}</style>' + ICONS[spec.icon] + '</svg>') : null;
      var name = 'sonaris-wrapped-' + data.year + '-' + slides[index].type + '.png';
      preview(function () {
        return root.SonarisWrappedCard.renderStory(story, urlOf, logoUrl, icons);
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
        var hello = add(page, 'h2', 'wx-hello');
        add(hello, 'span', '', 'Hola,');
        var name = add(hello, 'b', '');
        String(options.userName || 'melómano').split('').forEach(function (letter, position) {
          var piece = add(name, 'i', '', letter);
          piece.style.animationDelay = (0.5 + position * 0.07) + 's';
        });
        name.style.setProperty('--fit', fit(options.userName || '', 7));
        text(page, 'wx-year', String(data.year), 6);
        equalizer(page, 24);
        text(page, 'wx-artist', 'Tu año ha sonado. Vamos a escucharlo otra vez.', 9);
      },
      first: function (page, slide) {
        var song = slide.song;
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
            ? 'Sonaris está buscando cuándo debutaron ' + age.pending_artists +
              plural(age.pending_artists, ' artista', ' artistas') + '. Vuelve en unos minutos.'
            : 'Faltan fechas fiables en demasiadas de tus canciones, y Sonaris no se las inventa.', 2);
          return;
        }
        var dial = add(page, 'div', 'wx-dial');
        dial.style.setProperty('--turn', Math.min(1, age.age / 40));
        add(dial, 'span', 'wx-dial-ring');
        countUp(add(dial, 'strong', ''), age.age, 2600);
        add(dial, 'span', '', plural(age.age, 'año', 'años'));
        text(page, 'wx-artist', 'Tus artistas llevaban de media ese tiempo de carrera cuando publicaron lo que escuchaste.', 3);
        var list = add(page, 'div', 'wx-careers');
        age.artists.slice(0, 3).forEach(function (artist, position) {
          var row = rise(add(list, 'p', ''), 5 + position);
          add(row, 'strong', '', artist.name);
          add(row, 'span', '', 'debutó en ' + artist.debut + ' · ' + artist.years +
            plural(artist.years, ' año', ' años') + ' después');
        });
        text(page, 'wx-hint', 'Ponderado por escuchas · calculado con el ' + Math.round(age.coverage * 100) +
          ' % de ellas · debuts según MusicBrainz', 8);
        share({ kicker: 'Mi edad musical', hero: String(age.age), title: plural(age.age, 'año', 'años'),
          subtitle: 'Los años de carrera que llevaban mis artistas cuando publicaron lo que escuché',
          rows: age.artists.slice(0, 3).map(function (artist) {
            return { name: artist.name, detail: 'debutó en ' + artist.debut };
          }) });
      },
      genres: function (page, slide) {
        var genres = slide.genres;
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
        var mosaic = add(page, 'div', 'wx-mosaic');
        mosaic.setAttribute('aria-hidden', 'true');
        var tiles = Math.min(slide.tracks, 98);
        for (var tile = 0; tile < tiles; tile += 1) {
          var square = add(mosaic, 'span', 'is-' + (tile * 5 % 4));
          square.style.animationDelay = (tile * 0.022) + 's';
        }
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
        var rings = add(page, 'div', 'wx-rings');
        rings.setAttribute('aria-hidden', 'true');
        for (var ring = 0; ring < 4; ring += 1) add(rings, 'span', '').style.animationDelay = (ring * 0.7) + 's';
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
      fills.forEach(function (fill, position) { fill.style.width = position < index ? '100%' : '0%'; });
      render();
    }

    function next() {
      if (index < slides.length - 1) go(index + 1);
    }

    var tick = root.setInterval(function () {
      if (audio && asleep() && !audio.paused) audio.pause();
      if (held || panel || !duration || index >= slides.length - 1 || document.hidden) return;
      elapsed += 100;
      fills[index].style.width = Math.min(100, elapsed / duration * 100) + '%';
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

  root.SonarisWrappedStories = { open: open, buildSlides: buildSlides, soundtrack: soundtrack, reason: reason,
    states: CHEST_STATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedStories;
})(typeof globalThis !== 'undefined' ? globalThis : this);
