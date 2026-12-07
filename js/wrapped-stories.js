(function (root) {
  'use strict';

  var SLIDE_MS = 15000;
  var HOLD_MS = 250;
  var VOLUME = 30;
  var MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
    'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var SUBJECTS = [
    { key: 'artists', list: 'top_artists', question: '¿Quién ha sido tu artista del año?',
      winner: 'Tu artista del año', top: 'Tus artistas' },
    { key: 'albums', list: 'top_albums', question: '¿Cuál ha sido tu álbum del año?',
      winner: 'Tu álbum del año', top: 'Tus álbumes' },
    { key: 'tracks', list: 'top_tracks', question: '¿Cuál ha sido tu canción del año?',
      winner: 'Tu canción del año', top: 'Tus canciones' }
  ];

  function nameOf(kind, item) { return kind === 'tracks' ? item.title : item.name; }

  function number(value) {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function decimal(value) { return value.toFixed(1).replace('.', ','); }

  function plays(count) { return number(count) + (count === 1 ? ' escucha' : ' escuchas'); }

  // Orden de las historias a partir de lo que entrega el servidor.
  function buildSlides(data, previous, now) {
    if (!data.listen_count) return [{ type: 'empty' }];
    var yearStart = data.from ? Date.parse(data.from) : Date.UTC(data.year, 0, 1);
    var end = data.to ? Math.min(now.getTime(), Date.parse(data.to))
      : data.from ? now.getTime() : Math.min(now.getTime(), Date.UTC(data.year + 1, 0, 1) - 1);
    var days = Math.max(1, Math.floor((end - yearStart) / 86400000) + 1);
    var change = previous && previous.listen_count
      ? Math.round((data.listen_count - previous.listen_count) * 100 / previous.listen_count) : null;
    var slides = [{ type: 'intro' }];
    // Los servidores sin actualizar no envían la primera escucha.
    if (data.first_listen) slides.push({ type: 'first', song: data.first_listen });
    slides.push(
      { type: 'plays', average: data.listen_count / days, change: change },
      { type: 'time', minutes: Math.floor(data.listened_seconds / 60) }
    );
    var insights = root.SonarisWrappedInsights;
    if (data.best_day) slides.push({ type: 'bestday', day: data.best_day });
    if (data.longest_streak) slides.push({ type: 'streak' });
    if (data.hours && insights) {
      slides.push({ type: 'clock', parts: insights.dayParts(data.hours, -now.getTimezoneOffset() / 60) });
    }
    SUBJECTS.forEach(function (subject) {
      if (subject.key === 'tracks') return;
      var list = data[subject.list] || [];
      if (list.length >= 2) slides.push({ type: 'quiz', subject: subject, items: list.slice(0, 4) });
      if (list.length) slides.push({ type: 'winner', subject: subject, item: list[0] });
    });
    var songs = data.top_tracks || [];
    for (var place = Math.min(3, songs.length); place >= 1; place -= 1) {
      slides.push({ type: 'countdown', place: place, song: songs[place - 1] });
    }
    if (songs.length) slides.push({ type: 'topsongs', items: songs.slice(0, 20) });
    if (data.top_track_first && songs[0]) {
      slides.push({ type: 'songstory', song: data.top_tracks[0], since: data.top_track_first });
    }
    SUBJECTS.forEach(function (subject) {
      if (subject.key === 'tracks') return;
      var list = data[subject.list] || [];
      if (list.length) slides.push({ type: 'top', subject: subject, items: list.slice(0, 5) });
    });
    if (insights) {
      var genres = insights.genres(data.details);
      if (genres.length) slides.push({ type: 'genres', genres: genres });
      var age = insights.musicAge(data.details, data.year);
      if (age) slides.push({ type: 'age', age: age });
    }
    if (data.unique) slides.push({ type: 'discovery' });
    var truths = insights && insights.twoTruths(data, MONTHS);
    if (truths) slides.push({ type: 'lie', statements: truths });
    var best = data.monthly.reduce(function (top, month) {
      return !top || month.listen_count > top.listen_count ? month : top;
    }, null);
    slides.push({ type: 'evolution', months: data.monthly, best: best && best.month });
    if (best && best.listen_count) slides.push({ type: 'month', month: best });
    if (data.monthly_artists && data.monthly_artists.length > 1) {
      slides.push({ type: 'phases', months: data.monthly_artists });
    }
    if (data.unique && insights) {
      slides.push({ type: 'personality',
        personality: insights.personality(data, -now.getTimezoneOffset() / 60) });
    }
    slides.push({ type: 'summary' });
    return slides;
  }

  // Una canción por historia. `null` = se busca al llegar (artista o álbum en pantalla).
  // Las tres primeras se reservan para la cuenta atrás.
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
      if (slide.type === 'countdown') return slide.song.track_id;
      if (slide.type === 'first') return slide.song.track_id;
      if (slide.type === 'songstory') return slide.song.track_id;
      if ((slide.type === 'winner' || slide.type === 'top') && slide.subject.key !== 'tracks') return null;
      if (slide.type === 'summary' && top.length) return top[0];
      if (slide.type === 'topsongs' && top[3]) return top[3];
      if (!spare.length) return '';
      position += 1;
      return spare[(position - 1) % spare.length];
    });
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className || '';
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // options: { data, previous, userName, extraSongs(), albumSong(album), artistSong(artist, skip), coverUrl(kind, item), covers(), artwork(kind, item), streamUrl(id), pausePlayer(), sleepDeadline(), onClose() }
  function open(options) {
    var data = options.data;
    var slides = buildSlides(data, options.previous, new Date());
    var index = 0;
    var elapsed = 0;
    var held = false;
    var muted = false;
    var closed = false;
    var answers = {};
    var timers = [];
    var expanded = false;
    // Portadas al azar para la ruleta de la cuenta atrás.
    var pool = [];
    if (options.covers) {
      options.covers().then(function (images) {
        pool = images.map(function (image) { return image.src; }).filter(Boolean);
      }).catch(function () { /* La ruleta usa colores. */ });
    }
    var opener = document.activeElement;
    var shell = document.getElementById('app-shell');
    // El temporizador de apagado también calla las historias. Se lee antes de pausar la cola.
    var stopAt = options.sleepDeadline ? options.sleepDeadline() : 0;
    function asleep() { return Boolean(stopAt) && Date.now() >= stopAt; }
    // Si había música sonando se pausa y se retoma al cerrar.
    var resumePlayer = options.pausePlayer ? options.pausePlayer() : null;
    var audio = root.Audio && options.streamUrl && resumePlayer !== false ?
      (options.createAudio ? options.createAudio() : new root.Audio()) : null;
    var playing = '';
    var tracks = soundtrack(slides, data, []);
    var albumSongs = {};

    var overlay = node('div', 'stories');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Wrapped ' + data.year);
    var frame = node('div', 'stories-frame');
    var bars = node('div', 'stories-bars');
    var fills = slides.map(function () {
      var bar = node('span', 'stories-bar');
      var fill = node('span', 'stories-bar-fill');
      bar.appendChild(fill);
      bars.appendChild(bar);
      return fill;
    });
    var stage = node('div', 'stories-stage');
    var controls = node('div', 'stories-controls');

    function control(label, text, run) {
      var button = node('button', 'stories-control', text);
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.addEventListener('click', run);
      controls.appendChild(button);
      return button;
    }

    control('Historia anterior', '‹', function () { go(index - 1); });
    control('Historia siguiente', '›', next);
    var pauseButton = control('Pausar', '❚❚', function () { setHeld(!held); });
    var muteButton = null;
    if (audio) {
      muteButton = control('Silenciar', '🔊', toggleMute);
    }
    if (root.SonarisWrappedCard) {
      control('Descargar imagen de esta historia', '⤓', function () {
        saveCard().catch(function () { /* Sin imagen no se interrumpe la historia. */ });
      });
    }
    var closeButton = control('Cerrar', '✕', close);
    var shapes = node('div', 'stories-shapes');
    shapes.setAttribute('aria-hidden', 'true');
    for (var shape = 0; shape < 6; shape += 1) shapes.appendChild(node('span', ''));
    var tape = node('div', 'stories-tape');
    tape.setAttribute('aria-hidden', 'true');
    tape.appendChild(node('span', '', new Array(9).join('SONARIS WRAPPED ' + data.year + ' ✦ ')));
    frame.appendChild(shapes);
    frame.appendChild(tape);
    frame.appendChild(bars);
    frame.appendChild(controls);
    frame.appendChild(stage);
    overlay.appendChild(frame);
    document.body.appendChild(overlay);
    if (shell) shell.setAttribute('inert', '');

    function play(id) {
      if (!audio || closed || id === playing || asleep()) return;
      playing = id;
      if (!id) {
        audio.pause();
        return;
      }
      audio.src = options.streamUrl(id);
      var started = audio.play();
      if (started && started.catch) started.catch(function () { /* Sin música se ve igual. */ });
    }

    // La música de la historia actual. En la cuenta atrás suena al desvelarse.
    function playSlide() {
      var at = index;
      var slide = slides[at];
      if (tracks[at] !== null) return play(tracks[at]);
      if (albumSongs[at]) return play(albumSongs[at]);
      // En la lista suena el segundo puesto, para no repetir la del ganador.
      var item = slide.item || slide.items[1] || slide.items[0];
      var finder = slide.subject.key === 'artists' ? options.artistSong : options.albumSong;
      if (!finder) return play('');
      // Las tres primeras canciones no se adelantan a la cuenta atrás.
      var skip = (data.top_tracks || []).slice(0, 3).map(function (track) { return track.track_id; });
      finder(item, skip).then(function (id) {
        albumSongs[at] = id;
        if (index === at) play(id);
      }).catch(function () { /* Sigue la música anterior. */ });
    }

    if (audio) {
      audio.volume = VOLUME / 100; // iOS lo ignora
      audio.loop = true;
      // Con la pantalla apagada los intervalos se frenan; los eventos del audio no.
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
      muteButton.textContent = muted ? '🔇' : '🔊';
      muteButton.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    }

    function setHeld(value) {
      held = value;
      pauseButton.textContent = held ? '▶' : '❚❚';
      pauseButton.setAttribute('aria-label', held ? 'Continuar' : 'Pausar');
      overlay.classList.toggle('is-held', held);
    }

    // Una prueba sin contestar detiene el avance.
    function blocked() {
      var slide = slides[index];
      if (slide.type === 'lie') return answers.lie === undefined;
      return slide.type === 'quiz' && answers[slide.subject.key] === undefined;
    }

    function next() {
      if (!blocked() && index < slides.length - 1) go(index + 1);
    }

    function go(target) {
      if (expanded) {
        expanded = false;
        setHeld(false);
      }
      index = Math.max(0, Math.min(slides.length - 1, target));
      elapsed = 0;
      fills.forEach(function (fill, position) { fill.style.width = position < index ? '100%' : '0%'; });
      render();
    }

    function art(kind, item, className) {
      var holder = node('span', 'stories-art ' + className + (kind === 'artists' ? ' is-round' : ''),
        String(nameOf(kind, item) || '?').charAt(0).toUpperCase());
      holder.setAttribute('aria-hidden', 'true');
      if (options.artwork) {
        options.artwork(kind, item).then(function (image) {
          if (image) holder.appendChild(image);
        }).catch(function () { /* Se queda la inicial. */ });
      }
      return holder;
    }

    // Cada bloque entra un poco después que el anterior.
    function reveal(parent, element) {
      element.classList.add('stories-reveal');
      element.style.animationDelay = (parent.children.length * 0.18) + 's';
      parent.appendChild(element);
      return element;
    }

    function text(parent, className, value) { return reveal(parent, node('p', className, value)); }

    function countUp(parent, target) {
      var big = reveal(parent, node('p', 'stories-huge', '0'));
      var step = 0;
      var timer = root.setInterval(function () {
        step += 1;
        big.textContent = number(target * (1 - Math.pow(1 - step / 30, 3)));
        if (step >= 30) root.clearInterval(timer);
      }, 40);
      timers.push(timer);
    }

    // Barra horizontal con su porcentaje.
    function meter(parent, label, share, strong) {
      var row = node('div', 'stories-meter' + (strong ? ' is-strong' : ''));
      var head = node('span', 'stories-meter-head');
      head.appendChild(node('span', '', label));
      head.appendChild(node('span', '', Math.round(share * 100) + ' %'));
      var track = node('span', 'stories-meter-track');
      var fill = node('span', 'stories-meter-fill');
      fill.style.width = Math.max(2, share * 100) + '%';
      track.appendChild(fill);
      row.appendChild(head);
      row.appendChild(track);
      reveal(parent, row);
    }

    function action(parent, label, run) {
      var button = node('button', 'stories-option', label);
      button.type = 'button';
      button.addEventListener('click', function () { run(button); });
      reveal(parent, button);
    }

    function savePlaylist(button) {
      button.disabled = true;
      button.textContent = 'Guardando…';
      options.createPlaylist('Mis canciones de ' + data.year, data.top_tracks.map(function (track) {
        return track.track_id;
      })).then(function () {
        button.textContent = 'Playlist guardada ✓';
      }, function () {
        button.textContent = 'No se pudo guardar. Reintentar';
        button.disabled = false;
      });
    }

    function saveCard() {
      var card = root.SonarisWrappedCard.describe(slides[index], data, MONTHS, options.userName);
      return root.SonarisWrappedCard.download(card, index, options.coverUrl,
        'sonaris-wrapped-' + data.year + '-' + (index + 1) + '.png');
    }

    // Ruleta de portadas que frena y se detiene en la canción.
    function roulette(parent, slide, page) {
      var wheel = node('div', 'stories-roulette');
      var spin = node('img', 'stories-roulette-cover');
      spin.alt = '';
      wheel.appendChild(spin);
      reveal(parent, wheel);
      var status = text(parent, 'stories-subtitle', 'Buscando…');
      var step = 0;
      var steps = 22;

      function show() {
        wheel.textContent = '';
        wheel.className = 'stories-roulette is-found';
        wheel.appendChild(art('tracks', slide.song, 'is-large'));
        status.textContent = '';
        var number1 = node('p', 'stories-place', '#' + slide.place);
        page.insertBefore(number1, wheel);
        text(page, 'stories-title', slide.song.title);
        text(page, 'stories-subtitle', slide.song.artist);
        text(page, 'stories-pill', plays(slide.song.listen_count));
        play(slide.song.track_id);
      }

      var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      function turn() {
        step += 1;
        if (step > steps || still) return show();
        if (pool.length) spin.src = pool[Math.floor(Math.random() * pool.length)];
        wheel.className = 'stories-roulette is-spinning is-tone-' + (step % 4);
        timers.push(root.setTimeout(turn, 60 + Math.pow(step / steps, 3) * 320));
      }
      turn();
    }

    // La número uno: foco, redoble 3-2-1, destello y vinilo.
    function grandReveal(page, slide) {
      var stageBox = node('div', 'stories-grand');
      var spin = node('img', 'stories-roulette-cover');
      spin.alt = '';
      var figure = node('div', 'stories-grand-count', '3');
      stageBox.appendChild(spin);
      stageBox.appendChild(figure);
      var beams = node('div', 'stories-beams');
      beams.setAttribute('aria-hidden', 'true');
      stage.appendChild(beams);
      reveal(page, stageBox);
      var status = text(page, 'stories-subtitle', 'Redoble de tambores…');
      play('');

      function show() {
        beams.className = 'stories-rays';
        status.textContent = '';
        page.textContent = '';
        var flash = node('div', 'stories-flash');
        flash.setAttribute('aria-hidden', 'true');
        stage.appendChild(flash);
        text(page, 'stories-crown', '👑');
        text(page, 'stories-place is-gold', '#1');
        var record = node('div', 'stories-record');
        record.appendChild(node('span', 'stories-vinyl'));
        record.appendChild(art('tracks', slide.song, 'is-large'));
        reveal(page, record);
        text(page, 'stories-title is-gold', slide.song.title);
        text(page, 'stories-subtitle', slide.song.artist);
        text(page, 'stories-pill', 'Tu canción del año · ' + plays(slide.song.listen_count));
        confetti(['#ffd700', '#ffec8b', '#fff6cf', '#d4a017', '#ffffff'], 70);
        play(slide.song.track_id);
      }

      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return show();
      var step = 0;
      var steps = 36;
      function turn() {
        step += 1;
        if (step > steps) return show();
        if (pool.length) spin.src = pool[Math.floor(Math.random() * pool.length)];
        var left = String(3 - Math.floor((step - 1) * 3 / steps));
        if (figure.textContent !== left) {
          figure.textContent = left;
        }
        stageBox.className = 'stories-grand is-count-' + left;
        timers.push(root.setTimeout(turn, 130));
      }
      turn();
    }

    function showAll(items) {
      expanded = true;
      setHeld(true);
      stage.textContent = '';
      var page = node('div', 'stories-page stories-scroll');
      stage.appendChild(page);
      page.appendChild(node('p', 'stories-title', 'Tu top ' + items.length));
      rows(page, 'tracks', items);
      var back = node('button', 'stories-option is-main', 'Volver');
      back.type = 'button';
      back.addEventListener('click', function () {
        expanded = false;
        setHeld(false);
        render();
      });
      page.appendChild(back);
    }

    function rows(parent, kind, items) {
      items.forEach(function (item, position) {
        var row = node('div', 'stories-row');
        row.appendChild(node('span', 'stories-rank', String(position + 1)));
        row.appendChild(art(kind, item, 'is-small'));
        var copy = node('span', 'stories-row-copy');
        copy.appendChild(node('strong', '', nameOf(kind, item)));
        copy.appendChild(node('span', '', (kind === 'artists' || !item.artist ? '' : item.artist + ' · ') + plays(item.listen_count)));
        row.appendChild(copy);
        reveal(parent, row);
      });
    }

    function quiz(parent, slide) {
      var key = slide.subject.key;
      var chosen = answers[key];
      text(parent, 'stories-title', slide.subject.question);
      if (chosen === undefined) {
        text(parent, 'stories-note', 'Elige una respuesta');
        // Orden alfabético para no delatar la ganadora.
        slide.items.map(function (item, rank) { return { item: item, rank: rank }; })
          .sort(function (a, b) { return nameOf(key, a.item).localeCompare(nameOf(key, b.item)); })
          .forEach(function (option) {
            var button = node('button', 'stories-option', nameOf(key, option.item));
            button.type = 'button';
            button.addEventListener('click', function () {
              answers[key] = option.rank;
              elapsed = 0;
              render();
            });
            reveal(parent, button);
          });
        return;
      }
      text(parent, 'stories-subtitle', chosen === 0 ? '¡Lo sabías!'
        : '¡Casi! Era ' + nameOf(key, slide.items[0]));
      rows(parent, key, slide.items);
    }

    var RENDERERS = {
      bestday: function (parent, slide) {
        var day = new Date(slide.day.date + 'T12:00:00Z');
        text(parent, 'stories-note', 'El día que no paraste');
        text(parent, 'stories-huge is-word', day.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }));
        text(parent, 'stories-subtitle', plays(slide.day.listen_count));
        text(parent, 'stories-pill', Math.floor(slide.day.listened_seconds / 60) + ' minutos en un solo día');
      },
      streak: function (parent) {
        text(parent, 'stories-note', 'Tu racha más larga');
        countUp(parent, data.longest_streak);
        text(parent, 'stories-subtitle', data.longest_streak === 1 ? 'día' : 'días seguidos con música');
        text(parent, 'stories-pill', 'Sonó música ' + data.days_with_music +
          (data.days_with_music === 1 ? ' día' : ' días') + ' en total');
      },
      clock: function (parent, slide) {
        var main = slide.parts.reduce(function (a, b) { return b.count > a.count ? b : a; });
        text(parent, 'stories-note', 'Tu reloj musical');
        text(parent, 'stories-title', 'Lo tuyo es la ' + main.label.toLowerCase());
        slide.parts.forEach(function (part) {
          meter(parent, part.label, part.share, part === main);
        });
      },
      songstory: function (parent, slide) {
        var since = new Date(slide.since);
        text(parent, 'stories-note', 'La historia de tu canción');
        reveal(parent, art('tracks', slide.song, 'is-large'));
        text(parent, 'stories-title', slide.song.title);
        text(parent, 'stories-subtitle', 'Todo empezó el ' +
          since.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }));
        text(parent, 'stories-pill', 'Y ya van ' + plays(slide.song.listen_count));
      },
      genres: function (parent, slide) {
        text(parent, 'stories-note', 'De tus canciones más escuchadas');
        text(parent, 'stories-title', 'Tus géneros');
        slide.genres.forEach(function (genre, position) {
          meter(parent, (position + 1) + '  ' + genre.name, genre.share, position === 0);
        });
      },
      age: function (parent, slide) {
        text(parent, 'stories-note', 'Tu edad musical es');
        countUp(parent, slide.age.age);
        text(parent, 'stories-subtitle', slide.age.age === 1 ? 'año' : 'años');
        text(parent, 'stories-pill', 'Tu música es, de media, de ' + slide.age.year);
        text(parent, 'stories-note', 'Según tus canciones más escuchadas: alma de los ' + slide.age.decade);
      },
      discovery: function (parent) {
        text(parent, 'stories-title', 'Tu mundo musical');
        [['artistas', data.unique.artists], ['álbumes', data.unique.albums], ['canciones', data.unique.tracks]]
          .forEach(function (entry) {
            var block = node('div', 'stories-block');
            block.appendChild(node('strong', '', number(entry[1])));
            block.appendChild(node('span', '', entry[0] + (entry[0] === 'canciones' ? ' distintas' : ' distintos')));
            reveal(parent, block);
          });
        if (data.new_artists !== null && data.new_artists !== undefined) {
          text(parent, 'stories-pill', number(data.new_artists) + ' artistas nuevos para ti');
        }
      },
      lie: function (parent, slide) {
        var chosen = answers.lie;
        text(parent, 'stories-title', 'Dos verdades y una mentira');
        text(parent, 'stories-note', chosen === undefined ? 'Toca la mentira'
          : slide.statements[chosen].lie ? '¡Esa era la mentira!' : 'Esa era verdad');
        slide.statements.forEach(function (statement, position) {
          var button = node('button', 'stories-option' + (chosen === undefined ? ''
            : statement.lie ? ' is-lie' : ' is-truth'), statement.text);
          button.type = 'button';
          button.disabled = chosen !== undefined;
          button.addEventListener('click', function () {
            answers.lie = position;
            elapsed = 0;
            render();
          });
          reveal(parent, button);
        });
      },
      phases: function (parent, slide) {
        text(parent, 'stories-title', 'Tus etapas');
        text(parent, 'stories-note', 'Quién mandó cada mes');
        var list = node('div', 'stories-phases');
        slide.months.forEach(function (month) {
          var row = node('div', 'stories-phase');
          row.appendChild(node('span', '', MONTHS[month.month - 1].slice(0, 3)));
          row.appendChild(node('strong', '', month.name));
          reveal(list, row);
        });
        parent.appendChild(list);
      },
      personality: function (parent, slide) {
        text(parent, 'stories-note', 'Tu personalidad musical');
        reveal(parent, node('div', 'stories-aura', slide.personality.emoji));
        text(parent, 'stories-huge is-word', slide.personality.name);
        text(parent, 'stories-subtitle', slide.personality.why);
      },
      countdown: function (parent, slide) {
        text(parent, 'stories-note', slide.place === 1 ? 'Y tu canción más escuchada es…'
          : 'Tu canción número ' + slide.place + ' es…');
        if (slide.place === 1) grandReveal(parent, slide);
        else roulette(parent, slide, parent);
      },
      topsongs: function (parent, slide) {
        text(parent, 'stories-title', 'Tus canciones');
        rows(parent, 'tracks', slide.items.slice(0, 5));
        if (slide.items.length > 5) {
          action(parent, 'Ver mi top ' + slide.items.length, function () { showAll(slide.items); });
        }
      },
      empty: function (parent) {
        text(parent, 'stories-title', 'Sin escuchas en ' + data.year);
        text(parent, 'stories-note', 'Cuando escuches música aparecerá aquí tu año.');
      },
      intro: function (parent) {
        text(parent, 'stories-wave', '👋');
        text(parent, 'stories-title', 'Hola' + (options.userName ? ', ' + options.userName : ''));
        var covers = node('div', 'stories-covers');
        (data.top_albums || []).slice(0, 3).forEach(function (album) {
          covers.appendChild(art('albums', album, 'is-medium'));
        });
        reveal(parent, covers);
        text(parent, 'stories-subtitle', '¿Cómo habrá sido tu año?');
        text(parent, 'stories-huge', String(data.year));
        text(parent, 'stories-pill', 'Adivinémoslo ✨');
      },
      first: function (parent, slide) {
        var song = slide.song;
        var when = new Date(song.started_at);
        text(parent, 'stories-note', 'La primera canción que escuchaste en ' + data.year);
        var disc = node('div', 'stories-disc');
        disc.appendChild(art('tracks', song, 'is-large is-round'));
        reveal(parent, disc);
        text(parent, 'stories-title', song.title);
        text(parent, 'stories-subtitle', song.artist);
        text(parent, 'stories-pill', when.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) +
          ' a las ' + when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
      },
      plays: function (parent, slide) {
        text(parent, 'stories-note', 'En ' + data.year + ' le diste al play');
        countUp(parent, data.listen_count);
        text(parent, 'stories-subtitle', data.listen_count === 1 ? 'vez' : 'veces');
        text(parent, 'stories-note', 'Una media de ' + decimal(slide.average) + ' al día');
        if (slide.change !== null) {
          text(parent, 'stories-pill', 'Un ' + Math.abs(slide.change) + ' % ' +
            (slide.change >= 0 ? 'más' : 'menos') + ' que en ' + (data.year - 1));
        }
      },
      time: function (parent, slide) {
        text(parent, 'stories-note', 'Te pasaste');
        countUp(parent, slide.minutes);
        text(parent, 'stories-subtitle', 'minutos escuchando música');
        text(parent, 'stories-pill', slide.minutes >= 1440
          ? 'Eso son ' + decimal(slide.minutes / 1440) + ' días enteros sin parar'
          : 'Eso son ' + decimal(slide.minutes / 60) + ' horas');
      },
      quiz: quiz,
      winner: function (parent, slide) {
        var key = slide.subject.key;
        text(parent, 'stories-note', slide.subject.winner);
        reveal(parent, art(key, slide.item, 'is-large'));
        text(parent, 'stories-title', nameOf(key, slide.item));
        if (key !== 'artists') text(parent, 'stories-note', slide.item.artist);
        text(parent, 'stories-pill', plays(slide.item.listen_count));
        if (key === 'artists') {
          text(parent, 'stories-note', 'El ' + decimal(slide.item.listen_count * 100 / data.listen_count) +
            ' % de todo lo que escuchaste');
        }
      },
      top: function (parent, slide) {
        text(parent, 'stories-title', slide.subject.top);
        rows(parent, slide.subject.key, slide.items);
      },
      evolution: function (parent, slide) {
        text(parent, 'stories-title', 'Así fue tu año');
        var max = slide.months.reduce(function (value, month) { return Math.max(value, month.listen_count); }, 1);
        var chart = node('div', 'stories-chart');
        slide.months.forEach(function (month) {
          var column = node('span', 'stories-column' + (month.month === slide.best ? ' is-best' : ''));
          var bar = node('span', 'stories-column-bar');
          bar.style.height = Math.max(2, month.listen_count / max * 100) + '%';
          bar.style.animationDelay = (month.month * 0.07) + 's';
          bar.title = MONTHS[month.month - 1] + ': ' + plays(month.listen_count);
          column.appendChild(bar);
          column.appendChild(node('span', 'stories-column-label', MONTHS[month.month - 1].charAt(0)));
          chart.appendChild(column);
        });
        reveal(parent, chart);
      },
      month: function (parent, slide) {
        text(parent, 'stories-note', 'Tu mes más musical fue');
        text(parent, 'stories-huge is-word', MONTHS[slide.month.month - 1]);
        text(parent, 'stories-subtitle', plays(slide.month.listen_count));
        text(parent, 'stories-note', Math.floor(slide.month.listened_seconds / 60) + ' minutos de música');
      },
      summary: function (parent) {
        text(parent, 'stories-title', 'Mi ' + data.year + ' en Sonaris');
        var faces = node('div', 'stories-faces');
        (data.top_artists || []).slice(0, 3).forEach(function (artist) {
          faces.appendChild(art('artists', artist, 'is-medium'));
        });
        reveal(parent, faces);
        var sleeves = node('div', 'stories-sleeves');
        (data.top_tracks || []).slice(0, 5).forEach(function (track) {
          sleeves.appendChild(art('tracks', track, 'is-small'));
        });
        reveal(parent, sleeves);
        var columns = node('div', 'stories-summary');
        [['Top artistas', 'artists', data.top_artists], ['Top canciones', 'tracks', data.top_tracks]]
          .forEach(function (group) {
            var column = node('div', '');
            column.appendChild(node('span', 'stories-label', group[0]));
            (group[2] || []).slice(0, 5).forEach(function (item, position) {
              var entry = node('span', 'stories-summary-row');
              entry.appendChild(art(group[1], item, 'is-tiny'));
              entry.appendChild(node('strong', '', (position + 1) + '  ' + nameOf(group[1], item)));
              column.appendChild(entry);
            });
            columns.appendChild(column);
          });
        reveal(parent, columns);
        text(parent, 'stories-pill', number(data.listened_seconds / 60) + ' minutos · ' + plays(data.listen_count));
        var questions = slides.filter(function (slide) { return slide.type === 'quiz'; }).length;
        if (questions) {
          var right = Object.keys(answers).filter(function (key) { return answers[key] === 0; }).length;
          text(parent, 'stories-note', 'Has acertado ' + right + ' de ' + questions);
        }
        if (options.createPlaylist && data.top_tracks && data.top_tracks.length) {
          action(parent, 'Guardar mis canciones en una playlist', savePlaylist);
        }
        if (root.SonarisWrappedCard) action(parent, 'Descargar mi tarjeta', saveCard);
        var again = node('button', 'stories-option is-main', 'Ver otra vez');
        again.type = 'button';
        again.addEventListener('click', function () {
          answers = {};
          go(0);
        });
        reveal(parent, again);
      }
    };

    function confetti(palette, amount) {
      var colors = palette || ['#ffd166', '#ff4d6d', '#5ad1c0', '#7aa8ff', '#ffffff'];
      var rain = node('div', 'stories-confetti');
      rain.setAttribute('aria-hidden', 'true');
      for (var piece = 0; piece < (amount || 36); piece += 1) {
        var bit = node('span', '');
        bit.style.left = (piece * 37 % 100) + '%';
        bit.style.background = colors[piece % colors.length];
        bit.style.animationDelay = (piece % 9) * 0.16 + 's';
        bit.style.animationDuration = 2.2 + (piece % 5) * 0.35 + 's';
        rain.appendChild(bit);
      }
      stage.appendChild(rain);
    }

    function render() {
      var slide = slides[index];
      timers.forEach(function (timer) { root.clearInterval(timer); });
      timers = [];
      stage.textContent = '';
      var page = node('div', 'stories-page');
      stage.appendChild(page);
      var party = slide.type === 'winner' || slide.type === 'summary' || slide.type === 'intro' ||
        slide.type === 'personality' || (slide.type === 'quiz' && answers[slide.subject.key] === 0) ||
        (slide.type === 'lie' && answers.lie !== undefined && slide.statements[answers.lie].lie);
      if (party) confetti();
      frame.setAttribute('data-theme', String(index % 6));
      if (slide.type !== 'countdown') playSlide();
      else play('');
      RENDERERS[slide.type](page, slide);
    }

    var tick = root.setInterval(function () {
      if (audio && asleep() && !audio.paused) audio.pause();
      if (held || blocked() || index >= slides.length - 1 || document.hidden) return;
      elapsed += 100;
      fills[index].style.width = Math.min(100, elapsed / SLIDE_MS * 100) + '%';
      if (elapsed >= SLIDE_MS) go(index + 1);
    }, 100);

    // Como en las historias: tocar avanza o retrocede; mantener pulsado, pausa.
    var press = null;
    var wasHeld = false;
    stage.addEventListener('pointerdown', function (event) {
      if (event.target.closest('button, .stories-scroll')) return;
      wasHeld = held;
      press = { at: Date.now(), x: event.clientX };
      setHeld(true);
    });
    function release(event) {
      if (!press) return;
      var quick = Date.now() - press.at < HOLD_MS;
      var area = stage.getBoundingClientRect();
      var back = press.x - area.left < area.width * 0.3;
      press = null;
      setHeld(wasHeld);
      if (quick && event.type === 'pointerup') {
        if (back) go(index - 1);
        else next();
      }
    }
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);

    function onKey(event) {
      // El resto de la aplicación no debe reaccionar mientras está abierto.
      event.stopPropagation();
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === ' ' && !(event.target.closest && event.target.closest('button'))) setHeld(!held);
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
      root.removeEventListener('pointerup', release);
      root.removeEventListener('pointercancel', release);
      if (audio) {
        audio.ontimeupdate = null;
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

  root.SonarisWrappedStories = { open: open, buildSlides: buildSlides, soundtrack: soundtrack };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedStories;
})(typeof globalThis !== 'undefined' ? globalThis : this);
