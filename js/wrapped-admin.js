// El servidor fija los periodos. Solo el administrador publica las historias.
(function (root) {
  'use strict';

  function period(edition) {
    if (!edition.fixed_calendar) return 'Actualiza Sonaris Listen para usar el calendario fijo del Wrapped.';
    return 'Del 20 de diciembre de ' + (edition.year - 1) + ' al 28 de noviembre de ' + edition.year +
      ', ambos incluidos (UTC). ' + (edition.closed ? 'Recuento cerrado.' : 'Recuento en curso.');
  }

  function actions(editions, edition) {
    var list = [];
    if (!edition.fixed_calendar) return list;
    if (edition.closed) {
      list.push({ label: edition.unlocked ? 'Volver a bloquear para todos' : 'Desbloquear Wrapped para todos',
        payload: { year: edition.year, unlocked: !edition.unlocked } });
    }
    if (edition !== editions[editions.length - 1]) return list;
    var trial = edition.trial;
    if (trial) {
      list.push({ label: 'Eliminar prueba de Wrapped ' + trial.year, confirm: true,
        payload: { action: 'remove', year: trial.year, from: trial.from, confirm: String(trial.year) } });
    }
    if (edition.restore_trial) {
      list.push({ label: 'Restaurar prueba de Wrapped ' + edition.restore_trial, confirm: true,
        payload: { action: 'restore', year: edition.restore_trial } });
    }
    return list;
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
          button.textContent = action.payload.action === 'remove'
            ? 'Confirmar eliminación de la prueba de ' + action.payload.year
            : 'Pulsa otra vez: ' + action.label;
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
    if (edition.fixed_calendar) {
      box.appendChild(node('p', 'wrapped-admin-period', edition.closed
        ? 'Las historias solo se publican al desbloquearlas.'
        : 'Podrás publicar las historias a partir del 29 de noviembre de ' + edition.year + ' (UTC).'));
      if (edition.next_from) box.appendChild(node('p', 'wrapped-admin-period',
        'Del 29 de noviembre al 19 de diciembre las escuchas solo cuentan en Listen. ' +
        'El 20 de diciembre empieza el Wrapped ' + (edition.year + 1) + ' bloqueado.'));
      if (edition.trial || edition.restore_trial) box.appendChild(node('p', 'wrapped-admin-period',
        'Las pruebas adelantadas están ocultas. Eliminarlas o restaurarlas no cambia las escuchas ni el calendario.'));
    }
    return box;
  }

  root.SonarisWrappedAdmin = { actions: actions, period: period, panel: panel };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedAdmin;
})(typeof globalThis !== 'undefined' ? globalThis : this);
