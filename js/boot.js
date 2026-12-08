// Si se va a entrar sola, muestra el logo en lugar del formulario desde el primer fotograma.
(function () {
  'use strict';
  var page = document.documentElement;
  try {
    if (localStorage.getItem('sonaris-kv.remembered-login.v2') &&
        localStorage.getItem('sonaris-kv.ipad.session.v1')) {
      page.classList.add('is-restoring');
    }
  } catch (error) { /* Sin almacenamiento no hay sesión que restaurar. */ }
  // Si la app no llegara a arrancar, el formulario vuelve a verse.
  window.setTimeout(function () { page.classList.remove('is-restoring'); }, 90000);
})();
