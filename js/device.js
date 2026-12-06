(function (root) {
  'use strict';

  // Sonaris KV para iPad solo está pensada para el iPad. En un teléfono (iPhone,
  // iPod o un Android de móvil) no arranca: se muestra un aviso. El ordenador
  // queda permitido únicamente para desarrollar y probar.

  function isPhone(agent) {
    return /iPhone|iPod|Windows Phone/.test(agent) || /Android/.test(agent) && /Mobile/.test(agent);
  }

  // Desde iPadOS 13 Safari se identifica como Mac: lo delata la pantalla táctil.
  function isIPad(agent, platform, touchPoints) {
    return /iPad/.test(agent) || (platform === 'MacIntel' && touchPoints > 1);
  }

  var navigator = root.navigator || {};
  var agent = String(navigator.userAgent || '');
  var phone = isPhone(agent);
  var ipad = !phone && isIPad(agent, navigator.platform, navigator.maxTouchPoints || 0);

  if (phone && root.document) {
    root.document.documentElement.setAttribute('data-blocked', 'phone');
    var notice = root.document.getElementById('device-block');
    if (notice) notice.hidden = false;
  }

  root.SonarisDevice = {
    blocked: phone,
    ipad: ipad,
    standalone: Boolean(navigator.standalone),
    isPhone: isPhone,
    isIPad: isIPad
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
