(function (root) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;

  function rejectedText(count) {
    return count + (count === 1 ? ' escucha rechazada' : ' escuchas rechazadas') +
      ' por el servidor. Se conservan y se reintentan al volver a conectar.';
  }

  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  // Barras del periodo (en UTC), incluidos los huecos sin escuchas:
  // por días en semanas y meses, por meses en años y en todo el historial.
  function activity(summary, now) {
    var monthly = /year|all_time/.test(summary.period);
    var size = monthly ? 7 : 10;
    var totals = {};
    summary.daily.forEach(function (day) {
      var key = day.date.slice(0, size);
      totals[key] = (totals[key] || 0) + day.listen_count;
    });
    var end = now.getTime();
    if (summary.to) end = Math.min(end, Date.parse(summary.to) - 1);
    var first = summary.from || (summary.daily[0] && summary.daily[0].date);
    if (!first) return [];
    var cursor = new Date(Date.parse(first));
    if (monthly) cursor.setUTCDate(1);
    var buckets = [];
    while (cursor.getTime() <= end) {
      var key = cursor.toISOString().slice(0, size);
      buckets.push({
        key: key,
        label: monthly ? MONTHS[cursor.getUTCMonth()] : key.slice(8) + '/' + key.slice(5, 7),
        count: totals[key] || 0
      });
      if (monthly) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    // En historiales largos se muestran los dos últimos años.
    return buckets.slice(monthly ? -24 : -31);
  }

  var PERIOD_NAMES = {
    this_week: 'Esta semana', last_week: 'Semana pasada', this_month: 'Este mes',
    last_month: 'Mes pasado', this_year: 'Este año', last_year: 'Año pasado', all_time: 'Todo el tiempo'
  };
  var WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  // Cifras derivadas de las escuchas por día que ya envía el servidor (UTC).
  function highlights(summary, now) {
    var first = summary.from || (summary.daily[0] && summary.daily[0].date);
    var end = now.getTime();
    if (summary.to) end = Math.min(end, Date.parse(summary.to) - 1);
    var days = first ? Math.max(1, Math.floor((end - Date.parse(first)) / DAY_MS) + 1) : 1;
    var best = null;
    var weekdays = [0, 0, 0, 0, 0, 0, 0];
    summary.daily.forEach(function (day) {
      if (!best || day.listen_count > best.listen_count) best = day;
      weekdays[(new Date(Date.parse(day.date)).getUTCDay() + 6) % 7] += day.listen_count;
    });
    return { average: summary.listen_count / days, best: best, weekdays: weekdays };
  }

  function create(options) {
    var items = options.items;
    var title = options.title;
    var clearItems = options.clearItems;
    var setMessage = options.setMessage;
    var navigation = options.navigation;
    var SonarisListen = root.SonarisListen;
    var listenPeriod = 'this_month';
    var listenRequestGeneration = 0;
    // La selección manual dura solo mientras se navega entre años.
    var wrappedYear = null;
    var wrappedRequestGeneration = 0;
    var unsavedAccount = null;

    function loaderMessage(text) { setMessage(text); }

    function listenNode(tag, className, value) {
      var element = document.createElement(tag);
      element.className = className || '';
      if (value !== undefined) element.textContent = value;
      return element;
    }

    function listenSettings(status) {
      var section = listenNode('section', 'listen-settings');
      var panel = listenNode('details', 'listen-connection');
      panel.open = !SonarisListen.isConfigured() || Boolean(unsavedAccount) ||
        Boolean(status && (status.error || status.rejected));
      panel.appendChild(listenNode('summary', '', SonarisListen.isConfigured()
        ? 'Conexión con Sonaris Listen' : 'Conectar con Sonaris Listen'));
      section.appendChild(panel);
      var description = listenNode('p', 'listen-description',
        'Escribe la dirección y pulsa Conectar: Listen entra con tu cuenta de Navidrome, sin enviar la contraseña. Si no puede, usa el código de «sonaris-listen pair».');
      panel.appendChild(description);
      var connected = listenNode('p', 'listen-connected',
        'Conectado a ' + SonarisListen.getEndpoint());
      connected.hidden = !SonarisListen.isConfigured();
      panel.appendChild(connected);
      var form = listenNode('form', 'listen-config-form');
      var endpointLabel = listenNode('label', '', 'Dirección del servidor');
      var endpoint = listenNode('input', '');
      // No es type="url": se admite escribir solo la IP.
      endpoint.type = 'text';
      endpoint.required = true;
      endpoint.placeholder = '192.168.1.25';
      endpoint.autocomplete = 'url';
      endpoint.spellcheck = false;
      endpoint.value = SonarisListen.getEndpoint();
      endpointLabel.appendChild(endpoint);
      form.appendChild(endpointLabel);
      var codeLabel = listenNode('label', '', 'Código de conexión o invitación (opcional)');
      var code = listenNode('input', '');
      code.type = 'text';
      code.placeholder = '1234-5678';
      code.autocomplete = 'off';
      code.spellcheck = false;
      codeLabel.appendChild(code);
      form.appendChild(codeLabel);
      var tokenLabel = listenNode('label', '', 'Token de Sonaris Listen');
      var token = listenNode('input', '');
      token.type = 'password';
      token.autocomplete = 'off';
      tokenLabel.appendChild(token);
      tokenLabel.hidden = true;
      form.appendChild(tokenLabel);
      var rememberLabel = listenNode('label', 'listen-remember-token');
      var remember = listenNode('input', '');
      remember.type = 'checkbox';
      rememberLabel.appendChild(remember);
      rememberLabel.appendChild(document.createTextNode('Recordar este dispositivo (guarda el token sin cifrar)'));
      form.appendChild(rememberLabel);
      var submit = listenNode('button', 'primary-button', 'Conectar');
      submit.type = 'submit';
      form.appendChild(submit);
      var tokenToggle = listenNode('button', 'secondary-button', 'Usar un token');
      tokenToggle.type = 'button';
      form.appendChild(tokenToggle);
      var error = listenNode('p', 'listen-config-error');
      error.setAttribute('role', 'status');
      form.appendChild(error);
      var forgetButton = listenNode('button', 'secondary-button', 'Desconectar y olvidar el token');
      forgetButton.type = 'button';
      forgetButton.hidden = !SonarisListen.isConfigured();
      form.appendChild(forgetButton);
      panel.appendChild(form);
      function showToken(visible) {
        tokenLabel.hidden = !visible;
        codeLabel.hidden = visible;
        tokenToggle.textContent = visible ? 'Usar un código' : 'Usar un token';
      }
      tokenToggle.addEventListener('click', function () { showToken(tokenLabel.hidden); });
      if (unsavedAccount) {
        showToken(true);
        token.value = unsavedAccount.token;
        token.type = 'text';
        error.textContent = 'Cuenta creada (' + unsavedAccount.userId +
          '). Copia y guarda el token ahora; no se puede recuperar.';
      }
      var pending = status && status.pending ? status.pending : 0;
      panel.appendChild(listenNode('p', 'listen-pending',
        pending + (pending === 1 ? ' escucha pendiente de sincronización.' :
          ' escuchas pendientes de sincronización.')));
      var syncError = listenNode('p', 'listen-sync-error', status && status.error || '');
      syncError.setAttribute('role', 'status');
      syncError.hidden = !(status && status.error);
      panel.appendChild(syncError);
      var rejected = status && status.rejected ? status.rejected : 0;
      var rejectedNote = listenNode('p', 'listen-rejected', rejectedText(rejected));
      rejectedNote.hidden = !rejected;
      panel.appendChild(rejectedNote);
      forgetButton.addEventListener('click', function () {
        if (SonarisListen.forget()) {
          error.textContent = 'No se pudo borrar el token guardado en este dispositivo.';
          return;
        }
        unsavedAccount = null;
        loadListen(navigation());
      });
      function showConnected(result) {
        connected.textContent = 'Conectado a ' + SonarisListen.getEndpoint();
        connected.hidden = false;
        endpoint.value = SonarisListen.getEndpoint();
        forgetButton.hidden = false;
        submit.disabled = false;
        if (result.error) {
          error.textContent = 'Conectado; quedan escuchas pendientes: ' + result.pending +
            '. ' + result.error;
        }
        refreshData(section);
      }

      function connectWithToken() {
        SonarisListen.configure(endpoint.value, token.value, remember.checked).then(function (result) {
          unsavedAccount = null;
          token.value = '';
          token.type = 'password';
          error.textContent = 'Conexión verificada. Las escuchas pendientes se sincronizarán automáticamente.';
          showConnected(result);
        }).catch(function (configurationError) {
          error.textContent = configurationError.message;
          submit.disabled = false;
        });
      }

      // Una invitación crea una cuenta cuyo token solo se puede recuperar aquí;
      // con un código de emparejamiento basta pedir otro.
      function keepToken(account) {
        showToken(true);
        token.value = account.token;
        token.type = 'text';
        unsavedAccount = account;
      }

      function connectWithCode() {
        var enrollment = code.value.trim() ?
          SonarisListen.register(endpoint.value, code.value, remember.checked) :
          SonarisListen.login(endpoint.value, remember.checked);
        enrollment.then(function (result) {
          unsavedAccount = null;
          code.value = '';
          if (result.kind !== 'invite') {
            error.textContent = remember.checked
              ? 'Dispositivo conectado y recordado.'
              : 'Dispositivo conectado hasta cerrar la aplicación.';
          } else if (remember.checked) {
            error.textContent = 'Cuenta creada (' + result.userId + ') y token guardado en este dispositivo.';
          } else {
            keepToken({ token: result.token, userId: result.userId });
            error.textContent = 'Cuenta creada (' + result.userId +
              '). Copia y guarda el token ahora; no se puede recuperar.';
          }
          showConnected(result.status);
        }).catch(function (registrationError) {
          error.textContent = registrationError.message;
          if (registrationError.registrationToken && registrationError.registrationKind === 'invite') {
            keepToken({
              token: registrationError.registrationToken,
              userId: registrationError.registrationUserId
            });
            error.textContent += ' La cuenta se creó (' + registrationError.registrationUserId +
              '); guarda este token ahora.';
          }
          submit.disabled = false;
        });
      }

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submit.disabled = true;
        error.textContent = '';
        if (tokenLabel.hidden) connectWithCode();
        else connectWithToken();
      });
      items.appendChild(section);
      return section;
    }

    function listenPeriodTabs(selectedPeriod, onChange) {
      var tabs = listenNode('div', 'listen-periods');
      [
        ['this_week', 'Semana'],
        ['this_month', 'Mes'],
        ['this_year', 'Año'],
        ['all_time', 'Todo'],
        ['last_week', 'Semana pasada'],
        ['last_month', 'Mes pasado'],
        ['last_year', 'Año pasado']
      ].forEach(function (value) {
        var active = value[0] === selectedPeriod;
        var button = listenNode('button', 'listen-period' + (active ? ' is-active' : ''), value[1]);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(active));
        button.addEventListener('click', function () { onChange(value[0]); });
        tabs.appendChild(button);
      });
      return tabs;
    }

    function listenHistoryRow(listen) {
      var row = listenNode('li', 'listen-history-row');
      var copy = listenNode('div', 'listen-history-copy');
      copy.appendChild(listenNode('strong', '', listen.title));
      copy.appendChild(listenNode('span', '',
        listen.artist + (listen.album ? ' · ' + listen.album : '')));
      var time = listenNode('time', 'listen-history-time');
      time.dateTime = listen.started_at;
      time.textContent = new Date(listen.started_at).toLocaleString();
      row.appendChild(copy);
      row.appendChild(time);
      return row;
    }

    function plays(count) { return count + (count === 1 ? ' escucha' : ' escuchas'); }

    // Portada con la inicial de fondo mientras llega (o si no existe).
    function artwork(kind, item, label) {
      var frame = listenNode('span', 'scrobble-art' + (kind === 'artists' ? ' is-round' : ''),
        String(label || '?').charAt(0).toUpperCase());
      frame.setAttribute('aria-hidden', 'true');
      if (options.artwork) {
        options.artwork(kind, item).then(function (image) {
          if (image) frame.appendChild(image);
        }).catch(function () { /* Se queda la inicial. */ });
      }
      return frame;
    }

    function panel(titleText, className) {
      var section = listenNode('section', 'listen-data-card ' + (className || ''));
      section.appendChild(listenNode('h2', '', titleText));
      return section;
    }

    function albumStrip(values) {
      var section = panel('Álbumes más escuchados', 'scrobble-albums');
      var list = listenNode('ol', 'scrobble-album-grid');
      values.forEach(function (item, index) {
        var card = listenNode('li', 'scrobble-album');
        var art = artwork('albums', item, item.name);
        art.appendChild(listenNode('span', 'scrobble-badge', String(index + 1)));
        card.appendChild(art);
        card.appendChild(listenNode('strong', '', item.name));
        card.appendChild(listenNode('span', 'scrobble-sub', item.artist));
        card.appendChild(listenNode('span', 'scrobble-plays', plays(item.listen_count)));
        list.appendChild(card);
      });
      if (!values.length) list.appendChild(listenNode('li', 'listen-empty', 'Sin datos en este periodo.'));
      section.appendChild(list);
      return section;
    }

    function topRows(titleText, values, kind) {
      var section = panel(titleText);
      var list = listenNode('ol', 'scrobble-rows');
      var top = values.reduce(function (max, item) { return Math.max(max, item.listen_count); }, 1);
      values.forEach(function (item, index) {
        var name = kind === 'tracks' ? item.title : item.name;
        var row = listenNode('li', 'scrobble-row');
        row.appendChild(listenNode('span', 'scrobble-rank', String(index + 1)));
        row.appendChild(artwork(kind, item, name));
        var copy = listenNode('div', 'scrobble-copy');
        copy.appendChild(listenNode('strong', '', name));
        if (kind === 'tracks') copy.appendChild(listenNode('span', 'scrobble-sub', item.artist));
        var track = listenNode('span', 'scrobble-bar');
        var fill = listenNode('span', 'scrobble-bar-fill');
        fill.style.width = Math.max(2, Math.round(item.listen_count / top * 100)) + '%';
        track.appendChild(fill);
        copy.appendChild(track);
        row.appendChild(copy);
        var count = listenNode('span', 'scrobble-count');
        count.appendChild(listenNode('strong', '', String(item.listen_count)));
        count.appendChild(listenNode('span', 'scrobble-sub', item.listen_count === 1 ? 'escucha' : 'escuchas'));
        row.appendChild(count);
        list.appendChild(row);
      });
      if (!values.length) list.appendChild(listenNode('li', 'listen-empty', 'Sin datos en este periodo.'));
      section.appendChild(list);
      return section;
    }

    function barChart(buckets) {
      var max = buckets.reduce(function (value, bucket) { return Math.max(value, bucket.count); }, 1);
      var chart = listenNode('ol', 'listen-chart');
      buckets.forEach(function (bucket) {
        var column = listenNode('li', 'listen-chart-day');
        var bar = listenNode('span', 'listen-chart-bar');
        bar.style.height = Math.max(2, bucket.count / max * 80) + '%';
        bar.title = bucket.label + ': ' + plays(bucket.count);
        bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', (bucket.key || bucket.label) + ': ' + plays(bucket.count));
        column.appendChild(bar);
        column.appendChild(listenNode('span', 'listen-chart-date', bucket.label));
        chart.appendChild(column);
      });
      return chart;
    }

    function clearData(settings) {
      while (items.firstChild && items.firstChild !== settings) items.removeChild(items.firstChild);
    }

    function renderListenData(generation, result, settings) {
      if (generation !== navigation()) return;
      var summary = result[0];
      clearData(settings);
      function add(node) { items.insertBefore(node, settings); }
      var toolbar = listenNode('section', 'listen-toolbar');
      toolbar.appendChild(listenNode('h2', '', 'Estadísticas'));
      toolbar.appendChild(listenPeriodTabs(listenPeriod, function (period) {
        listenPeriod = period;
        refreshData(settings);
      }));
      add(toolbar);

      var extra = highlights(summary, new Date());
      var hero = listenNode('section', 'scrobble-hero');
      hero.appendChild(listenNode('span', 'scrobble-period', PERIOD_NAMES[listenPeriod]));
      var total = listenNode('p', 'scrobble-total');
      total.appendChild(listenNode('strong', '', String(summary.listen_count)));
      total.appendChild(listenNode('span', '', summary.listen_count === 1 ? 'escucha' : 'escuchas'));
      hero.appendChild(total);
      add(hero);

      var summaryGrid = listenNode('section', 'listen-summary-grid');
      [
        ['Tiempo escuchado', formatListenTime(summary.listened_seconds)],
        ['Canciones distintas', summary.unique_tracks],
        ['Media diaria', extra.average.toFixed(1).replace('.', ',')],
        ['Día top', extra.best ? extra.best.date.slice(8) + '/' + extra.best.date.slice(5, 7) +
          ' · ' + extra.best.listen_count : '—']
      ].forEach(function (stat) {
        var card = listenNode('div', 'listen-stat-card');
        card.appendChild(listenNode('span', 'listen-stat-label', stat[0]));
        card.appendChild(listenNode('strong', 'listen-stat-value', String(stat[1])));
        summaryGrid.appendChild(card);
      });
      add(summaryGrid);

      var activityCard = panel(/year|all_time/.test(summary.period)
        ? 'Escuchas por mes' : 'Escuchas por día', 'listen-activity');
      if (!summary.daily.length) activityCard.appendChild(listenNode('p', 'listen-empty', 'Aún no hay actividad.'));
      else activityCard.appendChild(barChart(activity(summary, new Date())));
      add(activityCard);

      add(albumStrip(result[2].items));

      var columns = listenNode('div', 'scrobble-columns');
      columns.appendChild(topRows('Canciones más escuchadas', result[3].items, 'tracks'));
      columns.appendChild(topRows('Artistas más escuchados', result[1].items, 'artists'));
      add(columns);

      if (summary.daily.length) {
        var week = panel('Qué días escuchas (UTC)', 'listen-activity scrobble-week');
        week.appendChild(barChart(extra.weekdays.map(function (count, index) {
          return { label: WEEKDAYS[index], count: count };
        })));
        add(week);
      }

      var recent = listenNode('section', 'listen-data-card listen-history');
      recent.appendChild(listenNode('h2', '', 'Historial reciente'));
      var history = listenNode('ol', 'listen-history-list');
      result[4].forEach(function (listen) { history.appendChild(listenHistoryRow(listen)); });
      if (!result[4].length) history.appendChild(listenNode('li', 'listen-empty', 'No hay escuchas registradas todavía.'));
      recent.appendChild(history);
      var period = listenPeriod;
      var nextCursor = result[4].length === 50 ? result[4][result[4].length - 1].id : null;
      if (nextCursor) {
        var more = listenNode('button', 'secondary-button listen-more', 'Cargar más historial');
        more.type = 'button';
        more.addEventListener('click', function () {
          more.disabled = true;
          SonarisListen.getHistory(period, null, 50, nextCursor).then(function (page) {
            page.forEach(function (listen) { history.appendChild(listenHistoryRow(listen)); });
            nextCursor = page.length === 50 ? page[page.length - 1].id : null;
            if (!nextCursor) more.hidden = true;
          }).catch(function (error) {
            setMessage('No se pudo cargar más historial: ' + error.message);
          }).then(function () { more.disabled = false; });
        });
        recent.appendChild(more);
      }
      add(recent);
    }

    function formatListenTime(seconds) {
      seconds = Math.max(0, Math.floor(Number(seconds) || 0));
      var minutes = Math.floor(seconds / 60);
      var hours = Math.floor(minutes / 60);
      if (hours) return hours + ' h ' + (minutes % 60) + ' min';
      if (seconds > 0 && minutes === 0) return '<1 min';
      return minutes + ' min';
    }

    function loadListen(generation) {
      title.textContent = 'Sonaris Listen';
      items.classList.add('is-listen');
      clearItems();
      setMessage('');
      var settings = listenSettings(SonarisListen.getStatus());
      return refreshData(settings, generation);
    }

    function refreshData(settings, generation) {
      // Si el usuario ya cambió de vista, no se pinta nada encima de la otra.
      if (settings.parentNode !== items) return Promise.resolve();
      if (generation === undefined) generation = navigation();
      var requestGeneration = ++listenRequestGeneration;
      function isStale() {
        return generation !== navigation() || requestGeneration !== listenRequestGeneration ||
          settings.parentNode !== items;
      }
      if (!SonarisListen.isConfigured()) {
        clearData(settings);
        setMessage('Conecta tu API propia para consultar estadísticas y sincronizar las escuchas pendientes.');
        return Promise.resolve();
      }
      setMessage('Cargando tus estadísticas…');
      if (!items.querySelector || !items.querySelector('.listen-toolbar')) {
        clearData(settings);
        items.insertBefore(listenNode('p', 'listen-empty listen-loading', 'Cargando tus estadísticas…'), settings);
      }
      return Promise.all([
        SonarisListen.getStats(listenPeriod),
        SonarisListen.getTop('artists', listenPeriod, 10),
        SonarisListen.getTop('albums', listenPeriod, 10),
        SonarisListen.getTop('tracks', listenPeriod, 10),
        SonarisListen.getHistory(listenPeriod, null, 50)
      ]).then(function (result) {
        if (isStale()) return;
        setMessage('');
        renderListenData(generation, result, settings);
      }).catch(function (error) {
        if (isStale()) return;
        clearData(settings);
        setMessage('No se pudieron cargar las estadísticas de Listen: ' + error.message);
      });
    }

    function isCurrent(generation, requestGeneration) {
      return generation === navigation() && requestGeneration === wrappedRequestGeneration;
    }

    // Pantalla de espera: portadas al azar del servidor en movimiento.
    function showLocked(generation, requestGeneration, state, note, edition) {
      clearItems();
      title.textContent = 'Wrapped';
      setMessage('');
      var screen = listenNode('section', 'wrapped-locked');
      var wall = listenNode('div', 'wrapped-wall');
      wall.setAttribute('aria-hidden', 'true');
      screen.appendChild(wall);
      var copy = listenNode('div', 'wrapped-locked-copy');
      copy.appendChild(listenNode('p', 'wrapped-padlock', '🔒'));
      copy.appendChild(listenNode('h2', '', 'Wrapped ' + (edition ? edition.year + ' ' : '') + 'en camino'));
      copy.appendChild(listenNode('p', 'wrapped-locked-tagline', 'Lo bueno se hace esperar.'));
      if (note) copy.appendChild(listenNode('p', 'wrapped-locked-note', note));
      screen.appendChild(copy);
      items.appendChild(screen);
      if (edition) appendWrappedFooter(state, edition);
      if (options.covers) {
        options.covers().then(function (covers) {
          if (!isCurrent(generation, requestGeneration)) return;
          covers.forEach(function (cover, index) {
            cover.style.animationDelay = (index % 7) * -1.3 + 's';
            wall.appendChild(cover);
          });
        }).catch(function () { /* Sin portadas la pantalla sigue valiendo. */ });
      }
      // Quien esté esperando ve el desbloqueo sin salir de la sección.
      if (state && !state.admin && root.setTimeout) {
        var timer = root.setTimeout(function () {
          if (!isCurrent(generation, requestGeneration)) return;
          SonarisListen.getWrappedState().then(function (next) {
            if (!isCurrent(generation, requestGeneration)) return;
            loadWrapped(generation, next);
          }).catch(function () { loadWrapped(generation); });
        }, 30000);
        if (timer && timer.unref) timer.unref();
      }
    }

    // Cambio de año y, para el administrador, sus controles.
    function appendWrappedFooter(state, edition) {
      var editions = state.editions;
      var position = editions.indexOf(edition);
      if (editions.length > 1) {
        var picker = listenNode('section', 'wrapped-year-picker');
        [['Año anterior', editions[position - 1]], ['Año siguiente', editions[position + 1]]]
          .forEach(function (choice) {
            var button = listenNode('button', 'secondary-button', choice[0]);
            button.type = 'button';
            button.disabled = !choice[1];
            button.addEventListener('click', function () {
              wrappedYear = choice[1].year;
              loadWrapped(navigation());
            });
            picker.appendChild(button);
          });
        items.appendChild(picker);
      }
      if (state.admin) {
        var inspect = state.preview_available ? function () {
          return showWrapped(navigation(), ++wrappedRequestGeneration, state, edition, true);
        } : null;
        var users = state.preview_users ? function () { return showUsers(navigation(), state, edition); } : null;
        items.appendChild(root.SonarisWrappedAdmin.panel(editions, edition, listenNode, changeWrapped, inspect, users));
      }
    }

    function changeWrapped(change) {
      return SonarisListen.changeWrapped(change).then(function () {
        // Una prueba retirada o restaurada nunca se selecciona como edición oficial.
        if (!change.action) wrappedYear = change.year;
        return loadWrapped(navigation());
      }).catch(function (error) {
        setMessage('No se pudo cambiar el Wrapped: ' + error.message);
        throw error;
      });
    }

    function chooseEdition(editions) {
      var chosen = editions.filter(function (edition) { return edition.year === wrappedYear; })[0];
      if (chosen) return chosen;
      // El último abierto, o el que el administrador ya esté anunciando.
      var shown = editions.filter(function (edition) { return edition.unlocked || edition.announced; });
      return shown[shown.length - 1] || editions[editions.length - 1];
    }

    function loadWrapped(generation, knownState) {
      var requestGeneration = ++wrappedRequestGeneration;
      items.classList.add('is-listen');
      if (!SonarisListen.isConfigured()) {
        showLocked(generation, requestGeneration, null,
          'Conecta Sonaris Listen en la sección Listen para que tus escuchas cuenten.');
        return Promise.resolve();
      }
      var update = 'Actualiza Sonaris Listen en el servidor con «sonaris-listen update».';
      var stateRequest = knownState ? Promise.resolve(knownState) : SonarisListen.getWrappedState();
      return stateRequest.then(function (state) {
        if (!isCurrent(generation, requestGeneration)) return;
        if (!state.editions) return showLocked(generation, requestGeneration, null, update);
        var edition = chooseEdition(state.editions);
        if (!edition.unlocked) {
          var note = edition.fixed_calendar && edition.closed ? 'El recuento ha terminado. Las historias aún no están disponibles.' : null;
          return showLocked(generation, requestGeneration, state, note, edition);
        }
        return showWrapped(generation, requestGeneration, state, edition);
      }, function (error) {
        if (!isCurrent(generation, requestGeneration)) return;
        showLocked(generation, requestGeneration, null, error.status === 404 ? update : error.message);
      });
    }

    function showUsers(generation, state, edition) {
      var requestGeneration = ++wrappedRequestGeneration;
      var account = SonarisListen.wrappedSession();
      function current() { return account() && isCurrent(generation, requestGeneration); }
      function select(id) {
        if (current()) return showWrapped(generation, ++wrappedRequestGeneration, state, edition, true, id);
      }
      function refresh() {
        if (current()) return showUsers(generation, state, edition);
      }
      function exit() {
        if (!current()) return;
        clearItems();
        return loadWrapped(generation);
      }
      clearItems();
      loaderMessage('Consultando el recuento de los usuarios…');
      return SonarisListen.wrappedUsers(edition.year).then(function (data) {
        if (!current()) return;
        if (data.year !== edition.year || !Array.isArray(data.users)) throw new Error('Actualiza Sonaris Listen.');
        var panel = root.SonarisWrappedAdmin.usersPanel(listenNode, data, select, refresh, exit);
        items.appendChild(panel);
        setMessage('');
        var first = panel.querySelector && panel.querySelector('button');
        if (first) first.focus();
      }).catch(function (error) {
        if (!current()) return;
        return loadWrapped(generation).then(function () {
          if (account() && isCurrent(generation, requestGeneration + 1)) setMessage('No se pudo consultar el resumen. ' + error.message);
        });
      });
    }

    function showWrapped(generation, requestGeneration, state, edition, preview, profile) {
      title.textContent = 'Wrapped ' + edition.year;
      var next = state.editions[state.editions.length - 1];
      clearItems();
      loaderMessage('Calculando tu Wrapped con el historial guardado…');
      var account = SonarisListen.wrappedSession();
      var client = options.playlistApi();
      function playlistCurrent() {
        return account() && client === options.playlistApi() && isCurrent(generation, requestGeneration);
      }
      function exitPreview() {
        if (!playlistCurrent()) return;
        if (profile) return showUsers(generation, state, edition);
        clearItems();
        return loadWrapped(generation);
      }
      function refreshPreview() {
        if (playlistCurrent()) return showWrapped(generation, ++wrappedRequestGeneration, state, edition, true, profile);
      }
      var request = preview ? SonarisListen.previewWrapped(edition.year, profile) : SonarisListen.getWrapped(edition.year);
      return request.then(function (wrapped) {
        if (!playlistCurrent()) return;
        if (preview && (!wrapped.preview || wrapped.year !== edition.year ||
            (profile && (!wrapped.profile || wrapped.profile.id !== profile)))) {
          throw new Error('No se pudo verificar el perfil. Actualiza Sonaris Listen.');
        }
        // Se completa en segundo plano y se espera antes de abrir las historias.
        var resolved = options.resolveTracks ?
          options.resolveTracks((wrapped.top_tracks || []).concat(wrapped.first_listen || [])) :
          Promise.resolve();
        var label = profile ? 'Ver historias' : preview ? 'Ver mis historias' : 'Desvelar mi Wrapped';
        var play = listenNode('button', preview ? 'primary-button' : 'primary-button wrapped-play', label);
        play.type = 'button';
        function openStories() {
          if (!playlistCurrent()) return;
          root.SonarisWrappedStories.open({
            data: wrapped,
            onClose: preview ? exitPreview : null,
            playlistApi: client,
            playlistCurrent: playlistCurrent,
            moreTracks: function (offset) { return SonarisListen.getWrapped(edition.year, offset); },
            covers: options.covers,
            extraSongs: options.extraSongs,
            albumSong: options.albumSong,
            artistSong: options.artistSong,
            coverUrl: options.coverUrl,
            userName: profile ? wrapped.profile.name : options.userName && options.userName(),
            artwork: options.artwork,
            streamUrl: options.streamUrl,
            startUrl: options.startUrl,
            logoUrl: 'icons/icon-192.png',
            createAudio: options.createAudio,
            pausePlayer: options.pausePlayer,
            sleepDeadline: options.sleepDeadline
          });
        }
        play.addEventListener('click', function () {
          if (!options.resolveTracks) return openStories();
          play.disabled = true;
          play.textContent = 'Preparando tu año…';
          resolved.catch(function () { /* Faltará la música de alguna. */ }).then(function () {
            play.disabled = false;
            play.textContent = label;
            if (isCurrent(generation, requestGeneration)) openStories();
          });
        });
        if (preview) {
          items.appendChild(root.SonarisWrappedAdmin.previewPanel(listenNode, wrapped, play, refreshPreview, exitPreview));
          setMessage('');
          if (play.focus) play.focus();
          return;
        }
        // Abierto: un disco misterioso, sin cifras ni ganadores a la vista.
        var hero = listenNode('section', 'wrapped-launch');
        hero.appendChild(listenNode('p', 'wrapped-badge', '✦ Ya disponible'));
        var altar = listenNode('div', 'wrapped-altar');
        altar.setAttribute('aria-hidden', 'true');
        var orbit = listenNode('div', 'wrapped-orbit');
        altar.appendChild(orbit);
        altar.appendChild(listenNode('div', 'wrapped-secret', '?'));
        hero.appendChild(altar);
        if (options.covers) {
          options.covers().then(function (covers) {
            if (!isCurrent(generation, requestGeneration)) return;
            covers.slice(0, 8).forEach(function (cover, index) {
              cover.className = 'wrapped-orbit-cover';
              cover.style.animationDelay = index * -4 + 's';
              orbit.appendChild(cover);
            });
          }).catch(function () { /* El disco se basta solo. */ });
        }
        var name = options.userName && options.userName();
        hero.appendChild(listenNode('h2', 'wrapped-headline',
          (name ? name + ', tu' : 'Tu') + ' ' + wrapped.year + ' guarda un secreto'));
        var whispers = listenNode('div', 'wrapped-whispers');
        ['Hay una canción que no pudiste soltar…',
          'Alguien te acompañó más que nadie…',
          'Un día lo escuchaste todo…',
          '¿Te atreves a descubrirlo?'].forEach(function (phrase, index) {
          var line = listenNode('p', '', phrase);
          line.style.animationDelay = index * 3.5 + 's';
          whispers.appendChild(line);
        });
        hero.appendChild(whispers);
        var facts = listenNode('div', 'wrapped-facts');
        facts.setAttribute('aria-hidden', 'true');
        ['Tu canción', 'Tu artista', 'Tu álbum'].forEach(function (label) {
          var tile = listenNode('div', 'wrapped-fact');
          tile.appendChild(listenNode('strong', '', '???'));
          tile.appendChild(listenNode('span', '', label));
          facts.appendChild(tile);
        });
        hero.appendChild(facts);
        hero.appendChild(play);
        items.appendChild(hero);
        if (next !== edition && !next.unlocked) {
          items.appendChild(listenNode('p', 'wrapped-next', 'El Wrapped ' + next.year + ' está en camino…'));
        }
        appendWrappedFooter(state, edition);
        setMessage('');
      }).catch(function (error) {
        if (generation !== navigation() || requestGeneration !== wrappedRequestGeneration) return;
        if (preview) {
          if (!playlistCurrent()) return;
          if (profile) return showUsers(generation, state, edition).then(function () {
            if (account() && isCurrent(generation, requestGeneration + 1)) setMessage('No se pudo abrir la vista previa. ' + error.message);
          });
          return showLocked(generation, requestGeneration, state, 'No se pudo abrir la vista previa. ' + error.message, edition);
        }
        setMessage('No se pudo generar el Wrapped: ' + error.message);
      });
    }

    SonarisListen.onStatus(function (listenStatus) {
      var pending = document.querySelector('.listen-pending');
      var syncError = document.querySelector('.listen-sync-error');
      var rejected = document.querySelector('.listen-rejected');
      if (pending) {
        pending.textContent = listenStatus.pending +
          (listenStatus.pending === 1 ? ' escucha pendiente de sincronización.' :
            ' escuchas pendientes de sincronización.');
      }
      if (syncError) {
        syncError.textContent = listenStatus.error || '';
        syncError.hidden = !listenStatus.error;
      }
      if (rejected) {
        rejected.textContent = rejectedText(listenStatus.rejected);
        rejected.hidden = !listenStatus.rejected;
      }
    });

    return {
      loadListen: loadListen,
      loadWrapped: function (generation, state) {
        wrappedYear = null;
        return loadWrapped(generation, state);
      },
      // Al cambiar de cuenta de Navidrome no debe quedar un token a la vista.
      reset: function () { unsavedAccount = null; }
    };
  }

  root.SonarisListenView = { create: create, activity: activity, highlights: highlights };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisListenView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
