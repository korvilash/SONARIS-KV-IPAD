// Controles del administrador: abrir, cerrar el recuento y crear cada Wrapped.
(function (root) {
  'use strict';

  function day(value) {
    return new Date(value).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function period(edition) {
    var from = 'Cuenta desde el ' + day(edition.from);
    if (!edition.to) return from + '. Abierto hasta que cierres el recuento.';
    if (edition.closed) return from + ' hasta el ' + day(edition.to) + '. Recuento cerrado.';
    return from + '. Deja de contar el ' + day(edition.to) + '.';
  }

  // Botones disponibles para la edición que se está viendo. `confirm` pide pulsar dos veces.
  function actions(editions, edition, currentYear) {
    var latest = editions[editions.length - 1];
    var list = [{
      label: edition.unlocked ? 'Volver a bloquear para todos' : 'Desbloquear Wrapped para todos',
      payload: { year: edition.year, unlocked: !edition.unlocked }
    }];
    // Ya lo han visto: pasar a la espera del siguiente, que empieza a contar.
    var next = editions[editions.indexOf(edition) + 1];
    if (edition.unlocked && (edition === latest ||
        (next === latest && !latest.unlocked && !latest.announced))) {
      list.push({ label: 'Finalizar Wrapped ' + edition.year, confirm: true,
        payload: { action: 'finish', year: edition.year } });
    }
    if (edition.year !== latest.year) return list;
    list.push(latest.closed
      ? { label: 'Reabrir el recuento de ' + latest.year, payload: { action: 'reopen', year: latest.year } }
      : { label: 'Cerrar el recuento de ' + latest.year, confirm: true,
        payload: { action: 'close', year: latest.year } });
    // El siguiente se crea solo; a mano solo se puede adelantar el del año en curso.
    if (latest.year <= (currentYear || new Date().getFullYear())) {
      list.push({ label: 'Crear Wrapped ' + (latest.year + 1), confirm: true,
        payload: { action: 'create', year: latest.year + 1 } });
    }
    if (editions.length > 1) {
      list.push({ label: 'Deshacer Wrapped ' + latest.year, confirm: true,
        payload: { action: 'delete', year: latest.year } });
    }
    return list;
  }

  // Desde cuándo ven los demás, por defecto, la espera del último Wrapped.
  function teaser(latest, node, run) {
    var box = node('div', 'wrapped-admin-teaser');
    box.appendChild(node('p', 'wrapped-admin-period', latest.announced
      ? 'Todos ven por defecto la espera de ' + latest.year + ' desde el ' + day(latest.teaser) + '.'
      : 'La espera de ' + latest.year + ' se mostrará por defecto el ' + day(latest.teaser) + '.'));
    var row = node('div', 'wrapped-admin-actions');
    var label = node('label', 'wrapped-admin-date', 'Mostrarla a partir del ');
    var input = node('input', '');
    input.type = 'date';
    label.appendChild(input);
    row.appendChild(label);
    function button(text, value) {
      var element = node('button', 'secondary-button', text);
      element.type = 'button';
      element.addEventListener('click', function () {
        var at = value();
        if (!at) return;
        element.disabled = true;
        run({ action: 'teaser', year: latest.year, at: at }).catch(function () { element.disabled = false; });
      });
      row.appendChild(element);
    }
    button('Guardar fecha', function () {
      return input.value ? new Date(input.value + 'T00:00:00').toISOString() : null;
    });
    if (!latest.announced) button('Mostrarla ya', function () { return 'now'; });
    box.appendChild(row);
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
    if (!latest.unlocked && editions.length > 1) box.appendChild(teaser(latest, node, run));
    return box;
  }

  root.SonarisWrappedAdmin = { actions: actions, period: period, panel: panel };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedAdmin;
})(typeof globalThis !== 'undefined' ? globalThis : this);
