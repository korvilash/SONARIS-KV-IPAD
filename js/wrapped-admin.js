// Controles del administrador: abrir, cerrar el recuento y crear cada Wrapped.
(function (root) {
  'use strict';

  function instant(value) {
    var iso = new Date(value).toISOString();
    return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) + ' ' + iso.slice(11, 19) + ' UTC';
  }

  function period(edition) {
    var from = (edition.scheduled ? 'Descanso hasta el ' : 'Inicio el ') + instant(edition.from);
    if (!edition.to) return from + '. Abierto hasta que cierres el recuento.';
    var end = new Date(edition.to).toISOString() === edition.year + '-11-29T00:00:00.000Z'
      ? '28 de noviembre de ' + edition.year + ' incluido (UTC)'
      : instant(edition.to) + ' (instante excluido)';
    return from + '. ' + (edition.closed ? 'Recuento cerrado' : 'Fin') + ' · ' + end + '.';
  }

  var LAST_YEAR = 9998;

  // Botones disponibles para la edición que se está viendo. `confirm` pide pulsar dos veces.
  function actions(editions, edition) {
    var latest = editions[editions.length - 1];
    var list = [{
      label: edition.unlocked ? 'Volver a bloquear para todos' : 'Desbloquear Wrapped para todos',
      confirm: !edition.unlocked && !edition.closed && edition.published !== undefined,
      payload: { year: edition.year, unlocked: !edition.unlocked }
    }];
    // Ya lo han visto: pasar a la espera del siguiente, que empieza a contar.
    var next = editions[editions.indexOf(edition) + 1];
    if (edition.year < LAST_YEAR && edition.unlocked && (edition === latest ||
        (next === latest && !latest.unlocked && !latest.announced))) {
      list.push({ label: 'Finalizar Wrapped ' + edition.year, confirm: true,
        payload: { action: 'finish', year: edition.year } });
    }
    if (edition.scheduled) {
      return latest.can_undo && edition === latest ? [{ label: 'Deshacer Wrapped ' + latest.year,
        confirm: true, payload: { action: 'delete', year: latest.year } }] : [];
    }
    if (edition.year !== latest.year) return list;
    if (!latest.closed || !(latest.published || latest.unlocked)) list.push(latest.closed
      ? { label: 'Reabrir el recuento de ' + latest.year, payload: { action: 'reopen', year: latest.year } }
      : { label: 'Cerrar el recuento de ' + latest.year, confirm: true,
        payload: { action: 'close', year: latest.year } });
    // El siguiente se crea solo cada año; a mano se puede adelantar hasta el 9998.
    if (latest.year < LAST_YEAR) {
      list.push({ label: 'Crear Wrapped ' + (latest.year + 1), confirm: true,
        payload: { action: 'create', year: latest.year + 1 } });
    }
    if (editions.length > 1 && latest.can_undo !== false) {
      list.push({ label: 'Deshacer Wrapped ' + latest.year, confirm: true,
        payload: { action: 'delete', year: latest.year } });
    }
    return list;
  }

  // Qué ven los demás por defecto: la espera del último o el Wrapped anterior.
  function teaser(latest, previous, node, run) {
    var box = node('div', 'wrapped-admin-teaser');
    // Un año imposible significa «no la enseñes hasta que lo diga».
    var held = new Date(latest.teaser).getUTCFullYear() >= 9999;
    box.appendChild(node('p', 'wrapped-admin-period', latest.announced
      ? 'Ahora todos ven por defecto la pantalla de bloqueo de ' + latest.year + '.'
      : 'Ahora todos ven por defecto el Wrapped ' + previous.year + '. La pantalla de bloqueo de ' + latest.year +
        (held ? ' no saldrá hasta que la actives.' : ' saldrá el ' + instant(latest.teaser) + '.')));
    var row = node('div', 'wrapped-admin-actions');
    function button(text, value) {
      var element = node('button', 'secondary-button', text);
      element.type = 'button';
      element.addEventListener('click', function () {
        var change = value();
        if (!change) return;
        element.disabled = true;
        run(change).catch(function () { element.disabled = false; });
      });
      row.appendChild(element);
    }
    if (latest.announced) {
      button('Mostrar por defecto el Wrapped ' + previous.year, function () {
        return { action: 'hide', year: latest.year };
      });
    } else {
      button('Mostrar por defecto la pantalla de bloqueo de ' + latest.year, function () {
        return { action: 'teaser', year: latest.year, at: 'now' };
      });
    }
    var label = node('label', 'wrapped-admin-date', 'Programar aviso (UTC) ');
    var input = node('input', '');
    input.type = 'date';
    label.appendChild(input);
    row.appendChild(label);
    button('Guardar fecha', function () {
      return input.value ? { action: 'teaser', year: latest.year,
        at: new Date(input.value + 'T00:00:00Z').toISOString() } : null;
    });
    box.appendChild(row);
    return box;
  }

  function schedule(edition, node, run) {
    var year = edition.year + 1;
    var plan = edition.next_start;
    var box = node('div', 'wrapped-admin-teaser');
    box.appendChild(node('h3', '', 'Inicio del Wrapped ' + year));
    var summary = node('p', 'wrapped-admin-period');
    summary.setAttribute('aria-live', 'polite');
    box.appendChild(summary);
    var row = node('div', 'wrapped-admin-actions');
    var days = node('input', '');
    days.type = 'number';
    days.min = '0';
    days.step = '1';
    days.style.width = '6em';
    var date = node('input', '');
    date.type = 'date';
    date.max = year + '-11-28';
    function field(label, input) {
      var wrap = node('label', 'wrapped-admin-date', label);
      wrap.appendChild(input);
      row.appendChild(wrap);
    }
    function preview() {
      var count = Number(days.value);
      var start = date.value ? new Date(date.value + 'T00:00:00Z') : null;
      var valid = start ? !isNaN(start.getTime()) && start.toISOString().slice(0, 10) === date.value :
        days.value !== '' && count >= 0 && count % 1 === 0;
      if (!start && edition.to && valid) start = new Date(Date.parse(edition.to) + count * 86400000);
      if (start && !(start < new Date(year + '-11-29T00:00:00Z') &&
          (!edition.to || start >= new Date(edition.to)))) valid = false;
      save.disabled = !valid;
      var changed = plan.at ? date.value !== plan.at.slice(0, 10) : date.value || count !== plan.days;
      summary.textContent = valid ? (changed ? 'Sin guardar · ' : 'Configurado · ') + (date.value ? 'Fecha fija' : count ? count + ' días desde el cierre' :
        'Sin descanso') + (start ? ' · Inicio previsto el ' + instant(start) : '') +
        '. Fin el 28 de noviembre de ' + year + ' incluido (UTC).' :
        'Elige un inicio desde el cierre anterior hasta el 28 de noviembre de ' + year + ' (UTC).';
    }
    [0, 1, 3, 7, 14, 30].forEach(function (count) {
      var button = node('button', 'secondary-button', count ? count + (count === 1 ? ' día' : ' días') : 'Sin descanso');
      button.type = 'button';
      button.addEventListener('click', function () {
        days.value = String(count);
        date.value = '';
        preview();
      });
      row.appendChild(button);
    });
    box.appendChild(row);
    row = node('div', 'wrapped-admin-actions');
    field('Días', days);
    field('Fecha (UTC)', date);
    days.addEventListener('input', function () { date.value = ''; preview(); });
    date.addEventListener('input', function () { days.value = ''; preview(); });
    var save = node('button', 'secondary-button', 'Guardar inicio');
    save.type = 'button';
    save.addEventListener('click', function () {
      if (save.disabled) return;
      var change = { action: 'schedule', year: edition.year };
      if (date.value) change.at = date.value + 'T00:00:00Z';
      else change.days = Number(days.value);
      save.disabled = true;
      run(change).catch(preview);
    });
    row.appendChild(save);
    box.appendChild(row);
    date.value = plan.at ? plan.at.slice(0, 10) : '';
    days.value = plan.at ? '' : String(plan.days);
    preview();
    box.appendChild(node('p', 'wrapped-admin-period',
      'Guarda el inicio antes de pasar al siguiente año. Las escuchas del descanso se conservan en el historial y las estadísticas generales.'));
    return box;
  }

  // node(tag, className, text) crea elementos; run(payload) devuelve una promesa.
  function panel(editions, edition, node, run) {
    var box = node('section', 'wrapped-admin');
    box.appendChild(node('h3', '', 'Administrar Wrapped ' + edition.year));
    box.appendChild(node('p', 'wrapped-admin-period', period(edition)));
    var buttons = node('div', 'wrapped-admin-actions');
    actions(editions, edition).forEach(function (action) {
      var button = node('button', 'secondary-button', action.label);
      var armed = false;
      button.type = 'button';
      button.addEventListener('click', function () {
        if (action.confirm && !armed) {
          armed = true;
          button.textContent = 'Pulsa otra vez: ' + action.label;
          return;
        }
        button.disabled = true;
        run(action.payload).catch(function () {
          button.disabled = false;
          armed = false;
          button.textContent = action.label;
        });
      });
      button.addEventListener('blur', function () {
        armed = false;
        button.textContent = action.label;
      });
      buttons.appendChild(button);
    });
    box.appendChild(buttons);
    var latest = editions[editions.length - 1];
    if (latest.published === undefined) {
      box.appendChild(node('p', 'wrapped-admin-period',
        'Actualiza Sonaris Listen para cerrar al desbloquear y programar descansos.'));
    } else {
      if (!edition.closed && !edition.unlocked && !edition.scheduled) {
        box.appendChild(node('p', 'wrapped-admin-period',
          'Desbloquear cierra el recuento. Las escuchas anteriores sincronizadas después seguirán contando.'));
      }
      if (edition === latest && latest.next_start) {
        box.appendChild(schedule(latest, node, run));
        if (!latest.closed && !latest.scheduled) box.appendChild(node('p', 'wrapped-admin-period',
          'Crear la siguiente edición ahora adelanta el cierre. Los días de descanso se cuentan desde ese momento.'));
      }
    }
    if (!latest.unlocked && editions.length > 1) box.appendChild(teaser(latest, editions[editions.length - 2], node, run));
    return box;
  }

  root.SonarisWrappedAdmin = { actions: actions, period: period, panel: panel };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedAdmin;
})(typeof globalThis !== 'undefined' ? globalThis : this);
