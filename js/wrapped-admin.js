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
  function panel(editions, edition, node, run, preview, users) {
    var box = node('section', 'wrapped-admin');
    box.appendChild(node('h3', '', 'Administrar Wrapped ' + edition.year));
    box.appendChild(node('p', 'wrapped-admin-period', period(edition)));
    var buttons = node('div', 'wrapped-admin-actions');
    if (preview && !edition.unlocked) {
      var inspect = node('button', 'secondary-button', 'Vista previa privada');
      inspect.type = 'button';
      inspect.addEventListener('click', preview);
      buttons.appendChild(inspect);
    }
    if (users) {
      var summary = node('button', 'secondary-button', 'Resumen de usuarios');
      summary.type = 'button';
      summary.addEventListener('click', users);
      buttons.appendChild(summary);
    }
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

  function usersPanel(node, data, select, refresh, exit) {
    var box = node('section', 'wrapped-admin');
    box.appendChild(node('h3', '', 'Resumen de usuarios · Wrapped ' + data.year));
    box.appendChild(node('p', 'wrapped-admin-period', 'Elige un perfil para ver sus historias en privado.'));
    var buttons = node('div', 'wrapped-admin-actions');
    function action(label, handler) {
      var button = node('button', 'secondary-button', label);
      button.type = 'button';
      button.addEventListener('click', handler);
      buttons.appendChild(button);
    }
    action('Actualizar resumen', refresh);
    action('Volver a Wrapped', exit);
    box.appendChild(buttons);
    data.users.forEach(function (profile) {
      var row = node('button', 'secondary-button wrapped-profile');
      row.type = 'button';
      row.appendChild(node('strong', '', profile.name));
      row.appendChild(node('span', '', profile.listen_count + (profile.listen_count === 1 ? ' escucha' : ' escuchas') +
        ' · ' + Math.floor(profile.listened_seconds / 60) + ' min'));
      row.appendChild(node('span', '', profile.last_started_at
        ? 'Última escucha · ' + new Date(profile.last_started_at).toLocaleString('es-ES')
        : 'Sin escuchas en esta edición'));
      row.addEventListener('click', function () { return select(profile.id); });
      box.appendChild(row);
    });
    return box;
  }

  function previewPanel(node, data, play, refresh, exit) {
    var box = node('section', 'wrapped-admin');
    box.appendChild(node('h3', '', 'Vista previa privada · Wrapped ' + data.year));
    if (data.profile) box.appendChild(node('strong', 'wrapped-profile-name', data.profile.name));
    box.appendChild(node('p', 'wrapped-admin-period', 'Solo para administradores. Esta vista no cambia la publicación del Wrapped.'));
    box.appendChild(node('strong', '', data.listen_count + (data.listen_count === 1 ? ' escucha' : ' escuchas') +
      ' · ' + Math.floor(data.listened_seconds / 60) + ' min'));
    var last = data.last_listen;
    var detail = node('p', 'wrapped-admin-period', last
      ? 'Última escucha · ' + last.title + ' — ' + last.artist + ' · ' + new Date(last.started_at).toLocaleString('es-ES')
      : 'Todavía no hay escuchas registradas en esta edición.');
    detail.style.wordBreak = 'break-word';
    box.appendChild(detail);
    var buttons = node('div', 'wrapped-admin-actions');
    function action(label, handler) {
      var button = node('button', 'secondary-button', label);
      button.type = 'button';
      button.addEventListener('click', handler);
      buttons.appendChild(button);
    }
    buttons.appendChild(play);
    action('Actualizar recuento', refresh);
    action(data.profile ? 'Volver al resumen' : 'Salir de la vista previa', exit);
    box.appendChild(buttons);
    return box;
  }

  root.SonarisWrappedAdmin = { usersPanel: usersPanel, previewPanel: previewPanel, actions: actions, period: period, panel: panel };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SonarisWrappedAdmin;
})(typeof globalThis !== 'undefined' ? globalThis : this);
